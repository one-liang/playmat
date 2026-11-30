import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build, type HtmlTagDescriptor, type Plugin, type ResolvedConfig } from 'vite';
import { zhTW } from '../src/strings/zh-TW.ts';

/**
 * 讓網站可以安裝成 PWA：
 * - 首頁的 head 加上 manifest、圖示、主題色。
 * - 產生 manifest.webmanifest（文字來自字串檔）。
 * - 另外打包 src/pwa/sw.ts 成 /sw.js，最前面放這一版要預先快取的檔案清單和版本號。
 *
 * Service Worker 自己寫、不用 Workbox：網站只有一頁、建置結果不到十個檔案，
 * 規則簡單到用不著整套工具，見 src/pwa/sw-core.ts。
 */

export const SW_FILE = 'sw.js';
export const MANIFEST_FILE = 'manifest.webmanifest';
const SW_ENTRY = 'src/pwa/sw.ts';
const THEME = '#1b1c1f';

/** public/ 裡的檔案（由 scripts/make-icons.mjs 產生），也要預先快取。 */
export const PUBLIC_FILES = [
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];

export function webManifest() {
  return {
    id: '/',
    name: zhTW.app.name,
    short_name: zhTW.app.name,
    description: zhTW.pwa.description,
    lang: 'zh-Hant-TW',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: THEME,
    theme_color: THEME,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

const HEAD_TAGS: HtmlTagDescriptor[] = [
  { tag: 'meta', attrs: { name: 'description', content: zhTW.pwa.description } },
  { tag: 'meta', attrs: { name: 'theme-color', content: THEME } },
  { tag: 'link', attrs: { rel: 'manifest', href: `/${MANIFEST_FILE}` } },
  { tag: 'link', attrs: { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' } },
  { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' } },
  { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: zhTW.app.name } },
  { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black' } },
].map((t) => ({ ...t, injectTo: 'head' as const }));

/** 要預先快取的網址：首頁用 /，其他照檔案路徑；不含 Service Worker 自己和 source map。 */
export function precacheUrls(files: readonly string[]): string[] {
  return files
    .filter((f) => f !== SW_FILE && !f.endsWith('.map'))
    .map((f) => (f === 'index.html' ? '/' : `/${f}`))
    .sort();
}

/** 用所有檔案的路徑和內容算版本號：任何一個檔案改了，版本號就變。 */
export function precacheVersion(files: readonly { path: string; data: string | Uint8Array }[]) {
  const hash = createHash('sha256');
  for (const { path, data } of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash.update(path).update('\0').update(data).update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/** 另外打包 Service Worker：包成一個自給自足的檔案，不跟網頁共用程式碼。 */
async function bundleServiceWorker(root: string): Promise<string> {
  const result = await build({
    configFile: false,
    root,
    logLevel: 'warn',
    publicDir: false,
    build: {
      write: false,
      emptyOutDir: false,
      minify: true,
      lib: { entry: resolve(root, SW_ENTRY), formats: ['iife'], name: 'playmatSw' },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  for (const output of outputs) {
    if (!('output' in output)) continue;
    const chunk = output.output.find((o) => o.type === 'chunk');
    if (chunk && chunk.type === 'chunk') return chunk.code;
  }
  throw new Error('打包 Service Worker 失敗');
}

export function pwa(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'playmat-pwa',
    configResolved(resolved) {
      config = resolved;
    },
    transformIndexHtml: () => HEAD_TAGS,
    configureServer(server) {
      // 開發時也提供 manifest，瀏覽器才不會報錯；開發時不註冊 Service Worker
      server.middlewares.use(`/${MANIFEST_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(JSON.stringify(webManifest()));
      });
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        this.emitFile({
          type: 'asset',
          fileName: MANIFEST_FILE,
          source: JSON.stringify(webManifest(), null, 2),
        });
        const files = Object.values(bundle).map((item) => ({
          path: item.fileName,
          data: item.type === 'chunk' ? item.code : item.source,
        }));
        if (!files.some((f) => f.path === MANIFEST_FILE)) {
          files.push({ path: MANIFEST_FILE, data: JSON.stringify(webManifest(), null, 2) });
        }
        if (config.publicDir) {
          for (const path of PUBLIC_FILES) {
            files.push({ path, data: readFileSync(join(config.publicDir, path)) });
          }
        }
        const precache = {
          version: precacheVersion(files),
          urls: precacheUrls(files.map((f) => f.path)),
        };
        const code = await bundleServiceWorker(config.root);
        this.emitFile({
          type: 'asset',
          fileName: SW_FILE,
          source: `self.__PLAYMAT_PRECACHE__=${JSON.stringify(precache)};\n${code}`,
        });
      },
    },
  };
}
