/**
 * 房間的 WebSocket 連線：hello、心跳、斷線自動重連、動作與回覆的對應、紀錄的增量合併，
 * 以及卡圖的收發（二進位訊息）。
 * 不依賴 React；畫面用 subscribe 和 getSnapshot 接上（useSyncExternalStore）。
 */
import {
  CLOSE_CODES,
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  IMAGES_REQUEST_MAX,
  PROTOCOL_VERSION,
  decodeImageFrame,
  type ActionError,
  type ImageFrame,
  type PlayerView,
  type RoomAction,
  type RoomView,
  type Seat,
  type ServerMessage,
  type UploadError,
} from '@playmat/table-core';

/**
 * - connecting：第一次連線中。
 * - open：通過 hello，可以送動作。
 * - reconnecting：連線斷了，正在重連。
 * - closed：不會再自動重連，原因看 reason。
 */
export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

/**
 * - room-closed：房間已經關閉，或找不到了。
 * - bad-token：這個瀏覽器存的憑證對不上。
 * - replaced：同一位玩家在別的分頁連上了。
 * - protocol：網站更新過，要重新載入頁面。
 * - unavailable：伺服器暫時無法使用，多半是今天的免費額度用完了。
 */
export type CloseReason = 'room-closed' | 'bad-token' | 'replaced' | 'protocol' | 'unavailable';

/** 動作的結果：null 是成功；disconnected 表示送出時沒有連線，不知道伺服器有沒有收到。 */
export type ActionResult = ActionError | 'disconnected' | null;

export interface RoomSnapshot {
  status: ConnectionStatus;
  reason: CloseReason | null;
  seat: Seat | null;
  room: RoomView | null;
  /** 牌桌畫面；還沒開局時是 null。紀錄是完整的一份。 */
  view: PlayerView | null;
  /** 伺服器時間減本機時間，算倒數用。 */
  clockOffset: number;
}

/** 卡圖相關的訊息：收到一張卡圖、要的卡圖給不了、上傳的卡圖沒存進去。 */
export type ImageEvent =
  | { type: 'image'; frame: ImageFrame }
  | { type: 'imagesMissing'; ids: string[] }
  | { type: 'uploadFailed'; id: string | null; error: UploadError };

/** 測試可以換成假的 WebSocket。 */
export interface SocketLike {
  readonly readyState: number;
  binaryType?: string;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: (() => void) | null;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

export interface ConnectionOptions {
  url: string;
  token: string;
  createSocket?: (url: string) => SocketLike;
  timers?: Timers;
  now?: () => number;
  /** 連續連不上時查一下房間的狀況：gone 表示房間不在了，unavailable 表示伺服器無法使用。 */
  probe?: () => Promise<'gone' | 'unavailable' | null>;
}

const OPEN = 1;
export const HEARTBEAT_MS = 25_000;
/** 送出心跳後這麼久都沒收到任何東西，就當作連線死了。 */
export const HEARTBEAT_TIMEOUT_MS = 10_000;
const MAX_BACKOFF_MS = 8_000;

const TERMINAL: Record<number, CloseReason> = {
  [CLOSE_CODES.roomClosed]: 'room-closed',
  [CLOSE_CODES.badToken]: 'bad-token',
  [CLOSE_CODES.replaced]: 'replaced',
  [CLOSE_CODES.protocolMismatch]: 'protocol',
};

const IN_GAME = new Set<RoomView['phase']>(['playing', 'ended']);

export function backoff(attempt: number): number {
  return Math.min(500 * 2 ** Math.max(0, attempt - 1), MAX_BACKOFF_MS);
}

/** 把伺服器送來的牌桌接到手上的紀錄後面：logFrom 之前的保留，之後的換成新的。 */
export function mergeView(prev: PlayerView | null, next: PlayerView, logFrom: number): PlayerView {
  if (!prev) return next;
  // 同一個房間的牌桌設定檔不會變，沿用同一個物件，牌桌畫面就不必重算牌墊
  const profile = prev.profile.id === next.profile.id ? prev.profile : next.profile;
  if (logFrom === 0) return { ...next, profile };
  return { ...next, profile, log: [...prev.log.slice(0, logFrom), ...next.log] };
}

export class RoomConnection {
  private snapshot: RoomSnapshot = {
    status: 'connecting',
    reason: null,
    seat: null,
    room: null,
    view: null,
    clockOffset: 0,
  };
  private readonly listeners = new Set<() => void>();
  private readonly noticeListeners = new Set<(code: string) => void>();
  private readonly imageListeners = new Set<(event: ImageEvent) => void>();
  private readonly pending = new Map<number, (result: ActionResult) => void>();
  private socket: SocketLike | null = null;
  private nextId = 1;
  private attempts = 0;
  private stopped = false;
  private retryTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private deadTimer: number | null = null;
  private readonly createSocket: (url: string) => SocketLike;
  private readonly timers: Timers;
  private readonly now: () => number;

  constructor(private readonly options: ConnectionOptions) {
    this.createSocket =
      options.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike);
    this.timers = options.timers ?? {
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (id) => window.clearTimeout(id),
    };
    this.now = options.now ?? Date.now;
  }

  getSnapshot = (): RoomSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** 伺服器送來的提示，例如開局程序因為牌不夠而失敗。 */
  onNotice(listener: (code: string) => void): () => void {
    this.noticeListeners.add(listener);
    return () => this.noticeListeners.delete(listener);
  }

  /** 卡圖相關的訊息。 */
  onImageEvent(listener: (event: ImageEvent) => void): () => void {
    this.imageListeners.add(listener);
    return () => this.imageListeners.delete(listener);
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.close(1000);
    }
    this.failPending();
  }

  /** 馬上重連：等待重連時、或被其他分頁取代後想在這裡繼續時用。 */
  retry(): void {
    if (this.snapshot.status === 'open' || this.snapshot.status === 'connecting') return;
    this.stopped = false;
    if (this.retryTimer !== null) this.timers.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.connect();
  }

  act(action: RoomAction): Promise<ActionResult> {
    const socket = this.socket;
    if (this.snapshot.status !== 'open' || !socket || socket.readyState !== OPEN) {
      return Promise.resolve('disconnected');
    }
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      socket.send(JSON.stringify({ ...action, id }));
    });
  }

  /** 上傳一張卡圖（encodeImageFrame 包好的）。沒有連線時回傳 false，什麼都沒送出。 */
  sendImage(frame: Uint8Array<ArrayBuffer>): boolean {
    const socket = this.openSocket();
    if (!socket) return false;
    socket.send(frame);
    return true;
  }

  /** 向伺服器要對手的卡圖，太多張時分批送出。沒有連線時回傳 false。 */
  requestImages(ids: readonly string[]): boolean {
    const socket = this.openSocket();
    if (!socket) return false;
    for (let i = 0; i < ids.length; i += IMAGES_REQUEST_MAX) {
      socket.send(JSON.stringify({ type: 'images', ids: ids.slice(i, i + IMAGES_REQUEST_MAX) }));
    }
    return true;
  }

  private openSocket(): SocketLike | null {
    const socket = this.socket;
    return this.snapshot.status === 'open' && socket?.readyState === OPEN ? socket : null;
  }

  private emitImage(event: ImageEvent) {
    for (const listener of this.imageListeners) listener(event);
  }

  private update(patch: Partial<RoomSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private connect() {
    this.update({ status: this.attempts === 0 ? 'connecting' : 'reconnecting', reason: null });
    const socket = this.createSocket(this.options.url);
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      socket.send(
        JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, token: this.options.token }),
      );
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      if (event.data instanceof ArrayBuffer) {
        this.alive();
        const frame = decodeImageFrame(event.data);
        if (frame) this.emitImage({ type: 'image', frame });
        return;
      }
      if (typeof event.data !== 'string') return;
      this.alive();
      if (event.data === HEARTBEAT_PONG) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }
      this.handle(message);
    };
    socket.onclose = (event) => {
      if (this.socket === socket) this.closed(event.code);
    };
    socket.onerror = () => {
      // 錯誤之後一定會收到 close，在那裡處理
    };
  }

  private handle(message: ServerMessage) {
    switch (message.type) {
      case 'welcome':
        this.attempts = 0;
        this.update({ status: 'open', reason: null, seat: message.seat });
        this.scheduleHeartbeat();
        return;
      case 'room': {
        const room = message.room;
        this.update({
          room,
          clockOffset: room.now - this.now(),
          view: IN_GAME.has(room.phase) ? this.snapshot.view : null,
        });
        return;
      }
      case 'table':
        this.update({ view: mergeView(this.snapshot.view, message.view, message.logFrom) });
        return;
      case 'result': {
        const resolve = this.pending.get(message.id);
        this.pending.delete(message.id);
        resolve?.(message.error);
        return;
      }
      case 'notice':
        for (const listener of this.noticeListeners) listener(message.code);
        return;
      case 'imagesMissing':
        this.emitImage({ type: 'imagesMissing', ids: message.ids });
        return;
      case 'uploadFailed':
        this.emitImage({ type: 'uploadFailed', id: message.id, error: message.error });
        return;
    }
  }

  private closed(code: number) {
    this.socket = null;
    this.clearTimers();
    this.failPending();
    if (this.stopped) return;
    const terminal = TERMINAL[code];
    if (terminal) {
      this.update({ status: 'closed', reason: terminal });
      return;
    }
    this.attempts += 1;
    this.update({ status: 'reconnecting', reason: null });
    const schedule = () => {
      if (this.stopped || this.snapshot.status === 'closed') return;
      this.retryTimer = this.timers.setTimeout(() => {
        this.retryTimer = null;
        if (!this.stopped) this.connect();
      }, backoff(this.attempts));
    };
    // 連續失敗兩次以上就查一下原因，房間不在了或伺服器無法使用時不必一直重試
    const probe = this.options.probe;
    if (this.attempts >= 2 && probe) {
      void probe().then((result) => {
        if (this.stopped || this.socket) return;
        if (result === 'gone') this.update({ status: 'closed', reason: 'room-closed' });
        else if (result === 'unavailable') this.update({ status: 'closed', reason: 'unavailable' });
        else schedule();
      });
    } else {
      schedule();
    }
  }

  private failPending() {
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const resolve of pending) resolve('disconnected');
  }

  /** 收到任何東西都代表連線還活著：取消「沒回應」的計時，排下一次心跳。 */
  private alive() {
    if (this.deadTimer !== null) {
      this.timers.clearTimeout(this.deadTimer);
      this.deadTimer = null;
    }
    if (this.snapshot.status === 'open') this.scheduleHeartbeat();
  }

  private scheduleHeartbeat() {
    if (this.heartbeatTimer !== null) this.timers.clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = this.timers.setTimeout(() => {
      this.heartbeatTimer = null;
      const socket = this.socket;
      if (!socket || socket.readyState !== OPEN) return;
      socket.send(HEARTBEAT_PING);
      this.deadTimer = this.timers.setTimeout(() => {
        this.deadTimer = null;
        // 沒有回應：自己關掉，走一般的重連流程
        if (this.socket === socket) {
          this.socket = null;
          socket.onclose = null;
          socket.close();
          this.closed(1006);
        }
      }, HEARTBEAT_TIMEOUT_MS);
    }, HEARTBEAT_MS);
  }

  private clearTimers() {
    for (const id of [this.retryTimer, this.heartbeatTimer, this.deadTimer]) {
      if (id !== null) this.timers.clearTimeout(id);
    }
    this.retryTimer = this.heartbeatTimer = this.deadTimer = null;
  }
}
