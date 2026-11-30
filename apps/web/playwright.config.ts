import { defineConfig, devices } from '@playwright/test';

// 跟開發用的 8787 錯開，本機開著 wrangler dev 也不會接到舊的建置結果
const port = 8790;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  // 端對端測試要抓得到偶發失敗，失敗一次就算失敗，不重試
  retries: 0,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // 跟正式站一樣由 Worker 同時提供前端和 API：先建置前端，再用 wrangler 在本機跑 Worker 和 Durable Object
    command: `pnpm run build && pnpm --filter @playmat/worker exec wrangler dev --ip 127.0.0.1 --port ${port} --show-interactive-dev-session=false`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
