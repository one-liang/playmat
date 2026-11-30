import type { TableProfile } from '@playmat/table-core';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BackupError,
  collectionFileName,
  deckFileName,
  exportCollection as runExportCollection,
  exportDeck as runExportDeck,
  importCollection as runImportCollection,
  importDeck as runImportDeck,
} from '../backup/backup';
import { readLastBackup, saveLastBackup } from '../backup/reminder';
import { BASIC_PROFILE } from '../profiles/builtin';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { downloadBlob } from '../ui/download';
import { useToast } from '../ui/toast-context';
import {
  CollectionContext,
  type CollectionValue,
  type ImportOptions,
  type ImportProgress,
} from './collection-context';
import { importFiles as runImport, type ImportSummary } from './import';
import { createDefaultProcessor, defaultConcurrency } from './processor';
import { CollectionStore, requestPersistentStorage } from './store';
import type { CardPatch, CardRecord, DeckRecord, ImageProcessor, ProfileRecord } from './types';

const s = zhTW.collection;
const b = zhTW.backup;
/** 匯入時多久把新卡片和進度更新到畫面上一次。 */
const FLUSH_MS = 120;
/** 同時壓縮好幾張，完成順序不一定，畫面上照匯入順序排。 */
const byCreated = (x: CardRecord, y: CardRecord) => x.createdAt - y.createdAt;

/** 備份檔有問題時給使用者看的說明。 */
function backupErrorMessage(error: unknown, action: 'export' | 'import'): string {
  if (!(error instanceof BackupError)) return action === 'export' ? b.exportFailed : b.errorImport;
  switch (error.code) {
    case 'not-playmat':
      return b.errorNotPlaymat;
    case 'wrong-kind':
      return error.actual === 'deck' ? b.errorDeckFile : b.errorCollectionFile;
    case 'newer-version':
      return b.errorNewer;
    case 'invalid':
      return b.errorInvalid;
    case 'corrupted':
      return b.errorCorrupted;
    case 'unsupported':
      return b.errorUnsupported;
    case 'too-large':
      return action === 'export' ? b.exportTooLarge : b.errorInvalid;
    case 'quota':
      return b.errorQuota;
  }
}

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
  const [backupBusy, setBackupBusy] = useState<CollectionValue['backupBusy']>(null);
  const [lastBackup, setLastBackup] = useState(readLastBackup);
  const backupRef = useRef(false);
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
    async (files: File[], options: ImportOptions = {}) => {
      const store = storeRef.current;
      if (!store || abortRef.current || backupRef.current) return null;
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
        if (!options.quiet) announce(summary);
        return summary;
      } finally {
        abortRef.current = null;
        setImporting(null);
      }
    },
    [announce],
  );

  const stopImport = useCallback(() => abortRef.current?.abort(), []);

  /** 寫進資料庫失敗時提示（畫面可能已經先更新了），再把錯誤往外丟。 */
  const guard = useCallback(
    async <T,>(work: Promise<T>): Promise<T> => {
      try {
        return await work;
      } catch (error) {
        const quota = error instanceof DOMException && error.name === 'QuotaExceededError';
        toast({ message: quota ? s.saveQuota : s.saveFailed, tone: 'error', duration: 8000 });
        throw error;
      }
    },
    [toast],
  );

  const updateCard = useCallback(
    async (id: string, patch: CardPatch) => {
      if (!storeRef.current) throw new Error('收藏還沒準備好');
      const next = await guard(storeRef.current.updateCard(id, patch));
      setCards((list) => list.map((c) => (c.id === id ? next : c)));
      return next;
    },
    [guard],
  );

  const deleteCard = useCallback(
    async (id: string) => {
      if (!storeRef.current) throw new Error('收藏還沒準備好');
      const result = await guard(storeRef.current.deleteCard(id));
      setCards((list) => list.filter((c) => c.id !== id));
      if (result && result.decks.length > 0) {
        const changed = new Map(result.decks.map((d) => [d.id, d]));
        setDecks((list) => list.map((d) => changed.get(d.id) ?? d));
      }
    },
    [guard],
  );

  const requireStore = () => {
    if (!storeRef.current) throw new Error('收藏還沒準備好');
    return storeRef.current;
  };

  const createDeck = useCallback(
    async (init: Pick<DeckRecord, 'name' | 'profileId'>) => {
      const now = Date.now();
      const deck = await guard(
        requireStore().putDeck({
          id: crypto.randomUUID(),
          back: null,
          cards: [],
          createdAt: now,
          updatedAt: now,
          ...init,
        }),
      );
      setDecks((list) => [...list, deck]);
      return deck;
    },
    [guard],
  );

  const saveDeck = useCallback(
    async (deck: DeckRecord) => {
      // 先更新畫面，連續點加減張數時每次都用最新的牌組
      setDecks((list) => list.map((d) => (d.id === deck.id ? deck : d)));
      return guard(requireStore().putDeck(deck));
    },
    [guard],
  );

  const deleteDeck = useCallback(
    async (id: string) => {
      await guard(requireStore().deleteDeck(id));
      setDecks((list) => list.filter((d) => d.id !== id));
    },
    [guard],
  );

  const setDeckBack = useCallback(
    async (id: string, file: File | null) => {
      const store = requireStore();
      let image = null;
      if (file) {
        processorRef.current ??= createProcessorRef.current();
        image = await processorRef.current.process(file);
      }
      const next = await guard(store.setDeckBack(id, image));
      setDecks((list) => list.map((d) => (d.id === id ? next : d)));
      return next;
    },
    [guard],
  );

  const createProfile = useCallback(
    async (from: TableProfile, name: string) => {
      const now = Date.now();
      const copy = JSON.parse(JSON.stringify(from)) as TableProfile;
      const profile = await guard(
        requireStore().putProfile({
          id: crypto.randomUUID(),
          name,
          layout: copy.layout,
          deckRules: copy.deckRules,
          setup: copy.setup,
          createdAt: now,
          updatedAt: now,
        }),
      );
      setProfiles((list) => [...list, profile]);
      return profile;
    },
    [guard],
  );

  const saveProfile = useCallback(
    async (profile: ProfileRecord) => {
      setProfiles((list) => list.map((p) => (p.id === profile.id ? profile : p)));
      return guard(requireStore().putProfile(profile));
    },
    [guard],
  );

  const deleteProfile = useCallback(
    async (id: string) => {
      const changed = await guard(requireStore().deleteProfile(id, BASIC_PROFILE.id));
      setProfiles((list) => list.filter((p) => p.id !== id));
      if (changed.length > 0) {
        const byId = new Map(changed.map((d) => [d.id, d]));
        setDecks((list) => list.map((d) => byId.get(d.id) ?? d));
      }
    },
    [guard],
  );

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

  /** 同一時間只做一件備份的事，匯入卡圖時也不做。 */
  const runBackup = useCallback(
    async <T,>(action: 'export' | 'import', work: (store: CollectionStore) => Promise<T>) => {
      const store = storeRef.current;
      if (!store || backupRef.current || abortRef.current) return null;
      backupRef.current = true;
      setBackupBusy(action);
      try {
        return await work(store);
      } catch (error) {
        toast({ message: backupErrorMessage(error, action), tone: 'error', duration: 8000 });
        return null;
      } finally {
        backupRef.current = false;
        setBackupBusy(null);
      }
    },
    [toast],
  );

  /** 匯入後重新讀一次收藏；之前讀不到的卡圖可能補進來了，不再記著讀不到。 */
  const reload = useCallback(async (store: CollectionStore) => {
    const [list, deckList, profileList] = await Promise.all([
      store.listCards(),
      store.listDecks(),
      store.listProfiles(),
    ]);
    if (storeRef.current !== store) return;
    for (const [id, url] of urls.current) if (url === null) urls.current.delete(id);
    setCards(list);
    setDecks(deckList);
    setProfiles(profileList);
  }, []);

  const exportCollection = useCallback(async () => {
    const done = await runBackup('export', async (store) => {
      const now = Date.now();
      const result = await runExportCollection(store, now);
      downloadBlob(collectionFileName(now), result.blob);
      saveLastBackup(now);
      setLastBackup(now);
      const { cards: c, decks: d, profiles: p } = result;
      toast({ message: fill(b.exportDone, { cards: c, decks: d, profiles: p }), tone: 'success' });
      return true;
    });
    return done ?? false;
  }, [runBackup, toast]);

  const importCollection = useCallback(
    async (file: File) => {
      const done = await runBackup('import', async (store) => {
        const { added, updated } = await runImportCollection(store, file);
        await reload(store);
        const message =
          added.cards + added.decks + added.profiles + updated === 0
            ? b.importUnchanged
            : fill(updated > 0 ? b.importDoneUpdated : b.importDone, { ...added, n: updated });
        toast({ message, tone: 'success' });
        return true;
      });
      return done ?? false;
    },
    [runBackup, reload, toast],
  );

  const exportDeck = useCallback(
    async (deckId: string) => {
      const done = await runBackup('export', async (store) => {
        const { blob, deck } = await runExportDeck(store, deckId);
        downloadBlob(deckFileName(deck.name), blob);
        toast({ message: fill(b.exportDeckDone, { name: deck.name }), tone: 'success' });
        return true;
      });
      return done ?? false;
    },
    [runBackup, toast],
  );

  const importDeck = useCallback(
    async (file: File) =>
      runBackup('import', async (store) => {
        const plan = await runImportDeck(store, file);
        await reload(store);
        const { name } = plan.deck;
        toast({
          message:
            plan.addedCards > 0
              ? fill(b.importDeckDone, { name, n: plan.addedCards })
              : fill(b.importDeckDoneNoCards, { name }),
          tone: 'success',
        });
        return plan.deck;
      }),
    [runBackup, reload, toast],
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
      backupBusy,
      lastBackup,
      exportCollection,
      importCollection,
      exportDeck,
      importDeck,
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
      backupBusy,
      lastBackup,
      exportCollection,
      importCollection,
      exportDeck,
      importDeck,
    ],
  );

  return <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>;
}
