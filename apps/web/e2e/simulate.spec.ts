import { expect, test } from '@playwright/test';
import { buildDeck, palette } from './collection';

/**
 * 起手模擬在真的 Web Worker 裡跑：從牌組頁過去，結果跟理論值相符，1 萬次在 3 秒內完成。
 */

const CARDS = palette('紫', [
  [150, 90, 200],
  [120, 70, 170],
  [180, 120, 230],
  [90, 50, 140],
]);
const COPIES = 2;

/** 8 張裡有 2 張紫 1，抽 5 張至少 1 張的機率：1 − C(6,5)／C(8,5)。 */
const EXPECTED = 1 - 6 / 56;

test('起手模擬在背景執行，結果符合理論值', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await buildDeck(page, CARDS, COPIES);
  await page.getByRole('link', { name: '起手模擬' }).last().click();
  await expect(page).toHaveURL(/#\/simulate\/[\w-]+$/);
  await expect(page.getByText('牌組 8 張，起手手牌 5 張')).toBeVisible();

  await page.getByRole('button', { name: '新增條件' }).click();
  await expect(page.getByLabel('第 1 個條件的卡名')).toHaveValue('紫 1');
  const status = page.getByText(/^模擬 10,000 次，用時 [\d.]+ 秒$/);
  await expect(status).toBeVisible();
  const seconds = Number(/用時 ([\d.]+) 秒/.exec((await status.textContent()) ?? '')![1]);
  expect(seconds).toBeLessThan(3);

  const result = page.getByRole('group', { name: '第 1 個條件的機率' });
  const percent = Number(/([\d.]+)%/.exec((await result.textContent()) ?? '')![1]) / 100;
  expect(Math.abs(percent - EXPECTED)).toBeLessThan(0.02);

  await page.getByLabel('模擬次數').selectOption({ label: '100 萬次' });
  await expect(page.getByText(/^模擬 1,000,000 次，用時 [\d.]+ 秒$/)).toBeVisible({
    timeout: 20_000,
  });
  expect(errors).toEqual([]);
});
