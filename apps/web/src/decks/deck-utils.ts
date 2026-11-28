import { checkDeck, type DeckCheck, type DeckRules } from '@playmat/table-core';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import type { CardRecord, DeckCard, DeckRecord } from '../collection/types';

/** 牌組的總張數。 */
export function deckTotal(deck: Pick<DeckRecord, 'cards'>): number {
  return deck.cards.reduce((sum, c) => sum + c.count, 0);
}

/** 依收藏裡的卡名與標籤檢查組牌規則；收藏裡找不到的卡片不計。 */
export function checkDeckRecord(
  deck: Pick<DeckRecord, 'cards'>,
  cardsById: ReadonlyMap<string, CardRecord>,
  rules: DeckRules,
): DeckCheck {
  const entries = deck.cards.flatMap((c) => {
    const card = cardsById.get(c.cardId);
    return card ? [{ name: card.name, tags: card.tags, count: c.count }] : [];
  });
  return checkDeck(entries, rules);
}

/** 不符合的規則有幾項。 */
export function failedRules(check: DeckCheck): number {
  return (check.size && !check.size.ok ? 1 : 0) + (check.copies && !check.copies.ok ? 1 : 0);
}

/** 改某張卡片的張數；0 張就拿掉，新的卡片排在最後。 */
export function withCount(cards: readonly DeckCard[], cardId: string, count: number): DeckCard[] {
  const exists = cards.some((c) => c.cardId === cardId);
  if (count <= 0) return cards.filter((c) => c.cardId !== cardId);
  if (!exists) return [...cards, { cardId, count }];
  return cards.map((c) => (c.cardId === cardId ? { ...c, count } : c));
}

/** 新牌組的名稱：新牌組、新牌組 2、新牌組 3……不跟現有的重複。 */
export function newDeckName(decks: readonly Pick<DeckRecord, 'name'>[]): string {
  const taken = new Set(decks.map((d) => d.name));
  const base = zhTW.decks.defaultName;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const name = fill(zhTW.decks.defaultNameN, { n });
    if (!taken.has(name)) return name;
  }
}
