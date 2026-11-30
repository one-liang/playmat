import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { BASIC_PROFILE } from '../profiles/builtin';
import { importFiles } from './import';
import { CollectionStore } from './store';
import { fakeProcessor, imageFile, uniqueDbName } from './test-utils';

async function freshStore() {
  const name = uniqueDbName();
  return { name, store: await CollectionStore.open(name) };
}

describe('importFiles', () => {
  it('卡名是去掉副檔名的檔名，照檔名的自然順序排列', async () => {
    const { store } = await freshStore();
    const summary = await importFiles(
      [imageFile('卡 10.png'), imageFile('卡 2.jpg', '卡 2', 'image/jpeg'), imageFile('卡 1.webp')],
      { store, processor: fakeProcessor() },
    );
    expect(summary.added).toHaveLength(3);
    expect((await store.listCards()).map((c) => c.name)).toEqual(['卡 1', '卡 2', '卡 10']);
  });

  it('同一張卡圖不重複匯入，同一批裡重複的也一樣', async () => {
    const { store } = await freshStore();
    const processor = fakeProcessor();
    await importFiles([imageFile('a.png', '火焰')], { store, processor });
    const summary = await importFiles(
      [imageFile('b.png', '火焰'), imageFile('c.png', '流水'), imageFile('d.png', '流水')],
      { store, processor },
    );
    expect(summary.added.map((c) => c.name)).toEqual(['c']);
    expect(summary.duplicates).toEqual(['b.png', 'd.png']);
    expect(await store.listCards()).toHaveLength(2);
  });

  it('忽略不支援的格式，讀不出來的檔案列出來，其他照常匯入', async () => {
    const { store } = await freshStore();
    const summary = await importFiles(
      [
        imageFile('說明.txt', 'x', 'text/plain'),
        imageFile('壞掉.png', 'broken'),
        imageFile('好的.png'),
        new File(['x'], 'scan.JPG'),
      ],
      { store, processor: fakeProcessor() },
    );
    expect(summary.ignored).toBe(1);
    expect(summary.failed).toEqual(['壞掉.png']);
    expect(summary.added.map((c) => c.name).sort()).toEqual(['scan', '好的']);
  });

  it('回報進度，停止後已存的卡片留著', async () => {
    const { store } = await freshStore();
    const controller = new AbortController();
    const progress: number[] = [];
    const files = Array.from({ length: 20 }, (_, i) => imageFile(`${i}.png`));
    const summary = await importFiles(files, {
      store,
      processor: fakeProcessor(),
      concurrency: 2,
      signal: controller.signal,
      onProgress: (done) => {
        progress.push(done);
        if (done === 5) controller.abort();
      },
    });
    expect(summary.stopped).toBe(true);
    expect(progress[0]).toBe(0);
    expect(summary.added.length).toBeGreaterThanOrEqual(5);
    expect(summary.added.length).toBeLessThan(20);
    expect(await store.listCards()).toHaveLength(summary.added.length);
  });
});

describe('CollectionStore', () => {
  it('重新打開資料庫，卡片、卡圖、修改都還在', async () => {
    const { name, store } = await freshStore();
    await importFiles([imageFile('火焰.png')], { store, processor: fakeProcessor() });
    const [card] = await store.listCards();
    await store.updateCard(card!.id, {
      name: ' 火焰龍 ',
      tags: ['主力', ' 主力', '火'],
      note: ' 先手 ',
    });
    store.close();

    const reopened = await CollectionStore.open(name);
    const [saved] = await reopened.listCards();
    expect(saved).toMatchObject({ name: '火焰龍', tags: ['主力', '火'], note: '先手' });
    const image = await reopened.getImage(saved!.imageId);
    expect(await image?.text()).toBe('火焰.png');
    expect(image?.type).toBe('image/webp');
  });

  it('卡名改成空白時保留原本的卡名', async () => {
    const { store } = await freshStore();
    await importFiles([imageFile('火焰.png')], { store, processor: fakeProcessor() });
    const [card] = await store.listCards();
    expect((await store.updateCard(card!.id, { name: '   ' })).name).toBe('火焰');
  });

  it('刪除卡片也刪掉卡圖，之後可以重新匯入', async () => {
    const { store } = await freshStore();
    const processor = fakeProcessor();
    await importFiles([imageFile('火焰.png')], { store, processor });
    const [card] = await store.listCards();
    await store.deleteCard(card!.id);
    expect(await store.listCards()).toEqual([]);
    expect(await store.getImage(card!.imageId)).toBeNull();
    const again = await importFiles([imageFile('火焰.png')], { store, processor });
    expect(again.added).toHaveLength(1);
  });
});

const deck = (cards: { cardId: string; count: number }[]) => ({
  id: crypto.randomUUID(),
  name: ' 火焰牌組 ',
  profileId: 'basic',
  back: null,
  cards,
  createdAt: Date.now(),
  updatedAt: 0,
});

describe('牌組', () => {
  it('存檔時去掉張數 0 的項目和卡名前後空白，重新打開還在', async () => {
    const { name, store } = await freshStore();
    await importFiles([imageFile('火焰.png'), imageFile('流水.png')], {
      store,
      processor: fakeProcessor(),
    });
    const [fire, water] = await store.listCards();
    await store.putDeck(
      deck([
        { cardId: fire!.id, count: 3 },
        { cardId: water!.id, count: 0 },
      ]),
    );
    store.close();
    const [saved] = await (await CollectionStore.open(name)).listDecks();
    expect(saved).toMatchObject({ name: '火焰牌組', cards: [{ cardId: fire!.id, count: 3 }] });
  });

  it('刪除卡片時也從牌組移除', async () => {
    const { store } = await freshStore();
    await importFiles([imageFile('火焰.png'), imageFile('流水.png')], {
      store,
      processor: fakeProcessor(),
    });
    const [fire, water] = await store.listCards();
    await store.putDeck(
      deck([
        { cardId: fire!.id, count: 3 },
        { cardId: water!.id, count: 2 },
      ]),
    );
    const result = await store.deleteCard(fire!.id);
    expect(result?.decks[0]?.cards).toEqual([{ cardId: water!.id, count: 2 }]);
    expect((await store.listDecks())[0]?.cards).toEqual([{ cardId: water!.id, count: 2 }]);
  });

  it('換牌背、改回內建牌背時，沒人用的舊牌背會刪掉', async () => {
    const { store } = await freshStore();
    const processor = fakeProcessor();
    const saved = await store.putDeck(deck([]));
    const back = await processor.process(imageFile('牌背.png'));
    const withBack = await store.setDeckBack(saved.id, back);
    expect(withBack.back).toBe(back.imageId);
    expect(await store.getImage(back.imageId)).not.toBeNull();

    const reset = await store.setDeckBack(saved.id, null);
    expect(reset.back).toBeNull();
    expect(await store.getImage(back.imageId)).toBeNull();
  });

  it('兩副牌組共用的牌背，刪掉其中一副時保留', async () => {
    const { store } = await freshStore();
    const back = await fakeProcessor().process(imageFile('牌背.png'));
    const a = await store.putDeck(deck([]));
    const b = await store.putDeck(deck([]));
    await store.setDeckBack(a.id, back);
    await store.setDeckBack(b.id, back);
    await store.deleteDeck(a.id);
    expect(await store.getImage(back.imageId)).not.toBeNull();
    await store.deleteDeck(b.id);
    expect(await store.getImage(back.imageId)).toBeNull();
  });
});

describe('自訂設定檔', () => {
  const profile = (name: string) => ({
    ...BASIC_PROFILE,
    id: crypto.randomUUID(),
    name,
    createdAt: Date.now(),
    updatedAt: 0,
  });

  it('存檔時去掉名稱前後空白，名稱空白時保留原本的；重新打開還在', async () => {
    const { name, store } = await freshStore();
    const saved = await store.putProfile(profile('  我的設定檔 '));
    expect(saved.name).toBe('我的設定檔');
    expect((await store.putProfile({ ...saved, name: '   ' })).name).toBe('   ');
    store.close();
    const reopened = await CollectionStore.open(name);
    expect((await reopened.listProfiles()).map((p) => p.id)).toEqual([saved.id]);
  });

  it('刪除設定檔時，原本用它的牌組改用指定的設定檔', async () => {
    const { store } = await freshStore();
    const custom = await store.putProfile(profile('自訂'));
    const using = await store.putDeck({ ...deck([]), profileId: custom.id });
    const other = await store.putDeck(deck([]));
    const changed = await store.deleteProfile(custom.id, 'basic');
    expect(changed.map((d) => d.id)).toEqual([using.id]);
    const decks = await store.listDecks();
    expect(decks.find((d) => d.id === using.id)?.profileId).toBe('basic');
    expect(decks.find((d) => d.id === other.id)?.profileId).toBe(other.profileId);
    expect(await store.listProfiles()).toEqual([]);
  });

  it('從舊版資料庫升級，原本的牌組還在', async () => {
    const name = uniqueDbName();
    const old = await openDB(name, 2, {
      upgrade(db) {
        const cards = db.createObjectStore('cards', { keyPath: 'id' });
        cards.createIndex('by-image', 'imageId', { unique: true });
        cards.createIndex('by-source', 'sourceHash');
        db.createObjectStore('images', { keyPath: 'id' });
        db.createObjectStore('decks', { keyPath: 'id' });
      },
    });
    await old.put('decks', deck([]));
    old.close();
    const store = await CollectionStore.open(name);
    expect(await store.listDecks()).toHaveLength(1);
    expect(await store.listProfiles()).toEqual([]);
  });
});
