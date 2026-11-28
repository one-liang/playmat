/**
 * 測試用的設定檔與牌組。只給測試使用，不從 index 匯出。
 */
import type { PlayerInput, TableProfile } from './types';

export const testProfile: TableProfile = {
  id: 'test',
  name: '測試設定檔',
  layout: {
    grid: { cols: 12, rows: 6 },
    deckZoneId: 'deck',
    zones: [
      { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 11, y: 0, w: 1, h: 2 } },
      {
        id: 'discard',
        kind: 'pile',
        name: '棄牌區',
        face: 'both',
        rect: { x: 11, y: 2, w: 1, h: 2 },
      },
      {
        id: 'hand',
        kind: 'hand',
        name: '手牌區',
        face: 'owner',
        rect: { x: 0, y: 5, w: 12, h: 1 },
      },
      { id: 'field', kind: 'free', name: '自由區', face: 'both', rect: { x: 0, y: 0, w: 8, h: 3 } },
      {
        id: 'row',
        kind: 'slots',
        name: '格位區',
        face: 'both',
        slots: 3,
        rect: { x: 0, y: 3, w: 6, h: 2 },
      },
      {
        id: 'secret',
        kind: 'slots',
        name: '暗格',
        face: 'owner',
        slots: 2,
        rect: { x: 6, y: 3, w: 2, h: 2 },
      },
      {
        id: 'prizes',
        kind: 'pile',
        name: '蓋牌堆',
        face: 'none',
        rect: { x: 9, y: 0, w: 1, h: 2 },
      },
    ],
  },
  deckRules: { size: 6, copyLimit: 4 },
  setup: [],
};

export const alice: PlayerInput = {
  name: '小安',
  back: 'back-alice',
  cards: [
    { cardId: 'img-fire', name: '火焰', count: 3 },
    { cardId: 'img-water', name: '流水', count: 2 },
    { cardId: 'img-leaf', name: '綠葉', count: 1 },
  ],
};

export const bob: PlayerInput = {
  name: '阿博',
  back: null,
  cards: [
    { cardId: 'img-rock', name: '岩石', count: 4 },
    { cardId: 'img-wind', name: '疾風', count: 2 },
  ],
};
