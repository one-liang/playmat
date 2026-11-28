import { expect, test } from '@playwright/test';

test('首頁可以打開', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('playmat');
  await expect(page.getByRole('heading', { level: 1, name: 'playmat' })).toBeVisible();
});
