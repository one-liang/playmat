import { validateProfile, type Layout, type TableProfile } from '@playmat/table-core';
import { CircleAlert, Copy, FileUp, Plus } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import { TopBar } from '../app/TopBar';
import { useCollection } from '../collection/collection-context';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { useToast } from '../ui/toast-context';
import { BASIC_PROFILE, BUILTIN_PROFILES } from './builtin';
import {
  EDITOR_LIMITS,
  PROFILE_FILE_MAX_BYTES,
  matRows,
  matZones,
  normalizeLayout,
  readProfileFile,
} from './editing';
import styles from './ProfileListPage.module.css';
import { rulesSummary, setupSummary } from './summary';

const s = zhTW.profiles;

/** 新設定檔的預設名稱，跟現有的重複時加上編號。 */
function newProfileName(names: Set<string>): string {
  if (!names.has(s.defaultName)) return s.defaultName;
  let n = 2;
  while (names.has(fill(s.defaultNameN, { n }))) n++;
  return fill(s.defaultNameN, { n });
}

export function ProfileListPage() {
  const { status, profiles, createProfile } = useCollection();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const ready = status === 'ready';

  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  }

  const open = (id: string) => {
    window.location.hash = `#/profiles/${id}`;
  };

  const createNew = () =>
    run(async () => {
      const names = new Set(profiles.map((p) => p.name));
      open((await createProfile(BASIC_PROFILE, newProfileName(names))).id);
    });

  const duplicate = (profile: TableProfile) =>
    run(async () => {
      const name = fill(s.copyName, { name: profile.name }).slice(0, EDITOR_LIMITS.profileName);
      const copy = await createProfile(profile, name);
      toast({ tone: 'success', message: fill(s.duplicated, { name: copy.name }) });
      open(copy.id);
    });

  const importFile = (file: File) =>
    run(async () => {
      if (file.size > PROFILE_FILE_MAX_BYTES) {
        toast({ tone: 'error', message: s.importError['too-large'] });
        return;
      }
      const result = readProfileFile(await file.text());
      if (!result.ok) {
        toast({ tone: 'error', message: s.importError[result.error] });
        return;
      }
      const created = await createProfile({ id: '', ...result.profile }, result.profile.name);
      toast({ tone: 'success', message: fill(s.imported, { name: created.name }) });
      open(created.id);
    });

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void importFile(file);
  }

  const total = BUILTIN_PROFILES.length + profiles.length;

  return (
    <>
      <TopBar current="profiles" />
      <main className={styles.page}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 className={styles.title}>{s.title}</h1>
            <span className={styles.count}>{fill(s.count, { n: total })}</span>
          </div>
          {ready && (
            <div className={styles.actions}>
              <Button icon={<FileUp />} onClick={() => fileInput.current?.click()} disabled={busy}>
                {s.importProfile}
              </Button>
              <Button
                variant="primary"
                icon={<Plus />}
                onClick={() => void createNew()}
                disabled={busy}
              >
                {s.newProfile}
              </Button>
            </div>
          )}
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={onPickFile}
            data-testid="import-profile"
          />
        </header>

        {status === 'loading' && (
          <p className={styles.status} role="status">
            {zhTW.collection.loading}
          </p>
        )}
        {status === 'error' && (
          <p className={styles.status} role="alert">
            {zhTW.collection.loadFailed}
          </p>
        )}

        <ul className={styles.grid}>
          {BUILTIN_PROFILES.map((profile) => (
            <li key={profile.id}>
              <div className={styles.card}>
                <LayoutThumb layout={profile.layout} />
                <ProfileInfo profile={profile} builtin />
                <p className={styles.hint}>{s.builtinHint}</p>
                {ready && (
                  <div>
                    <Button
                      size="sm"
                      icon={<Copy />}
                      onClick={() => void duplicate(profile)}
                      disabled={busy}
                      aria-label={fill(s.duplicateNamed, { name: profile.name })}
                    >
                      {s.duplicate}
                    </Button>
                  </div>
                )}
              </div>
            </li>
          ))}
          {profiles.map((profile) => (
            <li key={profile.id}>
              <a
                className={[styles.card, styles.link].join(' ')}
                href={`#/profiles/${profile.id}`}
                aria-label={fill(s.openProfile, { name: profile.name })}
              >
                <LayoutThumb layout={profile.layout} />
                <ProfileInfo profile={profile} />
              </a>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

function ProfileInfo({ profile, builtin = false }: { profile: TableProfile; builtin?: boolean }) {
  const broken = !builtin && validateProfile(profile).length > 0;
  return (
    <div className={styles.info}>
      <span className={styles.nameRow}>
        <span className={styles.name}>{profile.name}</span>
        {builtin && <Chip size="sm">{s.builtin}</Chip>}
      </span>
      <span className={styles.meta}>
        {fill(s.summaryLine, {
          zones: fill(s.zoneCount, { n: profile.layout.zones.length }),
          rules: rulesSummary(profile.deckRules),
        })}
      </span>
      <span className={styles.meta}>{setupSummary(profile)}</span>
      {broken && (
        <span className={styles.bad}>
          <CircleAlert size={14} aria-hidden />
          {s.broken}
        </span>
      )}
    </div>
  );
}

/** 版面的縮圖：自己這一方的區域，加上停靠在下方的手牌區。 */
function LayoutThumb({ layout }: { layout: Layout }) {
  const normalized = normalizeLayout(layout);
  const style = {
    '--cols': normalized.grid.cols,
    '--rows': matRows(normalized),
  } as CSSProperties;
  return (
    <div className={styles.thumb} aria-hidden>
      <div className={styles.thumbGrid} style={style}>
        {matZones(normalized).map((z) => (
          <span
            key={z.id}
            className={[
              styles.thumbZone,
              z.id === normalized.deckZoneId ? styles.thumbDeck : '',
            ].join(' ')}
            style={{
              gridColumn: `${z.rect.x + 1} / span ${z.rect.w}`,
              gridRow: `${z.rect.y + 1} / span ${z.rect.h}`,
            }}
          />
        ))}
      </div>
      <span className={styles.thumbHand} />
    </div>
  );
}
