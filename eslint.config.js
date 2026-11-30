import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    '**/dist/',
    '**/coverage/',
    '**/.wrangler/',
    '**/playwright-report/',
    '**/test-results/',
    '**/worker-configuration.d.ts',
    '.claude/',
    '.impeccable/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // shadcn 元件照它的慣例，同一個檔案也匯出樣式（例如 buttonVariants）
    files: ['apps/web/src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    files: [
      '**/*.config.{js,ts}',
      'apps/web/e2e/**/*.ts',
      'apps/web/plugins/**/*.ts',
      '**/scripts/**/*.mjs',
    ],
    languageOptions: { globals: globals.node },
  },
  prettier,
]);
