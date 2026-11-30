import { RotateCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import styles from './ErrorBoundary.module.css';

/** 畫面丟出錯誤時，顯示說明和重新整理按鈕，不讓整個網站變成一片空白。 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className={styles.page}>
        <section className={styles.box} role="alert" aria-labelledby="crash-title">
          <h1 id="crash-title" className={styles.title}>
            {zhTW.app.crashTitle}
          </h1>
          <p className={styles.body}>{zhTW.app.crashBody}</p>
          <Button variant="primary" icon={<RotateCw />} onClick={() => window.location.reload()}>
            {zhTW.app.reload}
          </Button>
        </section>
      </main>
    );
  }
}
