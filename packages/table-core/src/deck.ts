import type { DeckRules } from './types';

/** 檢查組牌規則需要的一種卡片：卡名、標籤、張數。 */
export interface DeckCheckEntry {
  name: string;
  tags: readonly string[];
  count: number;
}

export interface NameCount {
  name: string;
  count: number;
}

/** 組牌規則的檢查結果；規則留空的那一項是 null，表示不檢查。 */
export interface DeckCheck {
  total: number;
  /** 每一項都符合，或沒有任何規則。 */
  ok: boolean;
  size: { expected: number; actual: number; ok: boolean } | null;
  copies: {
    limit: number;
    exemptTags: string[];
    /** 超過上限的卡名，多的排前面。 */
    over: NameCount[];
    /** 有豁免標籤、不受上限限制的卡名。 */
    exempt: NameCount[];
    ok: boolean;
  } | null;
}

/** 比對卡名與標籤用：去掉前後空白、全形英數轉半形、不分大小寫。 */
export function matchKey(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase();
}

function tally(map: Map<string, NameCount>, name: string, count: number) {
  const k = matchKey(name);
  const entry = map.get(k);
  if (entry) entry.count += count;
  else map.set(k, { name: name.trim(), count });
}

const byCount = (a: NameCount, b: NameCount) => b.count - a.count;

/**
 * 依組牌規則檢查牌組。同名上限以卡名計算，卡圖不同但卡名相同的卡片算同名；
 * 有豁免標籤的卡片不受同名上限限制。不符合只提醒，不阻止使用。
 */
export function checkDeck(entries: readonly DeckCheckEntry[], rules: DeckRules): DeckCheck {
  const counted = entries.filter((e) => e.count > 0);
  const total = counted.reduce((sum, e) => sum + e.count, 0);

  const size =
    rules.size === undefined
      ? null
      : { expected: rules.size, actual: total, ok: total === rules.size };

  let copies: DeckCheck['copies'] = null;
  if (rules.copyLimit !== undefined) {
    const exemptTags = rules.exemptTags ?? [];
    const exemptKeys = new Set(exemptTags.map(matchKey));
    const limited = new Map<string, NameCount>();
    const exempt = new Map<string, NameCount>();
    for (const e of counted) {
      const isExempt = e.tags.some((t) => exemptKeys.has(matchKey(t)));
      tally(isExempt ? exempt : limited, e.name, e.count);
    }
    const over = [...limited.values()].filter((c) => c.count > rules.copyLimit!).sort(byCount);
    copies = {
      limit: rules.copyLimit,
      exemptTags,
      over,
      exempt: [...exempt.values()].sort(byCount),
      ok: over.length === 0,
    };
  }

  return { total, ok: (size?.ok ?? true) && (copies?.ok ?? true), size, copies };
}
