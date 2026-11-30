import {
  PROTOCOL_VERSION,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  cryptoRng,
  normalizeRoomCode,
  parseProfile,
  type HttpError,
  type HttpErrorCode,
  type RoomInfo,
  type RoomTicket,
} from '@playmat/table-core';
import { BODY_MAX_BYTES, parseName } from './parse';

/**
 * Worker 只負責分派：健康檢查自己回，房間相關的請求轉給代碼對應的 Durable Object。
 *
 * - POST /api/rooms：建房，回傳房間代碼和房主的憑證。
 * - GET /api/rooms/:code：房間的基本資料，加入前顯示用。
 * - POST /api/rooms/:code/join：加入，回傳第二位玩家的憑證。
 * - GET /api/rooms/:code/ws：WebSocket 連線。
 */
export async function handleRequest(request: Request, env: Env): Promise<Response> {
  try {
    return await route(request, env);
  } catch (error) {
    // 免費額度用完時，Durable Object 的操作會直接丟出錯誤；前端看到 unavailable 就顯示說明畫面
    console.error(error);
    return fail(503, 'unavailable');
  }
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === '/api/health') {
    return Response.json({ ok: true, protocolVersion: PROTOCOL_VERSION });
  }

  if (url.pathname === '/api/rooms') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    return createRoom(request, env);
  }

  const match = /^\/api\/rooms\/([^/]+)(?:\/(join|ws))?$/.exec(url.pathname);
  if (match) {
    const code = normalizeRoomCode(decodeURIComponent(match[1]!));
    if (!code) return fail(404, 'not-found');
    const room = env.ROOMS.get(env.ROOMS.idFromName(code));
    switch (match[2]) {
      case undefined: {
        if (request.method !== 'GET') return methodNotAllowed('GET');
        const summary = await room.summary();
        if (!summary) return fail(404, 'not-found');
        return Response.json({ ok: true, code, ...summary } satisfies RoomInfo);
      }
      case 'join': {
        if (request.method !== 'POST') return methodNotAllowed('POST');
        const body = await readJson(request);
        if (!body.ok) return body.response;
        const name = parseName((body.data as { name?: unknown } | null)?.name);
        if (!name) return fail(400, 'bad-name');
        const result = await room.join({ name });
        if (!result.ok) return fail(result.error === 'not-found' ? 404 : 409, result.error);
        return Response.json({ ok: true, code, seat: 1, token: result.token } satisfies RoomTicket);
      }
      case 'ws': {
        if (request.headers.get('Upgrade') !== 'websocket') return fail(426, 'upgrade-required');
        return room.fetch(request);
      }
    }
  }

  return fail(404, 'not-found');
}

/** 建房：產生代碼，撞到使用中的房間就換一個。 */
async function createRoom(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const data = body.data as { name?: unknown; profile?: unknown } | null;
  const name = parseName(data?.name);
  if (!name) return fail(400, 'bad-name');
  const profile = parseProfile(data?.profile);
  if (!profile) return fail(400, 'bad-profile');

  const rng = cryptoRng(crypto);
  for (let attempt = 0; attempt < 5; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++)
      code += ROOM_CODE_CHARS[rng.int(ROOM_CODE_CHARS.length)];
    const room = env.ROOMS.get(env.ROOMS.idFromName(code));
    const result = await room.create({ code, name, profile });
    if (result.ok) {
      return Response.json({ ok: true, code, seat: 0, token: result.token } satisfies RoomTicket, {
        status: 201,
      });
    }
  }
  throw new Error('連續五次產生的房間代碼都在使用中');
}

type JsonBody = { ok: true; data: unknown } | { ok: false; response: Response };

async function readJson(request: Request): Promise<JsonBody> {
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > BODY_MAX_BYTES) return { ok: false, response: fail(413, 'too-large') };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > BODY_MAX_BYTES) return { ok: false, response: fail(413, 'too-large') };
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, response: fail(400, 'bad-request') };
  }
}

function fail(status: number, error: HttpErrorCode): Response {
  return Response.json({ ok: false, error } satisfies HttpError, { status });
}

function methodNotAllowed(allow: string): Response {
  return Response.json({ ok: false, error: 'bad-request' } satisfies HttpError, {
    status: 405,
    headers: { Allow: allow },
  });
}
