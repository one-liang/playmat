import type { GameClock, Seat } from '@playmat/table-core';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';

const r = zhTW.room;

/** 房主可以選的棋鐘總時間（分鐘）。 */
export const CLOCK_PRESETS = [10, 15, 20, 25, 30, 45, 60] as const;

/** 棋鐘設定的說明，例如「每人 20 分鐘」或「關閉」。 */
export function clockSetting(minutes: number | null): string {
  return minutes === null ? r.clockOff : fill(r.clockOption, { n: minutes });
}

function minutesSeconds(totalSeconds: number): { m: number; s: string } {
  return { m: Math.floor(totalSeconds / 60), s: String(totalSeconds % 60).padStart(2, '0') };
}

/** 剩下的時間進位到秒，超時的部分捨去到秒：還剩 0.2 秒顯示 0:01，超時 0.8 秒還不算超過 1 秒。 */
function seconds(ms: number): { overdue: boolean; total: number } {
  return ms > 0
    ? { overdue: false, total: Math.ceil(ms / 1000) }
    : { overdue: true, total: Math.floor(-ms / 1000) };
}

/** 棋鐘上的字：剩下的時間寫成「12:34」，時間到了寫成「超時 1:05」。 */
export function formatClock(ms: number): string {
  const { overdue, total } = seconds(ms);
  const { m, s } = minutesSeconds(total);
  const time = `${m}:${s}`;
  return overdue ? fill(r.clockOverdue, { time }) : time;
}

/** 給螢幕報讀的說法，例如「小美的棋鐘，剩下 12 分 34 秒」。 */
export function clockAria(name: string, ms: number): string {
  const { overdue, total } = seconds(ms);
  const time = fill(r.time, minutesSeconds(total));
  return fill(overdue ? r.clockOverdueAria : r.clockLeftAria, { name, time });
}

/** 正在扣的一方什麼時候歸零（伺服器的時間戳）；沒有人在扣、或已經歸零了，就是 null。 */
export function zeroAt(clock: GameClock): { seat: Seat; at: number } | null {
  const running = clock.running;
  if (!running || clock.remaining[running.seat] <= 0) return null;
  return { seat: running.seat, at: running.since + clock.remaining[running.seat] };
}
