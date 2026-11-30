import { Download } from 'lucide-react';
import { useState } from 'react';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { detectPlatform, isStandalone, useInstall, type Platform } from './install';
import styles from './InstallButton.module.css';

const p = zhTW.pwa;

interface Method {
  platform: Exclude<Platform, 'other'>;
  title: string;
  steps: readonly string[];
}

const METHODS: readonly Method[] = [
  { platform: 'ios', title: p.iosTitle, steps: [p.iosStep1, p.iosStep2, p.iosStep3] },
  { platform: 'mac-safari', title: p.macTitle, steps: [p.macStep] },
  { platform: 'chromium', title: p.chromiumTitle, steps: [p.chromiumStep] },
];

/** 這個瀏覽器的安裝方法排第一個，其他裝置的方法接在後面。 */
function orderMethods(platform: Platform): readonly Method[] {
  return [...METHODS].sort(
    (a, b) => Number(b.platform === platform) - Number(a.platform === platform),
  );
}

/** 導覽列右側的「安裝」按鈕；已經是安裝好的 App 時不顯示。 */
export function InstallButton() {
  const install = useInstall();
  const [standalone] = useState(() => isStandalone());
  const [open, setOpen] = useState(false);
  if (standalone || install.installed) return null;

  const platform = detectPlatform(navigator);
  return (
    <>
      <Button size="sm" variant="ghost" icon={<Download size={16} />} onClick={() => setOpen(true)}>
        {p.install}
      </Button>
      {open && (
        <Dialog
          open
          title={p.installTitle}
          onClose={() => setOpen(false)}
          actions={
            install.canPrompt ? (
              <>
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  {p.installClose}
                </Button>
                <Button
                  variant="primary"
                  icon={<Download size={16} />}
                  data-autofocus
                  onClick={() => {
                    setOpen(false);
                    void install.prompt();
                  }}
                >
                  {p.installNow}
                </Button>
              </>
            ) : (
              <Button data-autofocus onClick={() => setOpen(false)}>
                {p.installClose}
              </Button>
            )
          }
        >
          <div className={styles.content}>
            <p>{p.installIntro}</p>
            {platform === 'other' && <p className={styles.note}>{p.unsupported}</p>}
            {orderMethods(platform).map((method) => (
              <section key={method.platform} className={styles.method}>
                <h3 className={styles.methodTitle}>{method.title}</h3>
                {method.steps.length > 1 ? (
                  <ol className={styles.steps}>
                    {method.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                ) : (
                  <p>{method.steps[0]}</p>
                )}
              </section>
            ))}
            <p className={styles.note}>{p.separateStorage}</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
