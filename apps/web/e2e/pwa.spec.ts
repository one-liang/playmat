import { expect, test } from '@playwright/test';
import { buildDeck, palette } from './collection';

/**
 * PWA：Service Worker 裝好後關掉網路，重新打開網站，收藏和單人牌桌照樣能用；
 * 首頁說明沒有網路時哪些功能還能用。
 */

const CARDS = palette('橘', [
  [230, 140, 60],
  [200, 110, 40],
  [250, 170, 90],
  [170, 90, 30],
]);
const COPIES = 2;

test('裝好之後沒有網路也能打開收藏和單人牌桌', async ({ page, context }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await test.step('manifest 和 Service Worker 都在', async () => {
    const manifest = await page.request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBe(true);
    expect(await manifest.json()).toMatchObject({ name: 'playmat', display: 'standalone' });
    await buildDeck(page, CARDS, COPIES);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  });

  await test.step('關掉網路後重新打開網站，收藏還在', async () => {
    await context.setOffline(true);
    await page.goto('/#/collection');
    await page.reload();
    const failed = await page.evaluate(() =>
      fetch('/api/health').then(
        () => false,
        () => true,
      ),
    );
    expect(failed).toBe(true);
    await expect(page.getByRole('heading', { level: 1, name: '收藏' })).toBeVisible();
    for (const card of CARDS) {
      await expect(page.getByRole('button', { name: `${card.name}，查看卡片` })).toBeVisible();
    }
  });

  await test.step('單人牌桌可以開局', async () => {
    await page.goto('/#/play');
    await page.getByRole('button', { name: '開始' }).click();
    await expect(page.getByRole('group', { name: /的區域$/ })).toHaveCount(2);
  });

  await test.step('首頁說明線上對戰需要網路', async () => {
    await page.goto('/');
    await expect(page.getByRole('status', { name: '目前沒有網路連線' })).toBeVisible();
    await expect(page.getByRole('button', { name: '建立房間' })).toBeDisabled();
  });

  await context.setOffline(false);
  expect(errors).toEqual([]);
});
