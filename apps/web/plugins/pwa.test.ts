// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { zhTW } from '../src/strings/zh-TW';
import { MANIFEST_FILE, precacheUrls, precacheVersion, SW_FILE, webManifest } from './pwa';

describe('PWA 建置', () => {
  it('預先快取首頁和所有檔案，不含 Service Worker 自己和 source map', () => {
    expect(
      precacheUrls([
        'index.html',
        'assets/index-abc.js',
        'assets/index-abc.js.map',
        'assets/index-def.css',
        SW_FILE,
        MANIFEST_FILE,
        'icons/icon-192.png',
      ]),
    ).toEqual([
      '/',
      '/assets/index-abc.js',
      '/assets/index-def.css',
      '/icons/icon-192.png',
      `/${MANIFEST_FILE}`,
    ]);
  });

  it('任何一個檔案的內容或路徑改了，版本號就變；順序不影響', () => {
    const a = { path: 'index.html', data: '<html>' };
    const b = { path: 'assets/a.js', data: new Uint8Array([1, 2, 3]) };
    const base = precacheVersion([a, b]);
    expect(precacheVersion([b, a])).toBe(base);
    expect(precacheVersion([a, { ...b, data: new Uint8Array([1, 2, 4]) }])).not.toBe(base);
    expect(precacheVersion([a, { ...b, path: 'assets/b.js' }])).not.toBe(base);
    expect(base).toMatch(/^[0-9a-f]{16}$/);
  });

  it('manifest 用字串檔的名稱，從首頁以獨立視窗打開', () => {
    const manifest = webManifest();
    expect(manifest.name).toBe(zhTW.app.name);
    expect(manifest.description).toBe(zhTW.pwa.description);
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map((i) => i.purpose)).toContain('maskable');
  });
});
