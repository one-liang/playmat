import type { TableProfile } from '@playmat/table-core';
import { CircleAlert, CircleCheck, Layers, Plus, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { TopBar } from '../app/TopBar';
import { BackupReminder } from '../backup/BackupControls';
import { useBackupPicker } from '../backup/useBackupPicker';
import { useCollection } from '../collection/collection-context';
import { LoadDemoButton } from '../demo/LoadDemoButton';
import { findProfile } from '../profiles/builtin';
import { useProfiles } from '../profiles/useProfiles';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { FocusHandoff } from '../ui/FocusHandoff';
import { CardBack } from './CardBack';
import { checkDeckRecord, deckTotal, failedRules, newDeckName } from './deck-utils';
import styles from './DeckListPage.module.css';

const s = zhTW.decks;

export function DeckListPage({ profiles: given }: { profiles?: readonly TableProfile[] }) {
  const all = useProfiles();
  const profiles = given ?? all;
  const { status, cards, decks, createDeck, importDeck, backupBusy, importing } = useCollection();
  const [creating, setCreating] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const picker = useBackupPicker((file) => void importDeck(file), 'import-deck');
  const importButton = (
    <Button
      icon={<Upload />}
      onClick={picker.pick}
      loading={backupBusy === 'import'}
      disabled={backupBusy !== null || importing !== null}
    >
      {zhTW.backup.importDeck}
    </Button>
  );
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  async function create() {
    setCreating(true);
    try {
      const deck = await createDeck({ name: newDeckName(decks), profileId: profiles[0]!.id });
      window.location.hash = `#/decks/${deck.id}`;
    } finally {
      setCreating(false);
    }
  }

  const ready = status === 'ready';
  const noCards = ready && cards.length === 0;

  return (
    <>
      <TopBar current="decks" />
      <main className={styles.page}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 ref={titleRef} tabIndex={-1} className={styles.title}>
              {s.title}
            </h1>
            {decks.length > 0 && (
              <span className={styles.count}>{fill(s.count, { n: decks.length })}</span>
            )}
          </div>
          {ready && decks.length > 0 && (
            <div className={styles.actions}>
              {importButton}
              <Button
                variant="primary"
                icon={<Plus />}
                onClick={() => void create()}
                loading={creating}
              >
                {s.newDeck}
              </Button>
            </div>
          )}
        </header>

        <BackupReminder />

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

        {ready && decks.length === 0 && (
          <FocusHandoff target={titleRef}>
            <section className={styles.empty}>
              <Layers size={36} className={styles.emptyIcon} aria-hidden />
              <h2 className={styles.emptyTitle}>{s.emptyTitle}</h2>
              <p className={styles.emptyBody}>{s.emptyBody}</p>
              {noCards ? (
                <>
                  <p className={styles.emptyBody}>{s.needCards}</p>
                  <a className={styles.link} href="#/collection">
                    {s.goCollection}
                  </a>
                  <p className={styles.emptyBody}>{zhTW.demo.body}</p>
                  <p className={styles.emptyBody}>{zhTW.backup.importDeckHint}</p>
                  <div className={styles.actions}>
                    <LoadDemoButton variant="primary" />
                    {importButton}
                  </div>
                </>
              ) : (
                <div className={styles.actions}>
                  <Button
                    variant="primary"
                    icon={<Plus />}
                    onClick={() => void create()}
                    loading={creating}
                  >
                    {s.newDeck}
                  </Button>
                  {importButton}
                </div>
              )}
            </section>
          </FocusHandoff>
        )}

        {decks.length > 0 && (
          <ul className={styles.grid}>
            {decks.map((deck) => {
              const check = checkDeckRecord(
                deck,
                cardsById,
                findProfile(deck.profileId, profiles).deckRules,
              );
              const failed = failedRules(check);
              const hasRules = check.size !== null || check.copies !== null;
              return (
                <li key={deck.id}>
                  <a
                    className={styles.deck}
                    href={`#/decks/${deck.id}`}
                    aria-label={fill(s.openDeck, { name: deck.name })}
                  >
                    <CardBack back={deck.back} alt="" className={styles.back} />
                    <span className={styles.info}>
                      <span className={styles.name}>{deck.name}</span>
                      <span className={styles.meta}>
                        {fill(s.cards, { n: deckTotal(deck) })}
                        <Chip size="sm">{findProfile(deck.profileId, profiles).name}</Chip>
                      </span>
                      {hasRules && (
                        <span className={failed > 0 ? styles.bad : styles.ok}>
                          {failed > 0 ? (
                            <CircleAlert size={14} aria-hidden />
                          ) : (
                            <CircleCheck size={14} aria-hidden />
                          )}
                          {failed > 0 ? fill(s.rulesBad, { n: failed }) : s.rulesOk}
                        </span>
                      )}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {picker.input}
      </main>
    </>
  );
}
