import { Check, FolderOpen, ImagePlus, Search, Upload, X } from 'lucide-react';
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from 'react';
import { TopBar } from '../app/TopBar';
import { BackupMenu, BackupReminder, BackupStatus } from '../backup/BackupControls';
import { useBackupPicker } from '../backup/useBackupPicker';
import { LoadDemoButton } from '../demo/LoadDemoButton';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { TextInput } from '../ui/TextField';
import { useFocusOnUnmount } from '../ui/useFocusOnUnmount';
import { CardDialog } from './CardDialog';
import { CardImage } from './CardImage';
import { useCollection, type ImportProgress } from './collection-context';
import { collectTags, filterCards } from './filter';
import { filesFromDataTransfer } from './import';
import type { CardRecord } from './types';
import styles from './CollectionPage.module.css';

const s = zhTW.collection;
const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export function CollectionPage() {
  const { status, cards, importing, importFiles, stopImport, backupBusy, importCollection } =
    useCollection();
  const restore = useBackupPicker((file) => void importCollection(file), 'restore-collection');
  const [query, setQuery] = useState('');
  const [pickedTags, setPickedTags] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const deferredQuery = useDeferredValue(query);

  const tags = useMemo(() => collectTags(cards), [cards]);
  const activeTags = useMemo(
    () => pickedTags.filter((t) => tags.some((x) => x.tag === t)),
    [pickedTags, tags],
  );
  const filtered = useMemo(
    () => filterCards(cards, { query: deferredQuery, tags: activeTags }),
    [cards, deferredQuery, activeTags],
  );
  const filtering = query.trim() !== '' || activeTags.length > 0;

  useEffect(() => {
    // React 還不認得 webkitdirectory，直接設在元素上
    folderInput.current?.setAttribute('webkitdirectory', '');
  }, []);

  const startImport = useCallback(
    (files: File[]) => {
      if (files.length > 0) void importFiles(files);
    },
    [importFiles],
  );
  const dragging = useFileDrop(startImport, status === 'ready');

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    startImport(files);
  }

  function toggleTag(tag: string) {
    setPickedTags((list) => (list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]));
  }

  function clearFilters() {
    setQuery('');
    setPickedTags([]);
  }

  const openCard = useCallback((id: string) => setOpenId(id), []);
  const pickFiles = () => fileInput.current?.click();
  const pickFolder = () => folderInput.current?.click();
  const empty = status === 'ready' && cards.length === 0;
  const busy = importing !== null || backupBusy !== null;

  return (
    <>
      <TopBar current="collection" />
      <main className={styles.page}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 ref={titleRef} tabIndex={-1} className={styles.title}>
              {s.title}
            </h1>
            {cards.length > 0 && (
              <span className={styles.count}>{fill(s.count, { n: cards.length })}</span>
            )}
            {!empty && status === 'ready' && <BackupStatus />}
          </div>
          {!empty && status === 'ready' && (
            <div className={styles.actions}>
              <BackupMenu />
              <Button icon={<FolderOpen />} onClick={pickFolder} disabled={busy}>
                {s.importFolder}
              </Button>
              <Button variant="primary" icon={<ImagePlus />} onClick={pickFiles} disabled={busy}>
                {s.importFiles}
              </Button>
            </div>
          )}
        </header>

        <BackupReminder />
        {importing && <ImportBar progress={importing} onStop={stopImport} />}

        {status === 'loading' && (
          <p className={styles.status} role="status">
            {s.loading}
          </p>
        )}
        {status === 'error' && (
          <p className={styles.status} role="alert">
            {s.loadFailed}
          </p>
        )}

        {empty && (
          <EmptyCollection
            onPickFiles={pickFiles}
            onPickFolder={pickFolder}
            onRestore={restore.pick}
            busy={busy}
            restoring={backupBusy === 'import'}
            focusAfter={titleRef}
          />
        )}

        {cards.length > 0 && (
          <>
            <div className={styles.filters}>
              <TextInput
                type="search"
                label={s.searchLabel}
                hideLabel
                placeholder={s.search}
                icon={<Search />}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={styles.search}
              />
              {tags.length > 0 && (
                <div className={styles.tags} role="group" aria-label={s.tagsLabel}>
                  {tags.map(({ tag, count }) => (
                    <button
                      key={tag}
                      type="button"
                      className={styles.tagFilter}
                      aria-pressed={activeTags.includes(tag)}
                      onClick={() => toggleTag(tag)}
                    >
                      {activeTags.includes(tag) && <Check size={14} aria-hidden />}
                      {tag}
                      <span className={styles.tagCount}>{count}</span>
                    </button>
                  ))}
                </div>
              )}
              {filtering && (
                <div className={styles.filterStatus}>
                  <span aria-live="polite">{fill(s.matching, { n: filtered.length })}</span>
                  <Button size="sm" variant="ghost" icon={<X />} onClick={clearFilters}>
                    {s.clearFilters}
                  </Button>
                </div>
              )}
            </div>

            {filtered.length > 0 ? (
              <ul className={styles.grid}>
                {filtered.map((card) => (
                  <CardTile key={card.id} card={card} onOpen={openCard} />
                ))}
              </ul>
            ) : (
              <div className={styles.noResults}>
                <h2 className={styles.noResultsTitle}>{s.noResults}</h2>
                <p>{s.noResultsBody}</p>
                <Button onClick={clearFilters}>{s.clearFilters}</Button>
              </div>
            )}
          </>
        )}

        <CardDialog
          cards={filtered}
          cardId={openId}
          onNavigate={setOpenId}
          onClose={() => setOpenId(null)}
          allTags={tags.map((t) => t.tag)}
        />

        {dragging && (
          <div className={styles.dropOverlay} aria-hidden>
            <div className={styles.dropBox}>
              <ImagePlus size={32} />
              <p className={styles.dropTitle}>{s.dropTitle}</p>
              <p className={styles.dropDetail}>{s.dropDetail}</p>
            </div>
          </div>
        )}

        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={onPick}
          data-testid="import-files"
        />
        <input ref={folderInput} type="file" multiple hidden onChange={onPick} />
        {restore.input}
      </main>
    </>
  );
}

const CardTile = memo(function CardTile({
  card,
  onOpen,
}: {
  card: CardRecord;
  onOpen: (id: string) => void;
}) {
  return (
    <li className={styles.tile}>
      <button
        type="button"
        className={styles.tileButton}
        onClick={() => onOpen(card.id)}
        aria-label={fill(s.openCard, { name: card.name })}
      >
        <CardImage imageId={card.imageId} alt="" lazy className={styles.tileImage} />
        <span className={styles.tileName}>{card.name}</span>
        {card.tags.length > 0 && (
          <span className={styles.tileTags}>{card.tags.join(zhTW.log.listSeparator)}</span>
        )}
      </button>
    </li>
  );
});

function ImportBar({ progress, onStop }: { progress: ImportProgress; onStop: () => void }) {
  const label = fill(s.importing, { done: progress.done, total: progress.total });
  const percent = progress.total > 0 ? (progress.done / progress.total) * 100 : 0;
  return (
    <div className={styles.importBar}>
      <span className={styles.importText}>{label}</span>
      <div
        className={styles.progress}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
      >
        <div className={styles.progressFill} style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      <Button size="sm" variant="ghost" onClick={onStop}>
        {s.importStop}
      </Button>
    </div>
  );
}

function EmptyCollection({
  onPickFiles,
  onPickFolder,
  onRestore,
  busy,
  restoring,
  focusAfter,
}: {
  onPickFiles: () => void;
  onPickFolder: () => void;
  onRestore: () => void;
  busy: boolean;
  restoring: boolean;
  /** 卡片進來、空狀態消失時，焦點移到這裡。 */
  focusAfter: RefObject<HTMLElement | null>;
}) {
  const titleId = useId();
  const demoId = useId();
  const ref = useRef<HTMLElement>(null);
  useFocusOnUnmount(ref, focusAfter);
  return (
    <section ref={ref} className={styles.empty} aria-labelledby={titleId}>
      <ImagePlus size={36} className={styles.emptyIcon} aria-hidden />
      <h2 id={titleId} className={styles.emptyTitle}>
        {s.emptyTitle}
      </h2>
      <p className={styles.emptyBody}>{s.emptyBody}</p>
      <div className={styles.actions}>
        <Button variant="primary" icon={<ImagePlus />} onClick={onPickFiles} disabled={busy}>
          {s.importFiles}
        </Button>
        <Button icon={<FolderOpen />} onClick={onPickFolder} disabled={busy}>
          {s.importFolder}
        </Button>
        <Button
          variant="ghost"
          icon={<Upload />}
          onClick={onRestore}
          disabled={busy && !restoring}
          loading={restoring}
        >
          {zhTW.backup.restore}
        </Button>
      </div>
      <ul className={styles.emptyNotes}>
        <li>{s.emptyFormats}</li>
        <li>{s.emptyStorage}</li>
      </ul>
      <div className={styles.demo} role="group" aria-labelledby={demoId}>
        <div className={styles.demoText}>
          <h3 id={demoId} className={styles.demoTitle}>
            {zhTW.demo.title}
          </h3>
          <p className={styles.demoBody}>{zhTW.demo.body}</p>
        </div>
        <LoadDemoButton />
      </div>
    </section>
  );
}

/** 把檔案拖進視窗時回傳 true；放開時把檔案（含資料夾裡的）交給 onFiles。 */
function useFileDrop(onFiles: (files: File[]) => void, enabled: boolean): boolean {
  const [active, setActive] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setActive(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault();
      depth.current = 0;
      setActive(false);
      void filesFromDataTransfer(e.dataTransfer).then(onFiles);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [onFiles, enabled]);

  return active;
}
