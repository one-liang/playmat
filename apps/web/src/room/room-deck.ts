import type { RoomDeck } from '@playmat/table-core';
import type { CardRecord, DeckRecord } from '../collection/types';

const KEY = 'playmat:room-deck';

/**
 * 把收藏裡的牌組換成要送進房間的內容：每種卡片帶上標籤，讓伺服器檢查組牌規則。
 * 房間裡用卡圖識別碼代表卡片，伺服器才能核對上傳的卡圖，對手看到牌時也能直接查快取。
 * 收藏裡已經刪掉的卡片略過；一張牌都沒有時回傳 null。
 */
export function roomDeck(
  deck: DeckRecord,
  cardsById: ReadonlyMap<string, CardRecord>,
): RoomDeck | null {
  const cards = deck.cards.flatMap((c) => {
    const card = cardsById.get(c.cardId);
    return card && c.count > 0
      ? [{ cardId: card.imageId, name: card.name, count: c.count, tags: [...card.tags] }]
      : [];
  });
  return cards.length > 0 ? { back: deck.back, cards } : null;
}

/** 上次在某個房間選的牌組；重新整理後選單還能顯示同一副。 */
export function lastRoomDeck(code: string): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as { code?: unknown; deckId?: unknown }) : null;
    return saved?.code === code && typeof saved.deckId === 'string' ? saved.deckId : null;
  } catch {
    return null;
  }
}

export function rememberRoomDeck(code: string, deckId: string) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ code, deckId }));
  } catch {
    // 記不住的話，重新整理後選單顯示「已選的牌組」
  }
}
