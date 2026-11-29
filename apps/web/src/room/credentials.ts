/**
 * 房間憑證存在這個瀏覽器的 localStorage：重新整理或重新打開連結時，用它回到同一個座位。
 * 房間最多開十分鐘沒人就關掉，憑證留兩天就清掉。
 */
import type { Seat } from '@playmat/table-core';

const KEY = 'playmat:rooms';
const NAME_KEY = 'playmat:nickname';
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

export interface RoomCredential {
  seat: Seat;
  token: string;
  savedAt: number;
}

type Saved = Record<string, RoomCredential>;

function load(): Saved {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Saved) : {};
  } catch {
    return {};
  }
}

function store(saved: Saved) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // 存不下來時，這一頁還是能玩，只是重新整理後要重新加入
  }
}

function prune(saved: Saved, now: number): Saved {
  return Object.fromEntries(Object.entries(saved).filter(([, c]) => now - c.savedAt < KEEP_MS));
}

export function getCredential(code: string, now = Date.now()): RoomCredential | null {
  const c = load()[code];
  if (!c || now - c.savedAt >= KEEP_MS) return null;
  if ((c.seat !== 0 && c.seat !== 1) || typeof c.token !== 'string') return null;
  return c;
}

export function saveCredential(code: string, seat: Seat, token: string, now = Date.now()) {
  store({ ...prune(load(), now), [code]: { seat, token, savedAt: now } });
}

/** 這個瀏覽器最近進過、憑證還沒過期的房間，新的在前面。 */
export function recentRooms(now = Date.now()): string[] {
  return Object.entries(prune(load(), now))
    .sort((a, b) => b[1].savedAt - a[1].savedAt)
    .map(([code]) => code);
}

export function forgetCredential(code: string) {
  const saved = load();
  delete saved[code];
  store(saved);
}

/** 上次用的暱稱。 */
export function lastNickname(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberNickname(name: string) {
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    // 記不住就下次再輸入
  }
}
