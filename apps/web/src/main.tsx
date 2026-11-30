import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { listenForInstall } from './pwa/install';
import { registerServiceWorker } from './pwa/register';
import './ui/global.css';

const root = document.getElementById('root');
if (!root) throw new Error('找不到 #root 元素');

// 瀏覽器可能一載入就問要不要安裝，要在畫面出來前開始聽
listenForInstall();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 開發時不註冊，免得快取住開發中的檔案
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void registerServiceWorker());
}
