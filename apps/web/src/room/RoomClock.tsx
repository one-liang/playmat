import { clockLeft, type GameClock, type Seat } from '@playmat/table-core';
import { clockAria, formatClock } from './clock';
import styles from './Room.module.css';
import { useNow } from './useRoom';

/**
 * 名牌上的棋鐘。只有正在扣的一方每秒更新，其餘時候是固定的數字。
 * clockOffset 是伺服器時間減掉本機時間，用來把本機的現在換算成伺服器的時間。
 */
export function SeatClock({
  clock,
  seat,
  name,
  clockOffset,
}: {
  clock: GameClock;
  seat: Seat;
  name: string;
  clockOffset: number;
}) {
  const running = clock.running?.seat === seat;
  const now = useNow(running);
  const left = clockLeft(clock, seat, now + clockOffset);
  const className = [
    styles.clock,
    running ? styles.clockRunning : '',
    left <= 0 ? styles.clockOverdue : '',
  ].join(' ');
  return (
    <span role="timer" className={className} aria-label={clockAria(name, left)}>
      {formatClock(left)}
    </span>
  );
}
