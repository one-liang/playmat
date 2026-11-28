/**
 * 誰看得到什麼、誰能做什麼的判斷規則，投影和操作共用。
 */
import type { Card, InstanceId, Seat, TableState } from './types';

/** 依牌面狀態判斷這位玩家看不看得到這張牌的正面。 */
export function canSee(card: Pick<Card, 'face' | 'owner'>, viewer: Seat): boolean {
  return card.face === 'both' || (card.face === 'owner' && card.owner === viewer);
}

/** 這張牌是不是正在被擁有者查看（而且還在被查看的牌堆裡）。 */
export function isLookedAt(state: TableState, id: InstanceId, viewer: Seat): boolean {
  const look = state.looking[viewer];
  if (!look || !look.ids.includes(id)) return false;
  const zone = state.players[viewer].zones[look.zone];
  return zone?.kind === 'pile' && zone.cards.includes(id);
}

/** 依牌面狀態和查看狀態，判斷這位玩家現在看不看得到這張牌的正面。 */
export function seesCard(state: TableState, id: InstanceId, viewer: Seat): boolean {
  const card = state.cards[id];
  return !!card && (canSee(card, viewer) || isLookedAt(state, id, viewer));
}

/** 這位玩家現在能不能撤回最新一筆紀錄。 */
export function canUndo(state: TableState, actor: Seat): boolean {
  const last = state.log.at(-1);
  return (
    !state.result &&
    !!state.undo &&
    !!last &&
    state.undo.seq === last.seq &&
    last.actor === actor &&
    last.undoable
  );
}
