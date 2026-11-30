import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { pwa } from './plugins/pwa.ts';

// 開發時 /api 轉給本機的 Worker（pnpm --filter @playmat/worker dev），房間的 WebSocket 也一起轉
const api = { '/api': { target: 'http://127.0.0.1:8787', ws: true } };

export default defineConfig({
  plugins: [react(), tailwindcss(), pwa()],
  // shadcn 元件用 @/ 指到 src
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rolldownOptions: {
      output: {
        // React 另外放一個檔案：發佈新版多半只改自己的程式，這個檔案的雜湊不變，瀏覽器可以繼續用快取
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  server: { proxy: api },
  preview: { proxy: api },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}', 'plugins/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
