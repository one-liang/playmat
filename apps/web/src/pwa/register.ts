import { SKIP_WAITING } from './sw-core';
import { setPendingUpdate } from './status';

/** 多久檢查一次有沒有新版本（分頁一直開著時）。 */
const CHECK_EVERY = 60 * 60 * 1000;

export interface RegisterOptions {
  container?: ServiceWorkerContainer;
  reload?: () => void;
}

/**
 * 註冊 Service Worker，有新版本時通知畫面（status.ts）。
 * 新版本裝好後先等著，使用者按「重新整理」才換上去，避免對局中突然重新載入。
 */
export async function registerServiceWorker({
  container = navigator.serviceWorker,
  reload = () => window.location.reload(),
}: RegisterOptions = {}) {
  const hadController = container.controller !== null;
  let applying = false;

  container.addEventListener('controllerchange', () => {
    // 第一次安裝時也會換控制者，那時不用重新載入
    if (applying) reload();
    // 別的分頁換上了新版本：這個分頁還在跑舊的程式，請使用者重新整理
    else if (hadController) setPendingUpdate(reload);
  });

  let registration: ServiceWorkerRegistration;
  try {
    registration = await container.register('/sw.js', { scope: '/' });
  } catch {
    return;
  }

  const offer = (worker: ServiceWorker) =>
    setPendingUpdate(() => {
      applying = true;
      worker.postMessage({ type: SKIP_WAITING });
    });

  const track = (worker: ServiceWorker | null) => {
    if (!worker) return;
    const check = () => {
      if (worker.state === 'installed' && container.controller) offer(worker);
    };
    worker.addEventListener('statechange', check);
    check();
  };

  if (registration.waiting && container.controller) offer(registration.waiting);
  track(registration.installing);
  registration.addEventListener('updatefound', () => track(registration.installing));

  const update = () => registration.update().catch(() => undefined);
  setInterval(update, CHECK_EVERY);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void update();
  });
}
