import type { ImageCache } from './image-cache';
import type { ImageEvent, RoomConnection } from './connection';

export interface RoomImagesOptions {
  connection: Pick<RoomConnection, 'getSnapshot' | 'subscribe' | 'onImageEvent' | 'requestImages'>;
  /** 自己收藏裡的卡圖網址；收藏裡沒有時回傳 null。 */
  loadLocal: (id: string) => Promise<string | null>;
  /** 收藏裡已經讀過的卡圖網址；沒讀過回傳 undefined。 */
  peekLocal: (id: string) => string | null | undefined;
  /** 對手卡圖的本機快取；null 表示不能用，每次都向伺服器要。 */
  cache: Promise<ImageCache | null>;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
}

/**
 * 連線對戰的卡圖來源：先找自己的收藏，再找本機快取，都沒有才向伺服器要。
 * 伺服器只給已經看得到正面的牌的卡圖（見 docs/adr/0004），所以只在畫面真的要顯示某張牌時才要。
 * 同一張卡圖只下載一次，下載過的存進快取，下一局或重新整理後直接用。
 */
export class RoomImages {
  /** 讀好的卡圖網址。 */
  private readonly urls = new Map<string, string>();
  /** 這裡建立的網址，結束時要釋放；收藏的網址由收藏自己管。 */
  private readonly owned = new Set<string>();
  private readonly loading = new Map<string, Promise<string | null>>();
  /** 等伺服器送來的卡圖。 */
  private readonly waiting = new Map<string, (url: string | null) => void>();
  /** 還沒送出請求的卡圖（例如正在重連）。 */
  private readonly queued = new Set<string>();
  private flushScheduled = false;
  private readonly createUrl: (blob: Blob) => string;
  private readonly revokeUrl: (url: string) => void;

  constructor(private readonly options: RoomImagesOptions) {
    this.createUrl = options.createUrl ?? ((blob) => URL.createObjectURL(blob));
    this.revokeUrl = options.revokeUrl ?? ((url) => URL.revokeObjectURL(url));
  }

  /** 開始接收卡圖；連線重新接上時，補送還沒拿到的請求。回傳停止的函式。 */
  start(): () => void {
    const { connection } = this.options;
    const offImage = connection.onImageEvent((event) => this.handle(event));
    let status = connection.getSnapshot().status;
    const offStatus = connection.subscribe(() => {
      const next = connection.getSnapshot().status;
      if (next === 'open' && status !== 'open') {
        for (const id of this.waiting.keys()) this.queued.add(id);
        this.flush();
      }
      status = next;
    });
    return () => {
      offImage();
      offStatus();
      for (const resolve of this.waiting.values()) resolve(null);
      this.waiting.clear();
      this.queued.clear();
      for (const url of this.owned) this.revokeUrl(url);
      this.owned.clear();
      this.urls.clear();
    };
  }

  /** 卡圖網址；拿不到時是 null（例如那張牌已經不給看了），下次再叫會重新試。 */
  load = (id: string): Promise<string | null> => {
    const known = this.urls.get(id);
    if (known) return Promise.resolve(known);
    const pending = this.loading.get(id);
    if (pending) return pending;
    const promise = this.find(id).finally(() => this.loading.delete(id));
    this.loading.set(id, promise);
    return promise;
  };

  /** 已經讀好的卡圖網址；還沒讀過回傳 undefined。 */
  peek = (id: string): string | null | undefined => {
    return this.urls.get(id) ?? (this.options.peekLocal(id) || undefined);
  };

  private async find(id: string): Promise<string | null> {
    const local = await this.options.loadLocal(id);
    if (local) {
      this.urls.set(id, local);
      return local;
    }
    const cache = await this.options.cache;
    const cached = await cache?.get(id).catch(() => null);
    if (cached) return this.keep(id, cached);
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.queued.add(id);
      if (!this.flushScheduled) {
        this.flushScheduled = true;
        // 同一輪畫面要的卡圖合成一次請求
        queueMicrotask(() => {
          this.flushScheduled = false;
          this.flush();
        });
      }
    });
  }

  private flush() {
    const ids = [...this.queued];
    if (ids.length > 0 && this.options.connection.requestImages(ids)) this.queued.clear();
  }

  private keep(id: string, blob: Blob): string {
    const url = this.createUrl(blob);
    this.urls.set(id, url);
    this.owned.add(url);
    return url;
  }

  private handle(event: ImageEvent) {
    if (event.type === 'image') {
      const { id, type, data } = event.frame;
      const resolve = this.waiting.get(id);
      if (!resolve) return;
      this.waiting.delete(id);
      this.queued.delete(id);
      resolve(this.keep(id, new Blob([data], { type })));
      void this.options.cache.then((cache) => cache?.put(id, type, data)).catch(() => undefined);
    } else if (event.type === 'imagesMissing') {
      for (const id of event.ids) {
        const resolve = this.waiting.get(id);
        this.waiting.delete(id);
        this.queued.delete(id);
        resolve?.(null);
      }
    }
  }
}
