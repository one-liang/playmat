import { expect, test, type Page } from '@playwright/test';
import { cardPng } from './card-images';
import { palette } from './collection';

/**
 * 平板與手機：手機直放可以查卡、管理收藏、組牌；手機橫放可以對戰。
 * 用 Chromium 模擬手機的尺寸和觸控，畫面不會左右超出，主要操作都摸得到。
 */

const CARDS = palette('藍', [
  [60, 110, 200],
  [40, 90, 170],
  [90, 140, 230],
  [30, 70, 140],
]);
const COPIES = 2;

/** 用手指組牌：窄畫面一次只顯示一個窗格，加牌後看「牌組內容」按鈕上的張數。 */
async function buildDeckByTouch(page: Page) {
  await page.goto('/#/collection');
  await page.getByTestId('import-files').setInputFiles(
    CARDS.map((c) => ({
      name: `${c.name}.png`,
      mimeType: 'image/png',
      buffer: cardPng(c.color),
    })),
  );
  await expect(page.getByText(`匯入了 ${CARDS.length} 張卡片`, { exact: true })).toBeVisible();

  await page.goto('/#/decks');
  await page.getByRole('button', { name: '新增牌組' }).first().tap();
  await expect(page).toHaveURL(/#\/decks\/[\w-]+$/);
  const deckPane = page.getByRole('button', { name: /^牌組內容/ });
  let total = 0;
  for (const card of CARDS) {
    for (let i = 0; i < COPIES; i++) {
      await page
        .getByRole('button', { name: `加一張「${card.name}」` })
        .first()
        .tap();
      total++;
      await expect(deckPane).toHaveText(new RegExp(`${total}$`));
    }
  }
}

async function noSideways(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(width);
}

test.describe('手機直放', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('查卡、管理收藏、組牌，導覽收在按鈕裡', async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await buildDeckByTouch(page);
    await noSideways(page);

    await test.step('導覽列收成一顆按鈕，展開後換頁', async () => {
      const toggle = page.getByRole('button', { name: /主選單/ });
      await expect(toggle).toHaveText(/牌組/);
      await expect(page.getByRole('link', { name: '收藏', exact: true })).toBeHidden();
      await toggle.tap();
      await page.getByRole('link', { name: '收藏', exact: true }).tap();
      await expect(page).toHaveURL(/#\/collection$/);
      await expect(toggle).toHaveText(/收藏/);
      await noSideways(page);
    });

    await test.step('卡片對話框的按鈕在矮畫面也看得到', async () => {
      await page.getByRole('button', { name: `${CARDS[0]!.name}，查看卡片` }).tap();
      const dialog = page.getByRole('dialog', { name: CARDS[0]!.name });
      await expect(dialog.getByRole('button', { name: /下一張/ })).toBeInViewport();
      await dialog.getByRole('button', { name: /下一張/ }).tap();
      await expect(page.getByRole('dialog', { name: CARDS[1]!.name })).toBeVisible();
    });

    expect(errors).toEqual([]);
  });
});

test.describe('手機橫放', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('單人牌桌一開始就看得到自己的牌墊和手牌，紀錄收成抽屜', async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await buildDeckByTouch(page);
    await page.goto('/#/play');
    await page.getByRole('button', { name: '開始' }).tap();
    const table = page.getByRole('main', { name: '牌桌' });
    await expect(table).toBeVisible();
    await noSideways(page);

    await test.step('牌墊放不下時先捲到自己這一方', async () => {
      const box = (await table.boundingBox())!;
      const mine = (await page.getByRole('group', { name: '玩家一的區域' }).boundingBox())!;
      expect(mine.y).toBeGreaterThanOrEqual(box.y);
      expect(mine.y + mine.height).toBeLessThanOrEqual(box.y + box.height);
      await expect(page.locator('[data-hand="0"]')).toBeInViewport();
    });

    await test.step('手指點牌只選取，不跳出放大預覽', async () => {
      const card = page.locator('[data-hand="0"] [data-card-id]').first();
      await card.tap();
      await expect(card).toHaveClass(/selected/);
      await expect(page.getByText('拖曳移動，右鍵開啟選單')).toHaveCount(0);
    });

    await test.step('對戰紀錄從右側滑出，撤回和結束回合只在工具列', async () => {
      await page.getByRole('button', { name: '對戰紀錄' }).tap();
      await expect(page.getByRole('complementary', { name: '對戰紀錄' })).toBeInViewport();
      await expect(page.getByRole('button', { name: /^結束回合/ })).toHaveCount(1);
    });

    expect(errors).toEqual([]);
  });
});
