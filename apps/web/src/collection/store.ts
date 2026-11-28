import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { normalizeTags } from './text';
import type { CardPatch, CardRecord, ImageRecord, ProcessedImage } from './types';

interface CollectionSchema extends DBSchema {
  cards: {
    key: string;
    value: CardRecord;
    indexes: { 'by-image': string; 'by-source': string };
  };
  images: {
    key: string;
    value: ImageRecord;
  };
}

export const DEFAULT_DB_NAME = 'playmat';
const DB_VERSION = 1;

/** 收藏存在瀏覽器的 IndexedDB：cards 放卡片資料，images 放卡圖。 */
export class CollectionStore {
  private constructor(private readonly db: IDBPDatabase<CollectionSchema>) {}

  static async open(name = DEFAULT_DB_NAME): Promise<CollectionStore> {
    const db = await openDB<CollectionSchema>(name, DB_VERSION, {
      upgrade(db) {
        const cards = db.createObjectStore('cards', { keyPath: 'id' });
        cards.createIndex('by-image', 'imageId', { unique: true });
        cards.createIndex('by-source', 'sourceHash');
        db.createObjectStore('images', { keyPath: 'id' });
      },
    });
    return new CollectionStore(db);
  }

  close() {
    this.db.close();
  }

  async listCards(): Promise<CardRecord[]> {
    const cards = await this.db.getAll('cards');
    return cards.sort((a, b) => a.createdAt - b.createdAt);
  }

  async getImage(imageId: string): Promise<Blob | null> {
    const image = await this.db.get('images', imageId);
    return image ? new Blob([image.data], { type: image.type }) : null;
  }

  /**
   * 新增一張卡片。原始檔或壓縮後的卡圖已經在收藏裡就不新增，回傳 null。
   * 檢查和寫入在同一個交易裡，同時匯入兩份一樣的檔案也只會留一張。
   */
  async addCard(
    name: string,
    image: ProcessedImage,
    createdAt = Date.now(),
  ): Promise<CardRecord | null> {
    const tx = this.db.transaction(['cards', 'images'], 'readwrite');
    const cards = tx.objectStore('cards');
    const [sameSource, sameImage] = await Promise.all([
      cards.index('by-source').count(image.sourceHash),
      cards.index('by-image').count(image.imageId),
    ]);
    if (sameSource > 0 || sameImage > 0) {
      await tx.done;
      return null;
    }
    const card: CardRecord = {
      id: crypto.randomUUID(),
      name,
      tags: [],
      note: '',
      imageId: image.imageId,
      sourceHash: image.sourceHash,
      width: image.width,
      height: image.height,
      createdAt,
      updatedAt: createdAt,
    };
    await Promise.all([
      cards.add(card),
      tx.objectStore('images').put({ id: image.imageId, type: image.type, data: image.data }),
      tx.done,
    ]);
    return card;
  }

  async updateCard(id: string, patch: CardPatch): Promise<CardRecord> {
    const tx = this.db.transaction('cards', 'readwrite');
    const card = await tx.store.get(id);
    if (!card) throw new Error(`找不到卡片 ${id}`);
    const next: CardRecord = {
      ...card,
      ...(patch.name !== undefined && { name: patch.name.normalize('NFC').trim() || card.name }),
      ...(patch.tags !== undefined && { tags: normalizeTags(patch.tags) }),
      ...(patch.note !== undefined && { note: patch.note.trim() }),
      updatedAt: Date.now(),
    };
    await Promise.all([tx.store.put(next), tx.done]);
    return next;
  }

  /** 刪除卡片和它的卡圖，回傳刪掉的卡片。 */
  async deleteCard(id: string): Promise<CardRecord | null> {
    const tx = this.db.transaction(['cards', 'images'], 'readwrite');
    const card = await tx.objectStore('cards').get(id);
    if (!card) {
      await tx.done;
      return null;
    }
    await Promise.all([
      tx.objectStore('cards').delete(id),
      tx.objectStore('images').delete(card.imageId),
      tx.done,
    ]);
    return card;
  }
}

/** 向瀏覽器申請永久儲存，避免收藏被自動清掉。不支援時回傳 false。 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
