import type { OpErrorCode, Operation, Seat, TableState, ZoneDef } from '@playmat/table-core';
import {
  Coins,
  Dices,
  EllipsisVertical,
  Flag,
  Keyboard,
  Layers,
  Lightbulb,
  LightbulbOff,
  LogOut,
  RefreshCw,
  ScrollText,
  Undo2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useCollection } from '../collection/collection-context';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Menu, type MenuEntry } from '../ui/Menu';
import { useToast } from '../ui/toast-context';
import {
  cardMenu,
  deckZone,
  discardZone,
  handZone,
  performCardAction,
  zoneMenu,
  type ActionDeps,
  type NumberRequest,
} from './card-actions';
import {
  CARD_RATIO,
  cardSizes,
  textWidth,
  dropPoint,
  insertIndex,
  matLayout,
  type CardSizes,
} from './geometry';
import { LogPanel } from './LogPanel';
import { HandDock, Nameplate, PlayerMat } from './Mat';
import { captureCards, playCardMoves, shake, type CardSnapshot } from './motion';
import { CardPreview, DragGhost, LookPanel, RollBadge, type RollView } from './Overlays';
import { isTyping, shortcutFor, type TableAction } from './shortcuts';
import { other, soloLog, soloSides, undoSeat } from './solo';
import styles from './Table.module.css';
import {
  ConfirmDialog,
  MarkerDialog,
  NumberDialog,
  ShortcutsDialog,
  ZoomDialog,
} from './TableDialogs';
import { parseDropKey, TableContext, type CardTarget, type TableValue } from './table-context';
import { collectTargets, visibilityNote } from './targets';

const s = zhTW.table;
const HINTS_KEY = 'playmat:hints';
const LONG_PRESS = 500;
const DRAG_START = 5;

function loadHints(): boolean {
  try {
    return window.localStorage.getItem(HINTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

interface PointerSession {
  target: CardTarget;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  layoutWidth: number;
  dragging: boolean;
  timer: number | undefined;
}

export interface TableScreenProps {
  state: TableState;
  act: (actor: Seat, op: Operation) => OpErrorCode | null;
  onRestart: () => void;
  onChangeDecks: () => void;
}

/** 單人牌桌的畫面：上方工具列，中間牌墊與雙方手牌，右側對戰紀錄。 */
export function TableScreen({ state, act, onRestart, onChangeDecks }: TableScreenProps) {
  const toast = useToast();
  const { cards } = useCollection();
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const profile = state.profile;
  const sides = useMemo(() => soloSides(state), [state]);
  const log = useMemo(() => soloLog(state), [state]);
  const mat = useMemo(() => matLayout(profile.layout), [profile]);
  const targets = useMemo(() => collectTargets(sides, profile), [sides, profile]);
  const names = useMemo(
    () => [state.players[0].name, state.players[1].name] as const,
    [state.players],
  );
  const active = state.turn.active;
  const gameOver = state.result !== null;
  const undoBy = undoSeat(state);

  const [selected, setSelected] = useState<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [hoverRect, setHoverRect] = useState<DOMRect | null>(null);
  const [menu, setMenu] = useState<{
    label: string;
    at: { x: number; y: number };
    items: MenuEntry[];
  } | null>(null);
  const [drag, setDrag] = useState<{ target: CardTarget; width: number } | null>(null);
  const [dropOver, setDropOver] = useState<string | null>(null);
  const [attaching, setAttaching] = useState<CardTarget | null>(null);
  const [numberRequest, setNumberRequest] = useState<NumberRequest | null>(null);
  const [markerFor, setMarkerFor] = useState<CardTarget | null>(null);
  const [zoomCard, setZoomCard] = useState<{ cardId: string; name: string } | null>(null);
  const [concedeSeat, setConcedeSeat] = useState<Seat | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hints, setHints] = useState(loadHints);
  const [logOpen, setLogOpen] = useState(false);
  const [resultSeen, setResultSeen] = useState(false);
  const [rollDismissed, setRollDismissed] = useState(() => state.log.length);
  const [sizes, setSizes] = useState<CardSizes>({
    pile: 72,
    field: 96,
    hand: 100,
    handPeek: 84,
    handSmall: 60,
    minMat: null,
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const snapshot = useRef<Map<string, CardSnapshot> | null>(null);
  const pointer = useRef<PointerSession | null>(null);

  const dialogOpen =
    numberRequest !== null ||
    markerFor !== null ||
    zoomCard !== null ||
    concedeSeat !== null ||
    showShortcuts ||
    (gameOver && !resultSeen);

  // 牌的大小跟著牌墊縮放
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const update = () =>
      setSizes(
        cardSizes(mat, el.clientWidth, el.clientHeight, (def) =>
          Math.max(...names.map((name) => textWidth(visibilityNote(def, name)))),
        ),
      );
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mat, names]);

  const run = useCallback(
    (actor: Seat, op: Operation): boolean => {
      if (rootRef.current) snapshot.current = captureCards(rootRef.current);
      const error = act(actor, op);
      if (error) {
        snapshot.current = null;
        toast({ message: s.errors[error], tone: 'error', duration: 4000 });
        return false;
      }
      return true;
    },
    [act, toast],
  );

  // 操作之後：牌從原本的位置滑過去，剛抽到的牌從牌庫滑出來，洗牌時牌堆晃一下
  useLayoutEffect(() => {
    const root = rootRef.current;
    const before = snapshot.current;
    snapshot.current = null;
    if (!root || !before) return;
    const last = state.log.at(-1);
    const pileRect = (seat: Seat, zone: string) =>
      root.querySelector(`[data-pile="${seat}:${zone}"]`)?.getBoundingClientRect() ?? null;
    const deckId = state.profile.layout.deckZoneId;
    playCardMoves(root, before, () => {
      if (!last) return null;
      const e = last.event;
      if (e.type === 'draw' || e.type === 'deal' || e.type === 'mulligan') {
        return pileRect(last.actor, deckId);
      }
      if (e.type === 'move') return pileRect(last.actor, e.from.zone);
      return null;
    });
    if (last?.event.type === 'shuffle' || last?.event.type === 'mulligan') {
      const zone = last.event.type === 'shuffle' ? last.event.zone : deckId;
      const el = root.querySelector<HTMLElement>(`[data-pile="${last.actor}:${zone}"]`);
      if (el) shake(el);
    }
  }, [state]);

  // 擲硬幣、擲骰子的結果顯示幾秒
  const lastEntry = state.log.at(-1);
  const roll: RollView | null =
    lastEntry && lastEntry.seq > rollDismissed
      ? lastEntry.event.type === 'coin'
        ? {
            seq: lastEntry.seq,
            actor: lastEntry.actor,
            kind: 'coin',
            result: lastEntry.event.result === 'heads' ? zhTW.log.coinHeads : zhTW.log.coinTails,
          }
        : lastEntry.event.type === 'die'
          ? {
              seq: lastEntry.seq,
              actor: lastEntry.actor,
              kind: 'die',
              sides: lastEntry.event.sides,
              result: String(lastEntry.event.result),
            }
          : null
      : null;
  const rollSeq = roll?.seq ?? null;
  useEffect(() => {
    if (rollSeq === null) return;
    const timer = window.setTimeout(() => setRollDismissed(rollSeq), 4000);
    return () => window.clearTimeout(timer);
  }, [rollSeq]);

  const askNumber = useCallback((request: NumberRequest) => setNumberRequest(request), []);
  const deps: ActionDeps = useMemo(
    () => ({
      profile,
      sides,
      active,
      run,
      askNumber,
      askMarker: setMarkerFor,
      startAttach: (t) => {
        setAttaching(t);
        setSelected(null);
      },
      zoom: setZoomCard,
    }),
    [profile, sides, active, run, askNumber],
  );

  function tableAction(action: TableAction) {
    const deck = deckZone(profile);
    switch (action) {
      case 'draw':
        return run(active, { type: 'draw', count: 1 });
      case 'shuffle':
        return run(active, { type: 'shuffle', zone: deck.id });
      case 'endTurn':
        return run(active, { type: 'endTurn' });
      case 'undo':
        return undoBy !== null ? run(undoBy, { type: 'undo' }) : false;
      case 'coin':
        return run(active, { type: 'coin' });
      case 'shortcuts':
        setShowShortcuts(true);
        return true;
    }
  }

  // 鍵盤快捷鍵：選取的牌優先，沒有選取就作用在滑過或聚焦的牌
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    keyHandler.current = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target) || menu || dialogOpen) return;
      if ((e.target as HTMLElement | null)?.closest?.('dialog')) return;
      if (e.key === 'Escape') {
        // 拖曳中按 Esc：放棄這次拖曳，牌留在原處
        if (pointer.current?.dragging) {
          pointer.current = null;
          setDrag(null);
          setDropOver(null);
          return;
        }
        if (attaching) setAttaching(null);
        else if (logOpen) setLogOpen(false);
        else setSelected(null);
        return;
      }
      const shortcut = shortcutFor(e);
      if (!shortcut || gameOver) return;
      if (shortcut.kind === 'table') {
        e.preventDefault();
        tableAction(shortcut.action);
        return;
      }
      const target = (selected && targets.get(selected)) || (hoverKey && targets.get(hoverKey));
      if (!target) return;
      e.preventDefault();
      performCardAction(target, shortcut.action, deps);
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 拖曳：按下後移動超過幾個像素才算拖曳；觸控長按開選單
  const dropFor = useCallback(
    (p: PointerSession, x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
      const key = el?.dataset.drop ? parseDropKey(el.dataset.drop) : null;
      if (!el || !key || key.seat !== p.target.owner) return null;
      const zone = profile.layout.zones.find((z) => z.id === key.zone);
      if (!zone) return null;
      const from = p.target;
      switch (zone.kind) {
        case 'pile':
          if (from.zone.id === zone.id && from.host === null) return null;
          return { key: el.dataset.drop!, to: { zone: zone.id, index: 0 } };
        case 'hand': {
          const draggedId = 'id' in from.ref ? from.ref.id : null;
          const centers = [...el.querySelectorAll<HTMLElement>('[data-hand-slot]')]
            .filter(
              (slot) =>
                slot.querySelector('[data-card-id]')?.getAttribute('data-card-id') !== draggedId,
            )
            .map((slot) => {
              const r = slot.getBoundingClientRect();
              const card = slot.firstElementChild?.getBoundingClientRect();
              return r.left + Math.min(r.width, card?.width ?? r.width) / 2;
            });
          return { key: el.dataset.drop!, to: { zone: zone.id, index: insertIndex(x, centers) } };
        }
        case 'free': {
          const area = el.querySelector<HTMLElement>('[data-free]') ?? el;
          const r = area.getBoundingClientRect();
          const center = { x: x - p.offsetX + p.width / 2, y: y - p.offsetY + p.height / 2 };
          const card = { width: sizes.field, height: sizes.field * CARD_RATIO };
          const point = dropPoint(center, r, card, key.seat === 1);
          return { key: el.dataset.drop!, to: { zone: zone.id, x: point.x, y: point.y } };
        }
        case 'slots':
          return key.slot === undefined
            ? null
            : { key: el.dataset.drop!, to: { zone: zone.id, slot: key.slot } };
      }
    },
    [profile, sizes.field],
  );

  const pointerHandlers = useRef({
    move: (e: PointerEvent) => void e,
    up: (e: PointerEvent) => void e,
  });
  useLayoutEffect(() => {
    pointerHandlers.current = {
      move(e) {
        const p = pointer.current;
        if (!p) return;
        if (!p.dragging) {
          if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_START) return;
          p.dragging = true;
          window.clearTimeout(p.timer);
          setHoverKey(null);
          setDrag({ target: p.target, width: p.layoutWidth });
        }
        const ghost = ghostRef.current;
        if (ghost) {
          ghost.style.left = `${e.clientX - p.offsetX + p.width / 2}px`;
          ghost.style.top = `${e.clientY - p.offsetY + p.height / 2}px`;
        }
        const drop = dropFor(p, e.clientX, e.clientY);
        setDropOver((prev) => (prev === (drop?.key ?? null) ? prev : (drop?.key ?? null)));
      },
      up(e) {
        const p = pointer.current;
        pointer.current = null;
        if (!p) return;
        window.clearTimeout(p.timer);
        if (p.dragging) {
          const drop = e.type === 'pointerup' ? dropFor(p, e.clientX, e.clientY) : null;
          setDrag(null);
          setDropOver(null);
          if (drop) run(p.target.owner, { type: 'move', card: p.target.ref, to: drop.to });
          return;
        }
        if (e.type === 'pointerup') {
          setSelected((cur) => (cur === p.target.key ? null : p.target.key));
        }
      },
    };
  });
  useEffect(() => {
    const move = (e: PointerEvent) => pointerHandlers.current.move(e);
    const up = (e: PointerEvent) => pointerHandlers.current.up(e);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  // 拖曳的牌一出現就放到指標的位置
  useLayoutEffect(() => {
    const p = pointer.current;
    const ghost = ghostRef.current;
    if (!drag || !p || !ghost) return;
    ghost.style.left = `${p.startX - p.offsetX + p.width / 2}px`;
    ghost.style.top = `${p.startY - p.offsetY + p.height / 2}px`;
  }, [drag]);

  const openCardMenu = useCallback(
    (target: CardTarget, at: { x: number; y: number }) => {
      if (gameOver) return;
      setSelected(target.key);
      let items = cardMenu(target, deps);
      // 牌堆最上面那張也帶整疊的操作；牌庫最常用的是抽牌，排在前面
      if (target.zone.kind === 'pile' && target.host === null) {
        const pile = zoneMenu(target.owner, target.zone, deps);
        items =
          target.zone.id === profile.layout.deckZoneId
            ? [...pile, 'separator', ...items]
            : [...items, 'separator', ...pile];
      }
      setMenu({ label: s.menu, at, items });
    },
    [deps, gameOver, profile],
  );

  const openZoneMenu = useCallback(
    (seat: Seat, zone: ZoneDef, at: { x: number; y: number }) => {
      if (gameOver) return;
      const items = zoneMenu(seat, zone, deps);
      if (items.length > 0) setMenu({ label: zone.name, at, items });
    },
    [deps, gameOver],
  );

  const onCardPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, target: CardTarget) => {
      if (e.button !== 0 || gameOver) return;
      const el = e.currentTarget;
      const r = el.getBoundingClientRect();
      const session: PointerSession = {
        target,
        startX: e.clientX,
        startY: e.clientY,
        offsetX: e.clientX - r.left,
        offsetY: e.clientY - r.top,
        width: r.width,
        height: r.height,
        layoutWidth: el.offsetWidth,
        dragging: false,
        timer: undefined,
      };
      if (e.pointerType === 'touch') {
        const at = { x: e.clientX, y: e.clientY };
        session.timer = window.setTimeout(() => {
          if (pointer.current === session && !session.dragging) {
            pointer.current = null;
            openCardMenu(target, at);
          }
        }, LONG_PRESS);
      }
      pointer.current = session;
    },
    [gameOver, openCardMenu],
  );

  const onCardHover = useCallback((target: CardTarget | null, el: HTMLElement | null) => {
    if (pointer.current?.dragging) return;
    setHoverKey(target?.key ?? null);
    setHoverRect(el ? el.getBoundingClientRect() : null);
  }, []);

  const onCardActivate = useCallback((target: CardTarget) => {
    setSelected((cur) => (cur === target.key ? null : target.key));
  }, []);

  const onCardDoubleClick = useCallback(
    (target: CardTarget) => {
      if (gameOver) return;
      if (target.zone.id === profile.layout.deckZoneId && target.host === null) {
        run(target.owner, { type: 'draw', count: 1 });
      } else if (target.zone.kind === 'free' || target.zone.kind === 'slots') {
        performCardAction(target, 'rotate', deps);
      }
    },
    [deps, gameOver, profile, run],
  );

  const pickHost = useCallback(
    (hostId: string) => {
      if (!attaching) return;
      run(attaching.owner, { type: 'attach', card: attaching.ref, host: hostId });
      setAttaching(null);
    },
    [attaching, run],
  );

  const value: TableValue = {
    profile,
    sides,
    names,
    active,
    cardsById,
    mirrored: (seat) => seat === 1,
    run,
    selected,
    select: setSelected,
    dragOwner: drag?.target.owner ?? null,
    dragKey: drag?.target.key ?? null,
    dropOver,
    pickingHost: attaching?.owner ?? null,
    pickHost,
    hints,
    onCardPointerDown,
    onCardHover,
    openCardMenu,
    openZoneMenu,
    onCardActivate,
    onCardDoubleClick,
  };

  function setHintsSaved(next: boolean) {
    setHints(next);
    try {
      window.localStorage.setItem(HINTS_KEY, next ? 'on' : 'off');
    } catch {
      // 記不住就算了
    }
  }

  function openMainMenu(at: { x: number; y: number }) {
    setMenu({
      label: s.menu,
      at,
      items: [
        {
          id: 'hints',
          label: hints ? s.hintsOff : s.hintsOn,
          icon: hints ? <LightbulbOff size={16} /> : <Lightbulb size={16} />,
          onSelect: () => setHintsSaved(!hints),
        },
        'separator',
        ...([1, 0] as const).map((seat) => ({
          id: `concede-${seat}`,
          label: fill(s.concede, { name: names[seat] }),
          icon: <Flag size={16} />,
          danger: true,
          disabled: gameOver,
          onSelect: () => setConcedeSeat(seat),
        })),
        'separator',
        { id: 'restart', label: s.restart, icon: <RefreshCw size={16} />, onSelect: onRestart },
        { id: 'decks', label: s.changeDecks, icon: <Layers size={16} />, onSelect: onChangeDecks },
        {
          id: 'leave',
          label: s.leave,
          icon: <LogOut size={16} />,
          onSelect: () => {
            window.location.hash = '#/';
          },
        },
      ],
    });
  }

  function openDieMenu(at: { x: number; y: number }) {
    setMenu({
      label: s.die,
      at,
      items: [
        ...[6, 20].map((n) => ({
          id: `d${n}`,
          label: fill(s.dieSides, { n }),
          onSelect: () => void run(active, { type: 'die', sides: n }),
        })),
        {
          id: 'dN',
          label: s.dieOther,
          onSelect: () => setNumberRequest({ kind: 'die', seat: active }),
        },
      ],
    });
  }

  const below = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.bottom + 4 };
  };

  const hoverTarget = hoverKey ? targets.get(hoverKey) : undefined;
  const discard = discardZone(profile);
  const hand = handZone(profile);

  const logPanel = (
    <LogPanel
      log={log}
      profile={profile}
      names={names}
      active={active}
      canUndo={undoBy !== null}
      onUndo={() => tableAction('undo')}
      onEndTurn={() => tableAction('endTurn')}
      onShowCard={setZoomCard}
      gameOver={gameOver}
    />
  );

  return (
    <TableContext.Provider value={value}>
      <div
        ref={rootRef}
        className={[styles.screen, drag ? styles.dragging : ''].join(' ')}
        style={
          {
            '--card-w': `${sizes.pile}px`,
            '--field-w': `${sizes.field}px`,
            '--hand-w': `${sizes.hand}px`,
            '--hand-peek-h': `${sizes.handPeek}px`,
            '--hand-small-w': `${sizes.handSmall}px`,
            '--mat-min-w': sizes.minMat ? `${sizes.minMat.width}px` : undefined,
            '--mat-min-h': sizes.minMat ? `${sizes.minMat.height}px` : undefined,
          } as CSSProperties
        }
      >
        <header className={styles.toolbar}>
          <div className={styles.lead}>
            <a href="#/" className={styles.brand}>
              {zhTW.app.name}
            </a>
            <span className={styles.mode}>{zhTW.solo.title}</span>
          </div>
          <span className={styles.turn}>{fill(s.turn, { n: state.turn.number })}</span>
          <div className={styles.tools}>
            <Button
              size="sm"
              variant="ghost"
              icon={<Coins size={16} />}
              onClick={() => tableAction('coin')}
              disabled={gameOver}
            >
              <span className={styles.toolLabel}>{s.coin}</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Dices size={16} />}
              onClick={(e) => openDieMenu(below(e.currentTarget))}
              disabled={gameOver}
            >
              <span className={styles.toolLabel}>{s.die}</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Keyboard size={16} />}
              onClick={() => setShowShortcuts(true)}
              className={styles.wideOnly}
              aria-label={s.shortcuts}
              title={s.shortcuts}
            />
            <span className={styles.narrowOnly}>
              <Button
                size="sm"
                variant="ghost"
                icon={<Undo2 size={16} />}
                onClick={() => tableAction('undo')}
                disabled={undoBy === null || gameOver}
                aria-label={s.undo}
                title={s.undo}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<ScrollText size={16} />}
                onClick={() => setLogOpen((v) => !v)}
                aria-expanded={logOpen}
              >
                <span className={styles.toolLabel}>{s.log}</span>
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => tableAction('endTurn')}
                disabled={gameOver}
              >
                {s.endTurn}
              </Button>
            </span>
            <Button
              size="sm"
              variant="ghost"
              icon={<EllipsisVertical size={16} />}
              onClick={(e) => openMainMenu(below(e.currentTarget))}
              aria-label={s.menu}
              title={s.menu}
              aria-haspopup="menu"
            />
          </div>
        </header>

        <div className={styles.body}>
          <main
            ref={tableRef}
            className={[styles.table, sizes.minMat ? styles.scroll : ''].join(' ')}
            aria-label={s.label}
            onPointerDown={(e) => {
              setLogOpen(false);
              if (!(e.target as HTMLElement).closest('[data-card-id], button')) setSelected(null);
            }}
          >
            {hand && <HandDock seat={1} zone={hand} position="top" />}
            <Nameplate seat={1} handZone={hand} />
            <div className={styles.halves}>
              <PlayerMat seat={1} mat={mat} />
              <div className={styles.centerLine} aria-hidden />
              <PlayerMat seat={0} mat={mat} />
              {([1, 0] as const).map((seat) => (
                <LookPanel key={seat} seat={seat} position={seat === 1 ? 'top' : 'bottom'} />
              ))}
              {attaching && (
                <div className={styles.banner} role="status">
                  <span>
                    {attaching.view.hidden
                      ? fill(s.pickHostHidden, { name: names[attaching.owner] })
                      : fill(s.pickHost, {
                          name: names[attaching.owner],
                          card: attaching.view.name,
                        })}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setAttaching(null)}>
                    {s.cancel}
                  </Button>
                </div>
              )}
              {roll && (
                <RollBadge roll={roll} names={names} onDismiss={() => setRollDismissed(roll.seq)} />
              )}
            </div>
            <Nameplate seat={0} handZone={hand} />
            {hand && <HandDock seat={0} zone={hand} position="bottom" />}
          </main>
          <div className={[styles.side, logOpen ? styles.sideOpen : ''].join(' ')}>{logPanel}</div>
        </div>

        {hoverTarget && hoverRect && !drag && !menu && (
          <CardPreview target={hoverTarget} anchor={hoverRect} />
        )}
        {drag && <DragGhost target={drag.target} width={drag.width} ghostRef={ghostRef} />}
        {menu && (
          <Menu label={menu.label} at={menu.at} items={menu.items} onClose={() => setMenu(null)} />
        )}

        {numberRequest && (
          <NumberRequestDialog
            request={numberRequest}
            names={names}
            deckName={deckZone(profile).name}
            run={run}
            onClose={() => setNumberRequest(null)}
          />
        )}
        {markerFor && (
          <MarkerDialog
            onSubmit={(marker) =>
              run(markerFor.owner, { type: 'addMarker', card: markerFor.ref, marker })
            }
            onClose={() => setMarkerFor(null)}
          />
        )}
        {zoomCard && (
          <ZoomDialog
            card={zoomCard}
            record={cardsById.get(zoomCard.cardId)}
            onClose={() => setZoomCard(null)}
          />
        )}
        {concedeSeat !== null && (
          <ConfirmDialog
            title={fill(s.concedeTitle, { name: names[concedeSeat] })}
            text={fill(s.concedeText, { winner: names[other(concedeSeat)] })}
            confirm={s.concedeConfirm}
            onConfirm={() => run(concedeSeat, { type: 'concede' })}
            onClose={() => setConcedeSeat(null)}
          />
        )}
        {showShortcuts && (
          <ShortcutsDialog
            zoneNames={{
              hand: hand?.name ?? '',
              deck: deckZone(profile).name,
              discard: discard?.name ?? null,
            }}
            onClose={() => setShowShortcuts(false)}
          />
        )}
        {gameOver && !resultSeen && state.result && (
          <ResultDialog
            winner={names[state.result.winner]}
            loser={names[other(state.result.winner)]}
            onReview={() => setResultSeen(true)}
            onRestart={onRestart}
            onChangeDecks={onChangeDecks}
          />
        )}
      </div>
    </TableContext.Provider>
  );
}

function NumberRequestDialog({
  request,
  names,
  deckName,
  run,
  onClose,
}: {
  request: NumberRequest;
  names: readonly [string, string];
  deckName: string;
  run: (actor: Seat, op: Operation) => boolean;
  onClose: () => void;
}) {
  switch (request.kind) {
    case 'draw':
      return (
        <NumberDialog
          title={`${names[request.seat]}${s.countDraw}`}
          label={s.countLabel}
          initial={1}
          min={1}
          onSubmit={(n) => run(request.seat, { type: 'draw', count: n })}
          onClose={onClose}
        />
      );
    case 'look':
      return (
        <NumberDialog
          title={`${names[request.seat]}${s.countLook}`}
          label={s.countLabel}
          initial={3}
          min={1}
          onSubmit={(n) => run(request.seat, { type: 'look', zone: request.zone.id, count: n })}
          onClose={onClose}
        />
      );
    case 'deal':
      return (
        <NumberDialog
          title={fill(s.countDeal, { deck: deckName, zone: request.zone.name })}
          label={s.countLabel}
          initial={1}
          min={1}
          onSubmit={(n) => run(request.seat, { type: 'deal', count: n, zone: request.zone.id })}
          onClose={onClose}
        />
      );
    case 'counter': {
      const view = request.target.view;
      const current = 'counter' in view ? (view.counter ?? 0) : 0;
      return (
        <NumberDialog
          title={s.counterTitle}
          label={s.counterLabel}
          initial={current}
          min={-9999}
          max={9999}
          onSubmit={(n) =>
            run(request.target.owner, { type: 'counter', card: request.target.ref, value: n })
          }
          onClose={onClose}
        />
      );
    }
    case 'die':
      return (
        <NumberDialog
          title={s.countDie}
          label={s.sidesLabel}
          initial={6}
          min={2}
          max={100}
          onSubmit={(n) => run(request.seat, { type: 'die', sides: n })}
          onClose={onClose}
        />
      );
  }
}

function ResultDialog({
  winner,
  loser,
  onReview,
  onRestart,
  onChangeDecks,
}: {
  winner: string;
  loser: string;
  onReview: () => void;
  onRestart: () => void;
  onChangeDecks: () => void;
}) {
  return (
    <Dialog
      open
      title={fill(s.winner, { name: winner })}
      onClose={onReview}
      actions={
        <>
          <Button variant="ghost" onClick={onReview}>
            {s.review}
          </Button>
          <Button onClick={onChangeDecks}>{s.changeDecks}</Button>
          <Button variant="primary" onClick={onRestart}>
            {s.rematch}
          </Button>
        </>
      }
    >
      <p>{fill(s.reasonConcede, { name: loser })}</p>
    </Dialog>
  );
}
