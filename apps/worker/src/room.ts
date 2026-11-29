import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE_CODES,
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  IMAGE_MAX_BYTES,
  PROTOCOL_VERSION,
  cryptoRng,
  decodeImageFrame,
  encodeImageFrame,
  imageFrameId,
  seenImages,
  type ActionMessage,
  type HelloMessage,
  type RoomAction,
  type Seat,
  type ServerMessage,
  type TableProfile,
  type UploadError,
} from '@playmat/table-core';
import { parseClientMessage } from './parse';
import {
  DEFAULT_TIMING,
  act,
  createRoom,
  dropImages,
  imageProblem,
  isUploaded,
  joinRoom,
  markConnected,
  markDisconnected,
  nextDeadline,
  restoreRoom,
  roomViewFor,
  runDeadlines,
  seatOf,
  storeImage,
  tableViewFor,
  unusedImages,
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

/**
 * 每位玩家存在房間的卡圖總大小上限（bytes）。一副 60 種卡片的牌組約 10 MB，換過幾次牌組也夠。
 * 超過時先刪掉現在的牌組用不到的卡圖。
 */
const SEAT_IMAGES_MAX_BYTES = 48 * 1024 * 1024;

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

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

async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hashToken(token: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(token));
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
 * 卡圖一張存一列（見 docs/adr/0004），關房時跟房間一起刪除。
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
    this.room = row ? restoreRoom(JSON.parse(row.data) as RoomState) : null;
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
    const { seat } = attachmentOf(ws);
    if (typeof message !== 'string') {
      if (seat === null) ws.close(1008, 'hello first');
      else await this.receiveImage(ws, seat, message);
      return;
    }
    const parsed = parseClientMessage(message);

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
    if (parsed.message.type === 'images') {
      this.sendImages(ws, seat, parsed.message.ids);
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
    const next = markConnected(this.room, seat, now);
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
      // 牌桌操作通常只改牌桌；換手或結束時棋鐘也會變，要連房間一起送
      const roomChanged =
        action.type !== 'op' || next.phase !== before.phase || next.clock !== before.clock;
      if (roomChanged) this.broadcastRoom();
      this.broadcastTable(before);
    }
    if (!outcome.ok && outcome.error === 'setup-failed') {
      this.broadcast({ type: 'notice', code: 'setup-failed' });
    }
    this.send(ws, { type: 'result', id, error: outcome.ok ? null : outcome.error });
    if (next && next.phase !== before.phase) await this.syncAlarm();
  }

  /**
   * 收下一張上傳的卡圖：核對內容的 SHA-256 和識別碼相符、是現在的牌組用得到的，才存進 SQLite。
   * 存好了只把新的房間狀態送給上傳的人；對手只在這位玩家傳完全部卡圖時收到更新，
   * 看不出一共傳了幾張。
   */
  private async receiveImage(ws: WebSocket, seat: Seat, buffer: ArrayBuffer): Promise<void> {
    const fail = (id: string | null, error: UploadError) =>
      this.send(ws, { type: 'uploadFailed', id, error });
    const id = imageFrameId(buffer);
    if (!id) return fail(null, 'bad-image');
    const frame = decodeImageFrame(buffer);
    if (!frame) return fail(id, 'bad-image');
    if (frame.data.byteLength > IMAGE_MAX_BYTES) return fail(id, 'too-large');
    if ((await sha256Hex(frame.data)) !== id) return fail(id, 'bad-image');

    // 算雜湊的時候可能處理了別的訊息，從這裡開始用最新的狀態，到寫入都沒有 await
    const before = this.room;
    if (!before) return;
    const problem = imageProblem(before, seat, id);
    if (problem) return fail(id, problem);
    if (before.seats[seat]!.images.includes(id)) {
      this.sendRoom(seat);
      return;
    }

    let next = before;
    const drop: string[] = [];
    if (this.imageBytes(seat) + frame.data.byteLength > SEAT_IMAGES_MAX_BYTES) {
      drop.push(...unusedImages(before, seat));
      next = dropImages(before, seat, drop);
      const kept = this.imageBytes(seat) - this.imageBytes(seat, drop);
      if (kept + frame.data.byteLength > SEAT_IMAGES_MAX_BYTES) return fail(id, 'too-large');
    }
    next = storeImage(next, seat, id);
    try {
      this.ctx.storage.transactionSync(() => {
        const sql = this.ctx.storage.sql;
        for (const old of drop) sql.exec('DELETE FROM images WHERE seat = ? AND id = ?', seat, old);
        sql.exec(
          'INSERT OR REPLACE INTO images (seat, id, type, data) VALUES (?, ?, ?, ?)',
          seat,
          id,
          frame.type,
          frame.data,
        );
        this.room = next;
        this.save();
      });
    } catch (error) {
      // 存不進去（例如今天的免費額度用完了）：整筆交易取消，狀態還原
      console.error(error);
      this.room = before;
      return fail(id, 'unavailable');
    }
    const finished = isUploaded(next.seats[seat]) && !isUploaded(before.seats[seat]);
    if (finished || next.phase !== before.phase) this.broadcastRoom();
    else this.sendRoom(seat);
  }

  /** 對手要的卡圖：只給這位玩家已經看過正面的牌的卡圖，其他的回覆給不了。 */
  private sendImages(ws: WebSocket, seat: Seat, ids: readonly string[]): void {
    const room = this.room!;
    const owner = other(seat);
    const seen = room.table ? seenImages(room.table, seat, owner) : new Set<string>();
    const stored = new Set(room.seats[owner]?.images ?? []);
    const missing: string[] = [];
    for (const id of new Set(ids)) {
      const row =
        seen.has(id) && stored.has(id)
          ? this.ctx.storage.sql
              .exec<{ type: string; data: ArrayBuffer }>(
                'SELECT type, data FROM images WHERE seat = ? AND id = ?',
                owner,
                id,
              )
              .toArray()[0]
          : undefined;
      const frame = row ? encodeImageFrame(id, row.type, row.data) : null;
      if (!frame) {
        missing.push(id);
        continue;
      }
      try {
        ws.send(frame);
      } catch {
        return;
      }
    }
    if (missing.length > 0) this.send(ws, { type: 'imagesMissing', ids: missing });
  }

  /** 這位玩家存在房間的卡圖總大小；給了 only 就只算這幾張。 */
  private imageBytes(seat: Seat, only?: readonly string[]): number {
    const sql = this.ctx.storage.sql;
    if (!only) {
      return sql
        .exec<{ n: number }>(
          'SELECT COALESCE(SUM(length(data)), 0) AS n FROM images WHERE seat = ?',
          seat,
        )
        .one().n;
    }
    let total = 0;
    for (const id of only) {
      const row = sql
        .exec<{ n: number }>(
          'SELECT length(data) AS n FROM images WHERE seat = ? AND id = ?',
          seat,
          id,
        )
        .toArray()[0];
      total += row?.n ?? 0;
    }
    return total;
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
    const sql = this.ctx.storage.sql;
    sql.exec(
      'CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)',
    );
    sql.exec(
      'CREATE TABLE IF NOT EXISTS images (seat INTEGER NOT NULL, id TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (seat, id))',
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

  private sendRoom(seat: Seat): void {
    const room = this.room;
    if (!room?.seats[seat]) return;
    this.sendTo(seat, { type: 'room', room: roomViewFor(room, seat, this.timing, Date.now()) });
  }

  private broadcastRoom(): void {
    this.sendRoom(0);
    this.sendRoom(1);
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
