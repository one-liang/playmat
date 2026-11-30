import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Button as ShadcnButton } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { zhTW } from '../strings/zh-TW';

/*
 * 全站的按鈕，底層是 shadcn 的 Button（src/components/ui/button.tsx）。
 * 這裡保留原本的寫法：primary、secondary、ghost、danger 四種，sm、md 兩種大小。
 */

const VARIANT = {
  primary: 'default',
  secondary: 'secondary',
  ghost: 'ghost',
  danger: 'destructive',
} as const;

const SIZE = { sm: 'sm', md: 'default' } as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary 是黃色的主要按鈕，一個畫面最多一個。 */
  variant?: keyof typeof VARIANT;
  size?: keyof typeof SIZE;
  icon?: ReactNode;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  // 處理中不用 disabled：停用會讓按鈕失去焦點，鍵盤使用者會被丟回頁首。改用 aria-disabled 並擋掉點擊
  const busy = loading && !disabled;
  return (
    <ShadcnButton
      type={type}
      variant={VARIANT[variant]}
      size={SIZE[size]}
      className={className}
      disabled={disabled}
      aria-disabled={busy || undefined}
      aria-busy={loading || undefined}
      onClick={busy ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {loading ? (
        <Spinner aria-hidden />
      ) : (
        icon && (
          <span className="inline-flex [&_svg]:size-4" aria-hidden>
            {icon}
          </span>
        )
      )}
      {children !== undefined && <span>{children}</span>}
      {loading && <span className="visually-hidden">{zhTW.ui.loading}</span>}
    </ShadcnButton>
  );
}

export interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: 'secondary' | 'ghost';
  size?: keyof typeof SIZE;
  icon?: ReactNode;
}

/** 長得像按鈕的連結，用在換頁的地方。 */
export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <ShadcnButton asChild variant={VARIANT[variant]} size={SIZE[size]} className={className}>
      <a {...rest}>
        {icon && (
          <span className="inline-flex [&_svg]:size-4" aria-hidden>
            {icon}
          </span>
        )}
        {children !== undefined && <span>{children}</span>}
      </a>
    </ShadcnButton>
  );
}
