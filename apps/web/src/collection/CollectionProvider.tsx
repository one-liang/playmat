import type { TableProfile } from '@playmat/table-core';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BASIC_PROFILE } from '../profiles/builtin';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { useToast } from '../ui/toast-context';
import { CollectionContext, type CollectionValue, type ImportProgress } from './collection-context';
import { importFiles as runImport, type ImportSummary } from './import';
import { createDefaultProcessor, defaultConcurrency } from './processor';
import { CollectionStore, requestPersistentStorage } from './store';
import type { CardPatch, CardRecord, DeckRecord, ImageProcessor, ProfileRecord } from './types';

const s = zhTW.collection;
/** 匯入時多久把新卡片和進度更新到畫面上一次。 */
const FLUSH_MS = 120;
/** 同時壓縮好幾張，完成順序不一定，畫面上照匯入順序排。 */
const byCreated = (a: CardRecord, b: CardRecord) => a.createdAt - b.createdAt;

export interface CollectionProviderProps {
  children: ReactNode;
  openStore?: () => Promise<CollectionStore>;
  createProcessor?: () => ImageProcessor;
}

export function CollectionProvider({
  children,
  openStore = () => CollectionStore.open(),
  createProcessor = createDefaultProcessor,
}: CollectionProviderProps) {
  const toast = useToast();
  const [status, setStatus] = useState<CollectionValue['status']>('loading');
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [decks, setDecks] = useState<DeckRecord[]>([]);
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [importing, setImporting] = useState<ImportProgress | null>(null);
  const storeRef = useRef<CollectionStore | null>(null);
  const processorRef = useRef<ImageProcessor | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const urls = useRef(new Map<string, string | null>());
  const openStoreRef = useRef(openStore);
  const createProcessorRef = useRef(createProcessor);

  useEffect(() => {
    let cancelled = false;
    let opened: CollectionStore | null = null;
    void requestPersistentStorage();
    openStoreRef
      .current()
      .then(async (store) => {
        opened = store;
        if (cancelled) return store.close();
        const [list, deckList, profileList] = await Promise.all([
          store.listCards(),
          store.listDecks(),
          store.listProfiles(),
        ]);
        if (cancelled) return;
        storeRef.current = store;
        setCards(list);
        setDecks(deckList);
        setProfiles(profileList);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    const imageUrls = urls.current;
    return () => {
      cancelled = true;
      abortRef.current?.abort();
      processorRef.current?.dispose?.();
      processorRef.current = null;
      if (storeRef.current === opened) storeRef.current = null;
      opened?.close();
      for (const url of imageUrls.values()) if (url) URL.revokeObjectURL(url);
      imageUrls.clear();
    };
  }, []);

  const announce = useCallback(
    (summary: ImportSummary) => {
      const n = summary.added.length;
      if (summary.total === 0) {
        toast({ message: s.importNone, tone: 'error', duration: 6000 });
        return;
      }
      if (summary.quotaExceeded) toast({ message: fill(s.importQuota, { n }), tone: 'error' });
      else if (summary.stopped) toast({ message: fill(s.importStopped, { n }) });
      else if (n === 0 && summary.duplicates.length > 0) toast({ message: s.importAllSkipped });
      else if (summary.duplicates.length > 0)
        toast({
          message: fill(s.importDoneSkipped, { n, m: summary.duplicates.length }),
          tone: 'success',
        });
      else if (n > 0) toast({ message: fill(s.importDone, { n }), tone: 'success' });

      if (summary.failed.length > 0) {
        const shown = summary.failed.slice(0, 3).join(zhTW.log.listSeparator);
        const names =
          summary.failed.length > 3
            ? fill(s.importFailedMore, { names: shown, n: summary.failed.length })
            : shown;
        toast({
          message: fill(s.importFailed, { n: summary.failed.length, names }),
          tone: 'error',
        });
      }
    },
    [toast],
  );

  const importFiles = useCallback(
    async (files: File[]) => {
      const store = storeRef.current;
      if (!store || abortRef.current) return null;
      const controller = new AbortController();
      abortRef.current = controller;
      processorRef.current ??= createProcessorRef.current();

      let pendingCards: CardRecord[] = [];
      let progress: ImportProgress = { done: 0, total: 0 };
      let timer: ReturnType<typeof setTimeout> | null = null;
      const flush = () => {
        timer = null;
        const batch = pendingCards;
        pendingCards = [];
        if (batch.length > 0) setCards((list) => [...list, ...batch].sort(byCreated));
        setImporting({ ...progress });
      };
      const schedule = () => {
        timer ??= setTimeout(flush, FLUSH_MS);
      };

      try {
        const summary = await runImport(files, {
          store,
          processor: processorRef.current,
          concurrency: defaultConcurrency(),
          signal: controller.signal,
          onProgress: (done, total) => {
            progress = { done, total };
            if (done === 0) setImporting(progress);
            else schedule();
          },
          onAdded: (card) => {
            pendingCards.push(card);
            schedule();
          },
        });
        if (timer) clearTimeout(timer);
        if (!controller.signal.aborted || storeRef.current === store) flush();
        announce(summary);
        return summary;
      } finally {
        abortRef.current = null;
        setImporting(null);
      }
    },
    [announce],
  );

  const stopImport = useCallback(() => abortRef.current?.abort(), []);

  const updateCard = useCallback(async (id: string, patch: CardPatch) => {
    if (!storeRef.current) throw new Error('收藏還沒準備好');
    const next = await storeRef.current.updateCard(id, patch);
    setCards((list) => list.map((c) => (c.id === id ? next : c)));
    return next;
  }, []);

  const deleteCard = useCallback(async (id: string) => {
    if (!storeRef.current) throw new Error('收藏還沒準備好');
    const result = await storeRef.current.deleteCard(id);
    setCards((list) => list.filter((c) => c.id !== id));
    if (result && result.decks.length > 0) {
      const changed = new Map(result.decks.map((d) => [d.id, d]));
      setDecks((list) => list.map((d) => changed.get(d.id) ?? d));
    }
  }, []);

  const requireStore = () => {
    if (!storeRef.current) throw new Error('收藏還沒準備好');
    return storeRef.current;
  };

  const createDeck = useCallback(async (init: Pick<DeckRecord, 'name' | 'profileId'>) => {
    const now = Date.now();
    const deck = await requireStore().putDeck({
      id: crypto.randomUUID(),
      back: null,
      cards: [],
      createdAt: now,
      updatedAt: now,
      ...init,
    });
    setDecks((list) => [...list, deck]);
    return deck;
  }, []);

  const saveDeck = useCallback(async (deck: DeckRecord) => {
    // 先更新畫面，連續點加減張數時每次都用最新的牌組
    setDecks((list) => list.map((d) => (d.id === deck.id ? deck : d)));
    return requireStore().putDeck(deck);
  }, []);

  const deleteDeck = useCallback(async (id: string) => {
    await requireStore().deleteDeck(id);
    setDecks((list) => list.filter((d) => d.id !== id));
  }, []);

  const setDeckBack = useCallback(async (id: string, file: File | null) => {
    const store = requireStore();
    let image = null;
    if (file) {
      processorRef.current ??= createProcessorRef.current();
      image = await processorRef.current.process(file);
    }
    const next = await store.setDeckBack(id, image);
    setDecks((list) => list.map((d) => (d.id === id ? next : d)));
    return next;
  }, []);

  const createProfile = useCallback(async (from: TableProfile, name: string) => {
    const now = Date.now();
    const copy = JSON.parse(JSON.stringify(from)) as TableProfile;
    const profile = await requireStore().putProfile({
      id: crypto.randomUUID(),
      name,
      layout: copy.layout,
      deckRules: copy.deckRules,
      setup: copy.setup,
      createdAt: now,
      updatedAt: now,
    });
    setProfiles((list) => [...list, profile]);
    return profile;
  }, []);

  const saveProfile = useCallback(async (profile: ProfileRecord) => {
    setProfiles((list) => list.map((p) => (p.id === profile.id ? profile : p)));
    return requireStore().putProfile(profile);
  }, []);

  const deleteProfile = useCallback(async (id: string) => {
    const changed = await requireStore().deleteProfile(id, BASIC_PROFILE.id);
    setProfiles((list) => list.filter((p) => p.id !== id));
    if (changed.length > 0) {
      const byId = new Map(changed.map((d) => [d.id, d]));
      setDecks((list) => list.map((d) => byId.get(d.id) ?? d));
    }
  }, []);

  const loadImage = useCallback(async (imageId: string) => {
    if (urls.current.has(imageId)) return urls.current.get(imageId) ?? null;
    const blob = await storeRef.current?.getImage(imageId);
    if (urls.current.has(imageId)) return urls.current.get(imageId) ?? null;
    const url = blob ? URL.createObjectURL(blob) : null;
    urls.current.set(imageId, url);
    return url;
  }, []);

  const peekImage = useCallback((imageId: string) => urls.current.get(imageId), []);

  const readImage = useCallback(
    async (imageId: string) => (await storeRef.current?.getImage(imageId)) ?? null,
    [],
  );

  const value = useMemo<CollectionValue>(
    () => ({
      status,
      cards,
      decks,
      profiles,
      importing,
      importFiles,
      stopImport,
      updateCard,
      deleteCard,
      createDeck,
      saveDeck,
      deleteDeck,
      setDeckBack,
      createProfile,
      saveProfile,
      deleteProfile,
      loadImage,
      peekImage,
      readImage,
    }),
    [
      status,
      cards,
      decks,
      profiles,
      importing,
      importFiles,
      stopImport,
      updateCard,
      deleteCard,
      createDeck,
      saveDeck,
      deleteDeck,
      setDeckBack,
      createProfile,
      saveProfile,
      deleteProfile,
      loadImage,
      peekImage,
      readImage,
    ],
  );

  return <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>;
}
