import { describe, expect, it } from 'vitest';
import { cacheName, isSkipWaiting, isStaleCache, routeFor, SKIP_WAITING } from './sw-core';

const origin = 'https://playmat.test';
const cached = new Set(['/', '/assets/index-abc.js', '/icons/icon-192.png']);
const get = (path: string, mode = 'cors') => ({ method: 'GET', url: origin + path, mode });

describe('Service Worker 的規則', () => {
  it('換頁一律回快取裡的首頁，沒有網路也打得開', () => {
    expect(routeFor(get('/', 'navigate'), origin, cached)).toBe('shell');
    expect(routeFor(get('/?from=home', 'navigate'), origin, cached)).toBe('shell');
    expect(routeFor(get('/whatever', 'navigate'), origin, cached)).toBe('shell');
  });

  it('預先快取過的檔案從快取拿，其他檔案走網路', () => {
    expect(routeFor(get('/assets/index-abc.js'), origin, cached)).toBe('precache');
    expect(routeFor(get('/icons/icon-192.png?v=2'), origin, cached)).toBe('precache');
    expect(routeFor(get('/assets/index-old.js'), origin, cached)).toBe('network');
  });

  it('API、其他網站和不是 GET 的請求不經過快取', () => {
    expect(routeFor(get('/api/rooms', 'navigate'), origin, cached)).toBe('network');
    expect(routeFor(get('/api/rooms/ABC234/images/x'), origin, cached)).toBe('network');
    expect(
      routeFor({ method: 'GET', url: 'https://other.test/', mode: 'navigate' }, origin, cached),
    ).toBe('network');
    expect(routeFor({ method: 'POST', url: `${origin}/`, mode: 'navigate' }, origin, cached)).toBe(
      'network',
    );
  });

  it('只刪掉舊版本的快取，不動別的快取', () => {
    const current = cacheName('v2');
    expect(isStaleCache(cacheName('v1'), current)).toBe(true);
    expect(isStaleCache(current, current)).toBe(false);
    expect(isStaleCache('other-cache', current)).toBe(false);
  });

  it('認得頁面要求換成新版本的訊息', () => {
    expect(isSkipWaiting({ type: SKIP_WAITING })).toBe(true);
    expect(isSkipWaiting({ type: 'other' })).toBe(false);
    expect(isSkipWaiting(SKIP_WAITING)).toBe(false);
    expect(isSkipWaiting(null)).toBe(false);
  });
});
