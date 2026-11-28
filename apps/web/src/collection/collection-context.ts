import { createContext, useContext, useEffect, useState } from 'react';
import type { ImportSummary } from './import';
import type { CardPatch, CardRecord } from './types';

export interface ImportProgress {
  done: number;
  total: number;
}

export interface CollectionValue {
  status: 'loading' | 'ready' | 'error';
  cards: CardRecord[];
  importing: ImportProgress | null;
  importFiles: (files: File[]) => Promise<ImportSummary | null>;
  stopImport: () => void;
  updateCard: (id: string, patch: CardPatch) => Promise<CardRecord>;
  deleteCard: (id: string) => Promise<void>;
  /** 卡圖的網址，讀過的會留在記憶體裡。 */
  loadImage: (imageId: string) => Promise<string | null>;
  /** 已經讀過的卡圖網址，沒讀過回傳 undefined。 */
  peekImage: (imageId: string) => string | null | undefined;
}

export const CollectionContext = createContext<CollectionValue | null>(null);

export function useCollection(): CollectionValue {
  const value = useContext(CollectionContext);
  if (!value) throw new Error('useCollection 必須放在 CollectionProvider 裡面');
  return value;
}

/** 卡圖網址；enabled 為 false 時先不讀（例如還沒捲到畫面裡）。 */
export function useCardImage(imageId: string, enabled = true): string | null {
  const { loadImage, peekImage } = useCollection();
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);
  const cached = peekImage(imageId);

  useEffect(() => {
    if (!enabled || cached !== undefined) return;
    let live = true;
    void loadImage(imageId).then((url) => {
      if (live) setLoaded({ id: imageId, url });
    });
    return () => {
      live = false;
    };
  }, [imageId, enabled, cached, loadImage]);

  if (cached !== undefined) return cached;
  return loaded?.id === imageId ? loaded.url : null;
}
