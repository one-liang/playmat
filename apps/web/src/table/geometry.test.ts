import { describe, expect, it } from 'vitest';
import { BASIC_PROFILE } from '../profiles/builtin';
import {
  CARD_RATIO,
  cardSizes,
  textWidth,
  dropPoint,
  insertIndex,
  matLayout,
  mirrorRect,
  viewPoint,
} from './geometry';

describe('牌墊版面', () => {
  it('手牌區另外停靠，只給手牌用的列不畫在牌墊上', () => {
    const mat = matLayout(BASIC_PROFILE.layout);
    expect(mat.hand?.id).toBe('hand');
    expect(mat.rows).toBe(4);
    expect(mat.cols).toBe(12);
    expect(mat.zones.map((z) => z.def.id)).toEqual(['field', 'deck', 'discard']);
  });

  it('手牌區在中間時，下面的區域往上補', () => {
    const mat = matLayout({
      grid: { cols: 4, rows: 3 },
      deckZoneId: 'deck',
      zones: [
        { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 0, y: 0, w: 1, h: 1 } },
        { id: 'hand', kind: 'hand', name: '手牌', face: 'owner', rect: { x: 0, y: 1, w: 4, h: 1 } },
        { id: 'field', kind: 'free', name: '場上', face: 'both', rect: { x: 0, y: 2, w: 4, h: 1 } },
      ],
    });
    expect(mat.rows).toBe(2);
    expect(mat.zones.find((z) => z.def.id === 'field')?.rect.y).toBe(1);
  });

  it('對面那一方整個轉 180 度', () => {
    expect(mirrorRect({ x: 10, y: 0, w: 2, h: 2 }, 12, 4)).toEqual({ x: 0, y: 2, w: 2, h: 2 });
    expect(mirrorRect({ x: 0, y: 0, w: 10, h: 4 }, 12, 4)).toEqual({ x: 2, y: 0, w: 10, h: 4 });
    expect(viewPoint(0.2, 0.3, true)).toEqual({ x: 0.8, y: 0.7 });
    expect(viewPoint(0.2, 0.3, false)).toEqual({ x: 0.2, y: 0.3 });
  });
});

describe('放到自由區的位置', () => {
  const zone = { left: 100, top: 100, width: 400, height: 200 };
  const card = { width: 80, height: 100 };

  it('換成區域裡的比例', () => {
    expect(dropPoint({ x: 300, y: 200 }, zone, card, false)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('牌不會超出區域邊緣', () => {
    expect(dropPoint({ x: 90, y: 90 }, zone, card, false)).toEqual({ x: 0.1, y: 0.25 });
  });

  it('對面那一方存的是擁有者視角的比例', () => {
    const p = dropPoint({ x: 200, y: 150 }, zone, card, true);
    expect(p.x).toBeCloseTo(0.75);
    expect(p.y).toBeCloseTo(0.75);
  });
});

describe('插進手牌的位置', () => {
  it('依指標在哪張牌的中線左邊決定', () => {
    expect(insertIndex(10, [50, 150, 250])).toBe(0);
    expect(insertIndex(200, [50, 150, 250])).toBe(2);
    expect(insertIndex(300, [50, 150, 250])).toBe(3);
    expect(insertIndex(300, [])).toBe(0);
  });
});

describe('牌的大小', () => {
  it('估計小字寬度：中文一字 12px，英數字 7px', () => {
    expect(textWidth(null)).toBe(0);
    expect(textWidth('牌庫')).toBe(26);
    expect(textWidth('Ab')).toBe(16);
  });

  it('1280 寬的筆電：牌堆區域放不下一行小字時折成兩行，牌和小字不重疊', () => {
    const mat2 = matLayout(BASIC_PROFILE.layout);
    const note = (def: { face: string }) =>
      def.face === 'none' ? textWidth('背面朝上，沒有人看得到') : 0;
    // 1280 × 800：扣掉 320px 紀錄面板和 48px 工具列
    const { pile, handPeek, handSmall } = cardSizes(mat2, 960, 752, note);
    const colW = (960 - 40 - 88) / 12;
    const innerW = colW * 2 + 8 - 18;
    expect(textWidth('背面朝上，沒有人看得到')).toBeGreaterThan(innerW);
    const halfH = (752 - 68 - 28 - 33 - handPeek - handSmall * CARD_RATIO) / 2;
    const pileZone = (halfH - 3 * 8) / 2 + 8 - 27 - 2 * 18;
    expect(pile * CARD_RATIO + 3).toBeLessThanOrEqual(pileZone + 1);
  });

  const mat = matLayout(BASIC_PROFILE.layout);
  const NOTE = '背面朝上，沒有人看得到';
  const hasNote = (def: { face: string }) =>
    def.face === 'both' ? 0 : textWidth(def.face === 'none' ? NOTE : '只有阿哲看得到內容');

  it('1440 × 900 的桌機：場上的牌比牌堆大，下方手牌最大，上方手牌最小', () => {
    // 牌桌主區：扣掉 48px 工具列和 320px 紀錄面板
    const sizes = cardSizes(mat, 1120, 852, hasNote);
    expect(sizes.pile).toBeGreaterThanOrEqual(55);
    expect(sizes.field).toBeGreaterThan(sizes.pile);
    expect(sizes.field).toBeGreaterThanOrEqual(75);
    expect(sizes.hand).toBeGreaterThan(sizes.field);
    // 下方手牌平常只露出一截，浮起時才整張看得到
    expect(sizes.handPeek).toBeLessThan(sizes.hand * CARD_RATIO);
    expect(sizes.handSmall).toBeLessThan(sizes.pile);
  });

  it('牌堆放得下一張牌、名稱和那行小字，加上手牌也不超出畫面', () => {
    const height = 852;
    const { pile, handPeek, handSmall } = cardSizes(mat, 1120, height, hasNote);
    // 每一方 4 列，牌庫和棄牌區各佔 2 列，上下疊在一起；下方手牌只算露出來的那一截
    const handsH = handPeek + handSmall * CARD_RATIO;
    const halfH = (height - 68 - 28 - 33 - handsH) / 2;
    const pileZone = (halfH - 3 * 8) / 2 + 8 - 27 - 18;
    // 1120 寬時牌堆區域放得下一行小字
    expect(textWidth(NOTE)).toBeLessThanOrEqual(((1120 - 40 - 88) / 12) * 2 + 8 - 18);
    expect(pile * CARD_RATIO + 3).toBeLessThanOrEqual(pileZone + 1);
  });

  it('視窗越大牌越大，但有上下限', () => {
    const small = cardSizes(mat, 900, 600, hasNote);
    const large = cardSizes(mat, 1800, 1100, hasNote);
    expect(large.pile).toBeGreaterThan(small.pile);
    expect(cardSizes(mat, 4000, 3000, hasNote).pile).toBeLessThanOrEqual(160);
    expect(cardSizes(mat, 300, 200, hasNote).pile).toBe(36);
    expect(cardSizes(mat, 1120, 852, hasNote).minMat).toBeNull();
  });

  it('手機橫放這種太矮的畫面，最小的牌也放不下時給出牌墊的最小尺寸，讓畫面捲動', () => {
    const { pile, minMat } = cardSizes(mat, 844, 342, hasNote);
    expect(pile).toBe(36);
    expect(minMat).not.toBeNull();
    // 小字折成兩行，牌墊不必比畫面寬
    expect(minMat!.width).toBeLessThanOrEqual(844 - 24);
    // 牌堆 2 列高：放得下牌、名稱和兩行小字
    const rowH = (minMat!.height - 33 - 2 * 3 * 8) / 2 / 4;
    expect(2 * rowH + 8).toBeGreaterThanOrEqual(36 * CARD_RATIO + 3 + 27 + 2 * 18 - 0.5);
  });

  it('格位區的牌要排得進每一格', () => {
    const slotted = matLayout({
      grid: { cols: 12, rows: 4 },
      deckZoneId: 'deck',
      zones: [
        { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 10, y: 0, w: 2, h: 2 } },
        {
          id: 'bench',
          kind: 'slots',
          name: '備戰區',
          face: 'both',
          slots: 5,
          rect: { x: 0, y: 2, w: 10, h: 2 },
        },
        {
          id: 'hand',
          kind: 'hand',
          name: '手牌',
          face: 'owner',
          rect: { x: 0, y: 3, w: 12, h: 1 },
        },
      ],
    });
    const sizes = cardSizes(slotted, 1120, 852, hasNote);
    const colW = (1120 - 24 - 16 - 11 * 8) / 12;
    const benchW = 10 * colW + 9 * 8 - 18;
    expect(sizes.field * 5 + 4 * 8 + 5 * 4).toBeLessThanOrEqual(benchW + 1);
  });
});
