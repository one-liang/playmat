import { Shapes } from 'lucide-react';
import { zhTW } from '../strings/zh-TW';
import { Button, type ButtonProps } from '../ui/Button';
import { useLoadDemo } from './useLoadDemo';

/** 「載入示範卡片」按鈕，收藏是空的時候放在空狀態裡。 */
export function LoadDemoButton({ variant = 'secondary' }: { variant?: ButtonProps['variant'] }) {
  const { load, loading, busy } = useLoadDemo();
  return (
    <Button
      variant={variant}
      icon={<Shapes />}
      loading={loading}
      disabled={busy && !loading}
      onClick={() => void load()}
    >
      {zhTW.demo.load}
    </Button>
  );
}
