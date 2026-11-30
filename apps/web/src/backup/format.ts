import { parseProfile } from '@playmat/table-core';
import type { CardRecord, DeckRecord, ProfileRecord } from '../collection/types';
import { BUILTIN_PROFILES } from '../profiles/builtin';

/**
 * 收藏檔和牌組檔的內容：ZIP 裡的 playmat.json 放卡片、牌組、設定檔的資料，
 * 卡圖放在 images/ 底下，檔名是卡圖內容的 SHA-256。
 * 讀檔時只檢查、不改內容，匯入後跟匯出前一模一樣。
 */

export const MANIFEST_PATH = 'playmat.json';
export const BACKUP_VERSION = 1;
export const FILE_EXTENSION = '.playmat';
/** 檔案選擇器接受的類型。 */
export const FILE_ACCEPT = '.playmat,.zip,application/zip';

export type BackupKind = 'collection' | 'deck';
const TYPE_OF = {
  collection: 'playmat-collection',
  deck: 'playmat-deck',
} as const satisfies Record<BackupKind, string>;

export interface ImageEntry {
  id: string;
  type: string;
  path: string;
}

export interface CollectionManifest {
  type: 'playmat-collection';
  version: number;
  exportedAt: number;
  cards: CardRecord[];
  decks: DeckRecord[];
  profiles: ProfileRecord[];
  images: ImageEntry[];
}

export interface DeckManifest {
  type: 'playmat-deck';
  version: number;
  exportedAt: number;
  deck: DeckRecord;
  cards: CardRecord[];
  /** 牌組對照的自訂設定檔；用內建設定檔時是 null。 */
  profile: ProfileRecord | null;
  images: ImageEntry[];
}

export type Manifest = CollectionManifest | DeckManifest;

/** 讀檔案時的上限，擋下異常大的內容；比畫面上能輸入的寬鬆，正常匯出的檔案一定讀得進來。 */
const LIMITS = {
  id: 100,
  name: 1000,
  note: 100_000,
  tags: 1000,
  tag: 1000,
  items: 100_000,
  deckEntries: 10_000,
  count: 100_000,
  dimension: 100_000,
};

export const IMAGE_TYPES: readonly string[] = ['image/webp', 'image/jpeg', 'image/png'];
const EXTENSION: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export const imagePath = (id: string, type: string) => `images/${id}.${EXTENSION[type] ?? 'bin'}`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isId = (v: unknown): v is string => isText(v, LIMITS.id) && v.length > 0;
const isHash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

class Invalid extends Error {}
function need(ok: boolean): asserts ok {
  if (!ok) throw new Invalid();
}

function parseCard(v: unknown): CardRecord {
  need(isObj(v));
  const { id, name, tags, note, imageId, sourceHash, width, height, createdAt, updatedAt } = v;
  need(isId(id) && isText(name, LIMITS.name) && isText(note, LIMITS.note));
  need(Array.isArray(tags) && tags.length <= LIMITS.tags);
  need(tags.every((t) => isText(t, LIMITS.tag)));
  need(isHash(imageId) && isHash(sourceHash));
  need(isInt(width, 1, LIMITS.dimension) && isInt(height, 1, LIMITS.dimension));
  need(isTime(createdAt) && isTime(updatedAt));
  return {
    id,
    name,
    tags: [...(tags as string[])],
    note,
    imageId,
    sourceHash,
    width,
    height,
    createdAt,
    updatedAt,
  };
}

function parseDeck(v: unknown): DeckRecord {
  need(isObj(v));
  const { id, name, profileId, back, cards, createdAt, updatedAt } = v;
  need(isId(id) && isText(name, LIMITS.name) && isId(profileId));
  need(back === null || isHash(back));
  need(Array.isArray(cards) && cards.length <= LIMITS.deckEntries);
  need(isTime(createdAt) && isTime(updatedAt));
  const entries = cards.map((c: unknown) => {
    need(isObj(c) && isId(c.cardId) && isInt(c.count, 1, LIMITS.count));
    return { cardId: c.cardId, count: c.count };
  });
  need(unique(entries.map((e) => e.cardId)));
  return { id, name, profileId, back, cards: entries, createdAt, updatedAt };
}

const BUILTIN_IDS = new Set(BUILTIN_PROFILES.map((p) => p.id));

function parseProfileRecord(v: unknown): ProfileRecord {
  need(isObj(v) && isTime(v.createdAt) && isTime(v.updatedAt));
  const profile = parseProfile(v);
  // 自訂設定檔不能跟內建的同一個識別碼，不然會被內建的蓋過去
  need(profile !== null && !BUILTIN_IDS.has(profile.id));
  return { ...profile, createdAt: v.createdAt, updatedAt: v.updatedAt };
}

function parseImage(v: unknown): ImageEntry {
  need(isObj(v) && isHash(v.id));
  need(typeof v.type === 'string' && IMAGE_TYPES.includes(v.type));
  need(v.path === imagePath(v.id, v.type));
  return { id: v.id, type: v.type, path: v.path };
}

function list<T>(v: unknown, parse: (item: unknown) => T): T[] {
  need(Array.isArray(v) && v.length <= LIMITS.items);
  return v.map(parse);
}

const unique = (values: string[]) => new Set(values).size === values.length;

/** 卡片、牌組、設定檔的識別碼不重複，用到的卡片和卡圖都在檔案裡。 */
function checkReferences(
  cards: CardRecord[],
  decks: DeckRecord[],
  profiles: ProfileRecord[],
  images: ImageEntry[],
) {
  need(unique(cards.map((c) => c.id)) && unique(cards.map((c) => c.imageId)));
  need(unique(decks.map((d) => d.id)) && unique(profiles.map((p) => p.id)));
  need(unique(images.map((i) => i.id)));
  const imageIds = new Set(images.map((i) => i.id));
  const cardIds = new Set(cards.map((c) => c.id));
  need(cards.every((c) => imageIds.has(c.imageId)));
  for (const deck of decks) {
    need(deck.back === null || imageIds.has(deck.back));
    need(deck.cards.every((e) => cardIds.has(e.cardId)));
  }
}

export type ManifestError =
  | { code: 'not-playmat' }
  | { code: 'wrong-kind'; actual: BackupKind }
  | { code: 'newer-version' }
  | { code: 'invalid' };

export type ManifestResult<M> = { ok: true; manifest: M } | { ok: false; error: ManifestError };

function readHeader(text: string, expected: BackupKind): ManifestResult<Obj> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: 'not-playmat' } };
  }
  if (!isObj(raw)) return { ok: false, error: { code: 'not-playmat' } };
  const kind = (Object.keys(TYPE_OF) as BackupKind[]).find((k) => TYPE_OF[k] === raw.type);
  if (!kind) return { ok: false, error: { code: 'not-playmat' } };
  if (kind !== expected) return { ok: false, error: { code: 'wrong-kind', actual: kind } };
  if (!isInt(raw.version, 1, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, error: { code: 'invalid' } };
  }
  if (raw.version > BACKUP_VERSION) return { ok: false, error: { code: 'newer-version' } };
  return { ok: true, manifest: raw };
}

function parseBody<M>(
  text: string,
  expected: BackupKind,
  body: (raw: Obj) => M,
): ManifestResult<M> {
  const header = readHeader(text, expected);
  if (!header.ok) return header;
  try {
    need(isTime(header.manifest.exportedAt));
    return { ok: true, manifest: body(header.manifest) };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: { code: 'invalid' } };
    throw e;
  }
}

/** 檢查收藏檔的 playmat.json。 */
export function parseCollectionManifest(text: string): ManifestResult<CollectionManifest> {
  return parseBody(text, 'collection', (raw) => {
    const images = list(raw.images, parseImage);
    const cards = list(raw.cards, parseCard);
    const decks = list(raw.decks, parseDeck);
    const profiles = list(raw.profiles, parseProfileRecord);
    checkReferences(cards, decks, profiles, images);
    return {
      type: TYPE_OF.collection,
      version: raw.version as number,
      exportedAt: raw.exportedAt as number,
      cards,
      decks,
      profiles,
      images,
    };
  });
}

/** 檢查牌組檔的 playmat.json。 */
export function parseDeckManifest(text: string): ManifestResult<DeckManifest> {
  return parseBody(text, 'deck', (raw) => {
    const images = list(raw.images, parseImage);
    const deck = parseDeck(raw.deck);
    const cards = list(raw.cards, parseCard);
    const profile = raw.profile === null ? null : parseProfileRecord(raw.profile);
    checkReferences(cards, [deck], profile ? [profile] : [], images);
    need(profile === null || profile.id === deck.profileId);
    return {
      type: TYPE_OF.deck,
      version: raw.version as number,
      exportedAt: raw.exportedAt as number,
      deck,
      cards,
      profile,
      images,
    };
  });
}
