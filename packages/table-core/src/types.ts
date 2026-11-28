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
}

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
}

/** 依玩家投影後的牌桌：只有這位玩家看得到的內容。 */
export interface PlayerView {
  viewer: Seat;
  profile: TableProfile;
  players: [PlayerSideView, PlayerSideView];
  turn: TurnState;
}
