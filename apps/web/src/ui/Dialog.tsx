import { X } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  Dialog as DialogRoot,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { zhTW } from '../strings/zh-TW';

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
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}

/**
 * 對話框，底層是 shadcn 的 Dialog（Radix）：Escape 或點背景會關閉，焦點鎖在對話框裡。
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
  const contentRef = useRef<HTMLDivElement>(null);

  // 打開之前聚焦的元素，關掉後把焦點還給它。在 Radix 把焦點移進對話框的那一刻記下來：
  // 從選單打開時，那時選單已經把焦點還給它的開啟者（例如那張牌），不會記到已經消失的選單項目
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const el = contentRef.current;
    return () => {
      // 關掉（或整個拿掉）時，焦點還給打開它的元素
      const opener = openerRef.current;
      openerRef.current = null;
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body || el?.contains(active))) {
        opener.focus();
      }
    };
  }, [open]);

  if (!open) return null;
  return (
    <DialogRoot open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        ref={contentRef}
        showCloseButton={false}
        aria-describedby={undefined}
        className={cn(size === 'lg' && 'w-[min(60rem,calc(100vw-2rem))]')}
        onKeyDown={onKeyDown}
        onOpenAutoFocus={(e) => {
          const active = document.activeElement;
          openerRef.current =
            active instanceof HTMLElement && active !== document.body ? active : null;
          const target = contentRef.current?.querySelector<HTMLElement>('[data-autofocus]');
          if (!target) return;
          e.preventDefault();
          target.focus();
        }}
        // 焦點由上面的 effect 還回去；Radix 預設會找 Trigger，這裡沒有 Trigger
        onCloseAutoFocus={(e) => e.preventDefault()}
        // 點畫面下方的提示訊息（例如關掉提示）不算點到對話框外面
        onPointerDownOutside={(e) => {
          if ((e.target as Element | null)?.closest?.('[data-toast]')) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogClose
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-raised hover:text-foreground"
            aria-label={zhTW.ui.close}
          >
            <X size={18} aria-hidden />
          </DialogClose>
        </DialogHeader>
        <DialogBody>{children}</DialogBody>
        {actions && <DialogFooter>{actions}</DialogFooter>}
      </DialogContent>
    </DialogRoot>
  );
}
