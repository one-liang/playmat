/**
 * 房間的 HTTP 請求：建房、查房間資料、加入。
 * 免費額度用完時 Cloudflare 會回 1027 錯誤頁（429）或 503，當成 unavailable；
 * 其他 5xx（例如 502、504）多半是暫時的，當成連不上，讓連線繼續重試。
 */
import type { CreateRoomRequest, HttpErrorCode, RoomInfo, RoomTicket } from '@playmat/table-core';

export type ApiError = HttpErrorCode | 'network';
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

async function call<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    return { ok: false, error: 'network' };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // 不是 JSON：多半是 Cloudflare 的錯誤頁
  }
  const data = body as ({ ok?: boolean; error?: HttpErrorCode } & T) | null;
  if (res.ok && data?.ok) return { ok: true, data };
  if (data?.error) return { ok: false, error: data.error };
  if (res.status === 429 || res.status === 503) return { ok: false, error: 'unavailable' };
  return { ok: false, error: 'network' };
}

function post<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  return call<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function createRoom(request: CreateRoomRequest): Promise<ApiResult<RoomTicket>> {
  return post('/api/rooms', request);
}

export function roomInfo(code: string): Promise<ApiResult<RoomInfo>> {
  return call(`/api/rooms/${encodeURIComponent(code)}`);
}

export function joinRoom(code: string, name: string): Promise<ApiResult<RoomTicket>> {
  return post(`/api/rooms/${encodeURIComponent(code)}/join`, { name });
}

/** WebSocket 的網址：跟頁面同一個網域，https 對應 wss。 */
export function socketUrl(code: string, location: Pick<Location, 'protocol' | 'host'>): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}/api/rooms/${encodeURIComponent(code)}/ws`;
}

/** 分享給對手的連結。 */
export function shareUrl(code: string, location: Pick<Location, 'origin' | 'pathname'>): string {
  return `${location.origin}${location.pathname}#/room/${code}`;
}
