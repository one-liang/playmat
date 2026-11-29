/**
 * 檢查前端送來的資料。前端送什麼都不能信：型別、長度、數字範圍都要檢查，
 * 通過的話重新組出只含已知欄位的物件，多餘的欄位一律丟掉。
 */
import {
  CLOCK_MINUTES_MAX,
  CLOCK_MINUTES_MIN,
  IMAGES_REQUEST_MAX,
  NAME_MAX_LENGTH,
  isImageId,
  type CardRef,
  type ClientMessage,
  type Face,
  type Marker,
  type Operation,
  type RoomDeck,
  type RoomDeckEntry,
  type Rotation,
  type Target,
} from '@playmat/table-core';

/** WebSocket 文字訊息的大小上限（字元數）。牌組是最大的一種，幾百種卡片也在這以內。 */
export const MESSAGE_MAX_LENGTH = 256 * 1024;
/** 建房請求的大小上限（bytes），主要是牌桌設定檔。 */
export const BODY_MAX_BYTES = 64 * 1024;

const ID_MAX = 64;
const TEXT_MAX = 100;
const TAG_MAX = 40;
const COUNT_MAX = 999;

class Invalid extends Error {}

function invalid(): never {
  throw new Invalid();
}

type Obj = Record<string, unknown>;

function obj(v: unknown): Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : invalid();
}

function arr(v: unknown, max: number): unknown[] {
  return Array.isArray(v) && v.length <= max ? v : invalid();
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : invalid();
}

function int(v: unknown, min: number, max: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : invalid();
}

function bool(v: unknown): boolean {
  return typeof v === 'boolean' ? v : invalid();
}

function finite(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : invalid();
}

function oneOf<T extends string | number>(v: unknown, options: readonly T[]): T {
  return options.includes(v as T) ? (v as T) : invalid();
}

/** 卡圖識別碼：卡圖內容的 SHA-256。 */
function imageId(v: unknown): string {
  return isImageId(v) ? v : invalid();
}

/** 包一層：檢查不過就回傳 null。 */
function safely<T>(parse: () => T): T | null {
  try {
    return parse();
  } catch (e) {
    if (e instanceof Invalid) return null;
    throw e;
  }
}

const FACES: readonly Face[] = ['both', 'owner', 'none'];
const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

// ---- 暱稱 ----

/** 暱稱：去掉前後空白，1 到 20 個字元，不能有控制字元。 */
export function parseName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const name = v.normalize('NFC').trim();
  const length = [...name].length;
  if (length < 1 || length > NAME_MAX_LENGTH) return null;
  if (/\p{Cc}/u.test(name)) return null;
  return name;
}

// ---- 牌組 ----

/** 一副牌組最多幾張牌。 */
export const DECK_MAX_CARDS = 1000;

function deckEntry(v: unknown): RoomDeckEntry {
  const o = obj(v);
  return {
    cardId: imageId(o.cardId),
    name: str(o.name, TEXT_MAX),
    count: int(o.count, 1, COUNT_MAX),
    tags: o.tags === undefined ? [] : arr(o.tags, 50).map((t) => str(t, TAG_MAX)),
  };
}

function deck(v: unknown): RoomDeck {
  const o = obj(v);
  const cards = arr(o.cards, 500).map(deckEntry);
  const total = cards.reduce((sum, c) => sum + c.count, 0);
  if (total < 1 || total > DECK_MAX_CARDS) invalid();
  return { back: o.back === null ? null : imageId(o.back), cards };
}

// ---- 牌桌操作 ----

function cardRef(v: unknown): CardRef {
  const o = obj(v);
  if (o.id !== undefined) return { id: str(o.id, ID_MAX) };
  return { zone: str(o.zone, ID_MAX), index: int(o.index, 0, 9999) };
}

function target(v: unknown): Target {
  const o = obj(v);
  const t: Target = { zone: str(o.zone, ID_MAX) };
  if (o.index !== undefined) t.index = o.index === 'bottom' ? 'bottom' : int(o.index, 0, 9999);
  if (o.slot !== undefined) t.slot = int(o.slot, 0, 999);
  if (o.x !== undefined) t.x = finite(o.x);
  if (o.y !== undefined) t.y = finite(o.y);
  return t;
}

function marker(v: unknown): Marker {
  const o = obj(v);
  return { name: str(o.name, TAG_MAX), color: str(o.color, 32) };
}

function withFace<T extends object>(op: T, face: unknown): T & { face?: Face } {
  return face === undefined ? op : { ...op, face: oneOf(face, FACES) };
}

/** 每一種操作的檢查。用 Record 列出全部種類，table-core 加了新操作而這裡沒跟上時，型別檢查會擋下來。 */
const OPERATIONS: { [K in Operation['type']]: (o: Obj) => Extract<Operation, { type: K }> } = {
  draw: (o) => ({ type: 'draw', count: int(o.count, 1, COUNT_MAX) }),
  shuffle: (o) => ({ type: 'shuffle', zone: str(o.zone, ID_MAX) }),
  move: (o) => withFace({ type: 'move', card: cardRef(o.card), to: target(o.to) }, o.face),
  flip: (o) => ({ type: 'flip', card: cardRef(o.card) }),
  rotate: (o) => ({
    type: 'rotate',
    card: cardRef(o.card),
    rotation: oneOf(o.rotation, ROTATIONS),
  }),
  attach: (o) => {
    const op = withFace(
      { type: 'attach' as const, card: cardRef(o.card), host: str(o.host, ID_MAX) },
      o.face,
    );
    return o.over === undefined ? op : { ...op, over: bool(o.over) };
  },
  reveal: (o) => ({ type: 'reveal', cards: arr(o.cards, 500).map((id) => str(id, ID_MAX)) }),
  counter: (o) => ({
    type: 'counter',
    card: cardRef(o.card),
    value: o.value === null ? null : int(o.value, -99999, 99999),
  }),
  addMarker: (o) => ({ type: 'addMarker', card: cardRef(o.card), marker: marker(o.marker) }),
  removeMarker: (o) => ({
    type: 'removeMarker',
    card: cardRef(o.card),
    index: int(o.index, 0, 999),
  }),
  coin: () => ({ type: 'coin' }),
  die: (o) => ({ type: 'die', sides: int(o.sides, 2, 1000) }),
  randomReveal: () => ({ type: 'randomReveal' }),
  look: (o) => {
    const op = { type: 'look' as const, zone: str(o.zone, ID_MAX) };
    return o.count === undefined ? op : { ...op, count: int(o.count, 1, COUNT_MAX) };
  },
  stopLooking: () => ({ type: 'stopLooking' }),
  mulligan: () => ({ type: 'mulligan' }),
  endTurn: () => ({ type: 'endTurn' }),
  deal: (o) =>
    withFace(
      { type: 'deal', count: int(o.count, 1, COUNT_MAX), zone: str(o.zone, ID_MAX) },
      o.face,
    ),
  undo: () => ({ type: 'undo' }),
  concede: () => ({ type: 'concede' }),
  claimWin: () => ({ type: 'claimWin' }),
  answerClaim: (o) => ({ type: 'answerClaim', accept: bool(o.accept) }),
};

function operation(v: unknown): Operation {
  const o = obj(v);
  const type = o.type;
  if (typeof type !== 'string' || !Object.hasOwn(OPERATIONS, type)) invalid();
  return OPERATIONS[type as Operation['type']](o);
}

export function parseOperation(v: unknown): Operation | null {
  return safely(() => operation(v));
}

// ---- WebSocket 訊息 ----

/** 解析的結果。格式不對但看得出 id 時帶著 id，伺服器可以回覆是哪個動作有問題。 */
export type ParsedMessage = { ok: true; message: ClientMessage } | { ok: false; id: number | null };

/** 解析前端送來的一則 WebSocket 文字訊息。 */
export function parseClientMessage(text: string): ParsedMessage {
  if (text.length > MESSAGE_MAX_LENGTH) return { ok: false, id: null };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, id: null };
  }
  const message = parseMessageData(data);
  if (message) return { ok: true, message };
  const id = safely(() => int(obj(data).id, 0, 2 ** 31 - 1));
  return { ok: false, id };
}

function parseMessageData(data: unknown): ClientMessage | null {
  return safely((): ClientMessage => {
    const o = obj(data);
    if (o.type === 'hello') {
      return { type: 'hello', protocol: int(o.protocol, 0, 1e6), token: str(o.token, 128) };
    }
    if (o.type === 'images') {
      return { type: 'images', ids: arr(o.ids, IMAGES_REQUEST_MAX).map(imageId) };
    }
    const id = int(o.id, 0, 2 ** 31 - 1);
    switch (o.type) {
      case 'deck':
        return { type: 'deck', id, deck: o.deck === null ? null : deck(o.deck) };
      case 'ready':
        return { type: 'ready', id, ready: bool(o.ready) };
      case 'callCoin':
        return { type: 'callCoin', id, call: oneOf(o.call, ['heads', 'tails'] as const) };
      case 'chooseFirst':
        return { type: 'chooseFirst', id, first: bool(o.first) };
      case 'op':
        return { type: 'op', id, op: operation(o.op) };
      case 'rematch':
        return { type: 'rematch', id };
      case 'clock':
        return {
          type: 'clock',
          id,
          minutes: o.minutes === null ? null : int(o.minutes, CLOCK_MINUTES_MIN, CLOCK_MINUTES_MAX),
        };
      case 'pause':
        return { type: 'pause', id, paused: bool(o.paused) };
      default:
        return invalid();
    }
  });
}
