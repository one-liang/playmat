/**
 * 測試用的牌桌設定檔、牌組和卡圖，只給測試使用。
 */
import type { RoomDeck, TableProfile } from '@playmat/table-core';

export interface FixtureImage {
  label: string;
  id: string;
  type: 'image/webp';
  data: ArrayBuffer;
}

/**
 * 假的卡圖：內容不是真的圖檔，但識別碼和正式的一樣是內容的 SHA-256。
 * 這裡的執行環境沒辦法同步算雜湊，所以直接寫好，room-state.test.ts 會核對。
 */
function image(label: string, id: string): FixtureImage {
  const bytes = new TextEncoder().encode(`測試卡圖：${label}`.repeat(20));
  return { label, id, type: 'image/webp', data: bytes.buffer as ArrayBuffer };
}

export const images = {
  fire: image('火焰', 'b45eebcbd6a8810acce1918aee6b0826900caa3cb34430b6d532e254401d3afc'),
  water: image('流水', 'e48233c2f25601025b482737a2aafafa44157b340d1b1952156a26fa2d87df0f'),
  hostBack: image('房主的牌背', '430d5a45b0ea0a4a8e1cce95a60ad02ad1d5bcb0ab88e225eda6bda55712cf94'),
  rock: image('岩石', 'd0aec4e78e7e8408016cf827028d96d5ccf251641f4a1e87747b61f607757a4c'),
  leaf: image('綠葉', 'f03ead39f405367d7889305011194bb1ab16d089460bee315ee32675091f0ab6'),
};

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
  back: images.hostBack.id,
  cards: [
    { cardId: images.fire.id, name: '火焰', count: 3, tags: [] },
    { cardId: images.water.id, name: '流水', count: 3, tags: [] },
  ],
};

/** 房主牌組用到的卡圖，包含牌背。 */
export const hostImages = [images.fire, images.water, images.hostBack];

/** 也是 6 張，但同名超過上限。 */
export const guestDeck: RoomDeck = {
  back: null,
  cards: [{ cardId: images.rock.id, name: '岩石', count: 6, tags: [] }],
};

export const guestImages = [images.rock];

/** 只有 2 張，不夠開局程序抽 3 張。 */
export const tinyDeck: RoomDeck = {
  back: null,
  cards: [{ cardId: images.leaf.id, name: '綠葉', count: 2, tags: [] }],
};
