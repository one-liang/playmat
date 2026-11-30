/**
 * 備份提醒：記住上次匯出收藏檔的時間。收藏有改過、而且超過 REMIND_AFTER_DAYS 天沒備份時提醒一次，
 * 按「稍後再提醒」就隔 SNOOZE_DAYS 天再說。
 */

const LAST_KEY = 'playmat:last-backup';
const SNOOZE_KEY = 'playmat:backup-snooze';
export const REMIND_AFTER_DAYS = 14;
export const SNOOZE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

function readTime(key: string): number | null {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeTime(key: string, time: number) {
  try {
    window.localStorage.setItem(key, String(time));
  } catch {
    // 瀏覽器不讓存就算了，只是少了提醒
  }
}

export const readLastBackup = () => readTime(LAST_KEY);
export const saveLastBackup = (time: number) => writeTime(LAST_KEY, time);
export const readSnoozedUntil = () => readTime(SNOOZE_KEY);
/** 稍後再提醒，回傳下次提醒的時間。 */
export function snoozeReminder(now: number): number {
  const until = now + SNOOZE_DAYS * DAY;
  writeTime(SNOOZE_KEY, until);
  return until;
}

/** 隔了幾個日曆天（照當地時間）：今天是 0，昨天是 1。 */
export function daysBetween(from: number, to: number): number {
  const start = new Date(from);
  const end = new Date(to);
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const b = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.max(0, Math.round((b - a) / DAY));
}

export interface ReminderInput {
  now: number;
  lastBackup: number | null;
  snoozedUntil: number | null;
  /** 收藏裡最早建立的東西；沒有任何東西時是 null。 */
  firstCreated: number | null;
  /** 收藏裡最後改過的時間。 */
  lastChanged: number | null;
}

/** 要不要提醒備份；要的話回傳距離上次備份（沒備份過就是從開始用）幾天。 */
export function backupReminder(input: ReminderInput): number | null {
  const { now, lastBackup, snoozedUntil, firstCreated, lastChanged } = input;
  if (firstCreated === null || lastChanged === null) return null;
  if (snoozedUntil !== null && now < snoozedUntil) return null;
  if (lastBackup !== null && lastChanged <= lastBackup) return null;
  const days = daysBetween(lastBackup ?? firstCreated, now);
  return days >= REMIND_AFTER_DAYS ? days : null;
}
