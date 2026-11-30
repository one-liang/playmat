import type { GameClock, Seat } from '@playmat/table-core';
import { useEffect } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { useToast } from '../ui/toast-context';
import { zeroAt } from './clock';

const r = zhTW.room;

/**
 * 正在扣的一方時間歸零的那一刻跳出提示，雙方都看得到。只提示，不判負。
 * 用一個到期時間排程，不每秒檢查；換手、暫停、斷線時重新排。
 */
export function useTimeUpToast(
  clock: GameClock | null,
  clockOffset: number,
  you: Seat,
  names: readonly [string, string],
) {
  const toast = useToast();
  const target = clock ? zeroAt(clock) : null;
  const seat = target?.seat ?? null;
  const at = target?.at ?? null;
  const message =
    seat === null ? '' : seat === you ? r.timeUpYou : fill(r.timeUp, { name: names[seat] });
  useEffect(() => {
    if (at === null) return;
    const delay = at - (Date.now() + clockOffset);
    // 已經過了歸零的時間（例如重新整理時早就超時了），名牌上看得到超時，不再跳提示
    if (delay <= 0) return;
    const id = window.setTimeout(() => toast({ message, duration: 6000 }), delay);
    return () => window.clearTimeout(id);
  }, [at, clockOffset, message, toast]);
}
