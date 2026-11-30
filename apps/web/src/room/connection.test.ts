import {
  CLOSE_CODES,
  PROTOCOL_VERSION,
  decodeImageFrame,
  encodeImageFrame,
  type PlayerView,
  type RoomView,
} from '@playmat/table-core';
import { describe, expect, it } from 'vitest';
import {
  HEARTBEAT_MS,
  HEARTBEAT_TIMEOUT_MS,
  RoomConnection,
  backoff,
  mergeView,
  type ImageEvent,
  type SocketLike,
  type Timers,
} from './connection';

class FakeSocket implements SocketLike {
  readyState = 0;
  binaryType = 'blob';
  sent: string[] = [];
  binaries: Uint8Array[] = [];
  closedWith: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  send(data: string | Uint8Array<ArrayBuffer>) {
    if (typeof data === 'string') this.sent.push(data);
    else this.binaries.push(data);
  }
  close(code = 1000) {
    this.closedWith = code;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(data: unknown) {
    const raw =
      typeof data === 'string' || data instanceof ArrayBuffer ? data : JSON.stringify(data);
    this.onmessage?.({ data: raw });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  get messages(): unknown[] {
    return this.sent.filter((s) => s !== 'ping').map((s) => JSON.parse(s) as unknown);
  }
}

/** 手動推進的假計時器。 */
class FakeTimers implements Timers {
  now = 0;
  private nextId = 1;
  private queue = new Map<number, { at: number; fn: () => void }>();
  setTimeout(fn: () => void, ms: number) {
    const id = this.nextId++;
    this.queue.set(id, { at: this.now + ms, fn });
    return id;
  }
  clearTimeout(id: number) {
    this.queue.delete(id);
  }
  advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      const due = [...this.queue.entries()]
        .filter(([, t]) => t.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.queue.delete(due[0]);
      this.now = due[1].at;
      due[1].fn();
    }
    this.now = end;
  }
}

function setup(probe?: () => Promise<'gone' | 'unavailable' | null>) {
  const sockets: FakeSocket[] = [];
  const timers = new FakeTimers();
  const conn = new RoomConnection({
    url: 'ws://test/api/rooms/ABC234/ws',
    token: 'secret',
    createSocket: () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s;
    },
    timers,
    now: () => timers.now,
    probe,
  });
  conn.start();
  const last = () => sockets.at(-1)!;
  const welcome = (seat: 0 | 1 = 0) => {
    last().open();
    last().receive({ type: 'welcome', seat });
  };
  return { conn, sockets, timers, last, welcome };
}

const room = (patch: Partial<RoomView> = {}): RoomView =>
  ({ phase: 'lobby', now: 5000, players: [], ...patch }) as unknown as RoomView;

const view = (seqs: number[], profileId = 'basic'): PlayerView =>
  ({
    profile: { id: profileId },
    log: seqs.map((seq) => ({ seq, actor: 0, event: { type: 'coin' } })),
  }) as unknown as PlayerView;

describe('紀錄合併', () => {
  it('logFrom 之前的保留，之後的換成新的', () => {
    const merged = mergeView(view([1, 2, 3]), view([4]), 3);
    expect(merged.log.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('logFrom 是 0 時整份換掉', () => {
    expect(mergeView(view([1, 2]), view([1]), 0).log.map((e) => e.seq)).toEqual([1]);
  });

  it('同一份牌桌設定檔沿用原本的物件', () => {
    const prev = view([1]);
    expect(mergeView(prev, view([2]), 1).profile).toBe(prev.profile);
    expect(mergeView(prev, view([2], 'other'), 1).profile).not.toBe(prev.profile);
  });
});

describe('連線', () => {
  it('連上後送 hello，收到 welcome 才算連上', () => {
    const { conn, last, welcome } = setup();
    expect(conn.getSnapshot().status).toBe('connecting');
    last().open();
    expect(last().messages).toEqual([
      { type: 'hello', protocol: PROTOCOL_VERSION, token: 'secret' },
    ]);
    expect(conn.getSnapshot().status).toBe('connecting');
    welcome(1);
    expect(conn.getSnapshot()).toMatchObject({ status: 'open', seat: 1 });
  });

  it('房間狀態和牌桌照收到的順序更新，換局時清掉牌桌', () => {
    const { conn, last, welcome, timers } = setup();
    timers.now = 1000;
    welcome();
    last().receive({ type: 'room', room: room({ phase: 'playing', now: 4000 }) });
    expect(conn.getSnapshot().clockOffset).toBe(3000);
    last().receive({ type: 'table', view: view([1, 2]), logFrom: 0 });
    last().receive({ type: 'table', view: view([3]), logFrom: 2 });
    expect(conn.getSnapshot().view?.log.map((e) => e.seq)).toEqual([1, 2, 3]);
    last().receive({ type: 'room', room: room({ phase: 'lobby' }) });
    expect(conn.getSnapshot().view).toBeNull();
  });

  it('動作和回覆用 id 對上', async () => {
    const { conn, last, welcome } = setup();
    welcome();
    const pending = conn.act({ type: 'ready', ready: true });
    expect(last().messages.at(-1)).toEqual({ type: 'ready', ready: true, id: 1 });
    last().receive({ type: 'result', id: 1, error: 'no-deck' });
    expect(await pending).toBe('no-deck');
  });

  it('沒有連線時送動作，馬上回覆 disconnected', async () => {
    const { conn } = setup();
    expect(await conn.act({ type: 'rematch' })).toBe('disconnected');
  });

  it('斷線時還沒回覆的動作回覆 disconnected', async () => {
    const { conn, last, welcome } = setup();
    welcome();
    const pending = conn.act({ type: 'rematch' });
    last().drop();
    expect(await pending).toBe('disconnected');
  });
});

describe('重連', () => {
  it('斷線後依序拉長間隔重連，連上就重新計算', () => {
    const { conn, sockets, timers, last, welcome } = setup();
    welcome();
    last().drop();
    expect(conn.getSnapshot().status).toBe('reconnecting');
    expect(sockets).toHaveLength(1);
    timers.advance(backoff(1));
    expect(sockets).toHaveLength(2);
    last().drop();
    timers.advance(backoff(2) - 1);
    expect(sockets).toHaveLength(2);
    timers.advance(1);
    expect(sockets).toHaveLength(3);
    welcome();
    expect(conn.getSnapshot().status).toBe('open');
    last().drop();
    timers.advance(backoff(1));
    expect(sockets).toHaveLength(4);
  });

  it('房間關閉、憑證不對、被取代、版本不符時不再重連', () => {
    for (const [code, reason] of [
      [CLOSE_CODES.roomClosed, 'room-closed'],
      [CLOSE_CODES.badToken, 'bad-token'],
      [CLOSE_CODES.replaced, 'replaced'],
      [CLOSE_CODES.protocolMismatch, 'protocol'],
    ] as const) {
      const { conn, sockets, timers, last, welcome } = setup();
      welcome();
      last().drop(code);
      timers.advance(60_000);
      expect(conn.getSnapshot()).toMatchObject({ status: 'closed', reason });
      expect(sockets).toHaveLength(1);
    }
  });

  it('被取代之後可以手動在這裡繼續', () => {
    const { conn, sockets, last, welcome } = setup();
    welcome();
    last().drop(CLOSE_CODES.replaced);
    conn.retry();
    expect(sockets).toHaveLength(2);
    welcome();
    expect(conn.getSnapshot().status).toBe('open');
  });

  it('連續連不上時查原因，房間不在了就停下來', async () => {
    const { conn, sockets, timers, last } = setup(() => Promise.resolve('gone'));
    last().drop();
    timers.advance(backoff(1));
    last().drop();
    await Promise.resolve();
    expect(conn.getSnapshot()).toMatchObject({ status: 'closed', reason: 'room-closed' });
    timers.advance(60_000);
    expect(sockets).toHaveLength(2);
  });

  it('伺服器無法使用時停下來', async () => {
    const { conn, timers, last } = setup(() => Promise.resolve('unavailable'));
    last().drop();
    timers.advance(backoff(1));
    last().drop();
    await Promise.resolve();
    expect(conn.getSnapshot()).toMatchObject({ status: 'closed', reason: 'unavailable' });
  });

  it('停止之後不再重連', () => {
    const { conn, sockets, timers, last, welcome } = setup();
    welcome();
    conn.stop();
    expect(last().closedWith).toBe(1000);
    timers.advance(60_000);
    expect(sockets).toHaveLength(1);
  });
});

describe('心跳', () => {
  it('定時送 ping，收到 pong 就繼續', () => {
    const { conn, timers, last, welcome } = setup();
    welcome();
    timers.advance(HEARTBEAT_MS);
    expect(last().sent.at(-1)).toBe('ping');
    last().receive('pong');
    timers.advance(HEARTBEAT_TIMEOUT_MS);
    expect(conn.getSnapshot().status).toBe('open');
  });

  it('沒有回應就當作斷線，開始重連', () => {
    const { conn, sockets, timers, last, welcome } = setup();
    welcome();
    timers.advance(HEARTBEAT_MS + HEARTBEAT_TIMEOUT_MS);
    expect(conn.getSnapshot().status).toBe('reconnecting');
    expect(sockets[0]!.closedWith).not.toBeNull();
    timers.advance(backoff(1));
    expect(sockets).toHaveLength(2);
    void last();
  });
});

describe('卡圖', () => {
  const ID = 'a'.repeat(64);

  it('二進位訊息讀成 ArrayBuffer，拆開後交給卡圖的監聽者', () => {
    const { conn, last, welcome } = setup();
    expect(last().binaryType).toBe('arraybuffer');
    welcome();
    const events: ImageEvent[] = [];
    conn.onImageEvent((e) => events.push(e));
    const frame = encodeImageFrame(ID, 'image/webp', new Uint8Array([7, 8]).buffer)!;
    last().receive(frame.buffer);
    last().receive({ type: 'imagesMissing', ids: [ID] });
    last().receive({ type: 'uploadFailed', id: ID, error: 'too-large' });
    expect(events).toHaveLength(3);
    const first = events[0]!;
    expect(first.type === 'image' && first.frame.id).toBe(ID);
    expect(first.type === 'image' && [...new Uint8Array(first.frame.data)]).toEqual([7, 8]);
    expect(events[1]).toEqual({ type: 'imagesMissing', ids: [ID] });
    expect(events[2]).toEqual({ type: 'uploadFailed', id: ID, error: 'too-large' });
  });

  it('沒有連線時不送卡圖，也不要卡圖', () => {
    const { conn, last } = setup();
    last().open();
    const frame = encodeImageFrame(ID, 'image/webp', new Uint8Array([1]).buffer)!;
    expect(conn.sendImage(frame)).toBe(false);
    expect(conn.requestImages([ID])).toBe(false);
    expect(last().binaries).toEqual([]);
  });

  it('連上後上傳卡圖，要卡圖時太多張就分批', () => {
    const { conn, last, welcome } = setup();
    welcome();
    const frame = encodeImageFrame(ID, 'image/webp', new Uint8Array([1]).buffer)!;
    expect(conn.sendImage(frame)).toBe(true);
    expect(decodeImageFrame(last().binaries[0]!.buffer as ArrayBuffer)?.id).toBe(ID);

    expect(conn.requestImages(Array(150).fill(ID))).toBe(true);
    const requests = last().messages.filter((m) => (m as { type: string }).type === 'images');
    expect(requests.map((m) => (m as { ids: string[] }).ids.length)).toEqual([100, 50]);
  });
});
