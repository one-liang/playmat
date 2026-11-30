import { cn } from '@/lib/utils';

/** 鍵盤按鍵的標示，例如選單項目右側的快捷鍵。 */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'inline-block min-w-5 rounded-sm border border-border-strong px-[5px] py-px text-center font-sans text-xs text-muted-foreground select-none',
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn('inline-flex items-center gap-1', className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
