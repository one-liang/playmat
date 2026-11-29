import { expect, test, type Browser, type Page } from '@playwright/test';
import { buildDeck, palette } from './collection';

/**
 * 自訂牌桌設定檔：在編輯器加一個格位區和放牌步驟，
 * 單人牌桌和雙人房間都照這份設定檔的版面和開局程序開局。
 */

const PROFILE = '兩格開局';
const COPIES = 2;
const CARDS = palette('綠', [
  [60, 160, 90],
  [40, 120, 70],
  [100, 200, 120],
  [30, 90, 60],
]);
/** 牌組 8 張：開局放 2 張到格位區、抽 5 張，牌庫剩 1 張。 */
const DECK_LEFT = CARDS.length * COPIES - 2 - 5;

async function newPage(browser: Browser, baseURL: string | undefined, errors: string[]) {
  const context = await browser.newContext({ baseURL });
  context.on('weberror', (e) => errors.push(e.error().message));
  return context.newPage();
}

/** 從基本設定檔開始：加一個格位區，開局程序最後放 2 張牌到格位區。 */
async function createProfile(page: Page) {
  await page.goto('/#/profiles');
  await page.getByRole('button', { name: '新增設定檔' }).click();
  await expect(page).toHaveURL(/#\/profiles\/[\w-]+$/);
  const panel = page.getByRole('complementary', { name: '設定檔' });
  await panel.getByLabel('設定檔名稱').fill(PROFILE);
  await expect(page.getByRole('heading', { level: 1, name: PROFILE })).toBeVisible();

  // 基本版面已經排滿，新的格位區會讓版面多出兩列
  await page.getByRole('button', { name: '新增區域' }).click();
  await page.getByRole('menuitem', { name: '格位區' }).click();
  await expect(page.getByRole('button', { name: /^格位區，格位區 4 格，/ })).toBeVisible();
  await expect(page.getByRole('group', { name: '列數', exact: true })).toContainText('6');

  await page.getByRole('tab', { name: /開局程序/ }).click();
  await panel.getByRole('button', { name: '新增步驟' }).click();
  await page.getByRole('menuitem', { name: '從牌庫拿牌放到區域' }).click();
  await panel.getByLabel('第 3 步放到哪個區域').selectOption({ label: '格位區' });
  await panel.getByLabel('第 3 步的張數').fill('2');
  await expect(page.getByRole('tab', { name: /開局程序/ })).toContainText('3');
}

/** 雙方的區域裡都有放了 2 張牌的格位區，牌庫照開局程序扣掉張數。 */
async function expectCustomTable(page: Page) {
  const areas = page.getByRole('group', { name: /的區域$/ });
  await expect(areas).toHaveCount(2);
  for (const area of await areas.all()) {
    await expect(area.getByRole('region', { name: '格位區，2 張', exact: true })).toBeVisible();
    await expect(
      area.getByRole('region', { name: `牌庫，${DECK_LEFT} 張`, exact: true }),
    ).toBeVisible();
  }
}

test('自訂設定檔用在單人牌桌和雙人房間', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const host = await newPage(browser, baseURL, errors);
  const guest = await newPage(browser, baseURL, errors);

  await test.step('組牌，在編輯器做一份自訂設定檔', async () => {
    await Promise.all([buildDeck(host, CARDS, COPIES), buildDeck(guest, CARDS, COPIES)]);
    await createProfile(host);
  });

  await test.step('單人牌桌選這份設定檔開局', async () => {
    await host.goto('/#/play');
    await host.getByLabel('牌桌設定檔').selectOption({ label: PROFILE });
    await host.getByRole('button', { name: '開始' }).click();
    await expectCustomTable(host);
  });

  await test.step('用這份設定檔開房間，對手加入後雙方都照它開局', async () => {
    await host.goto('/');
    await host.getByLabel('牌桌設定檔').selectOption({ label: PROFILE });
    await host.getByLabel('暱稱').fill('小安');
    await host.getByRole('button', { name: '建立房間' }).click();
    await expect(host).toHaveURL(/#\/room\/[A-Z0-9]{6}$/);
    await expect(host.getByText(`牌桌設定檔：${PROFILE}`)).toBeVisible();
    const code = host.url().split('/').pop()!;

    // 對手沒有這份設定檔，加入時從房間拿到
    await guest.goto(`/#/room/${code}`);
    await expect(guest.getByText(`房間代碼 ${code}，牌桌設定檔：${PROFILE}`)).toBeVisible();
    await guest.getByLabel('暱稱').fill('小美');
    await guest.getByRole('button', { name: '加入房間' }).click();

    for (const page of [host, guest]) {
      await page
        .getByLabel('牌組', { exact: true })
        .selectOption({ label: `新牌組（${CARDS.length * COPIES} 張）` });
      await page.getByRole('button', { name: '準備好了', exact: true }).click();
    }
    await guest.getByRole('button', { name: '猜正面' }).click();
    const chooses = host.getByRole('button', { name: '先攻', exact: true });
    await expect(chooses.or(host.getByText('等待小美選先攻或後攻。'))).toBeVisible();
    const first = (await chooses.isVisible()) ? host : guest;
    await first.getByRole('button', { name: '先攻', exact: true }).click();

    await expectCustomTable(host);
    await expectCustomTable(guest);
  });

  expect(errors).toEqual([]);
  await host.context().close();
  await guest.context().close();
});
