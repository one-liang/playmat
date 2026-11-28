import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@playmat/table-core';
import { handleRequest } from './app';

describe('handleRequest', () => {
  it('健康檢查回報協定版本', async () => {
    const res = handleRequest(new Request('https://playmat.test/api/health'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, protocolVersion: PROTOCOL_VERSION });
  });

  it('未知路徑回 404', async () => {
    const res = handleRequest(new Request('https://playmat.test/api/nope'));
    expect(res.status).toBe(404);
  });
});
