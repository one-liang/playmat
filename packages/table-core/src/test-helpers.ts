/**
 * 測試共用的輔助函式。只給測試使用，不從 index 匯出。
 */
import { alice, bob, testProfile } from './fixtures';
import {
  apply,
  createTable,
  projectFor,
  seededRng,
  type Face,
  type Operation,
  type Seat,
  type TableState,
} from './index';

export function start(): TableState {
  return createTable(testProfile, [alice, bob], seededRng(5));
}

/** 套用一個一定要成功的操作。 */
export function act(state: TableState, actor: Seat, op: Operation) {
  const result = apply(state, actor, op, seededRng(99));
  if (!result.ok) throw new Error(`操作被拒絕：${result.error.code}`);
  return result;
}

/** 套用一個應該被拒絕的操作，回傳原因；成功時回傳 null。 */
export function rejected(state: TableState, actor: Seat, op: Operation) {
  const result = apply(state, actor, op, seededRng(1));
  return result.ok ? null : result.error.code;
}

export function ids(state: TableState, seat: Seat, zone: string): string[] {
  const z = state.players[seat].zones[zone];
  if (z?.kind === 'pile' || z?.kind === 'hand') return z.cards;
  throw new Error(`${zone} 不是牌堆或手牌區`);
}

export function slots(state: TableState, seat: Seat, zone: string) {
  const z = state.players[seat].zones[zone];
  if (z?.kind !== 'slots') throw new Error(`${zone} 不是格位區`);
  return z.slots;
}

export function free(state: TableState, seat: Seat, zone: string) {
  const z = state.players[seat].zones[zone];
  if (z?.kind !== 'free') throw new Error(`${zone} 不是自由區`);
  return z.cards;
}

export function lastLog(state: TableState, viewer: Seat) {
  return projectFor(state, viewer).log.at(-1);
}

/** 抽 n 張後回傳牌桌和手牌。 */
export function withHand(n: number, seat: Seat = 0) {
  const { state } = act(start(), seat, { type: 'draw', count: n });
  return { state, hand: ids(state, seat, 'hand') };
}

/** 抽 n 張，把第一張放到格位區第 0 格，回傳牌桌、宿主和剩下的手牌。 */
export function withHost(n: number, face?: Face) {
  const { state: s0, hand } = withHand(n);
  const { state } = act(s0, 0, {
    type: 'move',
    card: { id: hand[0]! },
    to: { zone: 'row', slot: 0 },
    ...(face ? { face } : {}),
  });
  return { state, host: hand[0]!, rest: hand.slice(1) };
}
