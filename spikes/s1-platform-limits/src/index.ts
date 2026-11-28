import { DurableObject } from 'cloudflare:workers';
import {
  apply,
  createTable,
  deserialize,
  projectFor,
  runSetup,
  seededRng,
  serialize,
  type Operation,
  type PlayerInput,
  type Seat,
  type TableProfile,
  type TableState,
} from '@playmat/table-core';

/**
 * S1 的實驗用 Worker：實測 Cloudflare 免費方案的限制，結果寫在 docs/adr/0002。
 * 只在量測時由 .github/workflows/spike-s1.yml 部署，量完就刪除，不是產品的一部分。
 */

/**
 * 固定份量的純運算。Worker 裡的時鐘在純運算時不會前進，量不到自己花了多少 CPU，
 * 所以用迭代次數表示運算量，再由量測腳本在 Node 換算成毫秒。
 */
export function burn(n: number): number {
  let x = 1;
  for (let i = 0; i < n; i++) x = (Math.imul(x, 1103515245) + 12345) | 0;
  return x;
}

const PROFILE: TableProfile = {
  id: 'spike',
  name: '實測',
  layout: {
    grid: { cols: 12, rows: 5 },
    deckZoneId: 'deck',
    zones: [
      { id: 'field', kind: 'free', name: '自由區', face: 'both', rect: { x: 0, y: 0, w: 8, h: 4 } },
      {
        id: 'prizes',
        kind: 'pile',
        name: '蓋牌堆',
        face: 'none',
        rect: { x: 8, y: 0, w: 2, h: 2 },
      },
      { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 10, y: 0, w: 2, h: 2 } },
      {
        id: 'discard',
        kind: 'pile',
        name: '棄牌區',
        face: 'both',
        rect: { x: 10, y: 2, w: 2, h: 2 },
      },
      {
        id: 'hand',
        kind: 'hand',
        name: '手牌區',
        face: 'owner',
        rect: { x: 0, y: 4, w: 12, h: 1 },
      },
    ],
  },
  deckRules: {},
  setup: [
    { kind: 'shuffle' },
    { kind: 'draw', count: 7 },
    { kind: 'deal', count: 6, zoneId: 'prizes', face: 'none' },
  ],
};

function deck(name: string): PlayerInput {
  return {
    name,
    back: null,
    cards: Array.from({ length: 15 }, (_, i) => ({
      cardId: `${name}-card-${i}`,
      name: `卡片 ${i}`,
      count: 4,
    })),
  };
}

function must<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`操作被拒絕：${JSON.stringify(result)}`);
  return result as Extract<T, { ok: true }>;
}

/** 模擬打了一段時間的對局：雙方各 60 張牌、場上各有幾張牌、紀錄裡有 300 多筆操作。 */
function midGame(): TableState {
  const rng = seededRng(1);
  let state = must(runSetup(createTable(PROFILE, [deck('a'), deck('b')], rng), rng, 0)).state;
  for (const seat of [0, 1] as Seat[]) {
    for (let i = 0; i < 4; i++) {
      const hand = state.players[seat].zones.hand;
      const card = hand?.kind === 'hand' ? hand.cards[0] : undefined;
      if (!card) break;
      const op: Operation = {
        type: 'move',
        card: { id: card },
        to: { zone: 'field', x: i / 5, y: 0.5 },
      };
      state = must(apply(state, seat, op, rng)).state;
    }
  }
  const filler: Operation[] = [
    { type: 'coin' },
    { type: 'die', sides: 6 },
    { type: 'shuffle', zone: 'deck' },
  ];
  for (let i = 0; i < 300; i++) {
    state = must(apply(state, (i % 2) as Seat, filler[i % filler.length]!, rng)).state;
  }
  return state;
}

/**
 * 伺服器處理一個操作最壞的情況：剛從休眠醒來，要先從快照還原，
 * 再套用操作、算出雙方各自的投影、轉成要送出的文字，最後存一份新快照。
 */
function runOps(snapshot: string, n: number) {
  const rng = seededRng(7);
  let bytes = 0;
  for (let i = 0; i < n; i++) {
    const state = deserialize(snapshot);
    const next = must(apply(state, 0, { type: 'draw', count: 1 }, rng)).state;
    bytes +=
      JSON.stringify(projectFor(next, 0)).length + JSON.stringify(projectFor(next, 1)).length;
    bytes += serialize(next).length;
  }
  return { n, bytes };
}

function num(url: URL, key: string): number {
  const value = Number(url.searchParams.get(key) ?? '0');
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);

    if (url.pathname === '/health') return json({ ok: true });
    if (url.pathname === '/cpu') return json({ ok: true, x: burn(num(url, 'n')) });
    if (url.pathname === '/ops')
      return json({ ok: true, ...runOps(await request.text(), num(url, 'n')) });

    if (parts[0] === 'do' && parts[1]) {
      const stub = env.PROBES.get(env.PROBES.idFromName(parts[1]));
      const inner = new URL(url);
      inner.pathname = `/${parts.slice(2).join('/')}`;
      try {
        return await stub.fetch(new Request(inner, request));
      } catch (error) {
        return json({ ok: false, error: String(error) }, 500);
      }
    }

    return json({ ok: false, error: 'not_found' }, 404);
  },
} satisfies ExportedHandler<Env>;

interface Attachment {
  joinedAt: number;
  label: string | null;
}

/** 量測用的 Durable Object。每次建構都換一個 instance，用來判斷有沒有休眠過。 */
export class Probe extends DurableObject<Env> {
  private readonly instance = crypto.randomUUID();
  private readonly startedAt = Date.now();
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS blobs (k TEXT PRIMARY KEY, v)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS wakes (at INTEGER, instance TEXT)');
    this.sql.exec('INSERT INTO wakes (at, instance) VALUES (?, ?)', this.startedAt, this.instance);
    // 自動回應不會喚醒物件，用來測心跳要不要自己處理
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('auto-ping', 'auto-pong'));
  }

  private identity() {
    const wakes = this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM wakes').one().n;
    return { instance: this.instance, startedAt: this.startedAt, wakes };
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    switch (url.pathname) {
      case '/ws': {
        const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
        this.ctx.acceptWebSocket(server);
        const attachment: Attachment = {
          joinedAt: Date.now(),
          label: url.searchParams.get('label'),
        };
        server.serializeAttachment(attachment);
        return new Response(null, { status: 101, webSocket: client });
      }
      case '/cpu':
        return json({ ok: true, x: burn(num(url, 'n')) });
      case '/snapshot':
        return new Response(serialize(midGame()));
      case '/ops':
        return json({ ok: true, ...runOps(await request.text(), num(url, 'n')) });
      case '/blob':
        return json(await this.blob(num(url, 'bytes'), url.searchParams.get('mode') ?? 'sql'));
      case '/reset':
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.deleteAll();
        return json({ ok: true });
      default:
        return json({ ok: false, error: 'not_found' }, 404);
    }
  }

  /** 寫入一筆指定大小的資料再讀回來，回傳成功與否和讀回的長度。 */
  private async blob(bytes: number, mode: string) {
    try {
      if (mode === 'text') {
        this.sql.exec(
          'INSERT OR REPLACE INTO blobs (k, v) VALUES (?, ?)',
          'probe',
          'x'.repeat(bytes),
        );
      } else {
        const value = new Uint8Array(bytes);
        for (let i = 0; i < bytes; i += 997) value[i] = i & 0xff;
        if (mode === 'kv') {
          await this.ctx.storage.put('probe', value);
          const back = await this.ctx.storage.get<Uint8Array>('probe');
          await this.ctx.storage.delete('probe');
          return { ok: true, readBack: back?.byteLength ?? 0 };
        }
        this.sql.exec('INSERT OR REPLACE INTO blobs (k, v) VALUES (?, ?)', 'probe', value.buffer);
      }
      const row = this.sql
        .exec<{ n: number }>('SELECT length(v) AS n FROM blobs WHERE k = ?', 'probe')
        .one();
      this.sql.exec('DELETE FROM blobs WHERE k = ?', 'probe');
      return { ok: true, readBack: row.n };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') {
      ws.send(JSON.stringify({ type: 'bin', bytes: message.byteLength }));
      return;
    }
    const msg = JSON.parse(message) as { type: string; seq?: number; ms?: number; n?: number };
    if (msg.type === 'ping') {
      ws.send(
        JSON.stringify({
          type: 'pong',
          seq: msg.seq,
          ...this.identity(),
          attachment: ws.deserializeAttachment() as Attachment,
          sockets: this.ctx.getWebSockets().length,
        }),
      );
    } else if (msg.type === 'alarm') {
      const at = Date.now() + (msg.ms ?? 0);
      await this.ctx.storage.put('alarmAt', at);
      await this.ctx.storage.setAlarm(at);
      ws.send(JSON.stringify({ type: 'alarm-set', seq: msg.seq, at, ...this.identity() }));
    } else if (msg.type === 'cpu') {
      ws.send(JSON.stringify({ type: 'cpu', seq: msg.seq, x: burn(msg.n ?? 0) }));
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // 對方已經關掉了
    }
  }

  override async alarm(info?: AlarmInvocationInfo) {
    const fired = Date.now();
    const scheduled = (await this.ctx.storage.get<number>('alarmAt')) ?? 0;
    const payload = JSON.stringify({
      type: 'alarm',
      scheduled,
      fired,
      late: fired - scheduled,
      retryCount: info?.retryCount ?? 0,
      ...this.identity(),
    });
    for (const ws of this.ctx.getWebSockets()) ws.send(payload);
  }
}
