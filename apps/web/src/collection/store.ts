import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { normalizeTags } from './text';
import type {
  CardPatch,
  CardRecord,
  DeckRecord,
  ImageRecord,
  ProcessedImage,
  ProfileRecord,
} from './types';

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
  decks: {
    key: string;
    value: DeckRecord;
  };
  profiles: {
    key: string;
    value: ProfileRecord;
  };
}

/** 會動到卡圖的交易：刪卡片、刪牌組、換牌背。 */
type WriteTx = IDBPTransaction<CollectionSchema, ('cards' | 'images' | 'decks')[], 'readwrite'>;

export const DEFAULT_DB_NAME = 'playmat';
const DB_VERSION = 3;

/**
 * 收藏存在瀏覽器的 IndexedDB：cards 放卡片資料，images 放卡圖和自訂牌背，decks 放牌組，
 * profiles 放自訂的牌桌設定檔。
 */
export class CollectionStore {
  private constructor(private readonly db: IDBPDatabase<CollectionSchema>) {}

  static async open(name = DEFAULT_DB_NAME): Promise<CollectionStore> {
    const db = await openDB<CollectionSchema>(name, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const cards = db.createObjectStore('cards', { keyPath: 'id' });
          cards.createIndex('by-image', 'imageId', { unique: true });
          cards.createIndex('by-source', 'sourceHash');
          db.createObjectStore('images', { keyPath: 'id' });
        }
        if (oldVersion < 2) db.createObjectStore('decks', { keyPath: 'id' });
        if (oldVersion < 3) db.createObjectStore('profiles', { keyPath: 'id' });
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

  /** 刪除卡片和它的卡圖，也從所有牌組移除。回傳刪掉的卡片和改過的牌組。 */
  async deleteCard(id: string): Promise<{ card: CardRecord; decks: DeckRecord[] } | null> {
    const tx = this.db.transaction(['cards', 'images', 'decks'], 'readwrite');
    const card = await tx.objectStore('cards').get(id);
    if (!card) {
      await tx.done;
      return null;
    }
    await tx.objectStore('cards').delete(id);
    const changed: DeckRecord[] = [];
    for (const deck of await tx.objectStore('decks').getAll()) {
      if (!deck.cards.some((c) => c.cardId === id)) continue;
      const next = { ...deck, cards: deck.cards.filter((c) => c.cardId !== id) };
      changed.push(next);
      await tx.objectStore('decks').put(next);
    }
    await releaseImage(tx, card.imageId);
    await tx.done;
    return { card, decks: changed };
  }

  async listDecks(): Promise<DeckRecord[]> {
    const decks = await this.db.getAll('decks');
    return decks.sort((a, b) => a.createdAt - b.createdAt);
  }

  /** 新增或更新牌組，張數是 0 的項目會拿掉。 */
  async putDeck(deck: DeckRecord): Promise<DeckRecord> {
    const next: DeckRecord = {
      ...deck,
      name: deck.name.normalize('NFC').trim() || deck.name,
      cards: deck.cards.filter((c) => c.count > 0),
      updatedAt: Date.now(),
    };
    await this.db.put('decks', next);
    return next;
  }

  async deleteDeck(id: string): Promise<void> {
    const tx = this.db.transaction(['cards', 'images', 'decks'], 'readwrite');
    const deck = await tx.objectStore('decks').get(id);
    await tx.objectStore('decks').delete(id);
    if (deck?.back) await releaseImage(tx, deck.back);
    await tx.done;
  }

  /** 換牌組的牌背；image 是 null 時改回內建牌背。沒有其他地方用到的舊牌背會刪掉。 */
  async setDeckBack(id: string, image: ProcessedImage | null): Promise<DeckRecord> {
    const tx = this.db.transaction(['cards', 'images', 'decks'], 'readwrite');
    const deck = await tx.objectStore('decks').get(id);
    if (!deck) throw new Error(`找不到牌組 ${id}`);
    if (image) {
      await tx.objectStore('images').put({ id: image.imageId, type: image.type, data: image.data });
    }
    const next: DeckRecord = { ...deck, back: image?.imageId ?? null, updatedAt: Date.now() };
    await tx.objectStore('decks').put(next);
    if (deck.back && deck.back !== next.back) await releaseImage(tx, deck.back);
    await tx.done;
    return next;
  }

  async listProfiles(): Promise<ProfileRecord[]> {
    const profiles = await this.db.getAll('profiles');
    return profiles.sort((a, b) => a.createdAt - b.createdAt);
  }

  /** 新增或更新自訂設定檔，名稱空白時保留原本的名稱。 */
  async putProfile(profile: ProfileRecord): Promise<ProfileRecord> {
    const next: ProfileRecord = {
      ...profile,
      name: profile.name.normalize('NFC').trim() || profile.name,
      updatedAt: Date.now(),
    };
    await this.db.put('profiles', next);
    return next;
  }

  /** 刪除自訂設定檔；原本用它的牌組改成 fallbackId。回傳改過的牌組。 */
  async deleteProfile(id: string, fallbackId: string): Promise<DeckRecord[]> {
    const tx = this.db.transaction(['profiles', 'decks'], 'readwrite');
    await tx.objectStore('profiles').delete(id);
    const changed: DeckRecord[] = [];
    for (const deck of await tx.objectStore('decks').getAll()) {
      if (deck.profileId !== id) continue;
      const next = { ...deck, profileId: fallbackId };
      changed.push(next);
      await tx.objectStore('decks').put(next);
    }
    await tx.done;
    return changed;
  }
}

/** 沒有卡片、也沒有牌組拿來當牌背時，刪掉這張圖。 */
async function releaseImage(tx: WriteTx, imageId: string) {
  const usedByCard = await tx.objectStore('cards').index('by-image').count(imageId);
  if (usedByCard > 0) return;
  const decks = await tx.objectStore('decks').getAll();
  if (decks.some((d) => d.back === imageId)) return;
  await tx.objectStore('images').delete(imageId);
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
