import { useLayoutEffect, type RefObject } from 'react';

/**
 * 區塊被拿掉時，焦點如果還在裡面（或已經掉到 body），就移到 target。
 * 例如空狀態裡的按鈕載入完卡片後整個空狀態消失，鍵盤使用者不會被丟回頁首。
 */
export function useFocusOnUnmount(
  container: RefObject<HTMLElement | null>,
  target: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const el = container.current;
    // target 是一直都在的元素（例如頁面標題），掛上時記下來就好
    const to = target.current;
    return () => {
      const active = document.activeElement;
      if (active === document.body || (el && el.contains(active))) to?.focus();
    };
  }, [container, target]);
}
