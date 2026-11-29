import type { TableProfile } from '@playmat/table-core';

/** 收藏裡的一張卡片。卡圖另外存，用 imageId（壓縮後內容的雜湊）對應。 */
export interface CardRecord {
  id: string;
  name: string;
  tags: string[];
  note: string;
  /** 壓縮後卡圖內容的 SHA-256，同一張卡圖只會有一張卡片。 */
  imageId: string;
  /** 原始圖檔內容的 SHA-256，用來擋下重複匯入同一個檔案。 */
  sourceHash: string;
  width: number;
  height: number;
  /** 匯入順序，同一批匯入照檔名排序。 */
  createdAt: number;
  updatedAt: number;
}

export interface ImageRecord {
  id: string;
  type: string;
  data: ArrayBuffer;
}

export interface CardPatch {
  name?: string;
  tags?: string[];
  note?: string;
}

/** 一張圖檔壓縮完的結果。 */
export interface ProcessedImage {
  sourceHash: string;
  imageId: string;
  type: string;
  data: ArrayBuffer;
  width: number;
  height: number;
}

/** 把圖檔壓縮成統一寬度的卡圖。正式環境用 Web Worker，測試換成假的。 */
export interface ImageProcessor {
  process(file: File): Promise<ProcessedImage>;
  dispose?(): void;
}

/** 牌組裡的一種卡片與張數。 */
export interface DeckCard {
  cardId: string;
  count: number;
}

export interface DeckRecord {
  id: string;
  name: string;
  /** 組牌時對照的牌桌設定檔。 */
  profileId: string;
  /** 自訂牌背的卡圖識別碼；null 表示用內建牌背。 */
  back: string | null;
  cards: DeckCard[];
  createdAt: number;
  updatedAt: number;
}

/** 收藏裡的一份自訂牌桌設定檔。內建設定檔不存在這裡。 */
export interface ProfileRecord extends TableProfile {
  createdAt: number;
  updatedAt: number;
}
