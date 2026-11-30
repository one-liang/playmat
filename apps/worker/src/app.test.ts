import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@playmat/table-core';
import { handleRequest } from './app';

// 這兩條路徑不會碰到房間，不需要真的 Durable Object；房間相關的路由在 room.integration.test.ts
const env = {} as Env;

describe('handleRequest', () => {
  it('健康檢查回報協定版本', async () => {
    const res = await handleRequest(new Request('https://playmat.test/api/health'), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, protocolVersion: PROTOCOL_VERSION });
  });

  it('未知路徑回 404', async () => {
    const res = await handleRequest(new Request('https://playmat.test/api/nope'), env);
    expect(res.status).toBe(404);
  });

  it('格式不對的房間代碼回 404', async () => {
    const res = await handleRequest(new Request('https://playmat.test/api/rooms/O0O0O0'), env);
    expect(res.status).toBe(404);
  });

  it('Durable Object 丟出錯誤（例如免費額度用完）時回 503 unavailable', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = {
      ROOMS: new Proxy(
        {},
        {
          get() {
            throw new Error('exceeded allowed usage');
          },
        },
      ),
    } as unknown as Env;
    const res = await handleRequest(new Request('https://playmat.test/api/rooms/ABC234'), broken);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: 'unavailable' });
    quiet.mockRestore();
  });
});
