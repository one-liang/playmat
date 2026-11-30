import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface CachedImage {
  id: string;
  type: string;
  data: ArrayBuffer;
  /** 最後一次用到的時間，清理快取用。 */
  usedAt: number;
}

interface CacheSchema extends DBSchema {
  images: {
    key: string;
    value: CachedImage;
    indexes: { 'by-used': number };
  };
}

export const IMAGE_CACHE_DB = 'playmat-image-cache';
/** 多久沒用到的卡圖從快取刪掉。 */
export const IMAGE_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** 讀取時隔這麼久才更新一次「最後用到」，免得每次讀都要寫。 */
const TOUCH_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * 對手卡圖的快取，存在 IndexedDB，跟收藏分開。
 * 卡圖識別碼就是內容的雜湊，同一張卡圖在哪個房間都是同一筆，下一局或重新整理後不必再下載。
 * 只存對局中看過的對手卡圖，30 天沒用到就刪掉。
 */
export class ImageCache {
  private constructor(private readonly db: IDBPDatabase<CacheSchema>) {}

  static async open(name = IMAGE_CACHE_DB): Promise<ImageCache> {
    const db = await openDB<CacheSchema>(name, 1, {
      upgrade(db) {
        const images = db.createObjectStore('images', { keyPath: 'id' });
        images.createIndex('by-used', 'usedAt');
      },
    });
    return new ImageCache(db);
  }

  close() {
    this.db.close();
  }

  async get(id: string, now = Date.now()): Promise<Blob | null> {
    const image = await this.db.get('images', id);
    if (!image) return null;
    if (now - image.usedAt > TOUCH_AFTER_MS) {
      await this.db.put('images', { ...image, usedAt: now });
    }
    return new Blob([image.data], { type: image.type });
  }

  async put(id: string, type: string, data: ArrayBuffer, now = Date.now()): Promise<void> {
    await this.db.put('images', { id, type, data, usedAt: now });
  }

  /** 刪掉太久沒用到的卡圖，回傳刪了幾張。 */
  async prune(now = Date.now(), maxAgeMs = IMAGE_CACHE_MAX_AGE_MS): Promise<number> {
    const tx = this.db.transaction('images', 'readwrite');
    let removed = 0;
    let cursor = await tx.store.index('by-used').openCursor(IDBKeyRange.upperBound(now - maxAgeMs));
    while (cursor) {
      await cursor.delete();
      removed += 1;
      cursor = await cursor.continue();
    }
    await tx.done;
    return removed;
  }
}

let shared: Promise<ImageCache | null> | null = null;

/** 整個頁面共用一份快取，第一次用到時才打開。 */
export function sharedImageCache(): Promise<ImageCache | null> {
  shared ??= openImageCache();
  return shared;
}

/** 打開快取並清掉太舊的卡圖。瀏覽器不給用 IndexedDB 時回傳 null，每次都向伺服器下載。 */
export async function openImageCache(name?: string): Promise<ImageCache | null> {
  try {
    const cache = await ImageCache.open(name);
    void cache.prune().catch(() => 0);
    return cache;
  } catch {
    return null;
  }
}
