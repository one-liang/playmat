import type { TableState } from './types';

const SNAPSHOT_VERSION = 1;

/** 把整個牌桌狀態序列化成文字，存進資料庫或本機。 */
export function serialize(state: TableState): string {
  return JSON.stringify({ v: SNAPSHOT_VERSION, state });
}

function looksLikeState(value: unknown): value is TableState {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<TableState>;
  return (
    typeof s.profile === 'object' &&
    Array.isArray(s.players) &&
    s.players.length === 2 &&
    typeof s.cards === 'object' &&
    Array.isArray(s.log) &&
    typeof s.turn === 'object' &&
    Array.isArray(s.looking)
  );
}

/** 從文字還原牌桌狀態；版本不符或格式錯誤時丟出錯誤。 */
export function deserialize(text: string): TableState {
  const parsed = JSON.parse(text) as { v?: unknown; state?: unknown };
  if (parsed.v !== SNAPSHOT_VERSION) throw new Error(`快照版本不符：${String(parsed.v)}`);
  if (!looksLikeState(parsed.state)) throw new Error('快照格式錯誤');
  return parsed.state;
}
