import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom 沒有 URL.createObjectURL，卡圖網址用假的代替
if (!URL.createObjectURL) {
  let next = 0;
  URL.createObjectURL = () => `blob:test/${next++}`;
  URL.revokeObjectURL = () => {};
}

afterEach(() => {
  cleanup();
});
