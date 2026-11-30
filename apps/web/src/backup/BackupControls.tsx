import { Archive, ChevronDown, Download, History, Upload } from 'lucide-react';
import { useId, useState } from 'react';
import { useCollection } from '../collection/collection-context';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Menu } from '../ui/Menu';
import {
  backupReminder,
  daysBetween,
  readSnoozedUntil,
  SNOOZE_DAYS,
  snoozeReminder,
} from './reminder';
import { useBackupPicker } from './useBackupPicker';
import styles from './BackupControls.module.css';

const b = zhTW.backup;

/** 收藏頁的「備份」按鈕：匯出、匯入收藏檔。 */
export function BackupMenu() {
  const { backupBusy, importing, exportCollection, importCollection } = useCollection();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const picker = useBackupPicker((file) => void importCollection(file), 'import-collection');
  const busy = backupBusy !== null || importing !== null;

  return (
    <>
      <Button
        icon={<Archive />}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        loading={backupBusy !== null}
        disabled={importing !== null}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setAt({ x: rect.left, y: rect.bottom + 4 });
        }}
      >
        <span className={styles.menuLabel}>
          {backupBusy === 'export' ? b.exporting : backupBusy === 'import' ? b.importing : b.menu}
          <ChevronDown size={14} aria-hidden />
        </span>
      </Button>
      {at && (
        <Menu
          label={b.menu}
          at={at}
          onClose={() => setAt(null)}
          items={[
            {
              id: 'export',
              label: b.exportCollection,
              icon: <Download />,
              disabled: busy,
              onSelect: () => void exportCollection(),
            },
            {
              id: 'import',
              label: b.importCollection,
              icon: <Upload />,
              disabled: busy,
              onSelect: picker.pick,
            },
          ]}
        />
      )}
      {picker.input}
    </>
  );
}

function lastBackupText(lastBackup: number | null, now: number): string {
  if (lastBackup === null) return b.lastNever;
  const days = daysBetween(lastBackup, now);
  if (days === 0) return b.lastToday;
  if (days === 1) return b.lastYesterday;
  return fill(b.lastDays, { n: days });
}

/** 上次備份是什麼時候。 */
export function BackupStatus() {
  const { lastBackup } = useCollection();
  const [now] = useState(Date.now);
  return (
    <span className={styles.status}>
      <History size={14} aria-hidden />
      {lastBackupText(lastBackup, now)}
    </span>
  );
}

function span(items: readonly { createdAt: number; updatedAt: number }[]) {
  let first: number | null = null;
  let last: number | null = null;
  for (const { createdAt, updatedAt } of items) {
    if (first === null || createdAt < first) first = createdAt;
    if (last === null || updatedAt > last) last = updatedAt;
  }
  return { first, last };
}

/** 收藏改過、又很久沒備份時，提醒匯出收藏檔。 */
export function BackupReminder() {
  const { status, cards, decks, profiles, lastBackup, backupBusy, importing, exportCollection } =
    useCollection();
  const [now] = useState(Date.now);
  const [snoozedUntil, setSnoozedUntil] = useState(readSnoozedUntil);
  const titleId = useId();
  if (status !== 'ready') return null;

  const { first, last } = span([...cards, ...decks, ...profiles]);
  const days = backupReminder({
    now,
    lastBackup,
    snoozedUntil,
    firstCreated: first,
    lastChanged: last,
  });
  if (days === null) return null;

  return (
    <section className={styles.reminder} aria-labelledby={titleId}>
      <Archive size={20} className={styles.reminderIcon} aria-hidden />
      <div className={styles.reminderText}>
        <h2 id={titleId} className={styles.reminderTitle}>
          {b.reminderTitle}
        </h2>
        <p>
          {lastBackup === null ? b.reminderBodyNever : fill(b.reminderBody, { n: days })}
          {b.reminderWhy}
        </p>
      </div>
      <div className={styles.reminderActions}>
        <Button
          size="sm"
          icon={<Download />}
          loading={backupBusy === 'export'}
          disabled={backupBusy !== null || importing !== null}
          onClick={() => void exportCollection()}
        >
          {b.exportCollection}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setSnoozedUntil(snoozeReminder(now))}>
          {fill(b.reminderLater, { n: SNOOZE_DAYS })}
        </Button>
      </div>
    </section>
  );
}
