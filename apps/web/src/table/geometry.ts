import type { GridRect, Layout, ZoneDef } from '@playmat/table-core';

/** 畫在牌墊格線上的一個區域；rect 已經扣掉只給手牌區用的列。 */
export interface PlacedZone {
  def: ZoneDef;
  rect: GridRect;
}

/** 牌墊上一方的配置：手牌區另外停靠在牌墊外，其他區域畫在格線上。 */
export interface MatLayout {
  cols: number;
  rows: number;
  zones: PlacedZone[];
  hand: ZoneDef | null;
}

/**
 * 把設定檔的版面拆成牌墊格線和停靠的手牌區。
 * 手牌固定停靠在畫面邊緣，所以只有手牌區用到的列不畫在牌墊上，其他區域往上補。
 */
export function matLayout(layout: Layout): MatLayout {
  const hand = layout.zones.find((z) => z.kind === 'hand') ?? null;
  const onMat = layout.zones.filter((z) => z.kind !== 'hand');
  const used = new Set<number>();
  for (const z of onMat) for (let y = z.rect.y; y < z.rect.y + z.rect.h; y++) used.add(y);
  const rowMap = new Map<number, number>();
  let next = 0;
  for (let y = 0; y < layout.grid.rows; y++) {
    if (used.has(y)) rowMap.set(y, next++);
  }
  return {
    cols: layout.grid.cols,
    rows: Math.max(1, next),
    hand,
    zones: onMat.map((def) => ({
      def,
      rect: { ...def.rect, y: rowMap.get(def.rect.y) ?? 0 },
    })),
  };
}

/** 對面那一方的區域：整個版面轉 180 度，雙方隔著牌桌互為鏡像。 */
export function mirrorRect(rect: GridRect, cols: number, rows: number): GridRect {
  return { x: cols - rect.x - rect.w, y: rows - rect.y - rect.h, w: rect.w, h: rect.h };
}

/** 自由區的位置是擁有者視角的比例；對面那一方畫的時候要轉 180 度。 */
export function viewPoint(x: number, y: number, mirrored: boolean): { x: number; y: number } {
  return mirrored ? { x: 1 - x, y: 1 - y } : { x, y };
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * 放開滑鼠時，牌的中心在自由區裡的位置，換成擁有者視角的比例。
 * 牌不會超出區域邊緣：中心最多只能到離邊緣半張牌的地方。
 */
export function dropPoint(
  center: { x: number; y: number },
  zone: { left: number; top: number; width: number; height: number },
  card: { width: number; height: number },
  mirrored: boolean,
): { x: number; y: number } {
  const halfX = Math.min(0.5, card.width / 2 / zone.width);
  const halfY = Math.min(0.5, card.height / 2 / zone.height);
  const x = clamp((center.x - zone.left) / zone.width, halfX, 1 - halfX);
  const y = clamp((center.y - zone.top) / zone.height, halfY, 1 - halfY);
  return viewPoint(x, y, mirrored);
}

/** 拖到手牌區時要插在第幾張：指標在哪張牌的中線左邊，就插在那張牌前面。 */
export function insertIndex(pointerX: number, centers: readonly number[]): number {
  const i = centers.findIndex((c) => pointerX < c);
  return i === -1 ? centers.length : i;
}

/** 牌的長寬比（63 × 88 公釐的標準卡）。 */
export const CARD_RATIO = 88 / 63;

/**
 * 估計一段 12px 小字的寬度：中文和全形標點一個字 12px，英數字約 7px。
 * 只用來決定隱藏資訊那行小字要排一行還是兩行，寧可估寬一點。
 */
export function textWidth(text: string | null): number {
  if (!text) return 0;
  let w = 0;
  for (const ch of text) w += ch.codePointAt(0)! >= 0x2e80 ? 12 : 7;
  return w + 2;
}

/**
 * 牌桌畫面上和牌大小無關的固定尺寸，單位 px，要跟 Table.module.css 對得上。
 * 改了樣式表裡的間距或區域邊框，記得一起改這裡。
 */
const CHROME = {
  /** .table 上方留白 4、子元素之間 4 個 2px 間隔、兩個 28px 名牌。 */
  table: 4 + 4 * 2 + 2 * 28,
  /** .table 左右留白。 */
  tableX: 12 * 2,
  /** 下方手牌上 8 下 0（牌沉到畫面底下）、上方手牌上 4 下 12，各加 1px 上下邊框。 */
  hands: 8 + 0 + 2 + (4 + 12 + 2),
  /** .halves 的內距、中線兩側的間隔和 1px 中線。 */
  halvesY: 8 * 2 + 8 * 2 + 1,
  halvesX: 8 * 2,
  /** 一方牌墊格線的間隔。 */
  gap: 8,
  /** 區域上 2 下 4 的內距、1px 虛線框、左上角名稱那一行。 */
  zoneY: 2 + 4 + 2 + 19,
  zoneX: 8 * 2 + 2,
  /** 隱藏資訊那行小字的行高；放不下一行時折成兩行。 */
  noteLine: 18,
  noteLines: 2,
  /** 牌堆後面兩層邊線露出的厚度。 */
  pileDepth: 3,
  /** 格位裡選取外框要的空間。 */
  outline: 4,
  /** 區域名稱、箭頭和張數那一行至少要的寬度。 */
  headW: 80,
};

/** 寬 innerW 的區域裡，寬 noteW 的小字要排幾行。 */
function noteLines(noteW: number, innerW: number): number {
  if (noteW <= 0) return 0;
  return Math.min(CHROME.noteLines, Math.max(1, Math.ceil(noteW / Math.max(1, innerW))));
}

/** 手牌相對牌堆上那張牌的大小。 */
const HAND_SCALE = 1.9;
const HAND_SMALL_SCALE = 0.85;
/** 下方手牌平常只露出上面這麼多，其餘沉到畫面底下；滑過、選取或用鍵盤移到時整張浮起。 */
const HAND_PEEK = 0.6;
/** 場上的牌最大是下方手牌的這個比例，手牌永遠是畫面上最大的牌。 */
const FIELD_HAND_MAX = 0.8;
const MIN_CARD = 36;
const MAX_CARD = 160;

export interface CardSizes {
  /** 牌堆最上面那張的寬度，也是區域外的預設大小。 */
  pile: number;
  /** 自由區和格位區裡的牌。 */
  field: number;
  /** 下方玩家的手牌。 */
  hand: number;
  /** 下方手牌平常露出來的高度（px）。 */
  handPeek: number;
  /** 上方玩家的手牌。 */
  handSmall: number;
  /** 最小的牌也放不下時，牌墊至少要多大（px）；畫面放不下的部分讓牌桌主區捲動。放得下時是 null。 */
  minMat: { width: number; height: number } | null;
}

/** 每個區域都放得下 card 寬的牌時，雙方牌墊合起來的最小寬高；小字可以折成兩行。 */
function minMatSize(mat: MatLayout, card: number, noteWidth: (def: ZoneDef) => number) {
  let rowH = 0;
  let colW = 0;
  for (const z of mat.zones) {
    const n = z.def.kind === 'slots' ? Math.max(1, z.def.slots ?? 1) : 1;
    const noteW = noteWidth(z.def);
    const needH =
      z.def.kind === 'pile'
        ? CARD_RATIO * card + CHROME.pileDepth
        : z.def.kind === 'slots'
          ? CARD_RATIO * card + CHROME.outline
          : 2 * CARD_RATIO * card;
    const needW = Math.max(
      z.def.kind === 'pile'
        ? card + CHROME.pileDepth
        : z.def.kind === 'slots'
          ? n * (card + CHROME.outline) + (n - 1) * CHROME.gap
          : 3 * card,
      // 兩行不會剛好對半分（在逗號後面換行），多留一點
      Math.ceil(noteW * 0.6),
      CHROME.headW,
    );
    const innerH = needH + CHROME.zoneY + noteLines(noteW, needW) * CHROME.noteLine;
    rowH = Math.max(rowH, (innerH - (z.rect.h - 1) * CHROME.gap) / z.rect.h);
    colW = Math.max(colW, (needW + CHROME.zoneX - (z.rect.w - 1) * CHROME.gap) / z.rect.w);
  }
  const half = mat.rows * rowH + (mat.rows - 1) * CHROME.gap;
  return {
    width: Math.ceil(mat.cols * colW + (mat.cols - 1) * CHROME.gap + CHROME.halvesX),
    height: Math.ceil(2 * half + CHROME.halvesY),
  };
}

/**
 * 依牌桌主區的大小算出各處牌的寬度。
 * 牌堆要放得下一張牌、區域名稱和隱藏資訊的小字（noteWidth 是那行字的估計寬度，沒有就是 0）；
 * 場上的牌照自由區的高度算，放得下兩排牌，但比下方手牌小。
 * 手牌跟著牌堆的牌等比例縮放，所以牌越大，牌墊能用的高度越少，從大往小找第一個放得下的尺寸。
 * 下方手牌只算露出來的那一截。
 */
export function cardSizes(
  mat: MatLayout,
  width: number,
  height: number,
  noteWidth: (def: ZoneDef) => number,
): CardSizes {
  const innerW = width - CHROME.tableX - CHROME.halvesX;
  const colW = (innerW - (mat.cols - 1) * CHROME.gap) / mat.cols;
  const zoneW = (rect: GridRect) => rect.w * colW + (rect.w - 1) * CHROME.gap - CHROME.zoneX;

  const fit = (pile: number) => {
    const handsH = CARD_RATIO * pile * (HAND_SCALE * HAND_PEEK + HAND_SMALL_SCALE);
    const halfH = (height - CHROME.table - CHROME.hands - CHROME.halvesY - handsH) / 2;
    const rowH = (halfH - (mat.rows - 1) * CHROME.gap) / mat.rows;

    let pilesFit = true;
    let field = Infinity;
    for (const z of mat.zones) {
      const w = zoneW(z.rect);
      const h =
        z.rect.h * rowH +
        (z.rect.h - 1) * CHROME.gap -
        CHROME.zoneY -
        noteLines(noteWidth(z.def), w) * CHROME.noteLine;
      if (z.def.kind === 'pile') {
        const room = Math.min(w, h / CARD_RATIO) - CHROME.pileDepth;
        if (room < pile) pilesFit = false;
      } else if (z.def.kind === 'slots') {
        const n = Math.max(1, z.def.slots ?? 1);
        const slotW = (w - (n - 1) * CHROME.gap) / n - CHROME.outline;
        field = Math.min(field, slotW, (h - CHROME.outline) / CARD_RATIO);
      } else if (z.def.kind === 'free') {
        field = Math.min(field, h / 2 / CARD_RATIO, w / 3);
      }
    }
    return { pilesFit, field };
  };

  for (let pile = MAX_CARD; pile > MIN_CARD; pile--) {
    const { pilesFit, field } = fit(pile);
    if (pilesFit && field >= pile) {
      const hand = Math.round(pile * HAND_SCALE);
      return {
        pile,
        field: Math.round(Math.min(field, hand * FIELD_HAND_MAX)),
        hand,
        handPeek: Math.round(CARD_RATIO * hand * HAND_PEEK),
        handSmall: Math.round(pile * HAND_SMALL_SCALE),
        minMat: null,
      };
    }
  }
  const hand = Math.round(MIN_CARD * HAND_SCALE);
  return {
    pile: MIN_CARD,
    field: MIN_CARD,
    hand,
    handPeek: Math.round(CARD_RATIO * hand * HAND_PEEK),
    handSmall: Math.round(MIN_CARD * HAND_SMALL_SCALE),
    minMat: minMatSize(mat, MIN_CARD, noteWidth),
  };
}
