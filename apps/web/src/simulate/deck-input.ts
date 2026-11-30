import { matchKey, type SimCard, type SimCounts } from '@playmat/table-core';
import type { CardRecord, DeckRecord } from '../collection/types';

/** 牌組換成模擬要的卡片清單，照牌組裡的順序；收藏裡已經刪掉的卡片略過。 */
export function simCards(
  deck: Pick<DeckRecord, 'cards'>,
  cardsById: ReadonlyMap<string, CardRecord>,
): SimCard[] {
  return deck.cards.flatMap((entry) => {
    const card = cardsById.get(entry.cardId);
    return card && entry.count > 0
      ? [{ name: card.name, tags: card.tags, count: entry.count }]
      : [];
  });
}

/** 牌組裡出現的卡名和標籤，照第一次出現的順序；同名（不分全形半形和大小寫）只列一次。 */
export function deckOptions(cards: readonly SimCard[]): { names: string[]; tags: string[] } {
  const names = new Map<string, string>();
  const tags = new Map<string, string>();
  for (const card of cards) {
    if (!names.has(matchKey(card.name))) names.set(matchKey(card.name), card.name.trim());
    for (const tag of card.tags) if (!tags.has(matchKey(tag))) tags.set(matchKey(tag), tag.trim());
  }
  return { names: [...names.values()], tags: [...tags.values()] };
}

const percentFormat = new Intl.NumberFormat('zh-TW', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const countFormat = new Intl.NumberFormat('zh-TW');
const averageFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });

export const formatPercent = (p: number) => percentFormat.format(p);
export const formatCount = (n: number) => countFormat.format(n);

/** 一個條件的結果：機率、平均張數、95% 信賴區間的半寬（機率是 0 或 1 時沒有誤差）。 */
export interface ConditionResult {
  probability: number;
  average: string;
  margin: string | null;
}

export function conditionResult(
  hits: number,
  copies: number | null,
  runs: number,
): ConditionResult {
  const p = runs > 0 ? hits / runs : 0;
  const half = runs > 0 ? 1.96 * Math.sqrt((p * (1 - p)) / runs) : 0;
  return {
    probability: p,
    average: copies === null ? '' : averageFormat.format(runs > 0 ? copies / runs : 0),
    margin: half > 0 ? formatPercent(half) : null,
  };
}

/** 每個條件的結果，加上所有條件同時成立的結果。 */
export function results(counts: SimCounts): { each: ConditionResult[]; all: ConditionResult } {
  return {
    each: counts.hits.map((hits, i) => conditionResult(hits, counts.copies[i] ?? 0, counts.runs)),
    all: conditionResult(counts.all, null, counts.runs),
  };
}
