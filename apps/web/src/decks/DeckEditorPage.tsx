import type { TableProfile } from '@playmat/table-core';
import {
  ArrowLeft,
  ChartColumn,
  Check,
  Download,
  ImageUp,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { TopBar } from '../app/TopBar';
import { CardDialog } from '../collection/CardDialog';
import { CardImage } from '../collection/CardImage';
import { useCollection } from '../collection/collection-context';
import { collectTags, filterCards } from '../collection/filter';
import type { CardRecord, DeckRecord } from '../collection/types';
import { findProfile } from '../profiles/builtin';
import { useProfiles } from '../profiles/useProfiles';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button, ButtonLink } from '../ui/Button';
import { SelectField, TextInput } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { CardBack } from './CardBack';
import { checkDeckRecord, failedRules, withCount } from './deck-utils';
import { DeckRulesStatus } from './DeckRulesStatus';
import styles from './DeckEditorPage.module.css';

const s = zhTW.decks;

export interface DeckEditorPageProps {
  deckId: string;
  profiles?: readonly TableProfile[];
}

export function DeckEditorPage({ deckId, profiles: given }: DeckEditorPageProps) {
  const all = useProfiles();
  const profiles = given ?? all;
  const { status, decks } = useCollection();
  const deck = decks.find((d) => d.id === deckId);
  return (
    <>
      <TopBar current="decks" />
      {!deck && (
        // 讀取中、讀不到、找不到時也放在 main 裡，換頁時焦點才有地方去
        <main>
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
          {status === 'ready' && !deck && (
            <div className={styles.status}>
              <p>{s.notFound}</p>
              <a className={styles.backLink} href="#/decks">
                <ArrowLeft size={16} aria-hidden />
                {s.allDecks}
              </a>
            </div>
          )}
        </main>
      )}
      {deck && <DeckEditor key={deck.id} deck={deck} profiles={profiles} />}
    </>
  );
}

function DeckEditor({ deck, profiles }: { deck: DeckRecord; profiles: readonly TableProfile[] }) {
  const { cards, saveDeck, exportDeck, backupBusy } = useCollection();
  const [query, setQuery] = useState('');
  const [pickedTags, setPickedTags] = useState<string[]>([]);
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [pane, setPane] = useState<'cards' | 'deck'>('cards');
  // 加減卡片後朗讀新的張數；卡片上的數字徽章是給眼睛看的
  const [announce, setAnnounce] = useState('');
  const deferredQuery = useDeferredValue(query);

  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const counts = useMemo(() => new Map(deck.cards.map((c) => [c.cardId, c.count])), [deck.cards]);
  const profile = findProfile(deck.profileId, profiles);
  const check = checkDeckRecord(deck, cardsById, profile.deckRules);
  const failed = failedRules(check);
  const hasRules = check.size !== null || check.copies !== null;

  const tags = useMemo(() => collectTags(cards), [cards]);
  const activeTags = pickedTags.filter((t) => tags.some((x) => x.tag === t));
  const filtered = useMemo(
    () => filterCards(cards, { query: deferredQuery, tags: activeTags }),
    // activeTags 是每次重新算的陣列，用內容當依賴
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, deferredQuery, activeTags.join('\n')],
  );

  // 用 ref 拿最新的牌組，連續點擊時不會用到舊的張數
  const deckRef = useRef(deck);
  deckRef.current = deck;
  const adjust = useCallback(
    (cardId: string, delta: number) => {
      const current = deckRef.current;
      const now = current.cards.find((c) => c.cardId === cardId)?.count ?? 0;
      const next = { ...current, cards: withCount(current.cards, cardId, now + delta) };
      deckRef.current = next;
      void saveDeck(next);
      const name = cardsById.get(cardId)?.name;
      if (name) setAnnounce(fill(s.cardCount, { name, n: Math.max(0, now + delta) }));
    },
    [saveDeck, cardsById],
  );
  const add = useCallback((cardId: string) => adjust(cardId, 1), [adjust]);
  const remove = useCallback((cardId: string) => adjust(cardId, -1), [adjust]);

  return (
    <main className={styles.page}>
      <p className="visually-hidden" role="status">
        {announce}
      </p>
      <header className={styles.header}>
        <a className={styles.backLink} href="#/decks">
          <ArrowLeft size={16} aria-hidden />
          {s.allDecks}
        </a>
        <div className={styles.heading}>
          <h1 className={styles.title}>{deck.name}</h1>
          <span className={styles.total}>{fill(s.cards, { n: check.total })}</span>
          {hasRules && (
            <span className={failed > 0 ? styles.bad : styles.ok}>
              {failed > 0 ? fill(s.rulesBad, { n: failed }) : s.rulesOk}
            </span>
          )}
        </div>
        <div className={styles.headerActions}>
          <ButtonLink size="sm" icon={<ChartColumn />} href={`#/simulate/${deck.id}`}>
            {s.simulate}
          </ButtonLink>
          <Button
            size="sm"
            icon={<Download />}
            onClick={() => void exportDeck(deck.id)}
            loading={backupBusy === 'export'}
            disabled={backupBusy !== null}
          >
            {zhTW.backup.exportDeck}
          </Button>
        </div>
        <div className={styles.paneSwitch} role="group" aria-label={s.viewLabel}>
          <button
            type="button"
            aria-pressed={pane === 'cards'}
            className={styles.paneButton}
            onClick={() => setPane('cards')}
          >
            {s.viewCards}
          </button>
          <button
            type="button"
            aria-pressed={pane === 'deck'}
            className={styles.paneButton}
            onClick={() => setPane('deck')}
          >
            {s.viewDeck}
            <span className={styles.paneCount}>{check.total}</span>
          </button>
        </div>
      </header>

      <div className={styles.layout} data-pane={pane}>
        <section className={styles.browser} aria-label={s.viewCards}>
          {cards.length === 0 ? (
            <div className={styles.emptyBrowser}>
              <p>{zhTW.decks.collectionEmpty}</p>
              <a className={styles.accentLink} href="#/collection">
                {s.goCollection}
              </a>
            </div>
          ) : (
            <>
              <div className={styles.filters}>
                <TextInput
                  type="search"
                  label={zhTW.collection.searchLabel}
                  hideLabel
                  placeholder={zhTW.collection.search}
                  icon={<Search />}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={styles.search}
                />
                {tags.length > 0 && (
                  <div className={styles.tags} role="group" aria-label={zhTW.collection.tagsLabel}>
                    {tags.map(({ tag, count }) => (
                      <button
                        key={tag}
                        type="button"
                        className={styles.tagFilter}
                        aria-pressed={activeTags.includes(tag)}
                        onClick={() =>
                          setPickedTags((list) =>
                            list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag],
                          )
                        }
                      >
                        {activeTags.includes(tag) && <Check size={14} aria-hidden />}
                        {tag}
                        <span className={styles.tagCount}>{count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {filtered.length === 0 ? (
                <p className={styles.noResults}>{zhTW.collection.noResults}</p>
              ) : (
                <ul className={styles.grid}>
                  {filtered.map((card) => (
                    <PickTile
                      key={card.id}
                      card={card}
                      count={counts.get(card.id) ?? 0}
                      onAdd={add}
                      onRemove={remove}
                      onZoom={setZoomId}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        <DeckPanel
          deck={deck}
          profiles={profiles}
          cardsById={cardsById}
          check={<DeckRulesStatus check={check} />}
          hasRules={hasRules}
          onAdd={add}
          onRemove={remove}
        />
      </div>

      <CardDialog
        cards={filtered}
        cardId={zoomId}
        onNavigate={setZoomId}
        onClose={() => setZoomId(null)}
        allTags={tags.map((t) => t.tag)}
      />
    </main>
  );
}

const PickTile = memo(function PickTile({
  card,
  count,
  onAdd,
  onRemove,
  onZoom,
}: {
  card: CardRecord;
  count: number;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  onZoom: (id: string) => void;
}) {
  return (
    <li className={styles.tile}>
      <button
        type="button"
        className={styles.tileAdd}
        onClick={() => onAdd(card.id)}
        aria-label={fill(s.add, { name: card.name })}
      >
        <CardImage imageId={card.imageId} alt="" lazy className={styles.tileImage} />
        {count > 0 && (
          <span className={styles.countBadge} aria-hidden>
            {count}
          </span>
        )}
      </button>
      <div className={styles.tileMeta}>
        <span className={styles.tileName}>{card.name}</span>
        <span className="visually-hidden">{count > 0 && fill(s.countInDeck, { n: count })}</span>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => onZoom(card.id)}
          aria-label={fill(s.zoom, { name: card.name })}
        >
          <Maximize2 size={14} aria-hidden />
        </button>
        {count > 0 && (
          <button
            type="button"
            className={styles.iconButton}
            onClick={(e) => {
              // 減到 0 張時這顆按鈕會消失，焦點先移到同一張卡的加入按鈕
              if (count === 1) e.currentTarget.closest('li')?.querySelector('button')?.focus();
              onRemove(card.id);
            }}
            aria-label={fill(s.remove, { name: card.name })}
          >
            <Minus size={14} aria-hidden />
          </button>
        )}
      </div>
    </li>
  );
});

function DeckPanel({
  deck,
  profiles,
  cardsById,
  check,
  hasRules,
  onAdd,
  onRemove,
}: {
  deck: DeckRecord;
  profiles: readonly TableProfile[];
  cardsById: ReadonlyMap<string, CardRecord>;
  check: ReactNode;
  hasRules: boolean;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const { saveDeck, deleteDeck, setDeckBack } = useCollection();
  const toast = useToast();
  const [name, setName] = useState(deck.name);
  const [confirming, setConfirming] = useState(false);
  const [backBusy, setBackBusy] = useState(false);
  const backInput = useRef<HTMLInputElement>(null);

  function saveName() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(deck.name);
      return;
    }
    if (trimmed !== deck.name) void saveDeck({ ...deck, name: trimmed });
  }

  async function changeBack(file: File | null) {
    setBackBusy(true);
    try {
      await setDeckBack(deck.id, file);
    } catch {
      toast({
        message: fill(zhTW.collection.importFailed, { n: 1, names: file?.name ?? '' }),
        tone: 'error',
      });
    } finally {
      setBackBusy(false);
    }
  }

  function onPickBack(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (file) void changeBack(file);
  }

  async function remove() {
    await deleteDeck(deck.id);
    toast({ message: fill(s.deleted, { name: deck.name }) });
    window.location.hash = '#/decks';
  }

  const rows = deck.cards.flatMap((c) => {
    const card = cardsById.get(c.cardId);
    return card ? [{ card, count: c.count }] : [];
  });

  return (
    <aside className={styles.panel} aria-label={s.viewDeck}>
      <section className={styles.panelSection}>
        <h2 className={styles.panelTitle}>{s.settings}</h2>
        <TextInput
          label={s.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
          }}
          autoComplete="off"
        />
        <SelectField
          label={s.profile}
          value={profiles.some((p) => p.id === deck.profileId) ? deck.profileId : profiles[0]!.id}
          onChange={(e) => void saveDeck({ ...deck, profileId: e.target.value })}
          options={profiles.map((p) => ({ value: p.id, label: p.name }))}
        />
        <div className={styles.backField}>
          <span className={styles.fieldLabel}>{s.cardBack}</span>
          <div className={styles.backRow}>
            <CardBack
              back={deck.back}
              alt={deck.back ? fill(s.backAlt, { name: deck.name }) : s.defaultBackAlt}
              className={styles.backThumb}
            />
            <div className={styles.backActions}>
              <Button
                size="sm"
                icon={<ImageUp />}
                onClick={() => backInput.current?.click()}
                loading={backBusy}
              >
                {s.changeBack}
              </Button>
              {deck.back && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RotateCcw />}
                  onClick={() => void changeBack(null)}
                  disabled={backBusy}
                >
                  {s.useDefaultBack}
                </Button>
              )}
            </div>
          </div>
          <input
            ref={backInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={onPickBack}
            data-testid="deck-back"
          />
        </div>
      </section>

      <section className={styles.panelSection}>
        <h2 className={styles.panelTitle}>{s.rules}</h2>
        {check}
        {hasRules && <p className={styles.hint}>{s.rulesHint}</p>}
      </section>

      <section className={[styles.panelSection, styles.contents].join(' ')}>
        <h2 className={styles.panelTitle}>
          {s.contents}
          <span className={styles.panelCount}>
            {fill(s.cards, { n: rows.reduce((a, r) => a + r.count, 0) })}
          </span>
        </h2>
        {rows.length === 0 ? (
          <p className={styles.hint}>{s.contentsEmpty}</p>
        ) : (
          <ul className={styles.rows}>
            {rows.map(({ card, count }) => (
              <li key={card.id} className={styles.row}>
                <CardImage imageId={card.imageId} alt="" className={styles.rowThumb} />
                <span className={styles.rowName}>{card.name}</span>
                <div className={styles.stepper}>
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={(e) => {
                      // 減到 0 張時整列會消失，焦點移到下一列（沒有就上一列）的減號
                      if (count === 1) {
                        const row = e.currentTarget.closest('li');
                        const next = row?.nextElementSibling ?? row?.previousElementSibling;
                        next?.querySelector<HTMLElement>('button')?.focus();
                      }
                      onRemove(card.id);
                    }}
                    aria-label={fill(s.remove, { name: card.name })}
                  >
                    <Minus size={14} aria-hidden />
                  </button>
                  <span
                    className={styles.rowCount}
                    aria-label={fill(s.cardCount, { name: card.name, n: count })}
                  >
                    {count}
                  </span>
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => onAdd(card.id)}
                    aria-label={fill(s.add, { name: card.name })}
                  >
                    <Plus size={14} aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className={styles.panelFooter}>
        {confirming ? (
          <div className={styles.confirm} role="group" aria-label={s.deleteDeck}>
            <p>{fill(s.deleteConfirm, { name: deck.name })}</p>
            <div className={styles.confirmActions}>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                {s.deleteCancel}
              </Button>
              <Button size="sm" variant="danger" onClick={() => void remove()}>
                {s.deleteYes}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 />}
            className={styles.deleteButton}
            onClick={() => setConfirming(true)}
          >
            {s.deleteDeck}
          </Button>
        )}
      </footer>
    </aside>
  );
}
