import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { usePendingUpdate, type ApplyUpdate } from './status';
import styles from './UpdateBanner.module.css';

const p = zhTW.pwa;

/** 有新版本時在左下角提示；按「重新整理」換上新版本，按「稍後」先收起來。 */
export function UpdateBanner() {
  const apply = usePendingUpdate();
  const [dismissed, setDismissed] = useState<ApplyUpdate | null>(null);
  if (!apply || dismissed === apply) return null;
  return (
    <div className={styles.banner} role="status">
      <RefreshCw size={16} className={styles.icon} aria-hidden />
      <span className={styles.text}>{p.updateReady}</span>
      <Button size="sm" onClick={apply}>
        {p.updateApply}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDismissed(() => apply)}>
        {p.updateLater}
      </Button>
    </div>
  );
}
