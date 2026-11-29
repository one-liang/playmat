/**
 * 房間的連線協定：前端和伺服器之間往來的資料格式。
 * 伺服器收到的內容一律當成不可信任的輸入，由伺服器自己檢查格式。
 */
import type { DeckEntry, OpErrorCode, Operation, PlayerView, Seat, TableProfile } from './types';

/** 房間代碼用的字元：排除 0、O、1、I、L 這類容易看錯的字。 */
export const ROOM_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

/** 把玩家輸入的房間代碼整理成標準格式（去掉空白和連字號、轉大寫）；格式不對時回傳 null。 */
export function normalizeRoomCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const c of code) if (!ROOM_CODE_CHARS.includes(c)) return null;
  return code;
}

/** 暱稱的長度上限（以字元計）。 */
export const NAME_MAX_LENGTH = 20;

/** 心跳：前端定時送出 ping，伺服器不用醒來就會回 pong。 */
export const HEARTBEAT_PING = 'ping';
export const HEARTBEAT_PONG = 'pong';

/** 伺服器主動關閉 WebSocket 時用的代碼。 */
export const CLOSE_CODES = {
  /** 房間已經關閉。 */
  roomClosed: 4000,
  /** 房間憑證不對。 */
  badToken: 4001,
  /** 前後端協定版本不一致，要重新載入頁面。 */
  protocolMismatch: 4002,
  /** 同一位玩家在別的分頁連上了。 */
  replaced: 4003,
} as const;

// ---- HTTP ----

/** POST /api/rooms 的內容：房主的暱稱和這個房間用的牌桌設定檔。 */
export interface CreateRoomRequest {
  name: string;
  profile: TableProfile;
}

/** POST /api/rooms/:code/join 的內容。 */
export interface JoinRoomRequest {
  name: string;
}

/** 建房或加入成功：房間憑證要存在瀏覽器，重新連線時用它辨識身分。 */
export interface RoomTicket {
  ok: true;
  code: string;
  seat: Seat;
  token: string;
}

/** GET /api/rooms/:code：加入前先看房間的基本資料。 */
export interface RoomInfo {
  ok: true;
  code: string;
  profileName: string;
  host: string;
  full: boolean;
}

export type HttpErrorCode =
  | 'not-found'
  | 'bad-request'
  | 'too-large'
  | 'room-full'
  | 'bad-name'
  | 'bad-profile'
  | 'upgrade-required'
  /** 伺服器暫時無法處理，最常見的原因是今天的免費額度用完了。 */
  | 'unavailable';

export interface HttpError {
  ok: false;
  error: HttpErrorCode;
}

// ---- WebSocket：前端送給伺服器 ----

/** 牌組裡的一種卡片，多帶標籤給伺服器檢查組牌規則。標籤和卡名一樣不會給對手。 */
export interface RoomDeckEntry extends DeckEntry {
  tags: string[];
}

/** 選好的牌組。 */
export interface RoomDeck {
  back: string | null;
  cards: RoomDeckEntry[];
}

export type CoinSide = 'heads' | 'tails';

/** 連上之後第一則訊息必須是 hello，用房間憑證表明身分。 */
export interface HelloMessage {
  type: 'hello';
  protocol: number;
  token: string;
}

/**
 * 房間裡的動作。id 由前端自訂，伺服器處理完會回一則同樣 id 的 result。
 * - deck：選牌組，null 表示取消；換牌組會取消「準備好了」。
 * - ready：準備好了，或取消。
 * - callCoin：猜硬幣，由加入的一方猜。
 * - chooseFirst：猜硬幣的勝方決定自己先攻（true）或後攻（false）。
 * - op：牌桌上的操作。
 * - rematch：對局結束後要再來一局，雙方都按了才開始。
 */
export type RoomAction =
  | { type: 'deck'; deck: RoomDeck | null }
  | { type: 'ready'; ready: boolean }
  | { type: 'callCoin'; call: CoinSide }
  | { type: 'chooseFirst'; first: boolean }
  | { type: 'op'; op: Operation }
  | { type: 'rematch' };

export type ActionMessage = RoomAction & { id: number };

export type ClientMessage = HelloMessage | ActionMessage;

// ---- WebSocket：伺服器送給前端 ----

/**
 * 房間的階段：
 * - lobby：選牌組、按準備好了。
 * - toss：加入的一方猜硬幣。
 * - choose：猜硬幣的勝方選先攻或後攻。
 * - playing：對局中。
 * - ended：分出結果，等雙方按再來一局。
 */
export type RoomPhase = 'lobby' | 'toss' | 'choose' | 'playing' | 'ended';

/** 擲硬幣的結果與先後攻。 */
export interface TossView {
  caller: Seat;
  call: CoinSide;
  result: CoinSide;
  winner: Seat;
  /** 先攻的一方；勝方還沒選時是 null。 */
  first: Seat | null;
}

/** 一位玩家在房間裡的狀態，雙方都看得到。牌組只給總張數和是否符合組牌規則。 */
export interface SeatView {
  name: string;
  connected: boolean;
  /** 斷線超時會被判棄權的時間（毫秒時間戳）；不會被判棄權時是 null。 */
  forfeitAt: number | null;
  deck: { total: number; ok: boolean } | null;
  ready: boolean;
  rematch: boolean;
}

export interface RoomView {
  code: string;
  profile: TableProfile;
  phase: RoomPhase;
  you: Seat;
  /** 第二位玩家還沒加入時是 null。 */
  players: [SeatView, SeatView | null];
  score: [number, number];
  /** 這個房間的第幾局，從 1 開始。 */
  game: number;
  toss: TossView | null;
  /** 伺服器送出這則訊息的時間，用來校正倒數。 */
  now: number;
}

/** 房間動作被拒絕的原因。牌桌操作被拒絕時用 table-core 的 OpErrorCode。 */
export type RoomErrorCode =
  | 'bad-message'
  | 'wrong-phase'
  | 'not-allowed'
  | 'no-deck'
  | 'setup-failed'
  /** 伺服器存不了這次的變更（例如今天的免費額度用完了），這個動作沒有生效。 */
  | 'unavailable';

export type ActionError = RoomErrorCode | OpErrorCode;

/**
 * - welcome：hello 通過，告訴前端自己的座位。
 * - room：房間狀態有變。
 * - table：牌桌畫面。log 只包含第 logFrom 筆（從 0 起算）之後的紀錄，
 *   前端把自己手上的紀錄截到 logFrom 再接上；logFrom 是 0 表示整份重來。
 * - result：某個動作的處理結果，error 是 null 表示成功。
 * - notice：不是由某個動作直接造成的事，例如開局程序因為牌不夠而失敗。
 */
export type ServerMessage =
  | { type: 'welcome'; seat: Seat }
  | { type: 'room'; room: RoomView }
  | { type: 'table'; view: PlayerView; logFrom: number }
  | { type: 'result'; id: number; error: ActionError | null }
  | { type: 'notice'; code: 'setup-failed' };
