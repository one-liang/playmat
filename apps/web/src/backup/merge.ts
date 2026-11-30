import type { CardRecord, DeckCard, DeckRecord, ProfileRecord } from '../collection/types';
import { BASIC_PROFILE, BUILTIN_PROFILES } from '../profiles/builtin';
import type { CollectionManifest, DeckManifest } from './format';

/** 匯入前收藏裡現有的東西。 */
export interface StoreSnapshot {
  cards: CardRecord[];
  decks: DeckRecord[];
  profiles: ProfileRecord[];
  imageIds: ReadonlySet<string>;
}

/** 匯入要寫進收藏的東西，原樣寫入（不改識別碼和時間）。 */
export interface ImportWrites {
  cards: CardRecord[];
  decks: DeckRecord[];
  profiles: ProfileRecord[];
  /** 收藏裡還沒有、要從檔案讀進來的卡圖。 */
  imageIds: string[];
}

export interface CollectionPlan extends ImportWrites {
  added: { cards: number; decks: number; profiles: number };
  /** 換成檔案裡較新版本的卡片、牌組、設定檔。 */
  updated: number;
}

export interface DeckPlan extends ImportWrites {
  deck: DeckRecord;
  /** 收藏裡原本沒有、新加進去的卡片數。 */
  addedCards: number;
}

type NewId = () => string;
const randomId: NewId = () => crypto.randomUUID();

/** 檔案裡的卡片在收藏裡是哪一張：同一張卡圖，或同一個原始圖檔，就當成同一張。 */
function cardMatcher(local: readonly CardRecord[]) {
  const byImage = new Map(local.map((c) => [c.imageId, c]));
  const bySource = new Map(local.map((c) => [c.sourceHash, c]));
  return (card: CardRecord) => byImage.get(card.imageId) ?? bySource.get(card.sourceHash) ?? null;
}

/** 把牌組裡的卡片換成收藏裡的識別碼；兩張對到同一張時張數加在一起。 */
function remapEntries(entries: readonly DeckCard[], idMap: ReadonlyMap<string, string>) {
  const counts = new Map<string, number>();
  for (const { cardId, count } of entries) {
    const id = idMap.get(cardId) ?? cardId;
    counts.set(id, (counts.get(id) ?? 0) + count);
  }
  return [...counts].map(([cardId, count]) => ({ cardId, count }));
}

function missingImages(snapshot: StoreSnapshot, ids: Iterable<string | null>): string[] {
  const wanted = new Set<string>();
  for (const id of ids) if (id && !snapshot.imageIds.has(id)) wanted.add(id);
  return [...wanted];
}

/**
 * 收藏檔跟目前的收藏合併：什麼都不刪。同一張卡片、同一副牌組、同一份設定檔留下比較新的那份；
 * 收藏裡沒有的原樣加進去。在空的收藏匯入，結果跟匯出的收藏一模一樣。
 */
export function planCollectionMerge(
  snapshot: StoreSnapshot,
  manifest: CollectionManifest,
  newId: NewId = randomId,
): CollectionPlan {
  const match = cardMatcher(snapshot.cards);
  const localCardIds = new Set(snapshot.cards.map((c) => c.id));
  const idMap = new Map<string, string>();
  const cards = new Map<string, CardRecord>();
  const newCards: CardRecord[] = [];
  let updated = 0;

  for (const card of manifest.cards) {
    const local = match(card);
    if (!local) {
      // 識別碼被收藏裡別的卡片用掉時換一個新的
      const id = localCardIds.has(card.id) ? newId() : card.id;
      idMap.set(card.id, id);
      const added = { ...card, id };
      cards.set(id, added);
      newCards.push(added);
      continue;
    }
    idMap.set(card.id, local.id);
    const current = cards.get(local.id) ?? local;
    if (card.updatedAt <= current.updatedAt) continue;
    if (!cards.has(local.id)) updated++;
    // 卡圖跟著收藏裡那張，只換卡名、標籤、筆記
    const { name, tags, note, updatedAt } = card;
    cards.set(local.id, { ...current, name, tags, note, updatedAt });
  }

  const localProfiles = new Map(snapshot.profiles.map((p) => [p.id, p]));
  const profiles: ProfileRecord[] = [];
  let addedProfiles = 0;
  for (const profile of manifest.profiles) {
    const local = localProfiles.get(profile.id);
    if (!local) addedProfiles++;
    else if (profile.updatedAt > local.updatedAt) updated++;
    else continue;
    profiles.push(profile);
  }

  const localDecks = new Map(snapshot.decks.map((d) => [d.id, d]));
  const decks: DeckRecord[] = [];
  let addedDecks = 0;
  for (const deck of manifest.decks) {
    const local = localDecks.get(deck.id);
    if (!local) addedDecks++;
    else if (deck.updatedAt > local.updatedAt) updated++;
    else continue;
    decks.push({ ...deck, cards: remapEntries(deck.cards, idMap) });
  }

  return {
    cards: [...cards.values()],
    decks,
    profiles,
    imageIds: missingImages(snapshot, [
      ...newCards.map((c) => c.imageId),
      ...decks.map((d) => d.back),
    ]),
    added: { cards: newCards.length, decks: addedDecks, profiles: addedProfiles },
    updated,
  };
}

const BUILTIN_IDS = new Set(BUILTIN_PROFILES.map((p) => p.id));

/**
 * 牌組檔加進收藏：牌組一定是新的一副。收藏裡已經有的卡片和設定檔直接用，不覆蓋；
 * 沒有的才加進去，排在收藏最後面。
 */
export function planDeckImport(
  snapshot: StoreSnapshot,
  manifest: DeckManifest,
  now: number,
  newId: NewId = randomId,
): DeckPlan {
  const match = cardMatcher(snapshot.cards);
  const idMap = new Map<string, string>();
  const cards: CardRecord[] = [];
  for (const card of manifest.cards) {
    const local = match(card);
    if (local) {
      idMap.set(card.id, local.id);
      continue;
    }
    const id = newId();
    idMap.set(card.id, id);
    // 同一批照檔案裡的順序排
    const time = now + cards.length;
    cards.push({ ...card, id, createdAt: time, updatedAt: time });
  }

  const profiles: ProfileRecord[] = [];
  let profileId: string;
  if (manifest.profile) {
    profileId = manifest.profile.id;
    if (!snapshot.profiles.some((p) => p.id === profileId)) {
      profiles.push({ ...manifest.profile, createdAt: now, updatedAt: now });
    }
  } else {
    // 檔案沒附設定檔時只能用內建的；不認得的改用基本設定檔
    profileId = BUILTIN_IDS.has(manifest.deck.profileId)
      ? manifest.deck.profileId
      : BASIC_PROFILE.id;
  }

  const deck: DeckRecord = {
    ...manifest.deck,
    id: newId(),
    profileId,
    cards: remapEntries(manifest.deck.cards, idMap),
    createdAt: now,
    updatedAt: now,
  };

  return {
    cards,
    decks: [deck],
    profiles,
    imageIds: missingImages(snapshot, [...cards.map((c) => c.imageId), deck.back]),
    deck,
    addedCards: cards.length,
  };
}
