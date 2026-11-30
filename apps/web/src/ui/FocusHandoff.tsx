import { useRef, type ReactNode, type RefObject } from 'react';
import { useFocusOnUnmount } from './useFocusOnUnmount';

/** 包住會整塊消失的內容（例如空狀態）；消失時焦點如果在裡面，就移到 target。 */
export function FocusHandoff({
  target,
  children,
}: {
  target: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusOnUnmount(ref, target);
  return (
    <div ref={ref} className="contents">
      {children}
    </div>
  );
}
