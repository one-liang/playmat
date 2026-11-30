import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { zhTW } from '../strings/zh-TW';

const VARIANT = {
  neutral: 'secondary',
  count: 'outline',
  marker: 'secondary',
  turn: 'default',
} as const;

export interface ChipProps {
  /**
   * neutral：一般標籤；count：計數器，等寬數字；marker：標記，前面有色點；
   * turn：「輪到你」，唯一用強調色的標籤。
   */
  variant?: keyof typeof VARIANT;
  /** 標記的顏色。 */
  color?: string;
  size?: 'sm' | 'md';
  children: ReactNode;
  /** 有這個就顯示移除按鈕；label 用在螢幕報讀。 */
  onRemove?: () => void;
  removeLabel?: string;
}

/** 小標籤，底層是 shadcn 的 Badge。 */
export function Chip({
  variant = 'neutral',
  color,
  size = 'md',
  children,
  onRemove,
  removeLabel,
}: ChipProps) {
  return (
    <Badge variant={VARIANT[variant]} size={size === 'sm' ? 'sm' : 'default'}>
      {variant === 'marker' && (
        <span
          className="size-2 flex-none rounded-full shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
          style={{ background: color }}
          aria-hidden
        />
      )}
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          className="-mr-1 inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-border-strong hover:text-foreground"
          onClick={onRemove}
          aria-label={removeLabel ?? zhTW.ui.remove.replace('{name}', String(children))}
        >
          <X size={12} aria-hidden />
        </button>
      )}
    </Badge>
  );
}
