import type { GameResult, Operation, Seat, ZoneDef } from '@playmat/table-core';
import {
  Coins,
  Crown,
  Dices,
  EllipsisVertical,
  Flag,
  Keyboard,
  Lightbulb,
  LightbulbOff,
  LogOut,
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
  type ReactNode,
  type RefObject,
} from 'react';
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
import type { TableSession } from './session';
import { other } from './solo';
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

/** 工具列上額外的按鈕，例如連線對戰的暫停棋鐘。 */
export interface ToolAction {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

export interface TableScreenProps {
  session: TableSession;
  /** 工具列上產品名旁邊的模式說明，例如「單人牌桌」或房間代碼和比分。 */
  modeLabel: ReactNode;
  /** 主選單裡的額外項目，例如換牌組、再來一局。 */
  menuItems: MenuEntry[];
  /** 可以從主選單認輸的一方。 */
  concedeSeats: readonly Seat[];
  /** 可以宣告獲勝的一方；單人牌桌沒有。 */
  claimSeat?: Seat | null;
  /** 對局結果對話框的按鈕；close 會關掉對話框，留在牌桌上看。 */
  resultActions: (close: () => void) => ReactNode;
  /** 對局結果下方的補充，例如比分和對手是否想再來一局。 */
  resultExtra?: ReactNode;
  onLeave: () => void;
  /** 蓋在牌墊上方的提示，例如對手斷線的倒數。 */
  notice?: ReactNode;
  /** 快捷鍵說明最後的附註。 */
  shortcutsNote?: string;
  /** 名牌上暱稱後面的補充，例如連線對戰的棋鐘。 */
  plateExtra?: (seat: Seat) => ReactNode;
  /** 工具列上擲硬幣、擲骰子前面的額外按鈕。 */
  extraTools?: readonly ToolAction[];
}

/** 牌桌畫面：上方工具列，中間牌墊與雙方手牌，右側對戰紀錄。單人牌桌和連線對戰共用。 */
export function TableScreen({
  session,
  modeLabel,
  menuItems,
  concedeSeats,
  claimSeat = null,
  resultActions,
  resultExtra,
  onLeave,
  notice,
  shortcutsNote,
  plateExtra,
  extraTools = [],
}: TableScreenProps) {
  const toast = useToast();
  const { profile, sides, log, bottom, controls, undoBy, act, defaultActor } = session;
  const top = other(bottom);
  const mat = useMemo(() => matLayout(profile.layout), [profile]);
  const targets = useMemo(() => collectTargets(sides, profile), [sides, profile]);
  const [name0, name1] = session.names;
  const names = useMemo(() => [name0, name1] as const, [name0, name1]);
  const active = session.turn.active;
  const result = session.result;
  const claim = result ? null : session.claim;
  const gameOver = result !== null;
  // 對手宣告獲勝，等這邊回覆；或這邊宣告了，等對手回覆。單人牌桌雙方都由自己操作，不會用到
  const answering = claim !== null && controls(other(claim.by)) && !controls(claim.by);
  const waitingClaim = claim !== null && controls(claim.by) && !controls(other(claim.by));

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
  const [claiming, setClaiming] = useState(false);
  const [answerHidden, setAnswerHidden] = useState(false);
  if (!answering && answerHidden) setAnswerHidden(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hints, setHints] = useState(loadHints);
  const [logOpen, setLogOpen] = useState(false);
  const sideRef = useRef<HTMLDivElement>(null);
  const logToggleRef = useRef<HTMLButtonElement>(null);
  // 窄畫面的對戰紀錄是抽屜：打開時焦點移進去，關上時焦點如果在裡面就回到開關按鈕
  const logWasOpen = useRef(false);
  useEffect(() => {
    if (logOpen) sideRef.current?.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus();
    else if (logWasOpen.current && sideRef.current?.contains(document.activeElement))
      logToggleRef.current?.focus();
    logWasOpen.current = logOpen;
  }, [logOpen]);
  const [resultSeen, setResultSeen] = useState(false);
  const [rollDismissed, setRollDismissed] = useState(() => log.at(-1)?.seq ?? 0);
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
  const centerRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const snapshot = useRef<Map<string, CardSnapshot> | null>(null);
  const pointer = useRef<PointerSession | null>(null);
  useCardFocusFollow(rootRef);
  /** 最近一次是用手指操作；點牌時牌會取得焦點，這時不要跳出放大預覽。 */
  const touchInput = useRef(false);

  const dialogOpen =
    numberRequest !== null ||
    markerFor !== null ||
    zoomCard !== null ||
    concedeSeat !== null ||
    claiming ||
    (answering && !answerHidden) ||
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
      if (!controls(actor)) return false;
      if (rootRef.current) snapshot.current = captureCards(rootRef.current);
      const fail = (message: string) => {
        snapshot.current = null;
        toast({ message, tone: 'error', duration: 4000 });
      };
      const outcome = act(actor, op);
      if (outcome instanceof Promise) {
        // 連線對戰：先當作送出了，伺服器拒絕時再提示
        void outcome.then((message) => {
          if (message) fail(message);
        });
        return true;
      }
      if (outcome) {
        fail(outcome);
        return false;
      }
      return true;
    },
    [act, controls, toast],
  );

  // 操作之後：牌從原本的位置滑過去，剛抽到的牌從牌庫滑出來，洗牌時牌堆晃一下
  useLayoutEffect(() => {
    const root = rootRef.current;
    const before = snapshot.current;
    snapshot.current = null;
    if (!root || !before) return;
    const last = log.at(-1);
    const pileRect = (seat: Seat, zone: string) =>
      root.querySelector(`[data-pile="${seat}:${zone}"]`)?.getBoundingClientRect() ?? null;
    const deckId = profile.layout.deckZoneId;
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
  }, [log, profile]);

  // 擲硬幣、擲骰子的結果顯示幾秒
  const lastEntry = log.at(-1);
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
  // 手機橫放這種矮畫面，最小的牌也放不下時牌桌要捲動：先捲到自己這一方。
  // 下方手牌露出的那一截貼齊畫面底部；放不下時以自己的牌墊整塊看得到為優先，手牌少露一點
  const scrolling = sizes.minMat !== null;
  useEffect(() => {
    const el = tableRef.current;
    const last = el?.lastElementChild;
    const center = centerRef.current;
    if (!scrolling || !el || !last || !center) return;
    const box = el.getBoundingClientRect();
    const toHand = last.getBoundingClientRect().bottom - box.bottom;
    const toMat = center.getBoundingClientRect().bottom - box.top;
    el.scrollTop += Math.min(toHand, toMat);
  }, [scrolling]);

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
        return run(defaultActor, { type: 'draw', count: 1 });
      case 'shuffle':
        return run(defaultActor, { type: 'shuffle', zone: deck.id });
      case 'endTurn':
        return run(active, { type: 'endTurn' });
      case 'undo':
        return undoBy !== null ? run(undoBy, { type: 'undo' }) : false;
      case 'coin':
        return run(defaultActor, { type: 'coin' });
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
      const el = e.target as HTMLElement | null;
      // 焦點在對話框裡（原生 dialog 或 Radix 的 role=dialog，例如離開房間的確認）時不處理牌桌快捷鍵
      if (el?.closest?.('dialog, [role="dialog"], [role="alertdialog"]')) return;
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
      // 焦點在牌以外的按鈕、連結上時，空白鍵照常按下那個按鈕，不拿來放大牌
      if (
        e.key === ' ' &&
        el?.closest?.('button, a, select, [role="menuitem"], [role="tab"]') &&
        !el.closest('[data-card-id]')
      )
        return;
      if (shortcut.kind === 'table') {
        e.preventDefault();
        tableAction(shortcut.action);
        return;
      }
      const target = (selected && targets.get(selected)) || (hoverKey && targets.get(hoverKey));
      if (!target) return;
      // 對手的牌只能放大來看
      if (!controls(target.owner) && shortcut.action !== 'zoom') return;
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
          const point = dropPoint(center, r, card, key.seat !== bottom);
          return { key: el.dataset.drop!, to: { zone: zone.id, x: point.x, y: point.y } };
        }
        case 'slots':
          return key.slot === undefined
            ? null
            : { key: el.dataset.drop!, to: { zone: zone.id, slot: key.slot } };
      }
    },
    [profile, sizes.field, bottom],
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
          if (!controls(p.target.owner)) return;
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
      if (!controls(target.owner)) {
        // 對手的牌只能放大來看
        const zoom = cardMenu(target, deps).filter((i) => i !== 'separator' && i.id === 'zoom');
        if (zoom.length > 0) setMenu({ label: s.menu, at, items: zoom });
        return;
      }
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
    [deps, gameOver, profile, controls],
  );

  const openZoneMenu = useCallback(
    (seat: Seat, zone: ZoneDef, at: { x: number; y: number }) => {
      if (gameOver || !controls(seat)) return;
      const items = zoneMenu(seat, zone, deps);
      if (items.length > 0) setMenu({ label: zone.name, at, items });
    },
    [deps, gameOver, controls],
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
    if (target && touchInput.current) return;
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
    imageOf: session.imageOf,
    mirrored: (seat) => seat !== bottom,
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
        ...(claimSeat !== null
          ? [
              {
                id: 'claim',
                label: s.claimWin,
                icon: <Crown size={16} />,
                disabled: gameOver || claim !== null,
                onSelect: () => setClaiming(true),
              },
            ]
          : []),
        ...concedeSeats.map((seat) => ({
          id: `concede-${seat}`,
          label: session.viewer === seat ? s.concedeSelf : fill(s.concede, { name: names[seat] }),
          icon: <Flag size={16} />,
          danger: true,
          disabled: gameOver,
          onSelect: () => setConcedeSeat(seat),
        })),
        'separator',
        ...menuItems,
        { id: 'leave', label: s.leave, icon: <LogOut size={16} />, onSelect: onLeave },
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
          onSelect: () => void run(defaultActor, { type: 'die', sides: n }),
        })),
        {
          id: 'dN',
          label: s.dieOther,
          onSelect: () => setNumberRequest({ kind: 'die', seat: defaultActor }),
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
      viewer={session.viewer}
      active={active}
      canEndTurn={controls(active)}
      canUndo={undoBy !== null}
      onUndo={() => tableAction('undo')}
      onEndTurn={() => tableAction('endTurn')}
      onShowCard={setZoomCard}
      gameOver={gameOver}
      showHint={hints}
    />
  );

  return (
    <TableContext.Provider value={value}>
      <div
        ref={rootRef}
        className={[styles.screen, drag ? styles.dragging : ''].join(' ')}
        onPointerDownCapture={(e) => {
          touchInput.current = e.pointerType === 'touch';
        }}
        onPointerOverCapture={(e) => {
          // 平板接了觸控板或滑鼠：一移動就恢復滑過預覽
          if (e.pointerType !== 'touch') touchInput.current = false;
        }}
        onKeyDownCapture={() => {
          touchInput.current = false;
        }}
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
            {/* 牌桌畫面的標題：單人牌桌，或房間代碼和第幾局 */}
            <h1 className={styles.mode}>{modeLabel}</h1>
          </div>
          <span className={styles.turn}>{fill(s.turn, { n: session.turn.number })}</span>
          <div className={styles.tools}>
            {extraTools.map((tool) => (
              <Button
                key={tool.key}
                size="sm"
                variant="ghost"
                icon={tool.icon}
                onClick={tool.onClick}
                disabled={tool.disabled}
              >
                <span className={styles.toolLabel}>{tool.label}</span>
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              icon={<Coins size={16} />}
              data-roll="coin"
              onClick={() => tableAction('coin')}
              disabled={gameOver}
            >
              <span className={styles.toolLabel}>{s.coin}</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Dices size={16} />}
              data-roll="die"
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
                ref={logToggleRef}
                onClick={() => setLogOpen((v) => !v)}
                aria-expanded={logOpen}
              >
                <span className={styles.toolLabel}>{s.log}</span>
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => tableAction('endTurn')}
                disabled={gameOver || !controls(active)}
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
            {hand && <HandDock seat={top} zone={hand} position="top" />}
            <Nameplate seat={top} handZone={hand} extra={plateExtra?.(top)} />
            <div className={styles.halves}>
              <PlayerMat seat={top} mat={mat} />
              <div ref={centerRef} className={styles.centerLine} aria-hidden />
              <PlayerMat seat={bottom} mat={mat} />
              {([top, bottom] as const).map((seat) => (
                <LookPanel key={seat} seat={seat} position={seat === bottom ? 'bottom' : 'top'} />
              ))}
              {notice}
              {waitingClaim && (
                <div className={styles.banner} role="status">
                  <span>{fill(s.claimWaiting, { name: names[other(claim.by)] })}</span>
                </div>
              )}
              {answering && answerHidden && (
                <div className={styles.banner} role="status">
                  <span>{fill(s.claimPending, { name: names[claim.by] })}</span>
                  <Button size="sm" variant="ghost" onClick={() => setAnswerHidden(false)}>
                    {s.claimReply}
                  </Button>
                </div>
              )}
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
            <Nameplate seat={bottom} handZone={hand} extra={plateExtra?.(bottom)} />
            {hand && <HandDock seat={bottom} zone={hand} position="bottom" />}
          </main>
          <div ref={sideRef} className={[styles.side, logOpen ? styles.sideOpen : ''].join(' ')}>
            {logPanel}
          </div>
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
            imageId={session.imageOf(zoomCard.cardId)}
            onClose={() => setZoomCard(null)}
          />
        )}
        {concedeSeat !== null && (
          <ConfirmDialog
            title={
              session.viewer === concedeSeat
                ? s.concedeSelfTitle
                : fill(s.concedeTitle, { name: names[concedeSeat] })
            }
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
            note={shortcutsNote}
            onClose={() => setShowShortcuts(false)}
          />
        )}
        {claiming && claimSeat !== null && (
          <ConfirmDialog
            title={s.claimTitle}
            text={fill(s.claimText, { name: names[other(claimSeat)] })}
            confirm={s.claimConfirm}
            tone="primary"
            onConfirm={() => run(claimSeat, { type: 'claimWin' })}
            onClose={() => setClaiming(false)}
          />
        )}
        {answering && !answerHidden && (
          <Dialog
            open
            title={fill(s.claimAnswerTitle, { name: names[claim.by] })}
            onClose={() => setAnswerHidden(true)}
            actions={
              <>
                <Button
                  onClick={() => run(other(claim.by), { type: 'answerClaim', accept: false })}
                >
                  {s.claimDecline}
                </Button>
                <Button
                  variant="primary"
                  onClick={() => run(other(claim.by), { type: 'answerClaim', accept: true })}
                >
                  {s.claimAccept}
                </Button>
              </>
            }
          >
            <p>{fill(s.claimAnswerText, { name: names[claim.by] })}</p>
          </Dialog>
        )}
        {gameOver && !resultSeen && (
          <ResultDialog
            winner={names[result.winner]}
            loser={names[other(result.winner)]}
            reason={result.reason}
            extra={resultExtra}
            onReview={() => setResultSeen(true)}
            actions={resultActions(() => setResultSeen(true))}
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
  reason,
  extra,
  onReview,
  actions,
}: {
  winner: string;
  loser: string;
  reason: GameResult['reason'];
  extra?: ReactNode;
  onReview: () => void;
  actions: ReactNode;
}) {
  const text = {
    concede: fill(s.reasonConcede, { name: loser }),
    claim: fill(s.reasonClaim, { winner, loser }),
    forfeit: fill(s.reasonForfeit, { name: loser }),
  }[reason];
  return (
    <Dialog open title={fill(s.winner, { name: winner })} onClose={onReview} actions={actions}>
      <p>{text}</p>
      {extra}
    </Dialog>
  );
}

/**
 * 用鍵盤操作牌時，牌換區域會整個重新產生，焦點會掉到 body。
 * 記住最後聚焦的牌；它被拿掉、焦點掉了，就聚焦它在新位置的元素，
 * 找不到（例如放回牌庫變成背面）就聚焦原本那一區的選單按鈕。
 */
function useCardFocusFollow(rootRef: RefObject<HTMLElement | null>) {
  const last = useRef<{ el: HTMLElement; id: string; fallback: HTMLElement | null } | null>(null);

  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const card = el?.closest<HTMLElement>('[data-card-id]');
      if (card?.dataset.cardId && rootRef.current?.contains(card)) {
        // 手牌區沒有自己的選單按鈕，改用名牌上的手牌按鈕
        const hand = card.closest<HTMLElement>('[data-hand]');
        const zone = hand
          ? rootRef.current.querySelector(`[data-plate="${hand.dataset.hand}"]`)
          : card.closest('section');
        last.current = {
          el: card,
          id: card.dataset.cardId,
          // 查看牌庫面板裡的牌沒有區域選單，改用面板上的「停止查看」
          fallback:
            zone?.querySelector<HTMLElement>(
              'button[aria-haspopup="menu"], [data-card-fallback]',
            ) ?? null,
        };
      } else if (!el?.closest('[role="menu"], [role="dialog"], [role="alertdialog"], dialog')) {
        // 焦點到了牌以外、也不是從牌打開的選單或對話框，就不用再跟著
        last.current = null;
      }
    };
    const onOut = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el?.closest('[data-card-id]')) return;
      // 牌還在、焦點卻掉到 body：是點了牌桌的空白處，不是牌被移走
      queueMicrotask(() => {
        if (el.isConnected && (!document.activeElement || document.activeElement === document.body))
          last.current = null;
      });
    };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, [rootRef]);

  useLayoutEffect(() => {
    const want = last.current;
    const root = rootRef.current;
    // 原本那個元素還在就不用管：焦點正在移走（例如按 Tab 的途中 activeElement 暫時是 body）
    if (!want || !root || want.el.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const card = root.querySelector<HTMLElement>(`[data-card-id="${want.id}"]`);
    const target = card ?? (want.fallback?.isConnected ? want.fallback : null);
    target?.focus({ preventScroll: true });
  });
}
