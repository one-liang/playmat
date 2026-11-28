import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './Menu.module.css';

export interface MenuItem {
  id: string;
  label: string;
  /** 顯示在右側的快捷鍵。 */
  shortcut?: string;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

export type MenuEntry = MenuItem | 'separator';

export interface MenuProps {
  /** 選單名稱，給螢幕報讀。 */
  label: string;
  /** 選單左上角的位置（視窗座標），超出視窗時會往內收。 */
  at: { x: number; y: number };
  items: MenuEntry[];
  onClose: () => void;
}

const EDGE = 8;

/** 操作選單：右鍵或長按叫出，方向鍵移動，Enter 執行，Escape 或點外面關閉。 */
export function Menu({ label, at, items, onClose }: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pos, setPos] = useState(at);
  const enabled = items
    .map((item, i) => (item !== 'separator' && !item.disabled ? i : -1))
    .filter((i) => i >= 0);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      x: Math.max(EDGE, Math.min(at.x, window.innerWidth - width - EDGE)),
      y: Math.max(EDGE, Math.min(at.y, window.innerHeight - height - EDGE)),
    });
  }, [at]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const menu = menuRef.current;
    const first = enabled[0];
    if (first !== undefined) itemRefs.current[first]?.focus();
    return () => {
      // 關掉選單後焦點回到打開它的地方；點了別的地方就讓瀏覽器聚焦那裡
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body || menu?.contains(active))) {
        opener.focus();
      }
    };
    // 只在打開時聚焦第一個項目
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (!menuRef.current?.contains(e.target as Node)) onClose();
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [onClose]);

  function choose(item: MenuItem) {
    if (item.disabled) return;
    item.onSelect();
    onClose();
  }

  function focusStep(step: number) {
    const active = itemRefs.current.findIndex((el) => el === document.activeElement);
    const at = enabled.indexOf(active);
    const n = enabled.length;
    const next = enabled[((((at === -1 ? (step > 0 ? -1 : 0) : at) + step) % n) + n) % n];
    if (next !== undefined) itemRefs.current[next]?.focus();
  }

  function onKeyDown(e: KeyboardEvent) {
    switch (e.key) {
      case 'ArrowDown':
        focusStep(1);
        break;
      case 'ArrowUp':
        focusStep(-1);
        break;
      case 'Home':
        itemRefs.current[enabled[0]!]?.focus();
        break;
      case 'End':
        itemRefs.current[enabled.at(-1)!]?.focus();
        break;
      case 'Escape':
      case 'Tab':
        onClose();
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      className={styles.menu}
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) =>
        item === 'separator' ? (
          <div key={`sep-${i}`} role="separator" className={styles.separator} />
        ) : (
          <button
            key={item.id}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={item.disabled || undefined}
            className={[styles.item, item.danger ? styles.danger : ''].join(' ')}
            onClick={() => choose(item)}
          >
            <span className={styles.icon} aria-hidden>
              {item.icon}
            </span>
            <span className={styles.label}>{item.label}</span>
            {item.shortcut && <kbd className={styles.shortcut}>{item.shortcut}</kbd>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
