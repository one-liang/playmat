import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE_CODES,
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  PROTOCOL_VERSION,
  cryptoRng,
  type ActionMessage,
  type HelloMessage,
  type RoomAction,
  type Seat,
  type ServerMessage,
  type TableProfile,
} from '@playmat/table-core';
import { parseClientMessage } from './parse';
import {
  DEFAULT_TIMING,
  act,
  createRoom,
  joinRoom,
  markConnected,
  markDisconnected,
  nextDeadline,
  roomViewFor,
  runDeadlines,
  seatOf,
  tableViewFor,
  type RoomState,
  type RoomTiming,
} from './room-state';

/** 存在每條 WebSocket 上的身分；休眠醒來後還在。還沒通過 hello 時 seat 是 null。 */
interface Attachment {
  seat: Seat | null;
}

export type CreateRoomResult = { ok: true; token: string } | { ok: false; error: 'taken' };
export type JoinRoomResult =
  { ok: true; token: string } | { ok: false; error: 'not-found' | 'room-full' };
export interface RoomSummary {
  profileName: string;
  host: string;
  full: boolean;
}

/**
 * 沒有任何期限要等時，還是每小時醒來檢查一次。
 * 部署新版會切斷所有連線、而且不會通知物件，靠這個發現沒人在線上，開始關房的倒數。
 */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** 房間憑證：24 bytes 的密碼學等級亂數。 */
function newToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(24)));
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 測試可以用環境變數縮短期限；正式環境沒有設定，用預設值。 */
function timingFrom(env: Env): RoomTiming {
  const vars = env as unknown as Record<string, unknown>;
  const ms = (name: string, fallback: number) => {
    const n = Number(vars[name]);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return {
    forfeitMs: ms('ROOM_FORFEIT_MS', DEFAULT_TIMING.forfeitMs),
    closeMs: ms('ROOM_CLOSE_MS', DEFAULT_TIMING.closeMs),
  };
}

function attachmentOf(ws: WebSocket): Attachment {
  return (ws.deserializeAttachment() as Attachment | null) ?? { seat: null };
}

/**
 * 每個房間一個 Durable Object，名稱就是房間代碼（見 docs/adr/0002）。
 * 房間的規則在 room-state.ts；這裡負責存進 SQLite、收發 WebSocket、排 Alarm。
 * 整個房間存成 SQLite 裡的一列，每個操作只寫這一列。
 */
export class Room extends DurableObject<Env> {
  private room: RoomState | null;
  private tableReady = false;
  private readonly timing: RoomTiming;
  private readonly rng = cryptoRng(crypto);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.timing = timingFrom(env);
    this.ensureTable();
    const row = ctx.storage.sql
      .exec<{ data: string }>('SELECT data FROM room WHERE id = 1')
      .toArray()[0];
    this.room = row ? (JSON.parse(row.data) as RoomState) : null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT_PING, HEARTBEAT_PONG));
  }

  // ---- 給 Worker 呼叫的方法 ----

  async create(input: {
    code: string;
    name: string;
    profile: TableProfile;
  }): Promise<CreateRoomResult> {
    const token = newToken();
    const tokenHash = await hashToken(token);
    // 從這裡開始到寫入都沒有 await，不會跟同時進來的請求交錯
    if (this.room) return { ok: false, error: 'taken' };
    this.room = createRoom({ ...input, tokenHash, now: Date.now() });
    this.save();
    await this.syncAlarm();
    return { ok: true, token };
  }

  async join(input: { name: string }): Promise<JoinRoomResult> {
    const token = newToken();
    const tokenHash = await hashToken(token);
    if (!this.room) return { ok: false, error: 'not-found' };
    const result = joinRoom(this.room, input.name, tokenHash, Date.now());
    if (!result.ok) return result;
    this.room = result.state;
    this.save();
    this.broadcastRoom();
    await this.syncAlarm();
    return { ok: true, token };
  }

  async summary(): Promise<RoomSummary | null> {
    if (!this.room) return null;
    return {
      profileName: this.room.profile.name,
      host: this.room.seats[0].name,
      full: this.room.seats[1] !== null,
    };
  }

  /** 只處理 WebSocket 升級；身分在連上之後用 hello 訊息確認。 */
  override async fetch(request: Request): Promise<Response> {
    if (!this.room) return Response.json({ ok: false, error: 'not-found' }, { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') {
      return Response.json({ ok: false, error: 'upgrade-required' }, { status: 426 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ seat: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- WebSocket ----

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.room) {
      ws.close(CLOSE_CODES.roomClosed, 'room closed');
      return;
    }
    if (typeof message !== 'string') {
      ws.close(1003, 'text only');
      return;
    }
    const parsed = parseClientMessage(message);
    const { seat } = attachmentOf(ws);

    if (seat === null) {
      if (parsed.ok && parsed.message.type === 'hello') await this.hello(ws, parsed.message);
      else ws.close(1008, 'hello first');
      return;
    }
    if (!parsed.ok || parsed.message.type === 'hello') {
      const id = parsed.ok ? null : parsed.id;
      if (id === null) ws.close(1008, 'bad message');
      else this.send(ws, { type: 'result', id, error: 'bad-message' });
      return;
    }
    await this.handleAction(ws, seat, parsed.message);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      // 回應對方的關閉；執行環境已經自動回應過時會丟出錯誤，略過即可
      ws.close(1000, 'bye');
    } catch {
      // 已經關掉了
    }
    await this.socketGone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.socketGone(ws);
  }

  // ---- Alarm ----

  override async alarm(): Promise<void> {
    if (!this.room) return;
    const now = Date.now();
    this.reconcile(now);
    const before = this.room;
    const result = runDeadlines(before, now, this.timing);
    if (result.closed) {
      await this.closeRoom();
      return;
    }
    if (result.state !== before) {
      this.room = result.state;
      this.save();
      this.broadcastTable(before);
      this.broadcastRoom();
    }
    await this.syncAlarm();
  }

  // ---- 內部 ----

  private async hello(ws: WebSocket, hello: HelloMessage): Promise<void> {
    if (hello.protocol !== PROTOCOL_VERSION) {
      ws.close(CLOSE_CODES.protocolMismatch, 'protocol mismatch');
      return;
    }
    const tokenHash = await hashToken(hello.token);
    if (!this.room) {
      ws.close(CLOSE_CODES.roomClosed, 'room closed');
      return;
    }
    const seat = seatOf(this.room, tokenHash);
    if (seat === null) {
      ws.close(CLOSE_CODES.badToken, 'bad token');
      return;
    }
    // 先標上身分再關掉舊分頁的連線，舊連線關閉時才不會把這位玩家當成離開
    ws.serializeAttachment({ seat } satisfies Attachment);
    for (const old of this.socketsOf(seat)) {
      if (old !== ws) old.close(CLOSE_CODES.replaced, 'replaced');
    }
    const now = Date.now();
    this.reconcile(now);
    const next = markConnected(this.room, seat);
    if (next !== this.room) {
      this.room = next;
      this.save();
    }
    this.send(ws, { type: 'welcome', seat });
    this.broadcastRoom();
    const view = tableViewFor(this.room, seat, 0);
    if (view) this.send(ws, { type: 'table', view, logFrom: 0 });
    await this.syncAlarm();
  }

  private async handleAction(ws: WebSocket, seat: Seat, message: ActionMessage): Promise<void> {
    const before = this.room!;
    const { id, ...action } = message;
    const outcome = act(before, seat, action as RoomAction, this.rng, Date.now());
    const next = outcome.state;
    if (next && next !== before) {
      this.room = next;
      try {
        this.save();
      } catch (error) {
        // 存不進去（例如今天的免費額度用完了）：當作沒發生，狀態還原
        console.error(error);
        this.room = before;
        this.send(ws, { type: 'result', id, error: 'unavailable' });
        return;
      }
      if (action.type !== 'op' || next.phase !== before.phase) this.broadcastRoom();
      this.broadcastTable(before);
    }
    if (!outcome.ok && outcome.error === 'setup-failed') {
      this.broadcast({ type: 'notice', code: 'setup-failed' });
    }
    this.send(ws, { type: 'result', id, error: outcome.ok ? null : outcome.error });
    if (next && next.phase !== before.phase) await this.syncAlarm();
  }

  private async socketGone(ws: WebSocket): Promise<void> {
    const { seat } = attachmentOf(ws);
    if (seat === null || !this.room) return;
    if (this.socketsOf(seat).some((w) => w !== ws)) return;
    const next = markDisconnected(this.room, seat, Date.now());
    if (next === this.room) return;
    this.room = next;
    this.save();
    this.broadcastRoom();
    await this.syncAlarm();
  }

  /** 標成在線上、但其實已經沒有連線的玩家（例如部署新版切斷了連線），補記成離開。 */
  private reconcile(now: number): void {
    if (!this.room) return;
    let next = this.room;
    for (const seat of [0, 1] as const) {
      if (next.seats[seat]?.leftAt === null && this.socketsOf(seat).length === 0) {
        next = markDisconnected(next, seat, now);
      }
    }
    if (next !== this.room) {
      this.room = next;
      this.save();
    }
  }

  private async closeRoom(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(CLOSE_CODES.roomClosed, 'room closed');
      } catch {
        // 已經關掉的連線
      }
    }
    this.room = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.tableReady = false;
  }

  /** Alarm 一次只能排一個：排最近的期限；沒有期限時保留還沒到的那個，或排下一次例行檢查。 */
  private async syncAlarm(): Promise<void> {
    const storage = this.ctx.storage;
    if (!this.room) {
      await storage.deleteAlarm();
      return;
    }
    const now = Date.now();
    const due = nextDeadline(this.room, this.timing);
    const current = await storage.getAlarm();
    const target = due ?? (current !== null && current > now ? current : now + CHECK_INTERVAL_MS);
    if (current !== target) await storage.setAlarm(target);
  }

  private ensureTable(): void {
    if (this.tableReady) return;
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)',
    );
    this.tableReady = true;
  }

  private save(): void {
    if (!this.room) return;
    this.ensureTable();
    this.ctx.storage.sql.exec(
      'INSERT INTO room (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      JSON.stringify(this.room),
    );
  }

  /** 某位玩家目前開著的連線（通過 hello 的）。 */
  private socketsOf(seat: Seat): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN && attachmentOf(ws).seat === seat);
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // 連線剛好斷了；斷線會另外處理
    }
  }

  private sendTo(seat: Seat, message: ServerMessage): void {
    for (const ws of this.socketsOf(seat)) this.send(ws, message);
  }

  private broadcast(message: ServerMessage): void {
    this.sendTo(0, message);
    this.sendTo(1, message);
  }

  private broadcastRoom(): void {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    for (const seat of [0, 1] as const) {
      if (room.seats[seat])
        this.sendTo(seat, { type: 'room', room: roomViewFor(room, seat, this.timing, now) });
    }
  }

  /**
   * 牌桌有變時推給雙方。同一張牌桌只送新增的紀錄；新的一局（之前沒有牌桌）整份送。
   * 換局一定會先回到沒有牌桌的階段，所以「之前有牌桌」就代表是同一局。
   */
  private broadcastTable(before: RoomState): void {
    const room = this.room;
    if (!room?.table || room.table === before.table) return;
    const logFrom = before.table ? before.table.log.length : 0;
    for (const seat of [0, 1] as const) {
      const view = tableViewFor(room, seat, logFrom);
      if (view) this.sendTo(seat, { type: 'table', view, logFrom });
    }
  }
}
