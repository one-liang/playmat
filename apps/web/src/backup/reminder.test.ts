import { describe, expect, it } from 'vitest';
import { backupReminder, daysBetween, REMIND_AFTER_DAYS } from './reminder';

const at = (day: number, hour = 12) => new Date(2026, 10, day, hour).getTime();

describe('daysBetween', () => {
  it('照日曆天算：同一天是 0，過了午夜就是 1', () => {
    expect(daysBetween(at(1, 9), at(1, 23))).toBe(0);
    expect(daysBetween(at(1, 23), at(2, 1))).toBe(1);
    expect(daysBetween(at(1), at(30))).toBe(29);
  });
});

describe('backupReminder', () => {
  const base = {
    now: at(30),
    lastBackup: null,
    snoozedUntil: null,
    firstCreated: at(1),
    lastChanged: at(29),
  };

  it('收藏是空的不提醒', () => {
    expect(backupReminder({ ...base, firstCreated: null, lastChanged: null })).toBeNull();
  });

  it('沒備份過時，從開始用算起滿兩週才提醒', () => {
    expect(backupReminder(base)).toBe(29);
    expect(backupReminder({ ...base, firstCreated: at(30 - REMIND_AFTER_DAYS + 1) })).toBeNull();
  });

  it('備份後又改過收藏、而且滿兩週才提醒', () => {
    expect(backupReminder({ ...base, lastBackup: at(10) })).toBe(20);
    expect(backupReminder({ ...base, lastBackup: at(20) })).toBeNull();
    // 備份之後沒改過就不用再備份
    expect(backupReminder({ ...base, lastBackup: at(10), lastChanged: at(9) })).toBeNull();
  });

  it('按了稍後再提醒，時間到之前不提醒', () => {
    expect(backupReminder({ ...base, snoozedUntil: at(31) })).toBeNull();
    expect(backupReminder({ ...base, snoozedUntil: at(29) })).toBe(29);
  });
});
