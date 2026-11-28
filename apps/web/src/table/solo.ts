import {
  canUndo,
  createTable,
  projectEntry,
  projectFor,
  runSetup,
  type LogEntryView,
  type PlayerInput,
  type PlayerSideView,
  type Rng,
  type Seat,
  type TableProfile,
  type TableState,
} from '@playmat/table-core';

export const SEATS: readonly Seat[] = [0, 1];
export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

export interface SoloSetup {
  profile: TableProfile;
  players: [PlayerInput, PlayerInput];
  first: Seat;
}

export type StartResult = { ok: true; state: TableState } | { ok: false; reason: 'setup-failed' };

/** 建立單人牌桌並執行開局程序。牌不夠執行開局程序時回傳失敗，不建立牌桌。 */
export function startSolo(setup: SoloSetup, rng: Rng): StartResult {
  const table = createTable(setup.profile, setup.players, rng);
  const result = runSetup(table, rng, setup.first);
  return result.ok ? { ok: true, state: result.state } : { ok: false, reason: 'setup-failed' };
}

/**
 * 單人牌桌的畫面：一個人同時操作雙方，所以每一方都用擁有者自己的視角投影。
 * 手牌看得到，背面朝上的牌和牌庫一樣看不到，跟實際打牌時擁有者看到的一樣。
 */
export function soloSides(state: TableState): [PlayerSideView, PlayerSideView] {
  return [projectFor(state, 0).players[0], projectFor(state, 1).players[1]];
}

/** 單人牌桌的紀錄：每一筆都用做這個操作的那一方的視角投影。 */
export function soloLog(state: TableState): LogEntryView[] {
  return state.log.map((entry) => projectEntry(entry, entry.actor));
}

/** 現在能撤回的話，回傳做最新一筆操作的那一方。 */
export function undoSeat(state: TableState): Seat | null {
  const last = state.log.at(-1);
  return last && canUndo(state, last.actor) ? last.actor : null;
}
