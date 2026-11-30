/**
 * Service Worker 本體。建置時另外打包成 /sw.js（見 plugins/pwa.ts），
 * 並在最前面加上這一版的預先快取清單 self.__PLAYMAT_PRECACHE__。
 * 規則都在 sw-core.ts，這裡只接上瀏覽器的事件。
 */
import {
  cacheName,
  isSkipWaiting,
  isStaleCache,
  routeFor,
  SHELL_URL,
  type Precache,
  type Route,
} from './sw-core';

// 專案的型別設定是給網頁用的，沒有 Service Worker 的型別，這裡只宣告用得到的部分
interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface SwFetchEvent extends SwExtendableEvent {
  request: Request;
  respondWith(response: Promise<Response>): void;
}
interface SwMessageEvent extends SwExtendableEvent {
  data: unknown;
}
interface Scope {
  __PLAYMAT_PRECACHE__: Precache;
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: 'install' | 'activate',
    listener: (event: SwExtendableEvent) => void,
  ): void;
  addEventListener(type: 'fetch', listener: (event: SwFetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: SwMessageEvent) => void): void;
}

const scope = self as unknown as Scope;
const { version, urls } = scope.__PLAYMAT_PRECACHE__;
const CACHE = cacheName(version);
const cached = new Set(urls);

scope.addEventListener('install', (event) => {
  // 略過瀏覽器的 HTTP 快取，確定存下的是這一版的檔案。新版本裝好後先等著，頁面問過使用者才換
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(urls.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

scope.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => isStaleCache(n, CACHE)).map((n) => caches.delete(n)));
      // 第一次安裝時讓已經打開的頁面也交給 Service Worker，之後沒有網路也能用
      await scope.clients.claim();
    })(),
  );
});

scope.addEventListener('message', (event) => {
  if (isSkipWaiting(event.data)) void scope.skipWaiting();
});

async function respond(request: Request, route: Route): Promise<Response> {
  const cache = await caches.open(CACHE);
  const hit =
    route === 'shell'
      ? await cache.match(SHELL_URL)
      : await cache.match(request, { ignoreSearch: true });
  return hit ?? fetch(request);
}

scope.addEventListener('fetch', (event) => {
  const route = routeFor(event.request, scope.location.origin, cached);
  if (route !== 'network') event.respondWith(respond(event.request, route));
});

export {};
