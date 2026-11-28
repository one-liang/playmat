import type {
  CardView,
  Operation,
  PlayerSideView,
  Seat,
  TableProfile,
  Target,
  VisibleCardView,
  ZoneDef,
  ZoneView,
} from '@playmat/table-core';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Eye,
  Hand,
  Hash,
  Layers,
  Layers2,
  Minus,
  Plus,
  Repeat2,
  RotateCcw,
  RotateCw,
  ScanEye,
  Search,
  Shuffle,
  Tag,
  X,
  ZoomIn,
} from 'lucide-react';
import type { MenuEntry } from '../ui/Menu';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { CARD_KEYS, TABLE_KEYS, type CardAction } from './shortcuts';
import type { CardTarget } from './table-context';

const s = zhTW.table;
const ICON = 16;

/** 選單和快捷鍵要用到的牌桌狀態與動作。 */
export interface ActionDeps {
  profile: TableProfile;
  sides: [PlayerSideView, PlayerSideView];
  active: Seat;
  run: (actor: Seat, op: Operation) => boolean;
  askNumber: (request: NumberRequest) => void;
  askMarker: (target: CardTarget) => void;
  startAttach: (target: CardTarget) => void;
  zoom: (card: { cardId: string; name: string }) => void;
}

export type NumberRequest =
  | { kind: 'draw'; seat: Seat }
  | { kind: 'look'; seat: Seat; zone: ZoneDef }
  | { kind: 'deal'; seat: Seat; zone: ZoneDef }
  | { kind: 'counter'; target: CardTarget }
  | { kind: 'die'; seat: Seat };

export function deckZone(profile: TableProfile): ZoneDef {
  return profile.layout.zones.find((z) => z.id === profile.layout.deckZoneId)!;
}

export function handZone(profile: TableProfile): ZoneDef | null {
  return profile.layout.zones.find((z) => z.kind === 'hand') ?? null;
}

/** 快捷鍵 X 的目的地：牌庫以外的第一個牌堆，通常是棄牌區。 */
export function discardZone(profile: TableProfile): ZoneDef | null {
  return (
    profile.layout.zones.find((z) => z.kind === 'pile' && z.id !== profile.layout.deckZoneId) ??
    null
  );
}

/** 用選單把牌移到自由區或格位區時的落點：自由區從中間往右下錯開，格位區放第一個空格。 */
export function placeIn(zone: ZoneDef, view: ZoneView | undefined): Target | null {
  if (zone.kind === 'free') {
    const n = view?.kind === 'free' ? view.cards.length : 0;
    const step = (n % 6) * 0.06;
    return { zone: zone.id, x: 0.35 + step, y: 0.4 + step * 0.5 };
  }
  if (zone.kind === 'slots') {
    const slot = view?.kind === 'slots' ? view.slots.findIndex((c) => c === null) : -1;
    return slot === -1 ? null : { zone: zone.id, slot };
  }
  return { zone: zone.id };
}

const onField = (t: CardTarget) => t.zone.kind === 'free' || t.zone.kind === 'slots';
const visibleCard = (t: CardTarget): VisibleCardView | null => (t.view.hidden ? null : t.view);

function move(deps: ActionDeps, t: CardTarget, to: Target) {
  return deps.run(t.owner, { type: 'move', card: t.ref, to });
}

/** 執行快捷鍵對應的操作；這張牌不適用時回傳 false。 */
export function performCardAction(t: CardTarget, action: CardAction, deps: ActionDeps): boolean {
  const view = 'face' in t.view ? (t.view as CardView) : null;
  const deck = deckZone(deps.profile);
  const hand = handZone(deps.profile);
  switch (action) {
    case 'flip':
      return t.zone.kind !== 'hand' || t.host !== null
        ? deps.run(t.owner, { type: 'flip', card: t.ref })
        : false;
    case 'rotate':
      if (!onField(t) || !view) return false;
      return deps.run(t.owner, {
        type: 'rotate',
        card: t.ref,
        rotation: view.rotation === 0 ? 90 : 0,
      });
    case 'counterAdd':
    case 'counterSub': {
      if (!onField(t) || !view) return false;
      const delta = action === 'counterAdd' ? 1 : -1;
      return deps.run(t.owner, {
        type: 'counter',
        card: t.ref,
        value: (view.counter ?? 0) + delta,
      });
    }
    case 'toHand':
      return hand && t.zone.id !== hand.id ? move(deps, t, { zone: hand.id }) : false;
    case 'toTop':
      return move(deps, t, { zone: deck.id, index: 0 });
    case 'toBottom':
      return move(deps, t, { zone: deck.id, index: 'bottom' });
    case 'toDiscard': {
      const discard = discardZone(deps.profile);
      return discard && t.zone.id !== discard.id ? move(deps, t, { zone: discard.id }) : false;
    }
    case 'attach':
      if (!('id' in t.ref)) return false;
      deps.startAttach(t);
      return true;
    case 'marker':
      if (!onField(t)) return false;
      deps.askMarker(t);
      return true;
    case 'reveal':
      return view && view.face !== 'none' && 'id' in t.ref
        ? deps.run(t.owner, { type: 'reveal', cards: [t.ref.id] })
        : false;
    case 'zoom': {
      const v = visibleCard(t);
      if (!v) return false;
      deps.zoom({ cardId: v.cardId, name: v.name });
      return true;
    }
  }
}

/** 右鍵或長按一張牌的選單，每一項標出快捷鍵。 */
export function cardMenu(t: CardTarget, deps: ActionDeps): MenuEntry[] {
  const view = 'face' in t.view ? (t.view as CardView) : null;
  const deck = deckZone(deps.profile);
  const hand = handZone(deps.profile);
  const discard = discardZone(deps.profile);
  const side = deps.sides[t.owner];
  const items: MenuEntry[] = [];
  const act = (action: CardAction) => () => void performCardAction(t, action, deps);
  const field = onField(t);
  const inHand = t.zone.kind === 'hand' && t.host === null;

  if (visibleCard(t)) {
    items.push({
      id: 'zoom',
      label: s.zoom,
      shortcut: CARD_KEYS.zoom,
      icon: <ZoomIn size={ICON} />,
      onSelect: act('zoom'),
    });
  }
  if (!inHand) {
    const faceUp = view ? view.face === 'both' : false;
    items.push({
      id: 'flip',
      label: faceUp ? s.flipDown : s.flipUp,
      shortcut: CARD_KEYS.flip,
      icon: <Repeat2 size={ICON} />,
      onSelect: act('flip'),
    });
  }
  if (field && view) {
    items.push(
      view.rotation === 0
        ? {
            id: 'rotate',
            label: s.rotate90,
            shortcut: CARD_KEYS.rotate,
            icon: <RotateCw size={ICON} />,
            onSelect: act('rotate'),
          }
        : {
            id: 'rotate',
            label: s.upright,
            shortcut: CARD_KEYS.rotate,
            icon: <RotateCcw size={ICON} />,
            onSelect: act('rotate'),
          },
    );
    if (view.rotation !== 180) {
      items.push({
        id: 'rotate180',
        label: s.rotate180,
        icon: <RotateCw size={ICON} />,
        onSelect: () => deps.run(t.owner, { type: 'rotate', card: t.ref, rotation: 180 }),
      });
    }
    items.push('separator');
    items.push({
      id: 'counterAdd',
      label: s.counterAdd,
      shortcut: CARD_KEYS.counterAdd,
      icon: <Plus size={ICON} />,
      onSelect: act('counterAdd'),
    });
    if (view.counter !== null) {
      items.push({
        id: 'counterSub',
        label: s.counterSub,
        shortcut: CARD_KEYS.counterSub,
        icon: <Minus size={ICON} />,
        onSelect: act('counterSub'),
      });
    }
    items.push({
      id: 'counterSet',
      label: s.counterSet,
      icon: <Hash size={ICON} />,
      onSelect: () => deps.askNumber({ kind: 'counter', target: t }),
    });
    if (view.counter !== null) {
      items.push({
        id: 'counterRemove',
        label: s.counterRemove,
        icon: <X size={ICON} />,
        onSelect: () => deps.run(t.owner, { type: 'counter', card: t.ref, value: null }),
      });
    }
    items.push({
      id: 'marker',
      label: s.markerAdd,
      shortcut: CARD_KEYS.marker,
      icon: <Tag size={ICON} />,
      onSelect: act('marker'),
    });
    view.markers.forEach((m, index) => {
      items.push({
        id: `marker-${index}`,
        label: fill(s.markerRemove, { name: m.name }),
        icon: <X size={ICON} />,
        onSelect: () => deps.run(t.owner, { type: 'removeMarker', card: t.ref, index }),
      });
    });
  }

  items.push('separator');
  if (hand && t.zone.id !== hand.id) {
    items.push({
      id: 'toHand',
      label: fill(s.moveTo, { zone: hand.name }),
      shortcut: CARD_KEYS.toHand,
      icon: <Hand size={ICON} />,
      onSelect: act('toHand'),
    });
  }
  if (t.zone.id !== deck.id) {
    items.push({
      id: 'toTop',
      label: fill(s.moveTop, { zone: deck.name }),
      shortcut: CARD_KEYS.toTop,
      icon: <ArrowUpToLine size={ICON} />,
      onSelect: act('toTop'),
    });
  }
  items.push({
    id: 'toBottom',
    label: fill(s.moveBottom, { zone: deck.name }),
    shortcut: CARD_KEYS.toBottom,
    icon: <ArrowDownToLine size={ICON} />,
    onSelect: act('toBottom'),
  });
  for (const zone of deps.profile.layout.zones) {
    if (zone.id === deck.id || zone.kind === 'hand' || zone.id === t.zone.id) continue;
    if (zone.kind === 'pile') {
      items.push({
        id: `to-${zone.id}`,
        label: fill(s.moveTo, { zone: zone.name }),
        shortcut: zone.id === discard?.id ? CARD_KEYS.toDiscard : undefined,
        icon: <Layers size={ICON} />,
        onSelect: () => move(deps, t, { zone: zone.id }),
      });
    } else {
      const to = placeIn(zone, side.zones[zone.id]);
      if (!to) continue;
      items.push({
        id: `to-${zone.id}`,
        label: fill(s.moveTo, { zone: zone.name }),
        icon: <Layers size={ICON} />,
        onSelect: () => move(deps, t, to),
      });
    }
  }
  if ('id' in t.ref) {
    items.push({
      id: 'attach',
      label: s.attach,
      shortcut: CARD_KEYS.attach,
      icon: <Layers2 size={ICON} />,
      onSelect: act('attach'),
    });
  }
  if (view && view.face === 'owner') {
    items.push({
      id: 'reveal',
      label: s.reveal,
      shortcut: CARD_KEYS.reveal,
      icon: <Eye size={ICON} />,
      onSelect: act('reveal'),
    });
  }
  return trimSeparators(items);
}

/** 右鍵區域的選單：牌堆可以抽、洗、查看、搜尋；其他區域可以從牌庫拿牌過來；手牌可以重抽、公開。 */
export function zoneMenu(seat: Seat, zone: ZoneDef, deps: ActionDeps): MenuEntry[] {
  const deck = deckZone(deps.profile);
  const view = deps.sides[seat].zones[zone.id];
  const isActive = deps.active === seat;
  const items: MenuEntry[] = [];
  if (zone.id === deck.id) {
    items.push(
      {
        id: 'draw',
        label: s.draw,
        shortcut: isActive ? TABLE_KEYS.draw : undefined,
        icon: <Hand size={ICON} />,
        onSelect: () => deps.run(seat, { type: 'draw', count: 1 }),
      },
      {
        id: 'drawN',
        label: s.drawN,
        icon: <Hand size={ICON} />,
        onSelect: () => deps.askNumber({ kind: 'draw', seat }),
      },
      'separator',
    );
  }
  if (zone.kind === 'pile') {
    items.push(
      {
        id: 'shuffle',
        label: s.shuffle,
        shortcut: isActive && zone.id === deck.id ? TABLE_KEYS.shuffle : undefined,
        icon: <Shuffle size={ICON} />,
        onSelect: () => deps.run(seat, { type: 'shuffle', zone: zone.id }),
      },
      {
        id: 'look',
        label: s.look,
        icon: <ScanEye size={ICON} />,
        onSelect: () => deps.askNumber({ kind: 'look', seat, zone }),
      },
      {
        id: 'search',
        label: s.search,
        icon: <Search size={ICON} />,
        onSelect: () => deps.run(seat, { type: 'look', zone: zone.id }),
      },
    );
  }
  if (zone.kind === 'hand') {
    items.push(
      {
        id: 'mulligan',
        label: s.mulligan,
        icon: <Shuffle size={ICON} />,
        onSelect: () => deps.run(seat, { type: 'mulligan' }),
      },
      {
        id: 'revealHand',
        label: s.revealHand,
        icon: <Eye size={ICON} />,
        disabled: view?.kind !== 'hand' || view.cards.length === 0,
        onSelect: () => {
          if (view?.kind === 'hand') {
            deps.run(seat, { type: 'reveal', cards: view.cards.map((c) => c.id) });
          }
        },
      },
      {
        id: 'randomReveal',
        label: s.randomReveal,
        icon: <Eye size={ICON} />,
        onSelect: () => deps.run(seat, { type: 'randomReveal' }),
      },
    );
  }
  if (zone.id !== deck.id && zone.kind !== 'hand') {
    items.push('separator', {
      id: 'deal',
      label: fill(s.deal, { deck: deck.name }),
      icon: <ArrowDownToLine size={ICON} />,
      onSelect: () => deps.askNumber({ kind: 'deal', seat, zone }),
    });
  }
  return trimSeparators(items);
}

function trimSeparators(items: MenuEntry[]): MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const item of items) {
    if (item === 'separator' && (out.length === 0 || out.at(-1) === 'separator')) continue;
    out.push(item);
  }
  while (out.at(-1) === 'separator') out.pop();
  return out;
}
