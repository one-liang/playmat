import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * 焦點要移去的地方：
 * - ref：一直都在的元素（例如頁面標題），掛上時記下來。
 * - 函式：消失的那一刻才去找，例如牌墊上對應的區域按鈕。
 */
export type FocusTarget = RefObject<HTMLElement | null> | (() => HTMLElement | null);

/**
 * 區塊被拿掉時，焦點如果還在裡面（或已經掉到 body），就移到 target。
 * 例如空狀態裡的按鈕載入完卡片後整個空狀態消失，鍵盤使用者不會被丟回頁首。
 */
export function useFocusOnUnmount(container: RefObject<HTMLElement | null>, target: FocusTarget) {
  // 函式每次重畫都是新的，記住最新的一個，不要讓它重跑下面的 effect
  const find = useRef<(() => HTMLElement | null) | null>(null);
  useLayoutEffect(() => {
    find.current = typeof target === 'function' ? target : null;
  });
  const ref = typeof target === 'function' ? null : target;

  useLayoutEffect(() => {
    const el = container.current;
    const fixed = ref?.current ?? null;
    const latest = find;
    return () => {
      const active = document.activeElement;
      if (active !== document.body && !(el && el.contains(active))) return;
      (latest.current?.() ?? fixed)?.focus();
    };
  }, [container, ref]);
}
