import { useSyncExternalStore } from 'react';

/**
 * 安裝成 App：
 * - Chrome 和 Edge 會發 beforeinstallprompt，先存起來，使用者按「安裝」時再叫出瀏覽器的安裝視窗。
 * - Safari 沒有這個事件，只能告訴使用者從選單加到主畫面或 Dock。
 */

/** beforeinstallprompt 事件（還不是標準，DOM 型別裡沒有）。 */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

interface InstallState {
  /** 瀏覽器給的安裝視窗，還沒有或已經用掉時是 null。 */
  prompt: InstallPromptEvent | null;
  /** 這次打開網站後裝好了。 */
  installed: boolean;
}

let state: InstallState = { prompt: null, installed: false };
const listeners = new Set<() => void>();
let listening = false;

function setState(next: Partial<InstallState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

/** 開始聽瀏覽器的安裝事件；要在畫面出來前呼叫，才不會錯過一載入就發的事件。 */
export function listenForInstall(target: Window = window) {
  if (listening) return;
  listening = true;
  target.addEventListener('beforeinstallprompt', (event) => {
    // 不讓瀏覽器自己跳出提示，等使用者按「安裝」
    event.preventDefault();
    setState({ prompt: event as InstallPromptEvent });
  });
  target.addEventListener('appinstalled', () => setState({ prompt: null, installed: true }));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface Install {
  /** 可以直接叫出瀏覽器的安裝視窗。 */
  canPrompt: boolean;
  installed: boolean;
  /** 叫出瀏覽器的安裝視窗；一個事件只能用一次。 */
  prompt: () => Promise<void>;
}

export function useInstall(): Install {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
  return {
    canPrompt: current.prompt !== null,
    installed: current.installed,
    prompt: async () => {
      const event = current.prompt;
      if (!event) return;
      setState({ prompt: null });
      await event.prompt().catch(() => undefined);
    },
  };
}

/** 測試用：回到還沒收到任何事件的狀態。 */
export function resetInstallForTest() {
  state = { prompt: null, installed: false };
  listening = false;
}

/** 現在是不是從主畫面、Dock 或桌面打開的 App。 */
export function isStandalone(win: Window = window): boolean {
  if (typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches)
    return true;
  return (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export type Platform = 'ios' | 'mac-safari' | 'chromium' | 'other';

/** 依瀏覽器決定先顯示哪一種安裝方法。 */
export function detectPlatform({
  userAgent,
  maxTouchPoints = 0,
}: {
  userAgent: string;
  maxTouchPoints?: number;
}): Platform {
  if (/iPad|iPhone|iPod/.test(userAgent)) return 'ios';
  const mac = /Macintosh/.test(userAgent);
  // iPadOS 的 Safari 預設用 Mac 的使用者代理字串，只能用觸控點數分辨
  if (mac && maxTouchPoints > 1) return 'ios';
  if (/Edg\/|Chrome\/|Chromium\//.test(userAgent)) return 'chromium';
  if (mac && /Safari\//.test(userAgent) && !/Firefox\//.test(userAgent)) return 'mac-safari';
  return 'other';
}
