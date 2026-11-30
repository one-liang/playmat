import { zhTW } from '../strings/zh-TW';
import styles from './RouteLoading.module.css';
import { TopBar, type Section } from './TopBar';

/** 按需載入的頁面還沒到的時候：導覽列照常，內容區寫「讀取中」。 */
export function RouteLoading({ section }: { section?: Section }) {
  return (
    <>
      <TopBar current={section} />
      <main className={styles.page} data-route-loading>
        <p className={styles.status} role="status">
          {zhTW.app.pageLoading}
        </p>
      </main>
    </>
  );
}
