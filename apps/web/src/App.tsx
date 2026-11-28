import { PROTOCOL_VERSION } from '@playmat/table-core';
import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { CollectionPage } from './collection/CollectionPage';
import { CollectionProvider, type CollectionProviderProps } from './collection/CollectionProvider';
import { fill } from './strings/format';
import { zhTW } from './strings/zh-TW';
import { DeckEditorPage } from './decks/DeckEditorPage';
import { DeckListPage } from './decks/DeckListPage';
import { SoloPage } from './table/SoloPage';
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

/** 暫時的首頁，之後會換成開房與加入房間。 */
function Home() {
  return (
    <main className={styles.home}>
      <h1 className={styles.name}>{s.name}</h1>
      <p className={styles.building}>{s.building}</p>
      <ul className={styles.links}>
        <li>
          <a className={styles.link} href="#/collection">
            {zhTW.nav.collection}
          </a>
        </li>
        <li>
          <a className={styles.link} href="#/decks">
            {zhTW.nav.decks}
          </a>
        </li>
        <li>
          <a className={styles.link} href="#/play">
            {zhTW.nav.play}
          </a>
        </li>
        <li>
          <a className={styles.link} href="#/components">
            {zhTW.gallery.open}
          </a>
        </li>
      </ul>
      <p className={styles.version}>{fill(s.protocolVersion, { n: PROTOCOL_VERSION })}</p>
    </main>
  );
}

function Route({ hash }: { hash: string }) {
  const deck = /^#\/decks\/([\w-]+)$/.exec(hash);
  if (deck) return <DeckEditorPage deckId={deck[1]!} />;
  switch (hash) {
    case '#/collection':
      return <CollectionPage />;
    case '#/decks':
      return <DeckListPage />;
    case '#/play':
      return <SoloPage />;
    case '#/components':
      return <ComponentGallery />;
    default:
      return <Home />;
  }
}

export interface AppProps {
  /** 測試時換成測試用的資料庫和圖檔處理。 */
  collection?: Omit<CollectionProviderProps, 'children'>;
}

export function App({ collection }: AppProps) {
  const hash = useHash();
  return (
    <ToastProvider>
      <CollectionProvider {...collection}>
        <Route hash={hash} />
      </CollectionProvider>
    </ToastProvider>
  );
}
