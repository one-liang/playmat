import { expect, test, type Browser, type Page } from '@playwright/test';
import { buildDeck, palette } from './collection';

/**
 * 備份與分享：在一個瀏覽器匯出收藏檔，另一個全新的瀏覽器匯入後，
 * 收藏、牌組、設定檔完全一致；牌組檔匯入時不會重複建立同一張卡圖。
 */

const PROFILE = '備份用版面';
const CARDS = palette('紫', [
  [120, 70, 160],
  [90, 50, 130],
  [150, 100, 190],
]);

async function newPage(browser: Browser, baseURL: string | undefined, errors: string[]) {
  const context = await browser.newContext({ baseURL });
  context.on('weberror', (e) => errors.push(e.error().message));
  return context.newPage();
}

/** 直接讀瀏覽器裡的收藏資料庫，卡圖換成內容的雜湊方便比對。 */
function dumpCollection(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('playmat');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const all = (name: string) =>
      new Promise<unknown[]>((resolve, reject) => {
        const request = db.transaction(name).objectStore(name).getAll();
        request.onsuccess = () => resolve(request.result as unknown[]);
        request.onerror = () => reject(request.error);
      });
    const [cards, decks, profiles, images] = await Promise.all(
      ['cards', 'decks', 'profiles', 'images'].map(all),
    );
    db.close();
    const hash = async (data: ArrayBuffer) =>
      [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    return {
      cards,
      decks,
      profiles,
      images: await Promise.all(
        (images as { id: string; type: string; data: ArrayBuffer }[]).map(async (i) => ({
          id: i.id,
          type: i.type,
          hash: await hash(i.data),
        })),
      ),
    };
  });
}

test('收藏檔在另一個瀏覽器還原出一模一樣的收藏，牌組檔不重複建立卡圖', async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const mine = await newPage(browser, baseURL, errors);
  const other = await newPage(browser, baseURL, errors);
  let collectionFile = '';
  let deckFile = '';
  let deckUrl = '';

  await test.step('組一副牌，改用自訂設定檔', async () => {
    await buildDeck(mine, CARDS, 2);
    deckUrl = mine.url();
    await mine.goto('/#/profiles');
    await mine.getByRole('button', { name: '新增設定檔' }).click();
    await expect(mine).toHaveURL(/#\/profiles\/[\w-]+$/);
    await mine
      .getByRole('complementary', { name: '設定檔' })
      .getByLabel('設定檔名稱')
      .fill(PROFILE);
    await expect(mine.getByRole('heading', { level: 1, name: PROFILE })).toBeVisible();

    await mine.goto(deckUrl);
    await mine.getByLabel('牌桌設定檔').selectOption({ label: PROFILE });
    await expect(mine.getByLabel('牌桌設定檔')).toHaveValue(/.+/);
  });

  await test.step('匯出收藏檔和牌組檔', async () => {
    const [deckDownload] = await Promise.all([
      mine.waitForEvent('download'),
      mine.getByRole('button', { name: '匯出牌組檔' }).click(),
    ]);
    expect(deckDownload.suggestedFilename()).toMatch(/\.playmat$/);
    deckFile = testInfo.outputPath('deck.playmat');
    await deckDownload.saveAs(deckFile);

    await mine.goto('/#/collection');
    await expect(mine.getByText('還沒有備份過')).toBeVisible();
    await mine.getByRole('button', { name: '備份' }).click();
    const [download] = await Promise.all([
      mine.waitForEvent('download'),
      mine.getByRole('menuitem', { name: '匯出收藏檔' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^playmat 收藏檔 \d{4}-\d{2}-\d{2}\.playmat$/);
    collectionFile = testInfo.outputPath('collection.playmat');
    await download.saveAs(collectionFile);
    await expect(
      mine.getByText('已匯出收藏檔：3 張卡片、1 副牌組、1 份設定檔', { exact: true }),
    ).toBeVisible();
    await expect(mine.getByText('今天備份過')).toBeVisible();
  });

  await test.step('另一個瀏覽器從收藏檔還原，資料完全一致', async () => {
    await other.goto('/#/collection');
    await expect(other.getByRole('heading', { name: '收藏還是空的' })).toBeVisible();
    await other.getByTestId('restore-collection').setInputFiles(collectionFile);
    await expect(
      other.getByText('收藏檔匯入完成：新增 3 張卡片、1 副牌組、1 份設定檔', { exact: true }),
    ).toBeVisible();
    for (const card of CARDS) {
      await expect(other.getByRole('button', { name: `${card.name}，查看卡片` })).toBeVisible();
    }
    expect(await dumpCollection(other)).toEqual(await dumpCollection(mine));

    await other.goto('/#/decks');
    const deck = other.getByRole('link', { name: /，編輯牌組$/ });
    await expect(deck).toHaveCount(1);
    await expect(deck).toContainText(PROFILE);
  });

  await test.step('同一個瀏覽器匯入牌組檔：多一副牌組，卡片和設定檔不重複', async () => {
    await other.getByTestId('import-deck').setInputFiles(deckFile);
    await expect(other.getByText(/^已匯入牌組「.+」，用到的卡片都已經在收藏裡$/)).toBeVisible();
    await expect(other.getByRole('link', { name: /，編輯牌組$/ })).toHaveCount(2);
    const after = await dumpCollection(other);
    expect(after.cards).toHaveLength(CARDS.length);
    expect(after.images).toHaveLength(CARDS.length);
    expect(after.profiles).toHaveLength(1);
  });

  expect(errors).toEqual([]);
});
