import { PROTOCOL_VERSION } from '@playmat/table-core';

/** 暫時的首頁，T03 之後會換成正式介面，文字也會移到字串檔。 */
export function App() {
  return (
    <main>
      <h1>playmat</h1>
      <p>線上卡牌桌面建置中</p>
      <p>
        <small>協定版本 {PROTOCOL_VERSION}</small>
      </p>
    </main>
  );
}
