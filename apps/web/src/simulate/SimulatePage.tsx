import {
  createSimulation,
  type SimTarget,
  type SimulationProblem,
  type TableProfile,
} from '@playmat/table-core';
import { Plus, RefreshCw, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import { TopBar } from '../app/TopBar';
import { useCollection } from '../collection/collection-context';
import type { DeckRecord } from '../collection/types';
import { deckTotal } from '../decks/deck-utils';
import { findProfile } from '../profiles/builtin';
import { setupSummary } from '../profiles/summary';
import { useProfiles } from '../profiles/useProfiles';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { NumberField } from '../ui/NumberField';
import { SelectField } from '../ui/TextField';
import {
  deckOptions,
  formatCount,
  formatPercent,
  results,
  simCards,
  type ConditionResult,
} from './deck-input';
import { createDefaultRunner, type SimulationRunner } from './runner';
import styles from './SimulatePage.module.css';
import { useSimulation, type Finished } from './useSimulation';

const s = zhTW.simulate;

const RUN_CHOICES = [1_000, 10_000, 100_000, 1_000_000] as const;
const DEFAULT_RUNS = 10_000;
const MAX_AT_LEAST = 99;
const STORAGE_KEY = 'playmat:simulate';

interface Condition extends SimTarget {
  /** 畫面上分辨每一列用，不存檔。 */
  id: number;
}

interface Saved {
  deckId: string;
  profileId: string;
  runs: number;
  conditions: SimTarget[];
}

function isTarget(v: unknown): v is SimTarget {
  if (typeof v !== 'object' || v === null) return false;
  const t = v as Record<string, unknown>;
  return (
    (t.kind === 'name' || t.kind === 'tag') &&
    typeof t.value === 'string' &&
    typeof t.atLeast === 'number' &&
    Number.isInteger(t.atLeast) &&
    t.atLeast >= 1 &&
    t.atLeast <= MAX_AT_LEAST
  );
}

/** 上次的模擬設定；格式不對就當作沒有。 */
function loadSaved(): Partial<Saved> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return {};
    const v = raw as Record<string, unknown>;
    return {
      deckId: typeof v.deckId === 'string' ? v.deckId : undefined,
      profileId: typeof v.profileId === 'string' ? v.profileId : undefined,
      runs: RUN_CHOICES.find((n) => n === v.runs),
      conditions: Array.isArray(v.conditions) ? v.conditions.filter(isTarget) : undefined,
    };
  } catch {
    return {};
  }
}

function problemText(problem: SimulationProblem, deck: DeckRecord): string {
  switch (problem.code) {
    case 'empty-deck':
      return fill(s.emptyDeck, { name: deck.name });
    case 'not-enough-cards':
      return fill(s.notEnough, {
        name: deck.name,
        deck: problem.deckSize,
        step: problem.step,
        needed: problem.needed,
      });
    case 'invalid-profile':
      return s.invalidProfile;
  }
}

export interface SimulatePageProps {
  /** 從牌組編輯頁過來時先選好的牌組。 */
  deckId?: string;
  /** 測試換成在主執行緒跑、固定亂數種子的版本。 */
  createRunner?: () => SimulationRunner;
}

export function SimulatePage({ deckId, createRunner = createDefaultRunner }: SimulatePageProps) {
  const { status, decks } = useCollection();
  return (
    <>
      <TopBar current="simulate" />
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>{s.title}</h1>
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
        {status === 'ready' &&
          (decks.length === 0 ? (
            <section className={styles.emptyPage}>
              <p>{s.noDecks}</p>
              <a className={styles.link} href="#/decks">
                {s.goDecks}
              </a>
            </section>
          ) : (
            <Simulator initialDeckId={deckId} createRunner={createRunner} />
          ))}
      </main>
    </>
  );
}

function Simulator({
  initialDeckId,
  createRunner,
}: {
  initialDeckId: string | undefined;
  createRunner: () => SimulationRunner;
}) {
  const { decks, cards } = useCollection();
  const profiles = useProfiles();
  const [runner] = useState(createRunner);
  useEffect(() => () => runner.dispose(), [runner]);

  const [saved] = useState(loadSaved);
  const pickDeck = (id: string | undefined) => decks.find((d) => d.id === id);
  const [deckId, setDeckId] = useState(
    () => (pickDeck(initialDeckId) ?? pickDeck(saved.deckId) ?? decks[0]!).id,
  );
  const deck = pickDeck(deckId) ?? decks[0]!;
  const [profileId, setProfileId] = useState(() =>
    deck.id === saved.deckId && saved.profileId ? saved.profileId : deck.profileId,
  );
  const profile = findProfile(profileId, profiles);
  const [runs, setRuns] = useState<number>(saved.runs ?? DEFAULT_RUNS);
  const [conditions, setConditions] = useState<Condition[]>(() =>
    (saved.conditions ?? []).map((c, i) => ({ ...c, id: i + 1 })),
  );
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const value: Saved = {
      deckId,
      profileId,
      runs,
      conditions: conditions.map(({ kind, value: v, atLeast }) => ({ kind, value: v, atLeast })),
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
      // 記不住就算了，下次打開改回預設的設定
    }
  }, [deckId, profileId, runs, conditions]);

  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const deckCards = useMemo(() => simCards(deck, cardsById), [deck, cardsById]);
  const options = useMemo(() => deckOptions(deckCards), [deckCards]);
  const targets = useMemo(
    () => conditions.map(({ kind, value, atLeast }): SimTarget => ({ kind, value, atLeast })),
    [conditions],
  );
  const prepared = useMemo(
    () => createSimulation(profile, deckCards, targets),
    [profile, deckCards, targets],
  );
  const request = useMemo(
    () => (prepared.ok ? { profile, cards: deckCards, targets, runs } : null),
    [prepared, profile, deckCards, targets, runs],
  );
  const view = useSimulation(runner, request, nonce);
  const shown = view.current ?? view.last;
  const stale = !view.current;
  // 條件增減後，上一次的結果跟這一列對不上，就不顯示
  const sameShape = shown?.counts.hits.length === conditions.length;
  const outcome = shown && sameShape ? results(shown.counts) : null;

  function changeDeck(id: string) {
    setDeckId(id);
    const next = pickDeck(id);
    if (next) setProfileId(next.profileId);
  }

  function addCondition() {
    const used = new Set(conditions.filter((c) => c.kind === 'name').map((c) => c.value));
    const value = options.names.find((n) => !used.has(n)) ?? options.names[0];
    if (value === undefined) return;
    const id = Math.max(0, ...conditions.map((c) => c.id)) + 1;
    setConditions([...conditions, { id, kind: 'name', value, atLeast: 1 }]);
  }

  const update = (id: number, patch: Partial<SimTarget>) =>
    setConditions((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-label={s.settings}>
        <div className={styles.settings}>
          <SelectField
            label={s.deck}
            value={deck.id}
            onChange={(e) => changeDeck(e.target.value)}
            options={decks.map((d) => ({
              value: d.id,
              label: fill(s.deckOption, { name: d.name, n: deckTotal(d) }),
            }))}
          />
          <SelectField
            label={s.profile}
            value={profile.id}
            onChange={(e) => setProfileId(e.target.value)}
            options={profiles.map((p: TableProfile) => ({ value: p.id, label: p.name }))}
          />
          <SelectField
            label={s.runs}
            value={String(runs)}
            onChange={(e) => setRuns(Number(e.target.value))}
            options={RUN_CHOICES.map((n) => ({
              value: String(n),
              label: s.runsOptions[String(n) as keyof typeof s.runsOptions],
            }))}
          />
        </div>
        <p className={styles.summary}>
          <span>{setupSummary(profile)}</span>
          {prepared.ok && (
            <span>
              {fill(s.sizes, {
                deck: prepared.simulation.deckSize,
                hand: prepared.simulation.handSize,
              })}
            </span>
          )}
        </p>
        {!prepared.ok && (
          <p className={styles.problem} role="alert">
            {problemText(prepared.problem, deck)}
            {prepared.problem.code === 'invalid-profile' && (
              <>
                {' '}
                <a className={styles.link} href={`#/profiles/${profile.id}`}>
                  {s.fixProfile}
                </a>
              </>
            )}
          </p>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="simulate-conditions">
        <div className={styles.sectionHead}>
          <div className={styles.sectionTitle}>
            <h2 id="simulate-conditions" className={styles.h2}>
              {s.conditions}
            </h2>
            <p className={styles.hint}>{s.conditionsHint}</p>
          </div>
          <Button icon={<Plus />} onClick={addCondition} disabled={options.names.length === 0}>
            {s.addCondition}
          </Button>
        </div>

        {conditions.length === 0 ? (
          <p className={styles.empty}>{s.noConditions}</p>
        ) : (
          <ol className={styles.conditions}>
            {conditions.map((c, i) => (
              <ConditionRow
                key={c.id}
                n={i + 1}
                condition={c}
                names={options.names}
                tags={options.tags}
                result={outcome?.each[i] ?? null}
                stale={stale}
                onChange={(patch) => update(c.id, patch)}
                onRemove={() => setConditions((list) => list.filter((x) => x.id !== c.id))}
              />
            ))}
          </ol>
        )}

        {conditions.length >= 2 && (
          <div className={styles.allRow}>
            <span className={styles.allLabel}>{s.allTogether}</span>
            <Result label={s.allLabel} result={outcome?.all ?? null} stale={stale} />
          </div>
        )}

        {prepared.ok && (
          <div className={styles.footer}>
            <RunStatus
              running={view.running}
              done={view.done}
              total={runs}
              finished={view.current}
              failed={view.failed}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={<RefreshCw />}
              onClick={() => setNonce((n) => n + 1)}
              disabled={view.running}
            >
              {s.again}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function ConditionRow({
  n,
  condition,
  names,
  tags,
  result,
  stale,
  onChange,
  onRemove,
}: {
  n: number;
  condition: Condition;
  names: string[];
  tags: string[];
  result: ConditionResult | null;
  stale: boolean;
  onChange: (patch: Partial<SimTarget>) => void;
  onRemove: () => void;
}) {
  const pool = condition.kind === 'name' ? names : tags;
  const values = pool.includes(condition.value) ? pool : [condition.value, ...pool];
  return (
    <li className={styles.condition}>
      <div className={styles.fields}>
        <SelectField
          label={fill(s.kindLabel, { n })}
          hideLabel
          className={styles.kind}
          value={condition.kind}
          onChange={(e) => {
            const kind = e.target.value as SimTarget['kind'];
            const first = (kind === 'name' ? names : tags)[0];
            if (first !== undefined) onChange({ kind, value: first });
          }}
          options={[
            { value: 'name', label: s.kind.name },
            { value: 'tag', label: s.kind.tag, disabled: tags.length === 0 },
          ]}
        />
        <SelectField
          label={fill(s.valueLabel, { n, kind: s.kind[condition.kind] })}
          hideLabel
          className={styles.value}
          value={condition.value}
          onChange={(e) => onChange({ value: e.target.value })}
          options={values.map((v) => ({
            value: v,
            label: pool.includes(v) ? v : fill(s.notInDeck, { value: v }),
          }))}
        />
        <span className={styles.atLeast}>
          <span aria-hidden>{s.atLeast}</span>
          <NumberField
            label={fill(s.atLeastLabel, { n })}
            hideLabel
            className={styles.count}
            value={condition.atLeast}
            min={1}
            max={MAX_AT_LEAST}
            onCommit={(v) => {
              if (v !== undefined) onChange({ atLeast: v });
            }}
          />
          <span aria-hidden>{s.copies}</span>
        </span>
      </div>
      <Result label={fill(s.resultLabel, { n })} result={result} stale={stale} />
      <button
        type="button"
        className={styles.iconButton}
        onClick={onRemove}
        aria-label={fill(s.removeCondition, { n })}
      >
        <X size={16} aria-hidden />
      </button>
    </li>
  );
}

/** 一個機率：大字的百分比、比例條、平均張數和誤差。 */
function Result({
  label,
  result,
  stale,
}: {
  label: string;
  result: ConditionResult | null;
  stale: boolean;
}) {
  const meta = result
    ? [
        result.average && fill(s.average, { n: result.average }),
        result.margin && fill(s.margin, { n: result.margin }),
      ]
        .filter(Boolean)
        .join('，')
    : '';
  return (
    <div
      className={styles.result}
      role="group"
      aria-label={label}
      aria-busy={stale || undefined}
      data-stale={stale || undefined}
    >
      <span className={styles.percent}>{result ? formatPercent(result.probability) : '…'}</span>
      <span
        className={styles.bar}
        style={{ '--p': result ? result.probability : 0 } as CSSProperties}
        aria-hidden
      />
      {meta && <span className={styles.meta}>{meta}</span>}
    </div>
  );
}

function RunStatus({
  running,
  done,
  total,
  finished,
  failed,
}: {
  running: boolean;
  done: number;
  total: number;
  finished: Finished | null;
  failed: boolean;
}) {
  const progressId = useId();
  let text = '';
  if (failed) text = s.failed;
  else if (finished) {
    text = fill(s.finished, {
      runs: formatCount(finished.counts.runs),
      seconds: finished.seconds.toFixed(2),
    });
  } else if (running) {
    text = done > 0 ? fill(s.running, { percent: formatPercent(done / total) }) : s.waiting;
  }
  return (
    <div className={styles.runStatus}>
      <p id={progressId} className={failed ? styles.failed : styles.statusText} role="status">
        {text}
      </p>
      {running && done > 0 && (
        <progress
          className={styles.progress}
          value={done}
          max={total}
          aria-labelledby={progressId}
        />
      )}
    </div>
  );
}
