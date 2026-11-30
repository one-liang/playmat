/**
 * 牌桌的資料型別。名詞對照 GLOSSARY.md。
 * 所有狀態都是純資料（陣列、物件、字串、數字），可以直接序列化成 JSON。
 */

/** 座位：0 是房主（或單人牌桌的下方），1 是對手。 */
export type Seat = 0 | 1;

/** 牌面狀態：誰看得到這張牌的正面。 */
export type Face = 'both' | 'owner' | 'none';

/** 區域類型：牌堆、格位區、自由區、手牌區。 */
export type ZoneKind = 'pile' | 'slots' | 'free' | 'hand';

/** 區域在版面格線上的位置與大小，以格為單位。 */
export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 版面中的一個區域。 */
export interface ZoneDef {
  /** 版面內唯一的識別碼。 */
  id: string;
  kind: ZoneKind;
  /** 顯示名稱，由玩家自訂。 */
  name: string;
  /** 牌放進這個區域時的牌面狀態；手牌區固定是 owner。 */
  face: Face;
  /** 格數，只有格位區有。 */
  slots?: number;
  rect: GridRect;
}

/** 版面：一方所有區域的配置，雙方互為鏡像。 */
export interface Layout {
  grid: { cols: number; rows: number };
  zones: ZoneDef[];
  /** 被指定為牌庫的牌堆。 */
  deckZoneId: string;
}

/** 組牌規則：每一項留空就表示不檢查。 */
export interface DeckRules {
  size?: number;
  copyLimit?: number;
  exemptTags?: string[];
}

/** 開局程序的一個步驟。 */
export type SetupStep =
  | { kind: 'shuffle' }
  | { kind: 'draw'; count: number }
  | { kind: 'deal'; count: number; zoneId: string; face: Face };

/** 牌桌設定檔：版面、組牌規則、開局程序。 */
export interface TableProfile {
  id: string;
  name: string;
  layout: Layout;
  deckRules: DeckRules;
  setup: SetupStep[];
}

/** 牌組裡的一種卡片與張數。 */
export interface DeckEntry {
  /** 卡圖識別碼。 */
  cardId: string;
  /** 卡名。 */
  name: string;
  count: number;
}

/** 進入牌桌時每位玩家帶來的資料。 */
export interface PlayerInput {
  /** 暱稱。 */
  name: string;
  /** 牌背的卡圖識別碼；null 表示用內建牌背。 */
  back: string | null;
  cards: DeckEntry[];
}

/** 牌的實例識別碼，由亂數產生，不帶任何卡片資訊。 */
export type InstanceId = string;

/** 標記：名稱與顏色由玩家自訂。 */
export interface Marker {
  name: string;
  color: string;
}

export type Rotation = 0 | 90 | 180 | 270;

/** 牌桌上的一張牌。 */
export interface Card {
  id: InstanceId;
  owner: Seat;
  cardId: string;
  name: string;
  face: Face;
  rotation: Rotation;
  /** 計數器；null 表示沒有放計數器。 */
  counter: number | null;
  markers: Marker[];
  /** 疊在這張牌底下的附屬牌，由上到下。 */
  attached: InstanceId[];
}

/** 區域裡的內容。牌堆和手牌區的第 0 張分別是最上面和最左邊。 */
export type ZoneState =
  | { kind: 'pile'; cards: InstanceId[] }
  | { kind: 'hand'; cards: InstanceId[] }
  | { kind: 'slots'; slots: (InstanceId | null)[] }
  | { kind: 'free'; cards: FreePlacement[] };

/** 自由區中一張牌的位置，以區域寬高的比例表示（0 到 1）。 */
export interface FreePlacement {
  id: InstanceId;
  x: number;
  y: number;
}

export interface PlayerState {
  name: string;
  back: string | null;
  zones: Record<string, ZoneState>;
}

export interface TurnState {
  number: number;
  active: Seat;
}

/** 完整的牌桌狀態，只存在伺服器（或單人牌桌的本機）。 */
export interface TableState {
  profile: TableProfile;
  players: [PlayerState, PlayerState];
  cards: Record<InstanceId, Card>;
  turn: TurnState;
  log: LogEntry[];
  /** 每位玩家正在查看的牌堆和看到的牌，沒有在查看時是 null。 */
  looking: [LookState | null, LookState | null];
  /** 最新一筆紀錄如果可以撤回，這裡存著那筆操作之前的狀態。 */
  undo: UndoSnapshot | null;
  /** 等待對手回覆的宣告獲勝。 */
  claim: { by: Seat } | null;
  /** 對局結果；還沒分出結果時是 null。 */
  result: GameResult | null;
}

/** 撤回用的快照：某筆操作之前，紀錄以外的整個牌桌。 */
export interface UndoSnapshot {
  seq: number;
  players: [PlayerState, PlayerState];
  cards: Record<InstanceId, Card>;
  turn: TurnState;
  looking: [LookState | null, LookState | null];
  claim: { by: Seat } | null;
}

/** 對局結果：認輸、宣告獲勝經對手同意、斷線超時棄權。 */
export interface GameResult {
  winner: Seat;
  reason: 'concede' | 'claim' | 'forfeit';
}

/** 正在查看的牌堆：這些牌在查看期間對擁有者投影成看得到。 */
export interface LookState {
  zone: string;
  ids: InstanceId[];
}

/** 指定一張牌：用實例識別碼，或用區域裡的位置（牌堆的 0 是最上面，格位區是第幾格）。 */
export type CardRef = { id: InstanceId } | { zone: string; index: number };

/**
 * 移動的目的地，一律是操作者自己的區域。
 * 牌堆：index 是放進去之後從上面數第幾張，預設最上面，'bottom' 是最下面。
 * 手牌區：index 是放進去之後的位置，預設最右邊。
 * 格位區：slot 必填，而且那一格要是空的。
 * 自由區：x、y 必填，以區域寬高的比例表示。
 */
export interface Target {
  zone: string;
  index?: number | 'bottom';
  slot?: number;
  x?: number;
  y?: number;
}

/** 玩家送出的操作請求。 */
export type Operation =
  | { type: 'draw'; count: number }
  | { type: 'shuffle'; zone: string }
  | { type: 'move'; card: CardRef; to: Target; face?: Face }
  | { type: 'flip'; card: CardRef }
  | { type: 'rotate'; card: CardRef; rotation: Rotation }
  /**
   * 疊成附屬牌：預設把 card 疊到 host 底下；over 為 true 時把 card 放到 host 上面，
   * card 取代 host 的位置，host 那一疊變成 card 的附屬牌，計數器和標記跟著那一疊。
   */
  | { type: 'attach'; card: CardRef; host: InstanceId; face?: Face; over?: boolean }
  | { type: 'reveal'; cards: InstanceId[] }
  /** 設定計數器的數字；null 表示拿掉計數器。 */
  | { type: 'counter'; card: CardRef; value: number | null }
  | { type: 'addMarker'; card: CardRef; marker: Marker }
  | { type: 'removeMarker'; card: CardRef; index: number }
  | { type: 'coin' }
  | { type: 'die'; sides: number }
  /** 從自己的手牌隨機選一張並公開。 */
  | { type: 'randomReveal' }
  /** 查看自己牌堆最上面 count 張；沒有 count 就是搜尋整個牌堆。 */
  | { type: 'look'; zone: string; count?: number }
  | { type: 'stopLooking' }
  /** 重抽：手牌全部洗回牌庫，再抽回同樣張數。 */
  | { type: 'mulligan' }
  | { type: 'endTurn' }
  /** 從牌庫最上面拿 count 張，以指定的牌面狀態放到指定區域（開局程序也用這個）。 */
  | { type: 'deal'; count: number; zone: string; face?: Face }
  /** 撤回自己的上一個操作。 */
  | { type: 'undo' }
  | { type: 'concede' }
  | { type: 'claimWin' }
  | { type: 'answerClaim'; accept: boolean };

/** 操作被拒絕的原因。介面依 code 顯示對應的說明文字。 */
export type OpErrorCode =
  | 'invalid'
  | 'no-such-zone'
  | 'no-such-card'
  | 'not-yours'
  | 'not-enough-cards'
  | 'slot-occupied'
  | 'not-a-pile'
  | 'hand-face-fixed'
  | 'host-not-on-field'
  | 'cannot-reveal'
  | 'not-on-field'
  | 'empty-hand'
  | 'not-your-turn'
  | 'not-looking'
  | 'no-room'
  | 'cannot-undo'
  | 'game-over'
  | 'no-claim'
  | 'claim-pending';

export interface OpError {
  code: OpErrorCode;
}

/** 紀錄裡提到的一張牌，記下當時有哪些玩家看得到它。 */
export interface LogCard {
  id: InstanceId;
  owner: Seat;
  cardId: string;
  name: string;
  /** 操作前或操作後看得到這張牌正面的玩家。 */
  seenBy: Seat[];
}

/** 投影後紀錄裡的一張牌：看不到的玩家只知道是誰的牌。 */
export type LogCardView =
  | { hidden: false; id: InstanceId; owner: Seat; cardId: string; name: string }
  | { hidden: true; owner: Seat };

/** 紀錄裡的位置。 */
export interface LogPlace<C> {
  seat: Seat;
  zone: string;
  /** 牌堆或手牌區的位置。 */
  index?: number | 'bottom';
  /** 格位區的第幾格。 */
  slot?: number;
  /** 原本疊在哪張牌底下。 */
  under?: C;
}

/** 一筆紀錄的內容。C 是牌的表示方式：完整紀錄用 LogCard，投影後用 LogCardView。 */
export type LogEvent<C> =
  | { type: 'draw'; cards: C[] }
  | { type: 'shuffle'; zone: string; count: number }
  | { type: 'move'; card: C; attached: C[]; from: LogPlace<C>; to: LogPlace<C>; face: Face }
  | { type: 'flip'; card: C; place: LogPlace<C>; face: Face }
  | { type: 'rotate'; card: C; place: LogPlace<C>; rotation: Rotation }
  | { type: 'attach'; card: C; from: LogPlace<C>; host: C; over: boolean }
  | { type: 'reveal'; cards: C[] }
  | { type: 'counter'; card: C; place: LogPlace<C>; from: number | null; to: number | null }
  | { type: 'marker'; card: C; place: LogPlace<C>; marker: Marker; added: boolean }
  | { type: 'coin'; result: 'heads' | 'tails' }
  | { type: 'die'; sides: number; result: number }
  | { type: 'randomReveal'; card: C }
  /** 查看牌堆：all 為 true 是搜尋整個牌堆，cards 只列出查看最上面幾張時看到的牌。 */
  | { type: 'look'; zone: string; count: number; all: boolean; cards: C[] }
  | { type: 'stopLooking'; zone: string }
  | { type: 'mulligan'; count: number; cards: C[] }
  | { type: 'endTurn'; turn: number; next: Seat }
  | { type: 'deal'; zone: string; face: Face; cards: C[] }
  /** 撤回了第 seq 筆紀錄。 */
  | { type: 'undo'; seq: number }
  | { type: 'concede'; result: GameResult }
  | { type: 'claimWin' }
  | { type: 'answerClaim'; accept: boolean; result: GameResult | null }
  | { type: 'forfeit'; result: GameResult };

export interface LogEntry {
  seq: number;
  actor: Seat;
  event: LogEvent<LogCard>;
  /** 這筆操作之後能不能撤回：讓操作者看到隱藏資訊、或用到亂數的操作不能撤回。 */
  undoable: boolean;
}

export interface LogEntryView {
  seq: number;
  actor: Seat;
  event: LogEvent<LogCardView>;
}

export type ApplyResult =
  { ok: true; state: TableState; entry: LogEntry } | { ok: false; error: OpError };

/** 某位玩家看得到正面的牌。 */
export interface VisibleCardView {
  hidden: false;
  id: InstanceId;
  owner: Seat;
  cardId: string;
  name: string;
  face: Face;
  rotation: Rotation;
  counter: number | null;
  markers: Marker[];
  attached: CardView[];
}

/** 某位玩家看不到正面的牌：只剩牌背和位置，不帶卡名或卡圖識別碼。 */
export interface HiddenCardView {
  hidden: true;
  id: InstanceId;
  owner: Seat;
  face: Face;
  rotation: Rotation;
  counter: number | null;
  markers: Marker[];
  attached: CardView[];
}

export type CardView = VisibleCardView | HiddenCardView;

/** 牌堆裡看不到正面的牌連實例識別碼都不給，避免洗牌後還能追蹤。 */
export interface HiddenPileCardView {
  hidden: true;
  owner: Seat;
}

export type ZoneView =
  | { kind: 'pile'; cards: (VisibleCardView | HiddenPileCardView)[] }
  | { kind: 'hand'; cards: CardView[] }
  | { kind: 'slots'; slots: (CardView | null)[] }
  | { kind: 'free'; cards: { card: CardView; x: number; y: number }[] };

export interface PlayerSideView {
  name: string;
  back: string | null;
  zones: Record<string, ZoneView>;
  /** 這位玩家正在查看哪個牌堆、看了幾張；雙方都看得到。 */
  looking: { zone: string; count: number } | null;
}

/** 依玩家投影後的牌桌：只有這位玩家看得到的內容。 */
export interface PlayerView {
  viewer: Seat;
  profile: TableProfile;
  players: [PlayerSideView, PlayerSideView];
  turn: TurnState;
  log: LogEntryView[];
  /** 這位玩家現在能不能撤回最新一筆紀錄。 */
  canUndo: boolean;
  claim: { by: Seat } | null;
  result: GameResult | null;
}
