import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { zhTW } from '../strings/zh-TW';
import styles from './Dialog.module.css';

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** 底部的按鈕，主要動作放最右邊。 */
  actions?: ReactNode;
  /** lg 用在要放大卡圖的對話框。 */
  size?: 'md' | 'lg';
  /** 對話框裡的按鍵，例如左右鍵切換卡片。 */
  onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void;
}

/**
 * 對話框：用瀏覽器原生的 dialog，Escape 或點背景會關閉。
 * 打開時聚焦有 data-autofocus 的元素（沒有就是第一個能聚焦的元素），關掉後焦點回到打開它的地方。
 */
export function Dialog({
  open,
  title,
  onClose,
  children,
  actions,
  size = 'md',
  onKeyDown,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // 打開之前聚焦的元素，關掉後把焦點還給它
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
    // React 的 autoFocus 在 showModal 之前就聚焦了，會被瀏覽器改到第一個按鈕，所以在這裡再聚焦一次
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    return () => {
      // 對話框直接從畫面上拿掉時，瀏覽器不會把焦點還回去
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body || el?.contains(active))) {
        opener.focus();
      }
    };
  }, [opener]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={[styles.dialog, styles[size]].join(' ')}
      onKeyDown={onKeyDown}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className={styles.surface}>
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label={zhTW.ui.close}
          >
            <X size={18} aria-hidden />
          </button>
        </header>
        <div className={styles.body}>{children}</div>
        {actions && <footer className={styles.actions}>{actions}</footer>}
      </div>
    </dialog>
  );
}
