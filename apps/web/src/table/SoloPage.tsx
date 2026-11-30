import type { OpErrorCode, Operation, Seat, TableProfile, TableState } from '@playmat/table-core';
import { CircleAlert, CircleCheck, Layers, Play, RefreshCw } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { TopBar } from '../app/TopBar';
import { useCollection } from '../collection/collection-context';
import type { CardRecord, DeckRecord } from '../collection/types';
import { checkDeckRecord, deckTotal, failedRules } from '../decks/deck-utils';
import { LoadDemoButton } from '../demo/LoadDemoButton';
import { findProfile } from '../profiles/builtin';
import { useProfiles } from '../profiles/useProfiles';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { FocusHandoff } from '../ui/FocusHandoff';
import { SelectField, TextInput } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { buildPlayers } from './players';
import styles from './SoloPage.module.css';
import { useSoloSession } from './session';
import { TableScreen } from './TableScreen';
import { lastChoice, rememberChoice, useSoloGame, type SoloChoice } from './useSoloGame';

const s = zhTW.solo;

function coinSeat(): Seat {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0]! % 2) as Seat;
}

const t = zhTW.table;

/** 單人牌桌的牌桌畫面：雙方都由自己操作，從選單可以替任一方認輸、重來或換牌組。 */
function SoloTable({
  state,
  act,
  onRestart,
  onChangeDecks,
}: {
  state: TableState;
  act: (actor: Seat, op: Operation) => OpErrorCode | null;
  onRestart: () => void;
  onChangeDecks: () => void;
}) {
  const session = useSoloSession(state, act);
  return (
    <TableScreen
      session={session}
      modeLabel={s.title}
      concedeSeats={[1, 0]}
      menuItems={[
        { id: 'restart', label: t.restart, icon: <RefreshCw size={16} />, onSelect: onRestart },
        { id: 'decks', label: t.changeDecks, icon: <Layers size={16} />, onSelect: onChangeDecks },
      ]}
      resultActions={(close) => (
        <>
          <Button variant="ghost" onClick={close}>
            {t.review}
          </Button>
          <Button onClick={onChangeDecks}>{t.changeDecks}</Button>
          <Button variant="primary" onClick={onRestart}>
            {t.rematch}
          </Button>
        </>
      )}
      onLeave={() => {
        window.location.hash = '#/';
      }}
    />
  );
}

/** 單人牌桌：還沒開局時選牌組，開局後是牌桌畫面。 */
export function SoloPage({ profiles: given }: { profiles?: readonly TableProfile[] }) {
  const all = useProfiles();
  const profiles = given ?? all;
  const game = useSoloGame();
  const toast = useToast();
  const { status, cards, decks } = useCollection();
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const titleRef = useRef<HTMLHeadingElement>(null);

  /** 用一組選擇開局；成功回傳 true。 */
  function begin(choice: SoloChoice): boolean {
    const built = buildPlayers(choice.deckIds, choice.names, decks, cardsById);
    if (!built.ok) {
      toast({
        tone: 'error',
        message:
          built.reason === 'empty-deck' ? fill(s.emptyDeck, { name: built.deck }) : s.noDecks,
      });
      return false;
    }
    const first = choice.first ?? coinSeat();
    const result = game.start(choice, {
      profile: findProfile(choice.profileId, profiles),
      players: built.players,
      first,
    });
    if (!result.ok) {
      toast({ tone: 'error', message: s.setupFailed });
      return false;
    }
    rememberChoice(choice);
    if (choice.first === null) {
      toast({ message: fill(s.coinFirst, { name: built.players[first].name }), duration: 4000 });
    }
    return true;
  }

  if (game.state) {
    return (
      <SoloTable
        key={game.gameId}
        state={game.state}
        act={game.act}
        onRestart={() => {
          if (game.choice) begin(game.choice);
        }}
        onChangeDecks={game.close}
      />
    );
  }

  return (
    <>
      <TopBar current="play" />
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 ref={titleRef} tabIndex={-1} className={styles.title}>
            {s.title}
          </h1>
          <p className={styles.intro}>{s.intro}</p>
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
        {status === 'ready' && (
          <SoloSetup
            // 從沒有牌組變成有牌組（例如剛載入示範卡片）時重新挑預設的牌組
            key={decks.length === 0 ? 'empty' : 'decks'}
            decks={decks}
            cardsById={cardsById}
            profiles={profiles}
            initial={game.choice ?? lastChoice()}
            onStart={begin}
            focusAfter={titleRef}
          />
        )}
      </main>
    </>
  );
}

function SoloSetup({
  decks,
  cardsById,
  profiles,
  initial,
  onStart,
  focusAfter,
}: {
  decks: readonly DeckRecord[];
  cardsById: ReadonlyMap<string, CardRecord>;
  profiles: readonly TableProfile[];
  initial: SoloChoice | null;
  onStart: (choice: SoloChoice) => boolean;
  focusAfter: RefObject<HTMLElement | null>;
}) {
  const valid = (id: string | undefined) => (id && decks.some((d) => d.id === id) ? id : undefined);
  const fallback = decks[0]?.id ?? '';
  const [deckIds, setDeckIds] = useState<[string, string]>([
    valid(initial?.deckIds[0]) ?? fallback,
    valid(initial?.deckIds[1]) ?? decks[1]?.id ?? fallback,
  ]);
  const [names, setNames] = useState<[string, string]>(
    initial?.names ?? [s.defaultNames[0], s.defaultNames[1]],
  );
  const [profileId, setProfileId] = useState(
    initial?.profileId ?? decks.find((d) => d.id === deckIds[0])?.profileId ?? profiles[0]!.id,
  );
  const [first, setFirst] = useState<Seat | null>(initial ? initial.first : 0);

  if (decks.length === 0) {
    return (
      <FocusHandoff target={focusAfter}>
        <section className={styles.empty}>
          <p>{s.noDecks}</p>
          <a className={styles.link} href="#/decks">
            {s.goDecks}
          </a>
          {cardsById.size === 0 && (
            <>
              <p>{zhTW.demo.body}</p>
              <LoadDemoButton variant="primary" />
            </>
          )}
        </section>
      </FocusHandoff>
    );
  }

  const profile = findProfile(profileId, profiles);

  function submit(e: FormEvent) {
    e.preventDefault();
    onStart({
      deckIds,
      names: [names[0].trim() || s.defaultNames[0], names[1].trim() || s.defaultNames[1]],
      profileId,
      first,
    });
  }

  const seat = (i: 0 | 1) => {
    const deck = decks.find((d) => d.id === deckIds[i]);
    const check = deck ? checkDeckRecord(deck, cardsById, profile.deckRules) : null;
    const hasRules = check && (check.size !== null || check.copies !== null);
    const failed = check ? failedRules(check) : 0;
    return (
      <fieldset className={styles.seat}>
        <legend className={styles.seatTitle}>
          {fill(s.seatTitle, { side: i === 0 ? s.bottom : s.top })}
        </legend>
        <TextInput
          label={s.name}
          value={names[i]}
          maxLength={16}
          onChange={(e) => {
            const next: [string, string] = [...names];
            next[i] = e.target.value;
            setNames(next);
          }}
        />
        <SelectField
          label={s.deck}
          value={deckIds[i]}
          onChange={(e) => {
            const next: [string, string] = [...deckIds];
            next[i] = e.target.value;
            setDeckIds(next);
          }}
          options={decks.map((d) => ({
            value: d.id,
            label: fill(s.deckOption, { name: d.name, n: deckTotal(d) }),
          }))}
        />
        {hasRules && (
          <p className={failed ? styles.warn : styles.ok}>
            {failed ? <CircleAlert size={16} aria-hidden /> : <CircleCheck size={16} aria-hidden />}
            {failed ? fill(s.rulesBad, { n: failed }) : s.rulesOk}
          </p>
        )}
      </fieldset>
    );
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.seats}>
        {seat(1)}
        {seat(0)}
      </div>
      <div className={styles.options}>
        <SelectField
          label={s.profile}
          value={profileId}
          onChange={(e) => setProfileId(e.target.value)}
          options={profiles.map((p) => ({ value: p.id, label: p.name }))}
        />
        <SelectField
          label={s.first}
          value={first === null ? 'coin' : String(first)}
          onChange={(e) =>
            setFirst(e.target.value === 'coin' ? null : (Number(e.target.value) as Seat))
          }
          options={[
            { value: '0', label: names[0] || s.defaultNames[0] },
            { value: '1', label: names[1] || s.defaultNames[1] },
            { value: 'coin', label: s.firstCoin },
          ]}
        />
      </div>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" icon={<Play size={16} />}>
          {s.start}
        </Button>
      </div>
    </form>
  );
}
