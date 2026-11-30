import { describe, expect, it } from 'vitest';
import { alice, bob, testProfile } from './fixtures';
import {
  addCounts,
  createSimulation,
  createTable,
  runSetup,
  seededRng,
  type SetupStep,
  type SimCard,
  type SimTarget,
  type Simulation,
} from './index';

const RUNS = 10_000;

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** 超幾何分布：N 張裡有 K 張目標牌，拿 n 張剛好拿到 x 張的機率。 */
const exactly = (N: number, K: number, n: number, x: number) =>
  (choose(K, x) * choose(N - K, n - x)) / choose(N, n);

const profile = (setup: SetupStep[]) => ({ ...testProfile, setup });

function simulation(setup: SetupStep[], cards: SimCard[], targets: SimTarget[]): Simulation {
  const result = createSimulation(profile(setup), cards, targets);
  if (!result.ok) throw new Error(result.problem.code);
  return result.simulation;
}

/** 模擬出來的比例跟理論值差在 4 個標準誤以內。 */
function expectNear(hits: number, p: number, runs = RUNS) {
  const se = Math.sqrt((p * (1 - p)) / runs);
  expect(Math.abs(hits / runs - p)).toBeLessThanOrEqual(4 * se + 1e-9);
}

const name = (value: string, atLeast = 1): SimTarget => ({ kind: 'name', value, atLeast });
const tag = (value: string, atLeast = 1): SimTarget => ({ kind: 'tag', value, atLeast });
const card = (n: string, count: number, tags: string[] = []): SimCard => ({ name: n, tags, count });

const draw7: SetupStep[] = [{ kind: 'shuffle' }, { kind: 'draw', count: 7 }];

describe('起手模擬', () => {
  it('60 張裡 4 張目標牌、抽 7 張：結果符合超幾何分布', () => {
    const sim = simulation(
      draw7,
      [card('火焰', 4), card('其他', 56)],
      [name('火焰'), name('火焰', 2)],
    );
    expect(sim.deckSize).toBe(60);
    expect(sim.handSize).toBe(7);
    const counts = sim.run(RUNS, seededRng(1));
    expect(counts.runs).toBe(RUNS);

    const none = exactly(60, 4, 7, 0);
    const one = exactly(60, 4, 7, 1);
    expect(1 - none).toBeCloseTo(0.3995, 4);
    expectNear(counts.hits[0]!, 1 - none);
    expectNear(counts.hits[1]!, 1 - none - one);
    // 平均張數 = 7 × 4 / 60
    expect(counts.copies[0]! / RUNS).toBeCloseTo((7 * 4) / 60, 1);
  });

  it('先放牌到別的區域再抽：放出去的牌不算在手牌裡，機率不變', () => {
    const sim = simulation(
      [
        { kind: 'shuffle' },
        { kind: 'deal', count: 6, zoneId: 'prizes', face: 'none' },
        { kind: 'draw', count: 7 },
      ],
      [card('火焰', 4), card('其他', 56)],
      [name('火焰')],
    );
    expect(sim.handSize).toBe(7);
    expectNear(sim.run(RUNS, seededRng(2)).hits[0]!, 1 - exactly(60, 4, 7, 0));
  });

  it('標籤條件合計所有帶這個標籤的牌；卡名和標籤比對不分全形半形和大小寫', () => {
    const cards = [card('火焰', 4, ['基本能量']), card('流水', 4, ['基本能量']), card('ABC', 2)];
    const sim = simulation(
      draw7,
      [...cards, card('其他', 50)],
      [tag(' 基本能量 '), name('ａｂｃ')],
    );
    const counts = sim.run(RUNS, seededRng(3));
    expectNear(counts.hits[0]!, 1 - exactly(60, 8, 7, 0));
    expectNear(counts.hits[1]!, 1 - exactly(60, 2, 7, 0));
  });

  it('所有條件同時成立的機率符合理論值', () => {
    const sim = simulation(
      draw7,
      [card('甲', 4), card('乙', 4), card('其他', 52)],
      [name('甲'), name('乙')],
    );
    const counts = sim.run(RUNS, seededRng(4));
    // 排容原理：1 − P(沒有甲) − P(沒有乙) + P(甲乙都沒有)
    const both = 1 - 2 * (choose(56, 7) / choose(60, 7)) + choose(52, 7) / choose(60, 7);
    expectNear(counts.all, both);
    expect(counts.all).toBeLessThanOrEqual(Math.min(...counts.hits));
  });

  it('開局程序沒有洗牌時照牌組順序拿牌，跟牌桌上的開局結果一樣', () => {
    const setup: SetupStep[] = [
      { kind: 'draw', count: 2 },
      { kind: 'deal', count: 1, zoneId: 'discard', face: 'both' },
      { kind: 'draw', count: 2 },
    ];
    const table = runSetup(
      createTable(profile(setup), [alice, bob], seededRng(5)),
      seededRng(6),
      0,
    );
    if (!table.ok) throw new Error(table.error.code);
    const hand = table.state.players[0].zones.hand!;
    const handNames =
      hand.kind === 'hand' ? hand.cards.map((id) => table.state.cards[id]!.name) : [];
    expect(handNames).toEqual(['火焰', '火焰', '流水', '流水']);

    const sim = simulation(
      setup,
      alice.cards.map((c) => card(c.name, c.count)),
      [name('火焰', 2), name('火焰', 3), name('流水', 2), name('綠葉')],
    );
    expect(sim.run(50, seededRng(7))).toEqual({
      runs: 50,
      hits: [50, 0, 50, 0],
      copies: [100, 100, 100, 0],
      all: 0,
    });
  });

  it('沒有條件時只計次數', () => {
    const counts = simulation(draw7, [card('其他', 60)], []).run(10, seededRng(8));
    expect(counts).toEqual({ runs: 10, hits: [], copies: [], all: 0 });
  });

  it('分批的結果可以加起來', () => {
    const sim = simulation(draw7, [card('火焰', 4), card('其他', 56)], [name('火焰')]);
    const a = sim.run(100, seededRng(9));
    const b = sim.run(200, seededRng(10));
    expect(addCounts(a, b)).toEqual({
      runs: 300,
      hits: [a.hits[0]! + b.hits[0]!],
      copies: [a.copies[0]! + b.copies[0]!],
      all: a.all + b.all,
    });
  });

  it('設定檔不合格、牌組沒有牌、牌不夠執行開局程序時說明原因', () => {
    const broken = createSimulation(
      profile([{ kind: 'deal', count: 1, zoneId: 'nowhere', face: 'none' }]),
      [card('火焰', 10)],
      [],
    );
    expect(broken).toEqual({ ok: false, problem: { code: 'invalid-profile' } });

    expect(createSimulation(profile(draw7), [card('火焰', 0)], [])).toEqual({
      ok: false,
      problem: { code: 'empty-deck' },
    });

    const short = createSimulation(
      profile([
        { kind: 'shuffle' },
        { kind: 'deal', count: 3, zoneId: 'prizes', face: 'none' },
        { kind: 'draw', count: 5 },
      ]),
      [card('火焰', 6)],
      [],
    );
    expect(short).toEqual({
      ok: false,
      problem: { code: 'not-enough-cards', step: 3, needed: 8, deckSize: 6 },
    });
  });

  it('60 張的牌組模擬 1 萬次很快就完成', () => {
    const sim = simulation(
      [...draw7, { kind: 'deal', count: 6, zoneId: 'prizes', face: 'none' }],
      Array.from({ length: 15 }, (_, i) => card(`卡片 ${i + 1}`, 4, i % 3 === 0 ? ['甲'] : [])),
      [name('卡片 1'), name('卡片 2', 2), tag('甲')],
    );
    const started = Date.now();
    sim.run(RUNS, seededRng(11));
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
