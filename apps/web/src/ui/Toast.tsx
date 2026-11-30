import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { zhTW } from '../strings/zh-TW';
import { ToastContext, type ToastOptions, type ToastTone } from './toast-context';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const MAX_VISIBLE = 3;
const DEFAULT_DURATION = 4000;

const ICONS = { info: Info, success: CircleCheck, error: CircleAlert };
const ICON_COLOR = {
  info: 'text-muted-foreground',
  success: 'text-ok',
  error: 'text-destructive-text',
};

/**
 * 畫面下方的提示訊息。一般提示放在禮貌型的即時區域，幾秒後消失；錯誤用警示角色，要手動關掉。
 * 樣式跟 shadcn 元件用同一套 Tailwind 設定。
 */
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
          <div
            key={t.id}
            data-toast
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-lg border border-border-strong bg-panel py-3 pr-3 pl-4 shadow-(--shadow-float)',
              'duration-(--duration) ease-(--ease-out) animate-in fade-in-0 slide-in-from-bottom-2',
              t.tone === 'error' && 'border-destructive',
            )}
          >
            <Icon size={18} className={cn('mt-0.5 flex-none', ICON_COLOR[t.tone])} aria-hidden />
            <p className="flex-1 leading-(--leading)">{t.message}</p>
            <button
              type="button"
              className="-my-0.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-raised hover:text-foreground"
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
      <section
        className="pointer-events-none fixed bottom-6 left-1/2 z-(--z-toast) flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2"
        aria-label={zhTW.ui.notifications}
      >
        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {render('polite')}
        </div>
        <div role="alert" className="flex flex-col gap-2">
          {render('alert')}
        </div>
      </section>
    </ToastContext.Provider>
  );
}
