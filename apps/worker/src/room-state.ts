/**
 * 房間的狀態與規則：誰在房間裡、走到哪個階段、牌桌、比分、斷線期限。
 * 純函式，不碰 Cloudflare 的執行環境；時間和亂數都由外部傳入，方便測試。
 * Durable Object（room.ts）負責把它存進 SQLite、透過 WebSocket 收發。
 */
import {
  addWin,
  apply,
  canUndo,
  checkDeck,
  createTable,
  forfeit,
  projectFor,
  runSetup,
  type ActionError,
  type PlayerInput,
  type PlayerView,
  type RoomAction,
  type RoomDeck,
  type RoomPhase,
  type RoomView,
  type Rng,
  type Seat,
  type SeatView,
  type TableProfile,
  type TableState,
  type TossView,
  type UploadError,
  type UploadView,
} from '@playmat/table-core';

/** 斷線多久判棄權、雙方都離開多久關房。 */
export interface RoomTiming {
  forfeitMs: number;
  closeMs: number;
}

export const DEFAULT_TIMING: RoomTiming = {
  forfeitMs: 3 * 60 * 1000,
  closeMs: 10 * 60 * 1000,
};

export interface SeatState {
  name: string;
  /** 房間憑證的 SHA-256，伺服器不存憑證本身。 */
  tokenHash: string;
  deck: RoomDeck | null;
  ready: boolean;
  rematch: boolean;
  /** 最後一條連線斷掉的時間；連線中是 null。剛建房或剛加入、還沒連上時也算斷線。 */
  leftAt: number | null;
  /** 這位玩家已經存在房間的卡圖識別碼。卡圖本身另外存，關房時一起刪除。 */
  images: string[];
}

export interface RoomState {
  v: 1;
  code: string;
  createdAt: number;
  profile: TableProfile;
  phase: RoomPhase;
  seats: [SeatState, SeatState | null];
  score: [number, number];
  game: number;
  toss: TossView | null;
  /** 這一局開始的時間；斷線棄權的倒數最早從這時開始算。 */
  startedAt: number | null;
  table: TableState | null;
}

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

function newSeat(name: string, tokenHash: string, now: number): SeatState {
  return { name, tokenHash, deck: null, ready: false, rematch: false, leftAt: now, images: [] };
}

/** 從 SQLite 讀回來的房間。舊版存的資料沒有 images，補上空的。 */
export function restoreRoom(data: RoomState): RoomState {
  const seats = data.seats.map((s) => (s ? { ...s, images: s.images ?? [] } : s));
  return { ...data, seats: seats as RoomState['seats'] };
}

export function createRoom(input: {
  code: string;
  profile: TableProfile;
  name: string;
  tokenHash: string;
  now: number;
}): RoomState {
  return {
    v: 1,
    code: input.code,
    createdAt: input.now,
    profile: input.profile,
    phase: 'lobby',
    seats: [newSeat(input.name, input.tokenHash, input.now), null],
    score: [0, 0],
    game: 1,
    toss: null,
    startedAt: null,
    table: null,
  };
}

export type JoinResult = { ok: true; state: RoomState } | { ok: false; error: 'room-full' };

export function joinRoom(
  state: RoomState,
  name: string,
  tokenHash: string,
  now: number,
): JoinResult {
  if (state.seats[1]) return { ok: false, error: 'room-full' };
  return { ok: true, state: { ...state, seats: [state.seats[0], newSeat(name, tokenHash, now)] } };
}

export function seatOf(state: RoomState, tokenHash: string): Seat | null {
  if (state.seats[0].tokenHash === tokenHash) return 0;
  if (state.seats[1]?.tokenHash === tokenHash) return 1;
  return null;
}

function updateSeat(state: RoomState, seat: Seat, patch: Partial<SeatState>): RoomState {
  const seats = [...state.seats] as RoomState['seats'];
  const current = seats[seat];
  if (!current) return state;
  seats[seat] = { ...current, ...patch };
  return { ...state, seats };
}

/** 這位玩家連上了。原本就在線上時回傳同一個物件，呼叫端可以據此省下一次寫入。 */
export function markConnected(state: RoomState, seat: Seat): RoomState {
  return state.seats[seat]?.leftAt === null ? state : updateSeat(state, seat, { leftAt: null });
}

/** 這位玩家的最後一條連線斷了。 */
export function markDisconnected(state: RoomState, seat: Seat, now: number): RoomState {
  const current = state.seats[seat];
  return !current || current.leftAt !== null ? state : updateSeat(state, seat, { leftAt: now });
}

// ---- 期限 ----

/** 這位玩家斷線超時會被判棄權的時間；不會被判棄權時是 null。 */
export function forfeitDeadline(state: RoomState, seat: Seat, timing: RoomTiming): number | null {
  const s = state.seats[seat];
  if (state.phase !== 'playing' || !state.table || state.table.result) return null;
  if (!s || s.leftAt === null) return null;
  return Math.max(s.leftAt, state.startedAt ?? s.leftAt) + timing.forfeitMs;
}

/** 房間在場的玩家都離開後，關房的時間；還有人在線上時是 null。 */
export function closeDeadline(state: RoomState, timing: RoomTiming): number | null {
  const present = state.seats.filter((s): s is SeatState => s !== null);
  if (present.some((s) => s.leftAt === null)) return null;
  return Math.max(...present.map((s) => s.leftAt!)) + timing.closeMs;
}

/** 最近的一個期限，排 Alarm 用。 */
export function nextDeadline(state: RoomState, timing: RoomTiming): number | null {
  const times = [
    forfeitDeadline(state, 0, timing),
    forfeitDeadline(state, 1, timing),
    closeDeadline(state, timing),
  ].filter((t): t is number => t !== null);
  return times.length > 0 ? Math.min(...times) : null;
}

export type DeadlineResult =
  { closed: true } | { closed: false; state: RoomState; forfeited: Seat | null };

/** 處理已經到期的期限：先判棄權（較早到期的一方），再看要不要關房。 */
export function runDeadlines(state: RoomState, now: number, timing: RoomTiming): DeadlineResult {
  let current = state;
  let forfeited: Seat | null = null;
  const due = ([0, 1] as const)
    .map((seat) => ({ seat, at: forfeitDeadline(current, seat, timing) }))
    .filter((d): d is { seat: Seat; at: number } => d.at !== null && d.at <= now)
    .sort((a, b) => a.at - b.at)[0];
  if (due && current.table) {
    const result = forfeit(current.table, due.seat);
    if (result.ok) {
      current = finishIfOver({ ...current, table: result.state });
      forfeited = due.seat;
    }
  }
  const close = closeDeadline(current, timing);
  if (close !== null && close <= now) return { closed: true };
  return { closed: false, state: current, forfeited };
}

// ---- 卡圖 ----

/** 牌組用到的卡圖識別碼：每種卡片一張，加上自訂牌背。 */
export function requiredImages(deck: RoomDeck): string[] {
  const ids = new Set(deck.cards.map((c) => c.cardId));
  if (deck.back) ids.add(deck.back);
  return [...ids];
}

/** 這位玩家的牌組還有哪些卡圖沒傳到房間；沒選牌組時是空的。 */
export function missingImages(seat: SeatState): string[] {
  if (!seat.deck) return [];
  const stored = new Set(seat.images);
  return requiredImages(seat.deck).filter((id) => !stored.has(id));
}

/** 選了牌組，而且牌組用到的卡圖都在房間裡。 */
export function isUploaded(seat: SeatState | null): boolean {
  return !!seat?.deck && missingImages(seat).length === 0;
}

/** 雙方都準備好、卡圖也都傳完了，就進入猜硬幣。 */
function tossIfReady(state: RoomState): RoomState {
  const [a, b] = state.seats;
  const go = state.phase === 'lobby' && a.ready && !!b?.ready && isUploaded(a) && isUploaded(b);
  return go ? { ...state, phase: 'toss' } : state;
}

/** 能不能收下這張卡圖：只在選牌組的階段，收現在的牌組用得到的卡圖。 */
export function imageProblem(state: RoomState, seat: Seat, id: string): UploadError | null {
  const me = state.seats[seat];
  if (state.phase !== 'lobby' || !me?.deck) return 'not-needed';
  return requiredImages(me.deck).includes(id) ? null : 'not-needed';
}

/** 記下這張卡圖已經存進房間；雙方都準備好、卡圖都齊了就進入猜硬幣。 */
export function storeImage(state: RoomState, seat: Seat, id: string): RoomState {
  const me = state.seats[seat];
  if (!me || me.images.includes(id)) return state;
  return tossIfReady(updateSeat(state, seat, { images: [...me.images, id] }));
}

/** 現在的牌組用不到的卡圖。房間存不下時先刪掉這些。 */
export function unusedImages(state: RoomState, seat: Seat): string[] {
  const me = state.seats[seat];
  if (!me) return [];
  const needed = new Set(me.deck ? requiredImages(me.deck) : []);
  return me.images.filter((id) => !needed.has(id));
}

/** 記下這些卡圖已經從房間刪掉。 */
export function dropImages(state: RoomState, seat: Seat, ids: readonly string[]): RoomState {
  const me = state.seats[seat];
  if (!me || ids.length === 0) return state;
  const drop = new Set(ids);
  return updateSeat(state, seat, { images: me.images.filter((id) => !drop.has(id)) });
}

// ---- 房間裡的動作 ----

export type ActOutcome =
  { ok: true; state: RoomState } | { ok: false; error: ActionError; state?: RoomState };

function toInput(seat: SeatState): PlayerInput {
  const deck = seat.deck!;
  return {
    name: seat.name,
    back: deck.back,
    cards: deck.cards.map(({ cardId, name, count }) => ({ cardId, name, count })),
  };
}

/** 牌桌分出結果時，記比分、進入 ended。 */
function finishIfOver(state: RoomState): RoomState {
  const result = state.table?.result;
  if (!result || state.phase !== 'playing') return state;
  return { ...state, phase: 'ended', score: addWin(state.score, result.winner) };
}

/** 回到選牌組的階段：牌組留著，準備好了和再來一局都取消。 */
function backToLobby(state: RoomState): RoomState {
  const seats = state.seats.map((s) => (s ? { ...s, ready: false, rematch: false } : s));
  return {
    ...state,
    phase: 'lobby',
    seats: seats as RoomState['seats'],
    toss: null,
    startedAt: null,
    table: null,
  };
}

function startGame(state: RoomState, first: Seat, rng: Rng, now: number): ActOutcome {
  const [a, b] = state.seats;
  const toss = { ...state.toss!, first };
  const table = createTable(state.profile, [toInput(a), toInput(b!)], rng);
  const setup = runSetup(table, rng, first);
  if (!setup.ok) return { ok: false, error: 'setup-failed', state: backToLobby(state) };
  const seats = state.seats.map((s) => (s ? { ...s, ready: false, rematch: false } : s));
  return {
    ok: true,
    state: {
      ...state,
      phase: 'playing',
      seats: seats as RoomState['seats'],
      toss,
      startedAt: now,
      table: setup.state,
    },
  };
}

/**
 * 處理一位玩家的動作。成功時回傳新狀態；失敗時回傳原因，狀態不變。
 * 唯一的例外是開局程序失敗：回到選牌組的階段，新狀態放在 state。
 */
export function act(
  state: RoomState,
  seat: Seat,
  action: RoomAction,
  rng: Rng,
  now: number,
): ActOutcome {
  const me = state.seats[seat];
  if (!me) return { ok: false, error: 'not-allowed' };

  switch (action.type) {
    case 'deck': {
      if (state.phase !== 'lobby') return { ok: false, error: 'wrong-phase' };
      return { ok: true, state: updateSeat(state, seat, { deck: action.deck, ready: false }) };
    }

    case 'ready': {
      if (state.phase !== 'lobby') return { ok: false, error: 'wrong-phase' };
      if (action.ready && !me.deck) return { ok: false, error: 'no-deck' };
      return { ok: true, state: tossIfReady(updateSeat(state, seat, { ready: action.ready })) };
    }

    case 'callCoin': {
      if (state.phase !== 'toss') return { ok: false, error: 'wrong-phase' };
      if (seat !== 1) return { ok: false, error: 'not-allowed' };
      const result = rng.int(2) === 0 ? 'heads' : 'tails';
      const winner = result === action.call ? seat : other(seat);
      return {
        ok: true,
        state: {
          ...state,
          phase: 'choose',
          toss: { caller: seat, call: action.call, result, winner, first: null },
        },
      };
    }

    case 'chooseFirst': {
      if (state.phase !== 'choose' || !state.toss) return { ok: false, error: 'wrong-phase' };
      if (seat !== state.toss.winner) return { ok: false, error: 'not-allowed' };
      return startGame(state, action.first ? seat : other(seat), rng, now);
    }

    case 'op': {
      if (state.phase === 'ended') return { ok: false, error: 'game-over' };
      if (state.phase !== 'playing' || !state.table) return { ok: false, error: 'wrong-phase' };
      const result = apply(state.table, seat, action.op, rng);
      if (!result.ok) return { ok: false, error: result.error.code };
      return { ok: true, state: finishIfOver({ ...state, table: result.state }) };
    }

    case 'rematch': {
      if (state.phase !== 'ended') return { ok: false, error: 'wrong-phase' };
      const next = updateSeat(state, seat, { rematch: true });
      const both = next.seats[0].rematch && next.seats[1]?.rematch === true;
      return { ok: true, state: both ? { ...backToLobby(next), game: next.game + 1 } : next };
    }
  }
}

// ---- 投影 ----

function seatView(state: RoomState, seat: Seat, timing: RoomTiming): SeatView | null {
  const s = state.seats[seat];
  if (!s) return null;
  const check = s.deck ? checkDeck(s.deck.cards, state.profile.deckRules) : null;
  return {
    name: s.name,
    connected: s.leftAt === null,
    forfeitAt: forfeitDeadline(state, seat, timing),
    deck: check ? { total: check.total, ok: check.ok } : null,
    ready: s.ready,
    uploaded: isUploaded(s),
    rematch: s.rematch,
  };
}

function uploadView(seat: SeatState): UploadView | null {
  if (!seat.deck) return null;
  return { total: requiredImages(seat.deck).length, missing: missingImages(seat) };
}

/**
 * 房間狀態給某位玩家看的樣子：對手的牌組只給總張數和是否符合規則，
 * 卡圖只說傳完了沒，不說有幾張。
 */
export function roomViewFor(
  state: RoomState,
  seat: Seat,
  timing: RoomTiming,
  now: number,
): RoomView {
  return {
    code: state.code,
    profile: state.profile,
    phase: state.phase,
    you: seat,
    players: [seatView(state, 0, timing)!, seatView(state, 1, timing)],
    score: [...state.score],
    game: state.game,
    toss: state.toss ? { ...state.toss } : null,
    upload: uploadView(state.seats[seat]!),
    now,
  };
}

/** 牌桌給某位玩家看的樣子，紀錄只投影第 logFrom 筆之後的部分。沒有牌桌時回傳 null。 */
export function tableViewFor(state: RoomState, seat: Seat, logFrom: number): PlayerView | null {
  const table = state.table;
  if (!table) return null;
  const view = projectFor({ ...table, log: table.log.slice(logFrom) }, seat);
  return { ...view, canUndo: canUndo(table, seat) };
}
