import type { GameClock } from '@playmat/table-core';
import { describe, expect, it } from 'vitest';
import { clockAria, clockSetting, formatClock, zeroAt } from './clock';

describe('棋鐘的顯示', () => {
  it('設定寫成每人幾分鐘或關閉', () => {
    expect(clockSetting(20)).toBe('每人 20 分鐘');
    expect(clockSetting(null)).toBe('關閉');
  });

  it('剩下的時間進位到秒，寫成分:秒', () => {
    expect(formatClock(20 * 60_000)).toBe('20:00');
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(200)).toBe('0:01');
    expect(formatClock(120 * 60_000)).toBe('120:00');
  });

  it('歸零之後寫成超時多久，捨去到秒', () => {
    expect(formatClock(0)).toBe('超時 0:00');
    expect(formatClock(-800)).toBe('超時 0:00');
    expect(formatClock(-65_400)).toBe('超時 1:05');
  });

  it('螢幕報讀用分和秒', () => {
    expect(clockAria('小美', 65_000)).toBe('小美的棋鐘，剩下 1 分 05 秒');
    expect(clockAria('小美', -5_000)).toBe('小美的棋鐘，超時 0 分 05 秒');
  });

  it('算出正在扣的一方什麼時候歸零', () => {
    const clock: GameClock = {
      remaining: [30_000, 90_000],
      running: { seat: 1, since: 1_000 },
      pausedBy: null,
    };
    expect(zeroAt(clock)).toEqual({ seat: 1, at: 91_000 });
    expect(zeroAt({ ...clock, running: null })).toBeNull();
    // 已經超時的一方不會再歸零一次
    expect(zeroAt({ ...clock, remaining: [30_000, -5_000] })).toBeNull();
  });
});
