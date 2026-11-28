import { PROTOCOL_VERSION } from '@playmat/table-core';
import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { zhTW } from './strings/zh-TW';
import { ComponentGallery } from './ui/ComponentGallery';
import { ToastProvider } from './ui/Toast';

const s = zhTW.app;

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

/** 暫時的首頁，之後會換成正式介面。 */
function Home() {
  return (
    <main className={styles.home}>
      <h1 className={styles.name}>{s.name}</h1>
      <p className={styles.building}>{s.building}</p>
      <a className={styles.link} href="#/components">
        {zhTW.gallery.open}
      </a>
      <p className={styles.version}>{s.protocolVersion.replace('{n}', String(PROTOCOL_VERSION))}</p>
    </main>
  );
}

export function App() {
  const hash = useHash();
  return <ToastProvider>{hash === '#/components' ? <ComponentGallery /> : <Home />}</ToastProvider>;
}
