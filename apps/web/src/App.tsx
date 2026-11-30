import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ErrorBoundary } from './app/ErrorBoundary';
import { pageTitle } from './app/page-title';
import { RouteLoading } from './app/RouteLoading';
import type { Section } from './app/TopBar';
import { CollectionPage } from './collection/CollectionPage';
import { CollectionProvider, type CollectionProviderProps } from './collection/CollectionProvider';
import { DeckEditorPage } from './decks/DeckEditorPage';
import { DeckListPage } from './decks/DeckListPage';
import { ProfileListPage } from './profiles/ProfileListPage';
import { UpdateBanner } from './pwa/UpdateBanner';
import { HomePage } from './room/HomePage';
import { ToastProvider } from './ui/Toast';

// 牌桌、房間、設定檔編輯器、模擬頁、元件總覽進到那一頁才載入，打開首頁不用先下載、執行它們
const loaders = {
  solo: () => import('./table/SoloPage').then((m) => ({ default: m.SoloPage })),
  room: () => import('./room/RoomPage').then((m) => ({ default: m.RoomPage })),
  profileEditor: () =>
    import('./profiles/ProfileEditorPage').then((m) => ({ default: m.ProfileEditorPage })),
  simulate: () => import('./simulate/SimulatePage').then((m) => ({ default: m.SimulatePage })),
  gallery: () => import('./ui/ComponentGallery').then((m) => ({ default: m.ComponentGallery })),
};
const SoloPage = lazy(loaders.solo);
const RoomPage = lazy(loaders.room);
const ProfileEditorPage = lazy(loaders.profileEditor);
const SimulatePage = lazy(loaders.simulate);
const ComponentGallery = lazy(loaders.gallery);

/** 第一個畫面出來、瀏覽器閒下來以後，先在背景載好其他頁，之後換頁不用等。省流量模式不做。 */
function usePreloadPages() {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (connection?.saveData) return;
    const preload = () => {
      for (const load of Object.values(loaders)) load().catch(() => {});
    };
    // Safari 還沒有 requestIdleCallback
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(preload, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 2000);
    return () => window.clearTimeout(id);
  }, []);
}

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

function focusPageTitle() {
  const target =
    document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

/**
 * 換頁時把焦點移到新頁面的標題：每頁的導覽列都會重新產生，
 * 不移的話鍵盤使用者按下導覽連結後焦點會掉回頁首。第一次載入不動。
 * 新頁面還在載入時先聚焦「讀取中」，回傳的 ref 記著要等頁面出來再移（見 PageReady）。
 */
function useRouteFocus(hash: string): RefObject<boolean> {
  const first = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    document.title = pageTitle(hash);
    if (first.current) {
      first.current = false;
      return;
    }
    pending.current = document.querySelector('main[data-route-loading]') !== null;
    focusPageTitle();
    window.scrollTo(0, 0);
  }, [hash]);
  return pending;
}

/** 按需載入的頁面畫出來的那一刻，如果換頁時它還沒到，把焦點移到它的標題。 */
function PageReady({ pending, children }: { pending: RefObject<boolean>; children: ReactNode }) {
  useLayoutEffect(() => {
    if (!pending.current) return;
    pending.current = false;
    focusPageTitle();
  }, [pending]);
  return children;
}

/** 載入中顯示的導覽列要標出正在前往哪一區。 */
function sectionOf(hash: string): Section | undefined {
  if (hash === '#/play') return 'play';
  if (hash.startsWith('#/room/')) return 'online';
  if (hash.startsWith('#/profiles')) return 'profiles';
  if (hash.startsWith('#/simulate')) return 'simulate';
  return undefined;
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
  const pending = useRouteFocus(hash);
  usePreloadPages();
  return (
    <ErrorBoundary>
      <ToastProvider>
        <CollectionProvider {...collection}>
          {/* 每一頁一個載入邊界，換頁時重新掛上，PageReady 才會在新頁面出來時執行 */}
          <Suspense key={hash} fallback={<RouteLoading section={sectionOf(hash)} />}>
            <PageReady pending={pending}>
              <Route hash={hash} />
            </PageReady>
          </Suspense>
        </CollectionProvider>
        <UpdateBanner />
      </ToastProvider>
    </ErrorBoundary>
  );
}
