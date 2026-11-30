import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * 只用鍵盤走完整個流程：從首頁到收藏載入示範卡片、看卡片、改牌組、開單人牌桌、
 * 抽牌、把手牌移到別的區域、結束回合、看快捷鍵、撤回。除了打開首頁，全程不碰滑鼠。
 */

/** 目前焦點所在元素的無障礙名稱（aria-label 或文字）。 */
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
  });

/** 一直按 Tab（或 Shift+Tab）直到 target 拿到焦點。 */
async function tabTo(page: Page, target: Locator, { back = false, max = 120 } = {}) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    // 符合 target 的任何一個元素拿到焦點都算
    const focused = await target
      .evaluateAll((els) => els.some((el) => el === document.activeElement))
      .catch(() => false);
    if (focused) return;
    seen.push(await focusedName(page));
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
  }
  throw new Error(
    `按了 ${max} 次 Tab 還是到不了：${target.toString()}
經過：${seen.slice(-30).join(' → ')}`,
  );
}

test('只用鍵盤走完收藏、牌組、單人牌桌', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');

  // 第一個 Tab 是「跳到主要內容」，看得到
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '跳到主要內容' })).toBeFocused();
  await expect(page.getByRole('button', { name: '跳到主要內容' })).toBeInViewport();

  // 導覽到收藏：換頁後焦點在新頁面的標題，分頁標題也跟著換
  await tabTo(page, page.getByRole('link', { name: '收藏', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/collection$/);
  await expect(page).toHaveTitle('收藏｜playmat');
  await expect(page.getByRole('heading', { level: 1, name: '收藏' })).toBeFocused();

  // 載入示範卡片：空狀態消失後焦點留在標題
  await tabTo(page, page.getByRole('button', { name: '載入示範卡片' }));
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('已載入 12 張示範卡片和一副示範牌組，可以到單人牌桌試玩'),
  ).toBeVisible();
  await expect(page.getByText('12 張卡片')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: '收藏' })).toBeFocused();

  // 打開一張卡片，Esc 關掉後焦點回到那張卡片
  const tile = page.getByRole('button', { name: '藍色三角形，查看卡片' });
  await tabTo(page, tile);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: '藍色三角形' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(tile).toBeFocused();

  // 牌組：打開示範牌組，多加一張紅色圓形
  await tabTo(page, page.getByRole('link', { name: '牌組', exact: true }), { back: true });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: '牌組' })).toBeFocused();
  await tabTo(page, page.getByRole('link', { name: /示範牌組/ }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/decks\/[\w-]+$/);
  const add = page.getByRole('button', { name: '加一張「紅色圓形」' });
  await tabTo(page, add);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('紅色圓形：3 張', { exact: true }).first()).toBeVisible();
  await expect(add.first()).toBeFocused();

  // 單人牌桌：選好的牌組直接開始
  await tabTo(page, page.getByRole('link', { name: '單人牌桌', exact: true }), { back: true });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: '單人牌桌' })).toBeFocused();
  await expect(page.getByRole('combobox', { name: '牌組' }).first()).toHaveValue(/.+/);
  await tabTo(page, page.getByRole('button', { name: '開始', exact: true }));
  await page.keyboard.press('Enter');
  const log = page.getByRole('complementary', { name: '對戰紀錄' });
  await expect(log.getByText(/玩家一抽了 5 張牌/)).toBeVisible();

  // D 抽一張
  await page.keyboard.press('d');
  await expect(log.getByText('玩家一抽了 1 張牌')).toBeVisible();

  // Tab 到自己的一張手牌，Enter 選取，Shift+F10 開選單，移到自由區
  const handCard = page.locator('[data-hand="0"] [data-card-id]');
  await tabTo(page, handCard);
  const cardId = await page.evaluate(
    () => (document.activeElement as HTMLElement).dataset.cardId ?? '',
  );
  const cardName = (await focusedName(page)).split('，')[0]!;
  await page.keyboard.press('Enter');
  await expect(page.locator(`[data-card-id="${cardId}"]`)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  // 等焦點真的進到選單（第一個項目）再按方向鍵，不然按鍵會落在牌上
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  const moveItem = menu.getByRole('menuitem', { name: '移到自由區' });
  for (
    let i = 0;
    i < 30 && !(await moveItem.evaluate((el) => el === document.activeElement));
    i++
  ) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(moveItem).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  // 用整段紀錄比對，失敗時看得到實際寫了什麼
  await expect.poll(() => log.innerText()).toContain(`玩家一把${cardName}從手牌區放到自由區`);
  // 牌換了區域，焦點跟著牌走
  await expect(page.locator(`[data-card-id="${cardId}"]`)).toBeFocused();
  await expect(page.locator('[data-hand="0"]').locator(`[data-card-id="${cardId}"]`)).toHaveCount(
    0,
  );

  // E 結束回合，? 看快捷鍵，Esc 關掉，Ctrl+Z 撤回
  await page.keyboard.press('e');
  await expect(log.getByText(/玩家一結束回合，換玩家二/)).toBeVisible();
  await page.keyboard.press('Shift+Slash');
  const shortcuts = page.getByRole('dialog', { name: '快捷鍵' });
  await expect(shortcuts).toBeVisible();
  await expect(shortcuts.getByText('打開卡片選單，可以移到任何區域')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shortcuts).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect(log.getByText(/撤回了上一個操作/)).toBeVisible();

  expect(errors).toEqual([]);
});
