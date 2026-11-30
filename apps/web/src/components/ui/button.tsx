import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils';

/*
 * shadcn 的按鈕，樣式改成 DESIGN.md 的規格：
 * default 是琥珀色的主要按鈕；停用時去掉填色、改虛線框，不只靠顏色。
 */
const buttonVariants = cva(
  [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent',
    'text-md leading-none font-semibold whitespace-nowrap no-underline',
    'transition-[background-color,border-color,color,transform] duration-(--duration-fast) ease-(--ease-out)',
    'active:not-disabled:translate-y-px disabled:cursor-not-allowed',
    'disabled:not-aria-busy:border-dashed disabled:not-aria-busy:border-border-strong disabled:not-aria-busy:bg-transparent disabled:not-aria-busy:text-faint',
    'aria-busy:cursor-progress aria-busy:opacity-85',
    // 圖示的大小由各自的 size 決定；Button 包裝的 icon 欄位固定 16px
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground hover:not-disabled:bg-primary-hover active:not-disabled:bg-primary-active',
        secondary:
          'border-border bg-secondary text-secondary-foreground hover:not-disabled:border-border-strong hover:not-disabled:bg-raised-hover',
        outline:
          'border-border bg-secondary text-secondary-foreground hover:not-disabled:border-border-strong hover:not-disabled:bg-raised-hover',
        ghost:
          'bg-transparent text-muted-foreground hover:not-disabled:bg-raised hover:not-disabled:text-foreground',
        destructive:
          'border-destructive bg-transparent text-destructive-text hover:not-disabled:bg-destructive-soft',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-(--control-height) px-4',
        // 觸控時小按鈕的點擊範圍往上下撐到 44px，版面不動
        sm: "h-(--control-height-sm) gap-1 px-3 text-sm pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-2 pointer-coarse:after:content-['']",
        icon: 'size-(--control-height)',
        'icon-sm': 'size-(--control-height-sm)',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
