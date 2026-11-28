import { PROTOCOL_VERSION } from '@playmat/table-core';
import { zhTW } from './strings/zh-TW';

const s = zhTW.app;

/** 暫時的首頁，之後會換成正式介面。 */
export function App() {
  return (
    <main>
      <h1>{s.name}</h1>
      <p>{s.building}</p>
      <p>
        <small>{s.protocolVersion.replace('{n}', String(PROTOCOL_VERSION))}</small>
      </p>
    </main>
  );
}
