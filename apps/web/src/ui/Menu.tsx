import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';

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

/**
 * 操作選單：右鍵或長按叫出，底層是 shadcn 的 DropdownMenu（Radix）。
 * 打開時焦點在第一個能用的項目；方向鍵移動、可以打字跳到項目，Enter 執行，Escape、Tab 或點外面關閉。
 */
export function Menu({ label, at, items, onClose }: MenuProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  // 打開之前聚焦的元素；要在 Radix 把焦點移進選單之前記下來
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  const entered = useRef(false);

  useEffect(
    () => () => {
      // 關掉選單後焦點回到打開它的地方；點了別的地方就讓瀏覽器聚焦那裡
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body)) opener.focus();
    },
    [opener],
  );

  return (
    // modal={false}：選單開著時，點外面的東西照常有反應，同時把選單關掉
    <DropdownMenu open modal={false} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        {/* 選單沒有固定的按鈕，用一個看不見的點標出要從哪裡展開 */}
        <span
          aria-hidden
          style={{ position: 'fixed', left: at.x, top: at.y, width: 0, height: 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={contentRef}
        aria-label={label}
        // Radix 預設用看不見的那個點當選單名稱，這裡改用 label
        aria-labelledby={undefined}
        side="bottom"
        align="start"
        sideOffset={0}
        collisionPadding={EDGE}
        onContextMenu={(e) => e.preventDefault()}
        // Radix 用滑鼠打開時只聚焦選單本身；第一次聚焦時改成聚焦第一個能用的項目
        onFocus={(e) => {
          if (entered.current || e.target !== e.currentTarget) return;
          entered.current = true;
          e.currentTarget
            .querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')
            ?.focus();
        }}
        // 焦點由上面的 effect 還回去，不要跑到那個看不見的點
        onCloseAutoFocus={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Tab') onClose();
        }}
      >
        {items.map((item, i) =>
          item === 'separator' ? (
            <DropdownMenuSeparator key={`sep-${i}`} />
          ) : (
            <DropdownMenuItem
              key={item.id}
              disabled={item.disabled}
              variant={item.danger ? 'destructive' : 'default'}
              onSelect={() => item.onSelect()}
            >
              <span className="inline-flex w-4" aria-hidden>
                {item.icon}
              </span>
              <span className="flex-1">{item.label}</span>
              {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
