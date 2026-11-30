import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { zhTW } from '@/strings/zh-TW';

/** 轉圈的載入圖示；減少動態效果時停住不轉。放在已經有文字說明的地方時傳 aria-hidden。 */
function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  const decorative = props['aria-hidden'] === true || props['aria-hidden'] === 'true';
  return (
    <LoaderCircle
      role={decorative ? undefined : 'status'}
      aria-label={decorative ? undefined : zhTW.ui.loading}
      className={cn('size-4 animate-spin motion-reduce:animate-none', className)}
      {...props}
    />
  );
}

export { Spinner };
