import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { importFiles } from '../collection/import';
import { CollectionStore } from '../collection/store';
import { fakeProcessor, imageFile, uniqueDbName } from '../collection/test-utils';
import type { DeckRecord, ProfileRecord } from '../collection/types';
import { BASIC_PROFILE } from '../profiles/builtin';
import { BackupError, exportCollection, exportDeck, importCollection, importDeck } from './backup';
import { MANIFEST_PATH } from './format';
import { createZip, openZip } from './zip';

const processor = fakeProcessor();
/** 等一下再改，讓修改時間確實比較晚（同一毫秒內不算比較新）。 */
const later = () => new Promise((r) => setTimeout(r, 5));
const openStore = () => CollectionStore.open(uniqueDbName());

/** 照給的順序回傳新增的卡片（匯入本身照檔名排序）。 */
async function addCards(store: CollectionStore, ...contents: string[]) {
  const summary = await importFiles(
    contents.map((c) => imageFile(`${c}.png`, c)),
    { store, processor },
  );
  return contents.map((c) => summary.added.find((card) => card.name === c)!);
}

async function backImage(content: string) {
  return processor.process(imageFile('back.png', content));
}

function customProfile(name: string, time = 1000): ProfileRecord {
  return { ...BASIC_PROFILE, id: crypto.randomUUID(), name, createdAt: time, updatedAt: time };
}

async function newDeck(store: CollectionStore, init: Partial<DeckRecord> = {}) {
  return store.putDeck({
    id: crypto.randomUUID(),
    name: '測試牌組',
    profileId: BASIC_PROFILE.id,
    back: null,
    cards: [],
    createdAt: 2000,
    updatedAt: 2000,
    ...init,
  });
}

/** 收藏裡的全部內容，卡圖換成文字方便比對。 */
async function contents(store: CollectionStore) {
  const snapshot = await store.snapshot();
  const images = await store.readImages([...snapshot.imageIds]);
  return {
    cards: snapshot.cards,
    decks: snapshot.decks,
    profiles: snapshot.profiles,
    images: Object.fromEntries(
      images.map((i) => [i.id, `${i.type} ${new TextDecoder().decode(i.data)}`]),
    ),
  };
}

/** 改寫檔案裡的 playmat.json，其他項目照抄。 */
async function rewrite(blob: Blob, change: (manifest: Record<string, unknown>) => void) {
  const zip = await openZip(blob);
  const files = [];
  for (const path of zip.paths) {
    let data = (await zip.read(path))!;
    if (path === MANIFEST_PATH) {
      const manifest = JSON.parse(new TextDecoder().decode(data)) as Record<string, unknown>;
      change(manifest);
      data = new TextEncoder().encode(JSON.stringify(manifest));
    }
    files.push({ path, data });
  }
  return createZip(files);
}

async function expectError(promise: Promise<unknown>, code: string, actual?: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(BackupError);
  expect(error).toMatchObject({ code, ...(actual && { actual }) });
}

/** 一份有卡片、標籤、自訂牌背、自訂設定檔的收藏。 */
async function sampleCollection() {
  const store = await openStore();
  const [fire, water, grass] = await addCards(store, '火焰', '流水', '青草');
  await store.updateCard(fire!.id, { tags: ['紅', '攻擊'], note: '先手用' });
  const profile = customProfile('我的牌桌');
  await store.putProfile(profile);
  const deck = await newDeck(store, {
    name: '紅藍',
    profileId: profile.id,
    cards: [
      { cardId: fire!.id, count: 3 },
      { cardId: water!.id, count: 2 },
    ],
  });
  await store.setDeckBack(deck.id, await backImage('星空牌背'));
  await newDeck(store, { name: '綠', cards: [{ cardId: grass!.id, count: 4 }] });
  return { store, cards: { fire: fire!, water: water!, grass: grass! }, deck, profile };
}

describe('收藏檔', () => {
  it('在空的收藏匯入後，卡片、卡圖、牌組、設定檔完全一致', async () => {
    const { store } = await sampleCollection();
    const exported = await exportCollection(store);
    expect(exported).toMatchObject({ cards: 3, decks: 2, profiles: 1 });

    const other = await openStore();
    const plan = await importCollection(other, exported.blob);
    expect(plan.added).toEqual({ cards: 3, decks: 2, profiles: 1 });
    expect(plan.updated).toBe(0);
    expect(await contents(other)).toEqual(await contents(store));
  });

  it('檔案可以用一般的解壓縮工具打開：卡圖是一般的圖檔', async () => {
    const { store } = await sampleCollection();
    const zip = await openZip((await exportCollection(store)).blob);
    expect(zip.paths[0]).toBe(MANIFEST_PATH);
    expect(zip.paths.filter((p) => /^images\/[0-9a-f]{64}\.webp$/.test(p))).toHaveLength(4);
  });

  it('同一個收藏檔匯入兩次，第二次什麼都不變', async () => {
    const { store } = await sampleCollection();
    const { blob } = await exportCollection(store);
    const other = await openStore();
    await importCollection(other, blob);
    const before = await contents(other);
    const plan = await importCollection(other, blob);
    expect(plan.added).toEqual({ cards: 0, decks: 0, profiles: 0 });
    expect(plan.updated).toBe(0);
    expect(await contents(other)).toEqual(before);
  });

  it('跟現有收藏合併：什麼都不刪，同一張卡圖不重複，留下比較新的那份', async () => {
    const { store, cards, deck } = await sampleCollection();
    const { blob } = await exportCollection(store);

    const other = await openStore();
    // 另一邊早就有同一張卡圖的「火焰」，卡片識別碼不一樣，而且之後改過名字
    const [localFire, onlyHere] = await addCards(other, '火焰', '只在這裡');
    await later();
    const renamed = await other.updateCard(localFire!.id, { name: '烈焰' });
    // 另一邊也有同一副牌組，但比較舊
    await other.applyImport({
      cards: [],
      profiles: [],
      images: [],
      decks: [{ ...deck, name: '舊的紅藍', updatedAt: 1 }],
    });

    const plan = await importCollection(other, blob);
    expect(plan.added).toEqual({ cards: 2, decks: 1, profiles: 1 });
    expect(plan.updated).toBe(1);

    const result = await other.snapshot();
    expect(result.cards.map((c) => c.name).sort()).toEqual(['只在這裡', '流水', '烈焰', '青草']);
    expect(result.cards.find((c) => c.id === onlyHere!.id)).toBeDefined();
    // 卡片留下比較新的那份（另一邊改過名字），牌組留下比較新的那份（檔案裡的）
    expect(result.cards.find((c) => c.id === localFire!.id)).toEqual(renamed);
    const merged = result.decks.find((d) => d.id === deck.id)!;
    expect(merged.name).toBe('紅藍');
    // 牌組裡的「火焰」換成另一邊原本那張
    expect(merged.cards).toEqual([
      { cardId: localFire!.id, count: 3 },
      { cardId: cards.water.id, count: 2 },
    ]);
  });

  it('檔案裡的卡片比較新時換掉卡名、標籤、筆記，卡圖不動', async () => {
    const { store, cards } = await sampleCollection();
    const other = await openStore();
    await importCollection(other, (await exportCollection(store)).blob);
    await later();
    const updated = await store.updateCard(cards.water.id, { name: '激流', tags: ['藍'] });

    const plan = await importCollection(other, (await exportCollection(store)).blob);
    expect(plan.updated).toBe(1);
    const water = (await other.snapshot()).cards.find((c) => c.id === cards.water.id);
    expect(water).toEqual(updated);
  });

  it('換成較新的牌組時，沒有其他地方用到的舊牌背會刪掉', async () => {
    const { store, deck } = await sampleCollection();
    const other = await openStore();
    await importCollection(other, (await exportCollection(store)).blob);
    const oldBack = (await other.snapshot()).decks.find((d) => d.id === deck.id)!.back!;

    await later();
    const changed = await store.setDeckBack(deck.id, await backImage('海浪牌背'));
    await importCollection(other, (await exportCollection(store)).blob);
    const result = await other.snapshot();
    expect(result.decks.find((d) => d.id === deck.id)!.back).toBe(changed.back);
    expect(result.imageIds.has(oldBack)).toBe(false);
    expect(result.imageIds.has(changed.back!)).toBe(true);
  });
});

describe('牌組檔', () => {
  it('只帶牌組用到的卡片；匯入成一副新的牌組，自訂設定檔一起加進來', async () => {
    const { store, deck, profile } = await sampleCollection();
    const { blob } = await exportDeck(store, deck.id);
    const zip = await openZip(blob);
    // 兩張卡圖加一張牌背
    expect(zip.paths.filter((p) => p.startsWith('images/'))).toHaveLength(3);

    const other = await openStore();
    const plan = await importDeck(other, blob, 5000);
    expect(plan.addedCards).toBe(2);
    const result = await other.snapshot();
    expect(result.cards.map((c) => c.name)).toEqual(['火焰', '流水']);
    expect(result.cards.every((c) => c.createdAt >= 5000)).toBe(true);
    expect(result.cards[0]!.tags).toEqual(['紅', '攻擊']);
    expect(result.profiles).toEqual([{ ...profile, createdAt: 5000, updatedAt: 5000 }]);
    const [imported] = result.decks;
    expect(imported).toMatchObject({ name: '紅藍', profileId: profile.id, createdAt: 5000 });
    expect(imported!.id).not.toBe(deck.id);
    expect(imported!.cards.map((e) => e.count)).toEqual([3, 2]);
    expect(result.imageIds.has(imported!.back!)).toBe(true);
  });

  it('收藏裡已經有的卡片和設定檔直接用，同一張卡圖不重複建立', async () => {
    const { store, deck } = await sampleCollection();
    const { blob } = await exportDeck(store, deck.id);
    const other = await openStore();
    const [localFire] = await addCards(other, '火焰');

    const first = await importDeck(other, blob);
    expect(first.addedCards).toBe(1);
    expect(first.deck.cards[0]).toEqual({ cardId: localFire!.id, count: 3 });

    const second = await importDeck(other, blob);
    expect(second.addedCards).toBe(0);
    const result = await other.snapshot();
    expect(result.cards).toHaveLength(2);
    expect(result.profiles).toHaveLength(1);
    expect(result.decks).toHaveLength(2);
    expect(second.deck.cards).toEqual(first.deck.cards);
  });

  it('用內建設定檔的牌組不附設定檔；不認得的設定檔改用基本設定檔', async () => {
    const { store, cards } = await sampleCollection();
    const basic = await newDeck(store, { cards: [{ cardId: cards.grass.id, count: 1 }] });
    const { blob } = await exportDeck(store, basic.id);
    const other = await openStore();
    expect((await importDeck(other, blob)).deck.profileId).toBe(BASIC_PROFILE.id);

    const unknown = await rewrite(blob, (m) => {
      (m.deck as DeckRecord).profileId = 'gone';
    });
    const plan = await importDeck(other, unknown);
    expect(plan.deck.profileId).toBe(BASIC_PROFILE.id);
    expect(plan.profiles).toEqual([]);
  });
});

describe('有問題的檔案', () => {
  it('不是備份檔', async () => {
    const store = await openStore();
    await expectError(importCollection(store, new Blob(['hello'])), 'not-playmat');
    const noManifest = createZip([{ path: 'a.txt', data: new Uint8Array([1]) }]);
    await expectError(importCollection(store, noManifest), 'not-playmat');
    const notJson = createZip([{ path: MANIFEST_PATH, data: new Uint8Array([0xff, 0xfe]) }]);
    await expectError(importCollection(store, notJson), 'not-playmat');
  });

  it('收藏檔和牌組檔放錯地方時說明是哪一種', async () => {
    const { store, deck } = await sampleCollection();
    const other = await openStore();
    const collection = (await exportCollection(store)).blob;
    const deckFile = (await exportDeck(store, deck.id)).blob;
    await expectError(importDeck(other, collection), 'wrong-kind', 'collection');
    await expectError(importCollection(other, deckFile), 'wrong-kind', 'deck');
  });

  it('新版本匯出的檔案', async () => {
    const { store } = await sampleCollection();
    const file = await rewrite((await exportCollection(store)).blob, (m) => {
      m.version = 99;
    });
    await expectError(importCollection(await openStore(), file), 'newer-version');
  });

  it('內容不合理時整個不匯入', async () => {
    const { store } = await sampleCollection();
    const blob = (await exportCollection(store)).blob;
    const other = await openStore();
    const broken = [
      (m: Record<string, unknown>) => {
        (m.decks as DeckRecord[])[0]!.cards.push({ cardId: 'missing', count: 1 });
      },
      (m: Record<string, unknown>) => {
        (m.profiles as ProfileRecord[])[0]!.id = BASIC_PROFILE.id;
      },
      (m: Record<string, unknown>) => {
        m.images = [];
      },
      (m: Record<string, unknown>) => {
        delete m.exportedAt;
      },
    ];
    for (const change of broken) {
      await expectError(importCollection(other, await rewrite(blob, change)), 'invalid');
    }
    expect(await contents(other)).toEqual(await contents(await openStore()));
  });

  it('卡圖內容被換掉或缺少時整個不匯入', async () => {
    const { store } = await sampleCollection();
    const zip = await openZip((await exportCollection(store)).blob);
    const files = [];
    for (const path of zip.paths) files.push({ path, data: (await zip.read(path))! });

    const other = await openStore();
    const swapped = files.map((f, i) =>
      i === 1 ? { ...f, data: new TextEncoder().encode('別的圖') } : f,
    );
    await expectError(importCollection(other, createZip(swapped)), 'corrupted');
    await expectError(importCollection(other, createZip(files.slice(0, -1))), 'corrupted');
    expect((await other.snapshot()).cards).toEqual([]);
  });
});
