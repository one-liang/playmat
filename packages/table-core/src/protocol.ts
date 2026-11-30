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

/**
 * 牌組裡的一種卡片，多帶標籤給伺服器檢查組牌規則。標籤和卡名一樣不會給對手。
 * 房間裡的 cardId 一律是卡圖識別碼（見 isImageId），伺服器才能核對上傳的卡圖。
 */
export interface RoomDeckEntry extends DeckEntry {
  tags: string[];
}

/** 選好的牌組。back 是自訂牌背的卡圖識別碼，null 表示用內建牌背。 */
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
 * - clock：房主設定棋鐘每人的總時間（分鐘），null 表示關閉。只能在選牌組的階段設定，
 *   改了之後雙方都要重新按準備好了。
 * - pause：暫停或繼續棋鐘，雙方都可以按。
 */
export type RoomAction =
  | { type: 'deck'; deck: RoomDeck | null }
  | { type: 'ready'; ready: boolean }
  | { type: 'callCoin'; call: CoinSide }
  | { type: 'chooseFirst'; first: boolean }
  | { type: 'op'; op: Operation }
  | { type: 'rematch' }
  | { type: 'clock'; minutes: number | null }
  | { type: 'pause'; paused: boolean };

/** 棋鐘每人總時間的範圍（分鐘）。 */
export const CLOCK_MINUTES_MIN = 1;
export const CLOCK_MINUTES_MAX = 120;

export type ActionMessage = RoomAction & { id: number };

/** 一次最多要幾張卡圖。 */
export const IMAGES_REQUEST_MAX = 100;

/**
 * 向伺服器要對手的卡圖。伺服器只給這位玩家已經看過正面的牌的卡圖（和對手的牌背），
 * 每張用一則二進位訊息送來；給不了的列在 imagesMissing。
 */
export interface ImagesRequest {
  type: 'images';
  ids: string[];
}

/**
 * 前端送給伺服器的文字訊息。另外，上傳卡圖用二進位訊息，一張一則，格式見 encodeImageFrame。
 */
export type ClientMessage = HelloMessage | ActionMessage | ImagesRequest;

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
  /** 牌組用到的卡圖都已經傳到房間。 */
  uploaded: boolean;
  rematch: boolean;
}

/**
 * 一局的棋鐘。remaining 是雙方剩下的時間（毫秒），算到 running.since 為止；
 * 正在扣時間的一方還要再扣掉 since 之後經過的時間，用 clockLeft 算。
 * 時間到了繼續往下扣成負的，只提示，不判負。
 */
export interface GameClock {
  remaining: [number, number];
  /** 正在扣時間的一方和開始扣的時間戳；暫停、有人斷線或對局結束時是 null。 */
  running: { seat: Seat; since: number } | null;
  /** 按下暫停的一方；沒有暫停時是 null。 */
  pausedBy: Seat | null;
}

/** 某一方在 now 這個時間點還剩多少時間（毫秒），可能是負的。 */
export function clockLeft(clock: GameClock, seat: Seat, now: number): number {
  const running = clock.running;
  const elapsed = running && running.seat === seat ? Math.max(0, now - running.since) : 0;
  return clock.remaining[seat] - elapsed;
}

/** 自己的牌組用到的卡圖：總共幾張、房間還缺哪幾張。 */
export interface UploadView {
  total: number;
  missing: string[];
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
  /** 自己的卡圖上傳狀況，只有自己看得到；還沒選牌組時是 null。 */
  upload: UploadView | null;
  /** 棋鐘每人的總時間（分鐘）；關閉時是 null。 */
  clockMinutes: number | null;
  /** 這一局的棋鐘；棋鐘關閉或還沒開局時是 null。 */
  clock: GameClock | null;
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
 * 上傳卡圖失敗的原因：
 * - bad-image：內容和卡圖識別碼對不上，或不是支援的格式。
 * - too-large：這張卡圖太大，或這位玩家存在房間的卡圖太多。
 * - not-needed：現在的牌組用不到這張卡圖，或已經不在選牌組的階段，例如上傳途中換了牌組。
 * - unavailable：伺服器存不了，多半是今天的免費額度用完了。
 */
export type UploadError = 'bad-image' | 'too-large' | 'not-needed' | 'unavailable';

/**
 * - welcome：hello 通過，告訴前端自己的座位。
 * - room：房間狀態有變。
 * - table：牌桌畫面。log 只包含第 logFrom 筆（從 0 起算）之後的紀錄，
 *   前端把自己手上的紀錄截到 logFrom 再接上；logFrom 是 0 表示整份重來。
 * - result：某個動作的處理結果，error 是 null 表示成功。
 * - notice：不是由某個動作直接造成的事，例如開局程序因為牌不夠而失敗。
 * - uploadFailed：上傳的卡圖沒有存進房間；id 是 null 表示連卡圖識別碼都讀不出來。
 *   存成功時不另外回覆，房間狀態裡的 upload.missing 會少掉那一張。
 * - imagesMissing：要的卡圖裡給不了的那些，例如那張牌已經不給看了。
 *
 * 另外，伺服器用二進位訊息送卡圖，格式和上傳一樣。
 */
export type ServerMessage =
  | { type: 'welcome'; seat: Seat }
  | { type: 'room'; room: RoomView }
  | { type: 'table'; view: PlayerView; logFrom: number }
  | { type: 'result'; id: number; error: ActionError | null }
  | { type: 'notice'; code: 'setup-failed' }
  | { type: 'uploadFailed'; id: string | null; error: UploadError }
  | { type: 'imagesMissing'; ids: string[] };

// ---- 卡圖 ----

/** 卡圖識別碼：壓縮後卡圖檔案內容的 SHA-256，寫成 64 個小寫十六進位字元。 */
export function isImageId(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
}

/** 一張卡圖的大小上限（bytes）。匯入時已經縮成 600 px 寬的 WebP，通常一兩百 KB。 */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/** 卡圖支援的格式。二進位訊息裡用在這個陣列的位置表示。 */
export const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export interface ImageFrame {
  id: string;
  type: ImageType;
  data: ArrayBuffer;
}

const IMAGE_ID_BYTES = 64;
const IMAGE_HEADER_BYTES = IMAGE_ID_BYTES + 1;

/**
 * 把一張卡圖包成 WebSocket 二進位訊息：前 64 bytes 是卡圖識別碼的 ASCII，
 * 下一個 byte 是格式在 IMAGE_TYPES 的位置，後面是檔案內容。上傳和下載用同一種格式。
 * 識別碼或格式不對時回傳 null。
 */
export function encodeImageFrame(
  id: string,
  type: string,
  data: ArrayBuffer,
): Uint8Array<ArrayBuffer> | null {
  const typeIndex = IMAGE_TYPES.indexOf(type as ImageType);
  if (!isImageId(id) || typeIndex < 0) return null;
  const frame = new Uint8Array(IMAGE_HEADER_BYTES + data.byteLength);
  for (let i = 0; i < IMAGE_ID_BYTES; i++) frame[i] = id.charCodeAt(i);
  frame[IMAGE_ID_BYTES] = typeIndex;
  frame.set(new Uint8Array(data), IMAGE_HEADER_BYTES);
  return frame;
}

/** 讀出二進位訊息裡的卡圖識別碼，格式不對時回傳 null。內容太大時也讀得出來，方便回覆是哪一張。 */
export function imageFrameId(buffer: ArrayBuffer): string | null {
  if (buffer.byteLength < IMAGE_HEADER_BYTES) return null;
  const id = String.fromCharCode(...new Uint8Array(buffer, 0, IMAGE_ID_BYTES));
  return isImageId(id) ? id : null;
}

/** 拆開一則卡圖的二進位訊息；格式不對或內容是空的時回傳 null。不檢查內容和識別碼是否相符。 */
export function decodeImageFrame(buffer: ArrayBuffer): ImageFrame | null {
  const id = imageFrameId(buffer);
  const type = IMAGE_TYPES[new Uint8Array(buffer)[IMAGE_ID_BYTES] ?? -1];
  if (!id || !type || buffer.byteLength === IMAGE_HEADER_BYTES) return null;
  return { id, type, data: buffer.slice(IMAGE_HEADER_BYTES) };
}
