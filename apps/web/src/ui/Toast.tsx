import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { zhTW } from '../strings/zh-TW';
import styles from './Toast.module.css';
import { ToastContext, type ToastOptions, type ToastTone } from './toast-context';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const MAX_VISIBLE = 3;
const DEFAULT_DURATION = 4000;

const ICONS = { info: Info, success: CircleCheck, error: CircleAlert };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ message, tone = 'info', duration }: ToastOptions) => {
      const id = nextId.current++;
      setItems((list) => [...list, { id, message, tone }].slice(-MAX_VISIBLE));
      const ms = duration ?? (tone === 'error' ? 0 : DEFAULT_DURATION);
      if (ms > 0) setTimeout(() => dismiss(id), ms);
    },
    [dismiss],
  );

  const render = (tone: 'polite' | 'alert') =>
    items
      .filter((t) => (tone === 'alert') === (t.tone === 'error'))
      .map((t) => {
        const Icon = ICONS[t.tone];
        return (
          <div key={t.id} className={[styles.toast, styles[t.tone]].join(' ')}>
            <Icon size={18} className={styles.icon} aria-hidden />
            <p className={styles.message}>{t.message}</p>
            <button
              type="button"
              className={styles.dismiss}
              onClick={() => dismiss(t.id)}
              aria-label={zhTW.ui.dismiss}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        );
      });

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <section className={styles.region} aria-label={zhTW.ui.notifications}>
        <div role="status" aria-live="polite" className={styles.stack}>
          {render('polite')}
        </div>
        <div role="alert" className={styles.stack}>
          {render('alert')}
        </div>
      </section>
    </ToastContext.Provider>
  );
}
