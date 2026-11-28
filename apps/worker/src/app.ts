import { PROTOCOL_VERSION } from '@playmat/table-core';

/**
 * 不依賴 Cloudflare 執行環境的路由，方便直接用 Vitest 測試。
 * 房間相關的路由在 T11 加入。
 */
export function handleRequest(request: Request): Response {
  const url = new URL(request.url);

  if (url.pathname === '/api/health') {
    return Response.json({ ok: true, protocolVersion: PROTOCOL_VERSION });
  }

  return Response.json({ ok: false, error: 'not_found' }, { status: 404 });
}
