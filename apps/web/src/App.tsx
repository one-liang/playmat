import { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './app/ErrorBoundary';
import { pageTitle } from './app/page-title';
import { CollectionPage } from './collection/CollectionPage';
import { CollectionProvider, type CollectionProviderProps } from './collection/CollectionProvider';
import { DeckEditorPage } from './decks/DeckEditorPage';
import { DeckListPage } from './decks/DeckListPage';
import { ProfileEditorPage } from './profiles/ProfileEditorPage';
import { ProfileListPage } from './profiles/ProfileListPage';
import { UpdateBanner } from './pwa/UpdateBanner';
import { HomePage } from './room/HomePage';
import { RoomPage } from './room/RoomPage';
import { SimulatePage } from './simulate/SimulatePage';
import { SoloPage } from './table/SoloPage';
import { ComponentGallery } from './ui/ComponentGallery';
import { ToastProvider } from './ui/Toast';

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

/**
 * 換頁時把焦點移到新頁面的標題：每頁的導覽列都會重新產生，
 * 不移的話鍵盤使用者按下導覽連結後焦點會掉回頁首。第一次載入不動。
 */
function useRouteFocus(hash: string) {
  const first = useRef(true);
  useEffect(() => {
    document.title = pageTitle(hash);
    if (first.current) {
      first.current = false;
      return;
    }
    const target =
      document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main');
    if (!target) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [hash]);
}

function Route({ hash }: { hash: string }) {
  const deck = /^#\/decks\/([\w-]+)$/.exec(hash);
  if (deck) return <DeckEditorPage deckId={deck[1]!} />;
  const profile = /^#\/profiles\/([\w-]+)$/.exec(hash);
  if (profile) return <ProfileEditorPage key={profile[1]} profileId={profile[1]!} />;
  const simulate = /^#\/simulate\/([\w-]+)$/.exec(hash);
  if (simulate) return <SimulatePage key={simulate[1]} deckId={simulate[1]!} />;
  const room = /^#\/room\/([\w-]+)$/.exec(hash);
  if (room) return <RoomPage key={room[1]} code={room[1]!} />;
  switch (hash) {
    case '#/collection':
      return <CollectionPage />;
    case '#/decks':
      return <DeckListPage />;
    case '#/profiles':
      return <ProfileListPage />;
    case '#/play':
      return <SoloPage />;
    case '#/simulate':
      return <SimulatePage />;
    case '#/components':
      return <ComponentGallery />;
    default:
      return <HomePage />;
  }
}

export interface AppProps {
  /** 測試時換成測試用的資料庫和圖檔處理。 */
  collection?: Omit<CollectionProviderProps, 'children'>;
}

export function App({ collection }: AppProps) {
  const hash = useHash();
  useRouteFocus(hash);
  return (
    <ErrorBoundary>
      <ToastProvider>
        <CollectionProvider {...collection}>
          <Route hash={hash} />
        </CollectionProvider>
        <UpdateBanner />
      </ToastProvider>
    </ErrorBoundary>
  );
}
