import { matchKey } from './deck';
import { validateProfile } from './profile';
import type { Rng } from './rng';
import type { TableProfile } from './types';

/**
 * 起手模擬：依開局程序重複開局，統計指定卡名或標籤出現在起手手牌區的機率。
 *
 * 跟牌桌上的開局程序（runSetup）結果分布相同，但不建立整張牌桌，只用一個陣列記牌庫的順序，
 * 一萬次模擬也只要幾毫秒：
 * - 牌庫照牌組的順序排，洗牌是 Fisher-Yates。
 * - 抽牌和放牌都從牌庫最上面拿；只有放到手牌區的牌算在起手手牌裡。
 */

/** 牌組裡的一種卡片：卡名、標籤、張數，照牌組裡的順序。 */
export interface SimCard {
  name: string;
  tags: readonly string[];
  count: number;
}

/** 要統計的條件：起手手牌區裡至少有 atLeast 張這個卡名的牌，或有這個標籤的牌。 */
export interface SimTarget {
  kind: 'name' | 'tag';
  value: string;
  atLeast: number;
}

/** 模擬的次數統計，分批跑的結果可以用 addCounts 加起來。 */
export interface SimCounts {
  runs: number;
  /** 每個條件成立的次數。 */
  hits: number[];
  /** 每個條件符合的牌在手牌裡的總張數，除以 runs 是平均張數。 */
  copies: number[];
  /** 所有條件同時成立的次數。 */
  all: number;
}

export type SimulationProblem =
  | { code: 'invalid-profile' }
  | { code: 'empty-deck' }
  /** 開局程序第 step 步要用到 needed 張牌，牌組只有 deckSize 張。 */
  | { code: 'not-enough-cards'; step: number; needed: number; deckSize: number };

export interface Simulation {
  deckSize: number;
  /** 起手手牌的張數。 */
  handSize: number;
  run(runs: number, rng: Rng): SimCounts;
}

export type SimulationResult =
  { ok: true; simulation: Simulation } | { ok: false; problem: SimulationProblem };

type Step = { shuffle: true } | { shuffle: false; count: number; toHand: boolean };

export function emptyCounts(targets: number): SimCounts {
  return { runs: 0, hits: Array(targets).fill(0), copies: Array(targets).fill(0), all: 0 };
}

export function addCounts(a: SimCounts, b: SimCounts): SimCounts {
  return {
    runs: a.runs + b.runs,
    hits: a.hits.map((n, i) => n + (b.hits[i] ?? 0)),
    copies: a.copies.map((n, i) => n + (b.copies[i] ?? 0)),
    all: a.all + b.all,
  };
}

/**
 * 準備一個模擬：檢查設定檔和牌組，算好每張牌符合哪些條件。
 * 設定檔不合格、牌組沒有牌，或牌不夠執行開局程序時回傳原因。
 */
export function createSimulation(
  profile: TableProfile,
  cards: readonly SimCard[],
  targets: readonly SimTarget[],
): SimulationResult {
  if (validateProfile(profile).length > 0)
    return { ok: false, problem: { code: 'invalid-profile' } };

  const deck = cards.filter((c) => c.count > 0);
  const deckSize = deck.reduce((sum, c) => sum + c.count, 0);
  if (deckSize === 0) return { ok: false, problem: { code: 'empty-deck' } };

  const handId = profile.layout.zones.find((z) => z.kind === 'hand')?.id;
  const steps: Step[] = [];
  let taken = 0;
  let handSize = 0;
  for (const [i, step] of profile.setup.entries()) {
    if (step.kind === 'shuffle') {
      steps.push({ shuffle: true });
      continue;
    }
    taken += step.count;
    if (taken > deckSize) {
      return {
        ok: false,
        problem: { code: 'not-enough-cards', step: i + 1, needed: taken, deckSize },
      };
    }
    const toHand = step.kind === 'draw' || step.zoneId === handId;
    if (toHand) handSize += step.count;
    steps.push({ shuffle: false, count: step.count, toHand });
  }

  // 每個條件一張表：牌庫第 i 張（照牌組順序）符合就是 1
  const matches = targets.map((target) => {
    const want = matchKey(target.value);
    const table = new Uint8Array(deckSize);
    let at = 0;
    for (const card of deck) {
      const hit =
        target.kind === 'name'
          ? matchKey(card.name) === want
          : card.tags.some((tag) => matchKey(tag) === want);
      if (hit) table.fill(1, at, at + card.count);
      at += card.count;
    }
    return table;
  });
  const atLeast = targets.map((t) => Math.max(1, Math.floor(t.atLeast)));

  return {
    ok: true,
    simulation: {
      deckSize,
      handSize,
      run(runs, rng) {
        const counts = emptyCounts(targets.length);
        const order = new Int32Array(deckSize);
        const hand = new Int32Array(handSize);
        for (let r = 0; r < runs; r++) {
          for (let i = 0; i < deckSize; i++) order[i] = i;
          let top = 0;
          let held = 0;
          for (const step of steps) {
            if (step.shuffle) {
              for (let i = deckSize - 1; i > top; i--) {
                const j = top + rng.int(i - top + 1);
                const swap = order[i]!;
                order[i] = order[j]!;
                order[j] = swap;
              }
            } else {
              if (step.toHand) for (let k = 0; k < step.count; k++) hand[held++] = order[top + k]!;
              top += step.count;
            }
          }
          let all = targets.length > 0;
          for (let t = 0; t < matches.length; t++) {
            const table = matches[t]!;
            let n = 0;
            for (let h = 0; h < held; h++) n += table[hand[h]!]!;
            counts.copies[t]! += n;
            if (n >= atLeast[t]!) counts.hits[t]! += 1;
            else all = false;
          }
          if (all) counts.all += 1;
        }
        counts.runs = runs;
        return counts;
      },
    },
  };
}
