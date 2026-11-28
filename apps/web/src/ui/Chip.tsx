import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { zhTW } from '../strings/zh-TW';
import styles from './Chip.module.css';

export interface ChipProps {
  /**
   * neutral：一般標籤；count：計數器，等寬數字；marker：標記，前面有色點；
   * turn：「輪到你」，唯一用強調色的標籤。
   */
  variant?: 'neutral' | 'count' | 'marker' | 'turn';
  /** 標記的顏色。 */
  color?: string;
  size?: 'sm' | 'md';
  children: ReactNode;
  /** 有這個就顯示移除按鈕；label 用在螢幕報讀。 */
  onRemove?: () => void;
  removeLabel?: string;
}

export function Chip({
  variant = 'neutral',
  color,
  size = 'md',
  children,
  onRemove,
  removeLabel,
}: ChipProps) {
  return (
    <span className={[styles.chip, styles[variant], styles[size]].join(' ')}>
      {variant === 'marker' && (
        <span className={styles.dot} style={{ background: color }} aria-hidden />
      )}
      <span className={styles.label}>{children}</span>
      {onRemove && (
        <button
          type="button"
          className={styles.remove}
          onClick={onRemove}
          aria-label={removeLabel ?? zhTW.ui.remove.replace('{name}', String(children))}
        >
          <X size={12} aria-hidden />
        </button>
      )}
    </span>
  );
}
