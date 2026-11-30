import { createContext, useContext, useEffect, useState } from 'react';
import type { ImportSummary } from './import';
import type { TableProfile } from '@playmat/table-core';
import type { CardPatch, CardRecord, DeckRecord, ProfileRecord } from './types';

export interface ImportProgress {
  done: number;
  total: number;
}

export interface ImportOptions {
  /** 不顯示匯入結果的提示，由呼叫的地方自己說明。 */
  quiet?: boolean;
}

export interface CollectionValue {
  status: 'loading' | 'ready' | 'error';
  cards: CardRecord[];
  decks: DeckRecord[];
  /** 自訂的牌桌設定檔，內建的不在這裡。 */
  profiles: ProfileRecord[];
  importing: ImportProgress | null;
  importFiles: (files: File[], options?: ImportOptions) => Promise<ImportSummary | null>;
  stopImport: () => void;
  updateCard: (id: string, patch: CardPatch) => Promise<CardRecord>;
  deleteCard: (id: string) => Promise<void>;
  createDeck: (init: Pick<DeckRecord, 'name' | 'profileId'>) => Promise<DeckRecord>;
  /** 存檔牌組；畫面先更新，再寫進資料庫。 */
  saveDeck: (deck: DeckRecord) => Promise<DeckRecord>;
  deleteDeck: (id: string) => Promise<void>;
  /** 換成自訂牌背；file 是 null 時改回內建牌背。 */
  setDeckBack: (id: string, file: File | null) => Promise<DeckRecord>;
  /** 從一份設定檔（內建或自訂）複製出新的自訂設定檔。 */
  createProfile: (from: TableProfile, name: string) => Promise<ProfileRecord>;
  /** 存檔設定檔；畫面先更新，再寫進資料庫。 */
  saveProfile: (profile: ProfileRecord) => Promise<ProfileRecord>;
  /** 刪除自訂設定檔，原本用它的牌組改用基本設定檔。 */
  deleteProfile: (id: string) => Promise<void>;
  /** 卡圖的網址，讀過的會留在記憶體裡。 */
  loadImage: (imageId: string) => Promise<string | null>;
  /** 已經讀過的卡圖網址，沒讀過回傳 undefined。 */
  peekImage: (imageId: string) => string | null | undefined;
  /** 卡圖檔案本身，連線對戰上傳用；收藏裡沒有時回傳 null。 */
  readImage: (imageId: string) => Promise<Blob | null>;
  /** 正在匯出或匯入備份檔。 */
  backupBusy: 'export' | 'import' | null;
  /** 上次匯出收藏檔的時間；沒匯出過是 null。 */
  lastBackup: number | null;
  /** 匯出整份收藏並下載；結果用通知顯示，成功回傳 true。 */
  exportCollection: () => Promise<boolean>;
  /** 匯入收藏檔，合併到目前的收藏。 */
  importCollection: (file: File) => Promise<boolean>;
  exportDeck: (deckId: string) => Promise<boolean>;
  /** 匯入牌組檔，回傳新加的牌組；失敗時回傳 null。 */
  importDeck: (file: File) => Promise<DeckRecord | null>;
}

export const CollectionContext = createContext<CollectionValue | null>(null);

export function useCollection(): CollectionValue {
  const value = useContext(CollectionContext);
  if (!value) throw new Error('useCollection 必須放在 CollectionProvider 裡面');
  return value;
}

/**
 * 卡圖網址；enabled 為 false 時先不讀（例如還沒捲到畫面裡）。
 * 還在讀或還沒開始讀時是 undefined，讀不到是 null。
 */
export function useCardImage(imageId: string, enabled = true): string | null | undefined {
  const { loadImage, peekImage } = useCollection();
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);
  const cached = peekImage(imageId);

  useEffect(() => {
    if (!enabled || cached !== undefined) return;
    let live = true;
    loadImage(imageId).then(
      (url) => {
        if (live) setLoaded({ id: imageId, url });
      },
      () => {
        if (live) setLoaded({ id: imageId, url: null });
      },
    );
    return () => {
      live = false;
    };
  }, [imageId, enabled, cached, loadImage]);

  if (cached !== undefined) return cached;
  return loaded?.id === imageId ? loaded.url : undefined;
}
