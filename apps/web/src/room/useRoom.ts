import type { ActionError } from '@playmat/table-core';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { roomInfo, socketUrl } from './api';
import { RoomConnection } from './connection';

const roomErrors: Record<string, string> = zhTW.room.errors;
const tableErrors: Record<string, string> = zhTW.table.errors;

/** 房間動作或牌桌操作被拒絕時給玩家看的說明。 */
export function actionErrorText(error: ActionError | 'disconnected'): string {
  return roomErrors[error] ?? tableErrors[error] ?? zhTW.room.errors['bad-message'];
}

/** 剩下的毫秒數寫成「2 分 05 秒」。 */
export function formatLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, '0');
  return fill(zhTW.room.time, { m, s });
}

/** 連上房間：離開頁面或換房間時斷線。 */
export function useRoomConnection(code: string, token: string) {
  const connection = useMemo(
    () =>
      new RoomConnection({
        url: socketUrl(code, window.location),
        token,
        probe: async () => {
          const info = await roomInfo(code);
          if (info.ok) return null;
          if (info.error === 'not-found') return 'gone';
          if (info.error === 'unavailable') return 'unavailable';
          return null;
        },
      }),
    [code, token],
  );
  useEffect(() => {
    connection.start();
    return () => connection.stop();
  }, [connection]);
  const snapshot = useSyncExternalStore(connection.subscribe, connection.getSnapshot);
  return { connection, snapshot };
}

/** 每秒更新一次的現在時間，倒數用；active 是 false 時不更新。 */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}
