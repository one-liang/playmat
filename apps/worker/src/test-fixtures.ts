/**
 * 測試用的牌桌設定檔和牌組，只給測試使用。
 */
import type { RoomDeck, TableProfile } from '@playmat/table-core';

export const profile: TableProfile = {
  id: 'room-test',
  name: '房間測試',
  layout: {
    grid: { cols: 8, rows: 4 },
    deckZoneId: 'deck',
    zones: [
      { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 7, y: 0, w: 1, h: 2 } },
      {
        id: 'discard',
        kind: 'pile',
        name: '棄牌區',
        face: 'both',
        rect: { x: 7, y: 2, w: 1, h: 1 },
      },
      { id: 'field', kind: 'free', name: '自由區', face: 'both', rect: { x: 0, y: 0, w: 7, h: 3 } },
      { id: 'hand', kind: 'hand', name: '手牌區', face: 'owner', rect: { x: 0, y: 3, w: 8, h: 1 } },
    ],
  },
  deckRules: { size: 6, copyLimit: 4 },
  setup: [{ kind: 'shuffle' }, { kind: 'draw', count: 3 }],
};

/** 符合組牌規則的牌組：6 張。 */
export const hostDeck: RoomDeck = {
  back: 'back-host',
  cards: [
    { cardId: 'img-fire', name: '火焰', count: 3, tags: [] },
    { cardId: 'img-water', name: '流水', count: 3, tags: [] },
  ],
};

/** 也是 6 張，但同名超過上限。 */
export const guestDeck: RoomDeck = {
  back: null,
  cards: [{ cardId: 'img-rock', name: '岩石', count: 6, tags: [] }],
};

/** 只有 2 張，不夠開局程序抽 3 張。 */
export const tinyDeck: RoomDeck = {
  back: null,
  cards: [{ cardId: 'img-leaf', name: '綠葉', count: 2, tags: [] }],
};
