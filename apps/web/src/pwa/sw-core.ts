/**
 * Service Worker 的規則，跟瀏覽器的事件分開，方便測試。
 *
 * - 建置時把所有檔案（首頁、程式、樣式、字型、圖示）列進預先快取，安裝時一次存好。
 * - 換頁一律回快取裡的首頁（網站只有一頁，路徑在網址的 # 後面），所以沒有網路也打得開。
 * - 其他預先快取過的檔案從快取拿；/api/ 和其他網站的請求不經過快取。
 */

export interface Precache {
  /** 這一版所有檔案內容算出來的版本號，內容一變就換新的快取。 */
  version: string;
  urls: string[];
}

const CACHE_PREFIX = 'playmat-';

export const cacheName = (version: string) => `${CACHE_PREFIX}${version}`;

/** 舊版本留下的快取，新版本啟用時刪掉。 */
export const isStaleCache = (name: string, current: string) =>
  name.startsWith(CACHE_PREFIX) && name !== current;

/** 頁面請 Service Worker 立刻換成新版本。 */
export const SKIP_WAITING = 'playmat:skip-waiting';

export const isSkipWaiting = (data: unknown) =>
  typeof data === 'object' && data !== null && (data as { type?: unknown }).type === SKIP_WAITING;

export type Route = 'shell' | 'precache' | 'network';

export interface RequestInfo {
  method: string;
  url: string;
  mode: string;
}

/** 一個請求要怎麼處理：shell 回快取裡的首頁，precache 從快取拿，network 不經過快取。 */
export function routeFor(request: RequestInfo, origin: string, cached: ReadonlySet<string>): Route {
  if (request.method !== 'GET') return 'network';
  const url = new URL(request.url);
  if (url.origin !== origin || url.pathname.startsWith('/api/')) return 'network';
  if (request.mode === 'navigate') return 'shell';
  return cached.has(url.pathname) ? 'precache' : 'network';
}

/** 預先快取裡首頁的網址。 */
export const SHELL_URL = '/';
