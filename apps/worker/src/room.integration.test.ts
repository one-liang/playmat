/**
 * 房間的整合測試：用 wrangler 的測試伺服器在本機跑真的 Worker 和 Durable Object，
 * 透過 HTTP 和 WebSocket 走完整的流程。期限用環境變數縮短，Alarm 照真實時間觸發。
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import {
  CLOSE_CODES,
  PROTOCOL_VERSION,
  decodeImageFrame,
  encodeImageFrame,
  type ActionError,
  type ImageFrame,
  type PlayerView,
  type RoomAction,
  type RoomTicket,
  type RoomView,
  type ServerMessage,
} from '@playmat/table-core';
import {
  guestDeck,
  guestImages,
  hostDeck,
  hostImages,
  images,
  profile,
  type FixtureImage,
} from './test-fixtures';

const FORFEIT_MS = 1500;
const CLOSE_MS = 2500;

// wrangler.jsonc 的 assets 指向前端的建置結果；CI 跑測試時還沒建置，先放一個空資料夾
mkdirSync(fileURLToPath(new URL('../../web/dist', import.meta.url)), { recursive: true });

const server = createTestHarness({
  root: fileURLToPath(new URL('..', import.meta.url)),
  workers: [
    {
      configPath: './wrangler.jsonc',
      vars: { ROOM_FORFEIT_MS: String(FORFEIT_MS), ROOM_CLOSE_MS: String(CLOSE_MS) },
    },
  ],
});
let base: URL;

beforeAll(async () => {
  base = (await server.listen()).url;
}, 60_000);

afterAll(async () => {
  await server.close();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function post(path: string, body: unknown) {
  return server.fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function createRoom(name = '小安'): Promise<RoomTicket> {
  const res = await post('/api/rooms', { name, profile });
  expect(res.status).toBe(201);
  return (await res.json()) as RoomTicket;
}

async function joinRoom(code: string, name = '阿博'): Promise<RoomTicket> {
  const res = await post(`/api/rooms/${code}/join`, { name });
  expect(res.status).toBe(200);
  return (await res.json()) as RoomTicket;
}

/** 一條 WebSocket 連線：收到的訊息排隊，測試用 next() 依序等。 */
class Client {
  private readonly queue: ServerMessage[] = [];
  /** 收到的卡圖（二進位訊息）。 */
  readonly frames: ImageFrame[] = [];
  private waiters: (() => void)[] = [];
  private nextId = 1;
  closed: { code: number; reason: string } | null = null;
  readonly ws: WebSocket;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.addEventListener('message', (e) => {
      if (e.data instanceof ArrayBuffer) {
        const frame = decodeImageFrame(e.data);
        if (frame) this.frames.push(frame);
      } else if (typeof e.data === 'string' && e.data !== 'pong') {
        this.queue.push(JSON.parse(e.data) as ServerMessage);
      }
      this.wake();
    });
    ws.addEventListener('close', (e) => {
      this.closed = { code: e.code, reason: e.reason };
      this.wake();
    });
  }

  private wake() {
    const waiters = this.waiters;
    this.waiters = [];
    for (const w of waiters) w();
  }

  static async open(code: string): Promise<Client> {
    const url = new URL(`/api/rooms/${code}/ws`, base);
    url.protocol = url.protocol.replace('http', 'ws');
    const ws = new WebSocket(url);
    const client = new Client(ws);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error('WebSocket 連不上')), { once: true });
    });
    clients.push(client);
    return client;
  }

  /** 連上並送出 hello，等到 welcome。 */
  static async connect(ticket: RoomTicket): Promise<Client> {
    const client = await Client.open(ticket.code);
    client.sendRaw({ type: 'hello', protocol: PROTOCOL_VERSION, token: ticket.token });
    const welcome = await client.next('welcome');
    expect(welcome.seat).toBe(ticket.seat);
    return client;
  }

  sendRaw(data: unknown) {
    this.ws.send(typeof data === 'string' ? data : JSON.stringify(data));
  }

  /** 上傳一張卡圖，等到房間狀態裡不再缺這張。 */
  async upload(image: FixtureImage): Promise<RoomView> {
    this.ws.send(encodeImageFrame(image.id, image.type, image.data)!);
    return this.room((r) => r.upload !== null && !r.upload.missing.includes(image.id));
  }

  async uploadAll(list: readonly FixtureImage[]): Promise<void> {
    for (const image of list) await this.upload(image);
  }

  /** 等到收到這張卡圖。 */
  async frame(id: string, timeoutMs = 5000): Promise<ImageFrame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.frames.find((f) => f.id === id);
      if (found) return found;
      if (Date.now() > deadline) throw new Error('等不到卡圖');
      await sleep(20);
    }
  }

  /** 送出一個動作，等到它的 result。 */
  async act(action: RoomAction): Promise<ActionError | null> {
    const id = this.nextId++;
    this.sendRaw({ ...action, id });
    const result = await this.next('result', (m) => m.id === id);
    return result.error;
  }

  /**
   * 等下一則這個種類、符合條件的訊息。同種類但不符合的舊訊息丟掉（房間狀態每次都是完整的一份），
   * 其他種類的訊息留著給之後的 next()，例如等 result 時先到的 table 不會不見。
   */
  async next<T extends ServerMessage['type']>(
    type: T,
    match: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true,
    timeoutMs = 5000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      for (let i = 0; i < this.queue.length;) {
        const m = this.queue[i]!;
        if (m.type !== type) {
          i++;
          continue;
        }
        this.queue.splice(i, 1);
        if (match(m as Extract<ServerMessage, { type: T }>)) {
          return m as Extract<ServerMessage, { type: T }>;
        }
      }
      if (this.closed) throw new Error(`連線已關閉（${this.closed.code}），沒等到 ${type}`);
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`等不到 ${type}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  async room(match: (r: RoomView) => boolean = () => true, timeoutMs?: number): Promise<RoomView> {
    return (await this.next('room', (m) => match(m.room), timeoutMs)).room;
  }

  async table(): Promise<{ view: PlayerView; logFrom: number }> {
    return this.next('table');
  }

  async waitClosed(timeoutMs = 5000): Promise<{ code: number; reason: string }> {
    const deadline = Date.now() + timeoutMs;
    while (!this.closed) {
      if (Date.now() > deadline) throw new Error('連線沒有被關閉');
      await sleep(20);
    }
    return this.closed;
  }

  close() {
    this.ws.close(1000);
  }
}

const clients: Client[] = [];
afterEach(() => {
  for (const c of clients.splice(0)) if (!c.closed) c.close();
});

/** 建房、加入、雙方連上、選牌組。 */
async function lobby() {
  const hostTicket = await createRoom();
  const guestTicket = await joinRoom(hostTicket.code);
  const host = await Client.connect(hostTicket);
  const guest = await Client.connect(guestTicket);
  expect(await host.act({ type: 'deck', deck: hostDeck })).toBeNull();
  expect(await guest.act({ type: 'deck', deck: guestDeck })).toBeNull();
  return { hostTicket, guestTicket, host, guest };
}

/** 選牌組、準備好了、傳卡圖、猜硬幣、勝方選自己先攻。給了 clockMinutes 就先由房主設定棋鐘。 */
async function startGame(options: { clockMinutes?: number } = {}) {
  const { hostTicket, guestTicket, host, guest } = await lobby();
  if (options.clockMinutes) {
    expect(await host.act({ type: 'clock', minutes: options.clockMinutes })).toBeNull();
  }
  expect(await host.act({ type: 'ready', ready: true })).toBeNull();
  expect(await guest.act({ type: 'ready', ready: true })).toBeNull();
  await host.uploadAll(hostImages);
  await guest.uploadAll(guestImages);
  // 最後一張傳完時雙方都會收到進入猜硬幣的房間狀態；對手那份已經被 upload 用掉了，看房主的
  await host.room((r) => r.phase === 'toss');
  expect(await guest.act({ type: 'callCoin', call: 'heads' })).toBeNull();
  const room = await host.room((r) => r.phase === 'choose');
  const winner = room.toss!.winner === 0 ? host : guest;
  expect(await winner.act({ type: 'chooseFirst', first: true })).toBeNull();
  const started = await host.room((r) => r.phase === 'playing');
  await guest.room((r) => r.phase === 'playing');
  const hostTable = await host.table();
  const guestTable = await guest.table();
  return { hostTicket, guestTicket, host, guest, hostTable, guestTable, started };
}

describe('建房與加入', () => {
  it('建房拿到 6 碼代碼，加入前看得到房間資料，第三個人進不來', async () => {
    const ticket = await createRoom();
    expect(ticket).toMatchObject({ ok: true, seat: 0 });
    expect(ticket.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(ticket.token.length).toBeGreaterThanOrEqual(32);

    const info = await server.fetch(`/api/rooms/${ticket.code.toLowerCase()}`);
    expect(await info.json()).toEqual({
      ok: true,
      code: ticket.code,
      profileName: profile.name,
      host: '小安',
      full: false,
    });

    await joinRoom(ticket.code);
    const third = await post(`/api/rooms/${ticket.code}/join`, { name: '路人' });
    expect(third.status).toBe(409);
    expect(await third.json()).toEqual({ ok: false, error: 'room-full' });
  });

  it('暱稱、設定檔、房間代碼不對時拒絕', async () => {
    expect((await post('/api/rooms', { name: '', profile })).status).toBe(400);
    expect((await post('/api/rooms', { name: '小安', profile: { id: 'x' } })).status).toBe(400);
    expect((await post('/api/rooms', 'not json')).status).toBe(400);
    expect((await server.fetch('/api/rooms/ZZZZZZ')).status).toBe(404);
    expect((await post('/api/rooms/ZZZZZZ/join', { name: '阿博' })).status).toBe(404);
    expect((await server.fetch('/api/rooms', { method: 'GET' })).status).toBe(405);
  });

  it('建房請求太大時拒絕', async () => {
    const res = await post('/api/rooms', { name: '小安', profile, pad: 'x'.repeat(70 * 1024) });
    expect(res.status).toBe(413);
  });
});

describe('連線與身分', () => {
  it('第一則訊息不是 hello 就關閉連線', async () => {
    const { code } = await createRoom();
    const client = await Client.open(code);
    client.sendRaw({ type: 'ready', id: 1, ready: true });
    expect((await client.waitClosed()).code).toBe(1008);
  });

  it('憑證不對或協定版本不一致時關閉連線', async () => {
    const { code, token } = await createRoom();
    const bad = await Client.open(code);
    bad.sendRaw({ type: 'hello', protocol: PROTOCOL_VERSION, token: 'wrong' });
    expect((await bad.waitClosed()).code).toBe(CLOSE_CODES.badToken);

    const old = await Client.open(code);
    old.sendRaw({ type: 'hello', protocol: PROTOCOL_VERSION + 1, token });
    expect((await old.waitClosed()).code).toBe(CLOSE_CODES.protocolMismatch);
  });

  it('同一位玩家開第二個分頁時，舊的連線被關閉', async () => {
    const ticket = await createRoom();
    const first = await Client.connect(ticket);
    const second = await Client.connect(ticket);
    expect((await first.waitClosed()).code).toBe(CLOSE_CODES.replaced);
    const room = await second.room();
    expect(room.players[0].connected).toBe(true);
  });

  it('對手加入和連上時，房主收到房間更新', async () => {
    const ticket = await createRoom();
    const host = await Client.connect(ticket);
    expect((await host.room()).players[1]).toBeNull();
    const guestTicket = await joinRoom(ticket.code);
    expect((await host.room((r) => r.players[1] !== null)).players[1]).toMatchObject({
      name: '阿博',
      connected: false,
    });
    await Client.connect(guestTicket);
    await host.room((r) => r.players[1]?.connected === true);
  });

  it('格式不對的動作回覆 bad-message，連線保持', async () => {
    const host = await Client.connect(await createRoom());
    host.sendRaw({ type: 'op', id: 99, op: { type: 'forfeit' } });
    expect((await host.next('result', (m) => m.id === 99)).error).toBe('bad-message');
    expect(await host.act({ type: 'ready', ready: false })).toBeNull();
  });
});

describe('對局', () => {
  it('開局後雙方各自只看得到自己的手牌', async () => {
    const { hostTable, guestTable } = await startGame();
    expect(hostTable.logFrom).toBe(0);
    const hostHand = hostTable.view.players[0].zones.hand!;
    expect(hostHand.kind === 'hand' && hostHand.cards.length).toBe(3);
    expect(hostHand.kind === 'hand' && hostHand.cards.every((c) => !c.hidden)).toBe(true);
    const text = JSON.stringify(hostTable.view);
    expect(text).not.toContain(images.rock.id);
    expect(JSON.stringify(guestTable.view)).not.toContain(images.fire.id);
  });

  it('操作套用後推給雙方，只帶新增的紀錄', async () => {
    const { host, guest, hostTable } = await startGame();
    const before = hostTable.view.log.length;
    expect(await host.act({ type: 'op', op: { type: 'draw', count: 1 } })).toBeNull();

    const mine = await host.table();
    const theirs = await guest.table();
    expect(mine.logFrom).toBe(before);
    expect(theirs.logFrom).toBe(before);
    expect(mine.view.log).toHaveLength(1);
    const entry = theirs.view.log[0]!;
    expect(entry.event.type).toBe('draw');
    // 對手只知道抽了一張，看不到是什麼
    expect(entry.event.type === 'draw' && entry.event.cards[0]?.hidden).toBe(true);
  });

  it('table-core 拒絕的操作回覆原因，牌桌不變', async () => {
    const { guest } = await startGame();
    expect(await guest.act({ type: 'op', op: { type: 'draw', count: 99 } })).toBe(
      'not-enough-cards',
    );
    expect(await guest.act({ type: 'deck', deck: guestDeck })).toBe('wrong-phase');
  });

  it('認輸後記比分，雙方都按再來一局就回到選牌組', async () => {
    const { host, guest } = await startGame();
    expect(await guest.act({ type: 'op', op: { type: 'concede' } })).toBeNull();
    const ended = await host.room((r) => r.phase === 'ended');
    expect(ended.score).toEqual([1, 0]);

    expect(await host.act({ type: 'rematch' })).toBeNull();
    expect(await guest.act({ type: 'rematch' })).toBeNull();
    const lobby = await guest.room((r) => r.phase === 'lobby');
    expect(lobby).toMatchObject({ game: 2, score: [1, 0], toss: null });
    expect(lobby.players[0].deck).toEqual({ total: 6, ok: true });

    // 牌組沒換，卡圖還在房間裡，不必重傳
    expect(lobby.upload).toEqual({ total: 1, missing: [] });
    expect(await host.act({ type: 'ready', ready: true })).toBeNull();
    expect(await guest.act({ type: 'ready', ready: true })).toBeNull();
    await guest.room((r) => r.phase === 'toss');
  });

  it('物件被移出記憶體後，狀態從 SQLite 還原，連線不斷', async () => {
    const { hostTicket, host, guest } = await startGame();
    await server.getWorker().evictDurableObject('ROOMS', {
      name: hostTicket.code,
      webSockets: 'hibernate',
    });
    expect(await host.act({ type: 'op', op: { type: 'coin' } })).toBeNull();
    const update = await guest.table();
    expect(update.view.log.at(-1)?.event.type).toBe('coin');

    const sql = await server
      .getWorker()
      .getDurableObjectStorage('ROOMS', { name: hostTicket.code });
    const rows = await sql.exec('SELECT id FROM room');
    expect(rows).toHaveLength(1);
  });
});

describe('卡圖', () => {
  it('雙方都準備好了，要等兩邊的卡圖都傳完才猜硬幣', async () => {
    const { host, guest } = await lobby();
    expect(await host.act({ type: 'ready', ready: true })).toBeNull();
    const mine = await host.room((r) => r.players[0].ready);
    expect(mine.upload?.total).toBe(3);
    expect([...mine.upload!.missing].sort()).toEqual(hostImages.map((i) => i.id).sort());
    expect(await guest.act({ type: 'ready', ready: true })).toBeNull();
    const both = await guest.room((r) => r.players[0].ready && r.players[1]?.ready === true);
    expect(both.phase).toBe('lobby');
    expect(both.players[0].uploaded).toBe(false);

    await host.upload(images.fire);
    await host.upload(images.water);
    const last = await host.upload(images.hostBack);
    expect(last.upload?.missing).toEqual([]);
    // 對手只在全部傳完時收到一次更新，而且看不到卡圖識別碼
    const seen = await guest.room((r) => r.players[0].uploaded);
    expect(seen.phase).toBe('lobby');
    expect(JSON.stringify(seen)).not.toContain(images.fire.id);

    await guest.upload(images.rock);
    await host.room((r) => r.phase === 'toss');
  });

  it('內容和識別碼對不上、牌組用不到、格式不對的卡圖都不收', async () => {
    const { host } = await lobby();
    const forged = encodeImageFrame(images.fire.id, 'image/webp', images.rock.data)!;
    host.ws.send(forged);
    expect(await host.next('uploadFailed')).toEqual({
      type: 'uploadFailed',
      id: images.fire.id,
      error: 'bad-image',
    });

    host.ws.send(encodeImageFrame(images.rock.id, images.rock.type, images.rock.data)!);
    expect((await host.next('uploadFailed')).error).toBe('not-needed');

    host.ws.send(new Uint8Array([1, 2, 3]));
    expect(await host.next('uploadFailed')).toEqual({
      type: 'uploadFailed',
      id: null,
      error: 'bad-image',
    });

    // 連線還在，可以正常上傳
    const room = await host.upload(images.fire);
    expect(room.upload?.missing).not.toContain(images.fire.id);
  });

  it('對手在牌可見之前拿不到那張牌的卡圖，可見之後才拿得到', async () => {
    const { host, guest, hostTable } = await startGame();
    // 牌背一開始就看得到
    guest.sendRaw({ type: 'images', ids: [images.hostBack.id] });
    const back = await guest.frame(images.hostBack.id);
    expect([...new Uint8Array(back.data)]).toEqual([...new Uint8Array(images.hostBack.data)]);

    // 房主的手牌：對手猜得到識別碼也拿不到
    guest.sendRaw({ type: 'images', ids: [images.fire.id, images.water.id] });
    const refused = await guest.next('imagesMissing');
    expect([...refused.ids].sort()).toEqual([images.fire.id, images.water.id].sort());
    expect(guest.frames.map((f) => f.id)).toEqual([images.hostBack.id]);

    // 房主把一張手牌丟到棄牌區，對手的牌桌出現它的識別碼，這時才拿得到
    const hand = hostTable.view.players[0].zones.hand!;
    const card = hand.kind === 'hand' ? hand.cards[0]! : null;
    if (!card || card.hidden) throw new Error('房主看得到自己的手牌');
    expect(
      await host.act({
        type: 'op',
        op: { type: 'move', card: { id: card.id }, to: { zone: 'discard' } },
      }),
    ).toBeNull();
    const update = await guest.table();
    expect(JSON.stringify(update.view)).toContain(card.cardId);
    guest.sendRaw({ type: 'images', ids: [card.cardId] });
    const frame = await guest.frame(card.cardId);
    const source = hostImages.find((i) => i.id === card.cardId)!;
    expect([...new Uint8Array(frame.data)]).toEqual([...new Uint8Array(source.data)]);
  });

  it('還沒開局時誰的卡圖都拿不到', async () => {
    const { host, guest } = await lobby();
    expect(await host.act({ type: 'ready', ready: true })).toBeNull();
    await host.uploadAll(hostImages);
    guest.sendRaw({ type: 'images', ids: [images.hostBack.id, images.fire.id] });
    expect((await guest.next('imagesMissing')).ids).toHaveLength(2);
    expect(guest.frames).toEqual([]);
  });
});

describe('棋鐘', () => {
  it('只有房主能設定，雙方都看得到', async () => {
    const { host, guest } = await lobby();
    expect(await guest.act({ type: 'clock', minutes: 10 })).toBe('not-allowed');
    expect(await host.act({ type: 'clock', minutes: 15 })).toBeNull();
    expect((await guest.room((r) => r.clockMinutes !== null)).clockMinutes).toBe(15);
  });

  it('開局後扣先攻的時間，換手、暫停、斷線時雙方都收到新的棋鐘', async () => {
    const { host, guest, guestTicket, started } = await startGame({ clockMinutes: 5 });
    const first = started.toss!.first!;
    const second = first === 0 ? 1 : 0;
    const total = 5 * 60 * 1000;
    expect(started.clock).toMatchObject({ remaining: [total, total], pausedBy: null });
    expect(started.clock!.running?.seat).toBe(first);

    // 換手：牌桌操作也要把房間狀態推給雙方
    const firstClient = first === 0 ? host : guest;
    expect(await firstClient.act({ type: 'op', op: { type: 'endTurn' } })).toBeNull();
    const switched = await guest.room((r) => r.clock?.running?.seat === second);
    expect(switched.clock!.remaining[first]).toBeLessThan(total);
    await host.room((r) => r.clock?.running?.seat === second);

    expect(await guest.act({ type: 'pause', paused: true })).toBeNull();
    const paused = await host.room((r) => r.clock?.pausedBy === 1);
    expect(paused.clock!.running).toBeNull();
    expect(await host.act({ type: 'pause', paused: false })).toBeNull();
    await guest.room((r) => r.clock?.running?.seat === second);

    // 斷線時停下，回來接著扣
    guest.close();
    const away = await host.room((r) => r.players[1]?.connected === false);
    expect(away.clock!.running).toBeNull();
    await Client.connect(guestTicket);
    const back = await host.room((r) => r.players[1]?.connected === true);
    expect(back.clock!.running?.seat).toBe(second);
  });
});

describe('斷線、重連、棄權、關房', () => {
  it('斷線後對手看到倒數，重新連上會拿到整份牌桌', async () => {
    const { host, guest, guestTicket } = await startGame();
    guest.close();
    const away = await host.room((r) => r.players[1]?.connected === false);
    expect(away.players[1]?.forfeitAt).toBeGreaterThan(away.now);

    const back = await Client.connect(guestTicket);
    const table = await back.table();
    expect(table.logFrom).toBe(0);
    expect(table.view.viewer).toBe(1);
    const present = await host.room((r) => r.players[1]?.connected === true);
    expect(present.players[1]?.forfeitAt).toBeNull();
  });

  it('斷線超過時限判棄權，對手獲勝', async () => {
    const { host, guest } = await startGame();
    guest.close();
    const ended = await host.room((r) => r.phase === 'ended', FORFEIT_MS + 4000);
    expect(ended.score).toEqual([1, 0]);
    const table = await host.table();
    expect(table.view.result).toEqual({ winner: 0, reason: 'forfeit' });
    expect(table.view.log.at(-1)?.event.type).toBe('forfeit');
  }, 15_000);

  it('雙方都離開超過時限就關房，資料和卡圖一起刪除', async () => {
    const ticket = await createRoom();
    const host = await Client.connect(ticket);
    expect(await host.act({ type: 'deck', deck: hostDeck })).toBeNull();
    await host.upload(images.fire);
    const before = await server.getWorker().getDurableObjectStorage('ROOMS', { name: ticket.code });
    expect(await before.exec('SELECT id FROM images')).toHaveLength(1);
    host.close();
    await sleep(CLOSE_MS + 1500);
    expect((await server.fetch(`/api/rooms/${ticket.code}`)).status).toBe(404);
    const reconnect = await Client.open(ticket.code).catch(() => null);
    if (reconnect) {
      reconnect.sendRaw({ type: 'hello', protocol: PROTOCOL_VERSION, token: ticket.token });
      expect((await reconnect.waitClosed()).code).toBeGreaterThanOrEqual(1000);
    }
    const ids = await server.getWorker().listDurableObjectIds('ROOMS');
    const sql = await server.getWorker().getDurableObjectStorage('ROOMS', { name: ticket.code });
    expect(
      await sql.exec(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('room', 'images')",
      ),
    ).toEqual([]);
    expect(Array.isArray(ids)).toBe(true);
  }, 15_000);

  it('還有人在線上就不關房', async () => {
    const ticket = await createRoom();
    const host = await Client.connect(ticket);
    await sleep(CLOSE_MS + 1000);
    expect((await server.fetch(`/api/rooms/${ticket.code}`)).status).toBe(200);
    expect(await host.act({ type: 'ready', ready: false })).toBeNull();
  }, 15_000);
});
