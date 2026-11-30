import type { HTMLAttributes, ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  /** 標題列右側的按鈕。 */
  actions?: ReactNode;
  /** 面板底部固定的區塊，例如對戰紀錄下方的按鈕。 */
  footer?: ReactNode;
}

/** 有標題列的面板，底層是 shadcn 的 Card。 */
export function Panel({ title, actions, footer, children, className, ...rest }: PanelProps) {
  return (
    <Card asChild className={className}>
      <section {...rest}>
        {(title || actions) && (
          <CardHeader asChild>
            <header>
              {title && (
                <CardTitle asChild>
                  <h2>{title}</h2>
                </CardTitle>
              )}
              {actions && <CardAction>{actions}</CardAction>}
            </header>
          </CardHeader>
        )}
        <CardContent>{children}</CardContent>
        {footer && (
          <CardFooter asChild>
            <footer>{footer}</footer>
          </CardFooter>
        )}
      </section>
    </Card>
  );
}
