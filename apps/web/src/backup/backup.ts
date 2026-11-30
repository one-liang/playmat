import { sha256Hex } from '../collection/process-image';
import type { CollectionStore } from '../collection/store';
import type { CardRecord, DeckRecord, ImageRecord, ProfileRecord } from '../collection/types';
import { safeFileName } from '../ui/download';
import {
  BACKUP_VERSION,
  FILE_EXTENSION,
  IMAGE_TYPES,
  imagePath,
  MANIFEST_PATH,
  parseCollectionManifest,
  parseDeckManifest,
  type BackupKind,
  type CollectionManifest,
  type DeckManifest,
  type ImageEntry,
  type ManifestResult,
} from './format';
import {
  planCollectionMerge,
  planDeckImport,
  type CollectionPlan,
  type DeckPlan,
  type ImportWrites,
} from './merge';
import { createZip, openZip, ZipError, type ZipReader } from './zip';

export type BackupErrorCode =
  | 'not-playmat'
  | 'wrong-kind'
  | 'newer-version'
  | 'invalid'
  | 'corrupted'
  | 'unsupported'
  | 'too-large'
  | 'quota';

export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    /** wrong-kind 時，檔案實際上是哪一種。 */
    readonly actual?: BackupKind,
  ) {
    super(code);
  }
}

const isQuota = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError';

function fromZipError(e: unknown): unknown {
  if (!(e instanceof ZipError)) return e;
  if (e.code === 'not-zip') return new BackupError('not-playmat');
  return new BackupError(e.code);
}

// ---- 匯出 ----

const pad = (n: number) => String(n).padStart(2, '0');

/** 收藏檔的檔名，例如「playmat 收藏檔 2026-11-30.playmat」。 */
export function collectionFileName(time: number): string {
  const d = new Date(time);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `playmat 收藏檔 ${date}${FILE_EXTENSION}`;
}

export const deckFileName = (name: string) => `${safeFileName(name, '牌組')}${FILE_EXTENSION}`;

interface Packed {
  cards: CardRecord[];
  decks: DeckRecord[];
  images: ImageRecord[];
}

/** 讀出卡片和牌背用到的卡圖。卡圖讀不到的卡片不放進檔案，免得整個檔案匯不進來。 */
async function collectImages(
  store: CollectionStore,
  cards: CardRecord[],
  decks: DeckRecord[],
): Promise<Packed> {
  const wanted = new Set<string>(cards.map((c) => c.imageId));
  for (const d of decks) if (d.back) wanted.add(d.back);
  const images = (await store.readImages([...wanted])).filter((i) => IMAGE_TYPES.includes(i.type));
  const have = new Set(images.map((i) => i.id));
  const kept = cards.filter((c) => have.has(c.imageId));
  const keptIds = new Set(kept.map((c) => c.id));
  return {
    cards: kept,
    decks: decks.map((d) => {
      const back = d.back && have.has(d.back) ? d.back : null;
      const entries = d.cards.filter((e) => keptIds.has(e.cardId));
      return back === d.back && entries.length === d.cards.length
        ? d
        : { ...d, back, cards: entries };
    }),
    images,
  };
}

function zipFile(manifest: object, images: ImageRecord[], exportedAt: number): Blob {
  try {
    return createZip(
      [
        { path: MANIFEST_PATH, data: new TextEncoder().encode(JSON.stringify(manifest)) },
        ...images.map((i) => ({ path: imagePath(i.id, i.type), data: new Uint8Array(i.data) })),
      ],
      new Date(exportedAt),
    );
  } catch (e) {
    throw fromZipError(e);
  }
}

const entries = (images: ImageRecord[]): ImageEntry[] =>
  images.map((i) => ({ id: i.id, type: i.type, path: imagePath(i.id, i.type) }));

export interface ExportedCollection {
  blob: Blob;
  cards: number;
  decks: number;
  profiles: number;
}

/** 把整份收藏（卡片、卡圖、牌組、自訂設定檔）包成一個收藏檔。 */
export async function exportCollection(
  store: CollectionStore,
  exportedAt = Date.now(),
): Promise<ExportedCollection> {
  const snapshot = await store.snapshot();
  const { cards, decks, images } = await collectImages(store, snapshot.cards, snapshot.decks);
  const manifest: CollectionManifest = {
    type: 'playmat-collection',
    version: BACKUP_VERSION,
    exportedAt,
    cards,
    decks,
    profiles: snapshot.profiles,
    images: entries(images),
  };
  return {
    blob: zipFile(manifest, images, exportedAt),
    cards: cards.length,
    decks: decks.length,
    profiles: snapshot.profiles.length,
  };
}

/** 把一副牌組、它用到的卡片和卡圖、對照的自訂設定檔包成一個牌組檔。 */
export async function exportDeck(
  store: CollectionStore,
  deckId: string,
  exportedAt = Date.now(),
): Promise<{ blob: Blob; deck: DeckRecord }> {
  const snapshot = await store.snapshot();
  const original = snapshot.decks.find((d) => d.id === deckId);
  if (!original) throw new Error(`找不到牌組 ${deckId}`);
  const used = new Set(original.cards.map((e) => e.cardId));
  const packed = await collectImages(
    store,
    snapshot.cards.filter((c) => used.has(c.id)),
    [original],
  );
  const deck = packed.decks[0]!;
  const profile: ProfileRecord | null =
    snapshot.profiles.find((p) => p.id === deck.profileId) ?? null;
  const manifest: DeckManifest = {
    type: 'playmat-deck',
    version: BACKUP_VERSION,
    exportedAt,
    deck,
    cards: packed.cards,
    profile,
    images: entries(packed.images),
  };
  return { blob: zipFile(manifest, packed.images, exportedAt), deck };
}

// ---- 匯入 ----

async function readManifest<M>(
  file: Blob,
  parse: (text: string) => ManifestResult<M>,
): Promise<{ manifest: M; zip: ZipReader }> {
  try {
    const zip = await openZip(file);
    const raw = await zip.read(MANIFEST_PATH);
    if (!raw) throw new BackupError('not-playmat');
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch {
      throw new BackupError('not-playmat');
    }
    const result = parse(text);
    if (!result.ok) {
      const { error } = result;
      throw new BackupError(error.code, error.code === 'wrong-kind' ? error.actual : undefined);
    }
    return { manifest: result.manifest, zip };
  } catch (e) {
    throw fromZipError(e);
  }
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  const { buffer, byteOffset, byteLength } = data;
  if (buffer instanceof ArrayBuffer && byteOffset === 0 && byteLength === buffer.byteLength) {
    return buffer;
  }
  return data.slice().buffer as ArrayBuffer;
}

/** 從檔案讀出要用的卡圖，檢查內容的 SHA-256 跟識別碼一樣。 */
async function loadImages(zip: ZipReader, images: ImageEntry[], ids: string[]) {
  const byId = new Map(images.map((i) => [i.id, i]));
  const out: ImageRecord[] = [];
  try {
    for (const id of ids) {
      const entry = byId.get(id);
      const data = entry && (await zip.read(entry.path));
      if (!entry || !data) throw new BackupError('corrupted');
      const buffer = toArrayBuffer(data);
      if ((await sha256Hex(buffer)) !== id) throw new BackupError('corrupted');
      out.push({ id, type: entry.type, data: buffer });
    }
  } catch (e) {
    throw fromZipError(e);
  }
  return out;
}

async function apply(store: CollectionStore, plan: ImportWrites, images: ImageRecord[]) {
  try {
    await store.applyImport({
      cards: plan.cards,
      decks: plan.decks,
      profiles: plan.profiles,
      images,
    });
  } catch (e) {
    throw isQuota(e) ? new BackupError('quota') : e;
  }
}

/** 匯入收藏檔，跟目前的收藏合併。檔案有問題時丟出 BackupError，收藏不會有任何改變。 */
export async function importCollection(
  store: CollectionStore,
  file: Blob,
): Promise<CollectionPlan> {
  const { manifest, zip } = await readManifest(file, parseCollectionManifest);
  const plan = planCollectionMerge(await store.snapshot(), manifest);
  await apply(store, plan, await loadImages(zip, manifest.images, plan.imageIds));
  return plan;
}

/** 匯入牌組檔，加成一副新的牌組。 */
export async function importDeck(
  store: CollectionStore,
  file: Blob,
  now = Date.now(),
): Promise<DeckPlan> {
  const { manifest, zip } = await readManifest(file, parseDeckManifest);
  const plan = planDeckImport(await store.snapshot(), manifest, now);
  await apply(store, plan, await loadImages(zip, manifest.images, plan.imageIds));
  return plan;
}
