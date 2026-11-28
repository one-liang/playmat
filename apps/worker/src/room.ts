import { DurableObject } from 'cloudflare:workers';

/**
 * 每個房間一個 Durable Object（見 docs/adr/0002）。
 * 目前只是佔位，房間邏輯在 T11 實作。
 */
export class Room extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    return Response.json({ ok: false, error: 'not_implemented' }, { status: 501 });
  }
}
