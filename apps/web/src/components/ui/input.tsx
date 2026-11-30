import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * 輸入框共用的樣式（Input、Textarea、NativeSelect 都用）：深色底、細框，
 * 聚焦時框變亮並加上焦點外框；觸控裝置把字放大到 16px，iOS 的 Safari 才不會放大整頁。
 */
export const fieldClass = [
  'w-full min-w-0 rounded-md border border-input bg-background px-3 text-md text-foreground',
  'transition-[border-color] duration-(--duration-fast) ease-(--ease-out)',
  'placeholder:text-faint hover:border-border-strong',
  'focus-visible:border-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
  'aria-invalid:border-destructive pointer-coarse:text-[16px]',
];

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        fieldClass,
        'h-(--control-height)',
        // 搜尋框右側瀏覽器內建的清除鈕，改成跟介面一致的顏色
        '[&::-webkit-search-cancel-button]:cursor-pointer [&::-webkit-search-cancel-button]:[filter:grayscale(1)_brightness(1.6)]',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
