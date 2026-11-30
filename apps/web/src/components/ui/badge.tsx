import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils';

/*
 * shadcn 的標籤，樣式改成 DESIGN.md 的規格：
 * secondary 是一般標籤；outline 是計數器（等寬數字）；default 是唯一用琥珀色的「輪到你」。
 */
const badgeVariants = cva(
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-sm leading-none whitespace-nowrap text-foreground [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-primary bg-primary font-semibold text-primary-foreground',
        secondary: 'border-border bg-secondary',
        outline:
          'min-w-6 justify-center border-border-strong bg-background font-semibold tabular-nums',
        destructive: 'border-destructive bg-destructive-soft text-destructive-text',
      },
      size: {
        default: '',
        sm: 'h-5 px-1.5 text-xs',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'default',
    },
  },
);

function Badge({
  className,
  variant = 'secondary',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
