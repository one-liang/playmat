import { afterEach, describe, expect, it, vi } from 'vitest';
import { roomInfo, shareUrl, socketUrl } from './api';

function respond(status: number, body: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(body, { status }))),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('房間的 HTTP 請求', () => {
  it('伺服器回的錯誤照原樣傳回來', async () => {
    respond(404, JSON.stringify({ ok: false, error: 'not-found' }));
    expect(await roomInfo('ABC234')).toEqual({ ok: false, error: 'not-found' });
  });

  it('額度用完的錯誤頁（429、503）當成 unavailable', async () => {
    respond(429, '<html>1027</html>');
    expect(await roomInfo('ABC234')).toEqual({ ok: false, error: 'unavailable' });
    respond(503, '<html></html>');
    expect(await roomInfo('ABC234')).toEqual({ ok: false, error: 'unavailable' });
  });

  it('其他 5xx 當成暫時連不上', async () => {
    respond(502, 'Bad Gateway');
    expect(await roomInfo('ABC234')).toEqual({ ok: false, error: 'network' });
  });

  it('網路斷了回 network', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    expect(await roomInfo('ABC234')).toEqual({ ok: false, error: 'network' });
  });

  it('連線和分享的網址跟著頁面的網域', () => {
    expect(socketUrl('ABC234', { protocol: 'https:', host: 'a.example' })).toBe(
      'wss://a.example/api/rooms/ABC234/ws',
    );
    expect(socketUrl('ABC234', { protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/api/rooms/ABC234/ws',
    );
    expect(shareUrl('ABC234', { origin: 'https://a.example', pathname: '/' })).toBe(
      'https://a.example/#/room/ABC234',
    );
  });
});
