import { Lightbulb } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { zhTW } from '../strings/zh-TW';
import { Button } from './Button';
import { useHint } from './hints';

/**
 * 可以關掉的新手提示。按「知道了」後不再出現；
 * 焦點移到 onDismissFocus 給的元素，沒給就移到頁面標題。
 */
export function Hint({
  id,
  title,
  children,
  className,
  onDismissFocus,
}: {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
  onDismissFocus?: () => HTMLElement | null;
}) {
  const [shown, dismiss] = useHint(id);
  const titleId = useId();
  if (!shown) return null;

  function close() {
    const target =
      onDismissFocus?.() ?? document.querySelector<HTMLElement>('main h1[tabindex="-1"]');
    dismiss();
    target?.focus({ preventScroll: true });
  }

  return (
    <aside
      aria-labelledby={titleId}
      className={cn(
        'flex items-start gap-3 rounded-(--radius-panel) border border-border bg-raised p-4',
        className,
      )}
    >
      <Lightbulb className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h2 id={titleId} className="text-md font-semibold">
          {title}
        </h2>
        <div className="text-sm leading-(--leading) text-muted-foreground">{children}</div>
        <Button size="sm" variant="ghost" onClick={close} className="-mr-2 -mb-1 self-end">
          {zhTW.hints.dismiss}
        </Button>
      </div>
    </aside>
  );
}
