import { canSee } from './projection';
import { newInstanceId, shuffled, type Rng } from './rng';
import type {
  ApplyResult,
  Card,
  InstanceId,
  LogCard,
  CardRef,
  Face,
  LogEvent,
  LogPlace,
  OpErrorCode,
  Operation,
  Rotation,
  Seat,
  TableState,
  Target,
  ZoneDef,
  ZoneState,
} from './types';

class OpFailure extends Error {
  constructor(readonly code: OpErrorCode) {
    super(code);
  }
}

function fail(code: OpErrorCode): never {
  throw new OpFailure(code);
}

const SEATS: readonly Seat[] = [0, 1];

/** 看得到這張牌正面的玩家。 */
function seers(card: Card): Seat[] {
  return SEATS.filter((v) => canSee(card, v));
}

/** 牌桌操作中共用的工具，包著正在修改的草稿。 */
class Table {
  constructor(readonly state: TableState) {}

  zoneDef(zoneId: string): ZoneDef {
    return this.state.profile.layout.zones.find((z) => z.id === zoneId) ?? fail('no-such-zone');
  }

  zone(seat: Seat, zoneId: string): ZoneState {
    return this.state.players[seat].zones[zoneId] ?? fail('no-such-zone');
  }

  card(id: InstanceId): Card {
    return this.state.cards[id] ?? fail('no-such-card');
  }

  get deckZoneId(): string {
    return this.state.profile.layout.deckZoneId;
  }

  /** 找出操作者指定的牌；只能指定自己的牌。 */
  resolve(actor: Seat, ref: CardRef): InstanceId {
    if ('id' in ref) {
      if (this.card(ref.id).owner !== actor) fail('not-yours');
      return ref.id;
    }
    this.zoneDef(ref.zone);
    const zone = this.zone(actor, ref.zone);
    const id =
      zone.kind === 'slots'
        ? zone.slots[ref.index]
        : zone.kind === 'free'
          ? zone.cards[ref.index]?.id
          : zone.cards[ref.index];
    return id ?? fail('no-such-card');
  }

  /** 找出一張牌目前的位置。牌一定待在擁有者自己的區域裡。 */
  locate(id: InstanceId): Location {
    const seat = this.card(id).owner;
    for (const [zoneId, zone] of Object.entries(this.state.players[seat].zones)) {
      const list =
        zone.kind === 'slots'
          ? zone.slots
          : zone.kind === 'free'
            ? zone.cards.map((p) => p.id)
            : zone.cards;
      for (let index = 0; index < list.length; index++) {
        const top = list[index];
        if (top === id) return { seat, zoneId, kind: zone.kind, index };
        if (top && this.state.cards[top]?.attached.includes(id)) {
          return { seat, zoneId, kind: zone.kind, index, host: top };
        }
      }
    }
    return fail('no-such-card');
  }

  /** 把位置寫成紀錄用的格式。 */
  logPlace(loc: Location): LogPlace<LogCard> {
    const place: LogPlace<LogCard> = { seat: loc.seat, zone: loc.zoneId };
    if (loc.kind === 'pile' || loc.kind === 'hand') place.index = loc.index;
    if (loc.kind === 'slots') place.slot = loc.index;
    if (loc.host) place.under = this.logCard(loc.host, seers(this.card(loc.host)));
    return place;
  }

  /** 記下一張牌，seenBy 是操作前看得到的玩家加上現在看得到的玩家。 */
  logCard(id: InstanceId, seenBefore: readonly Seat[]): LogCard {
    const card = this.card(id);
    const seenBy = SEATS.filter((v) => seenBefore.includes(v) || canSee(card, v));
    return { id, owner: card.owner, cardId: card.cardId, name: card.name, seenBy };
  }
}

interface Location {
  seat: Seat;
  zoneId: string;
  kind: ZoneDef['kind'];
  /** 在區域裡的位置；是附屬牌時是宿主的位置。 */
  index: number;
  /** 是附屬牌時，疊在哪張牌底下。 */
  host?: InstanceId;
}

interface Outcome {
  event: LogEvent<LogCard>;
  undoable: boolean;
}

function isPositiveInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0;
}

function draw(t: Table, actor: Seat, count: number): Outcome {
  if (!isPositiveInt(count)) fail('invalid');
  const deck = t.zone(actor, t.deckZoneId);
  const hand = t.state.profile.layout.zones.find((z) => z.kind === 'hand');
  if (deck.kind !== 'pile' || !hand) fail('no-such-zone');
  const handZone = t.zone(actor, hand.id);
  if (handZone.kind !== 'hand') fail('no-such-zone');
  if (deck.cards.length < count) fail('not-enough-cards');

  const drawn = deck.cards.splice(0, count);
  const before = drawn.map((id) => seers(t.card(id)));
  for (const id of drawn) t.card(id).face = 'owner';
  handZone.cards.push(...drawn);
  return {
    event: { type: 'draw', cards: drawn.map((id, i) => t.logCard(id, before[i]!)) },
    undoable: false,
  };
}

function shuffle(t: Table, actor: Seat, zoneId: string, rng: Rng): Outcome {
  const def = t.zoneDef(zoneId);
  const zone = t.zone(actor, zoneId);
  if (zone.kind !== 'pile') fail('not-a-pile');

  const old = new Set(zone.cards);
  zone.cards = shuffled(zone.cards, rng).map((oldId) => {
    const card = t.card(oldId);
    delete t.state.cards[oldId];
    const id = newInstanceId(rng, (c) => old.has(c) || c in t.state.cards);
    t.state.cards[id] = { ...card, id, face: def.face };
    return id;
  });
  return { event: { type: 'shuffle', zone: zoneId, count: zone.cards.length }, undoable: false };
}

function flip(t: Table, actor: Seat, ref: CardRef): Outcome {
  const id = t.resolve(actor, ref);
  const loc = t.locate(id);
  if (loc.kind === 'hand' && !loc.host) fail('hand-face-fixed');
  const card = t.card(id);
  const before = seers(card);
  card.face = card.face === 'both' ? 'none' : 'both';
  return {
    event: { type: 'flip', card: t.logCard(id, before), place: t.logPlace(loc), face: card.face },
    undoable: before.includes(actor) || !canSee(card, actor),
  };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** 從目前的位置拿起一張牌（連同它的附屬牌）。 */
function pickUp(t: Table, id: InstanceId, loc: Location): void {
  if (loc.host) {
    const host = t.card(loc.host);
    host.attached = host.attached.filter((a) => a !== id);
    return;
  }
  const zone = t.zone(loc.seat, loc.zoneId);
  if (zone.kind === 'slots') zone.slots[loc.index] = null;
  else zone.cards.splice(loc.index, 1);
}

/** 檢查目的地，回傳放進去要用的牌面狀態以外的資訊。 */
function checkTarget(t: Table, actor: Seat, id: InstanceId, to: Target, face: Face | undefined) {
  const def = t.zoneDef(to.zone);
  const zone = t.zone(actor, to.zone);
  if (zone.kind === 'hand' && face !== undefined && face !== 'owner') fail('hand-face-fixed');
  if (zone.kind === 'slots') {
    const slot = to.slot;
    if (slot === undefined || !Number.isInteger(slot) || slot < 0 || slot >= zone.slots.length) {
      fail('invalid');
    }
    const occupant = zone.slots[slot];
    if (occupant !== null && occupant !== id) fail('slot-occupied');
  }
  if (zone.kind === 'free' && !(Number.isFinite(to.x) && Number.isFinite(to.y))) fail('invalid');
  if (zone.kind === 'pile' || zone.kind === 'hand') {
    const { index } = to;
    if (index !== undefined && index !== 'bottom' && !(Number.isInteger(index) && index >= 0)) {
      fail('invalid');
    }
  }
  return { def, zone };
}

/** 放進牌堆或手牌區時清掉牌上的東西。 */
function resetForStack(card: Card, face: Face): void {
  card.face = face;
  card.rotation = 0;
  card.counter = null;
  card.markers = [];
  card.attached = [];
}

function move(t: Table, actor: Seat, ref: CardRef, to: Target, faceOpt: Face | undefined): Outcome {
  const id = t.resolve(actor, ref);
  const { def, zone } = checkTarget(t, actor, id, to, faceOpt);
  const loc = t.locate(id);
  const from = t.logPlace(loc);
  const card = t.card(id);
  const sameZone = loc.zoneId === to.zone && !loc.host;
  const face: Face = faceOpt ?? (sameZone ? card.face : zone.kind === 'hand' ? 'owner' : def.face);

  const moving = [id, ...card.attached];
  const before = moving.map((m) => seers(t.card(m)));
  pickUp(t, id, loc);

  const place: LogPlace<LogCard> = { seat: actor, zone: to.zone };
  if (zone.kind === 'pile' || zone.kind === 'hand') {
    const attached = card.attached;
    resetForStack(card, face);
    for (const a of attached) resetForStack(t.card(a), face);
    const len = zone.cards.length;
    const atBottom = to.index === 'bottom' || (typeof to.index === 'number' && to.index >= len);
    const index =
      to.index === undefined
        ? zone.kind === 'pile'
          ? 0
          : len
        : atBottom
          ? len
          : (to.index as number);
    zone.cards.splice(index, 0, ...moving);
    place.index = zone.kind === 'pile' && atBottom && len > 0 ? 'bottom' : index;
  } else if (zone.kind === 'slots') {
    card.face = face;
    zone.slots[to.slot!] = id;
    place.slot = to.slot!;
  } else {
    card.face = face;
    zone.cards.push({ id, x: clamp01(to.x!), y: clamp01(to.y!) });
  }

  const logs = moving.map((m, i) => t.logCard(m, before[i]!));
  return {
    event: {
      type: 'move',
      card: logs[0]!,
      attached: logs.slice(1),
      from,
      to: place,
      face: card.face,
    },
    undoable: moving.every((m, i) => before[i]!.includes(actor) || !canSee(t.card(m), actor)),
  };
}

const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

function rotate(t: Table, actor: Seat, ref: CardRef, rotation: Rotation): Outcome {
  const id = t.resolve(actor, ref);
  const loc = t.locate(id);
  if (!ROTATIONS.includes(rotation)) fail('invalid');
  if (loc.kind !== 'slots' && loc.kind !== 'free') fail('invalid');
  t.card(id).rotation = rotation;
  return {
    event: {
      type: 'rotate',
      card: t.logCard(id, seers(t.card(id))),
      place: t.logPlace(loc),
      rotation,
    },
    undoable: true,
  };
}

function attach(
  t: Table,
  actor: Seat,
  ref: CardRef,
  hostId: InstanceId,
  faceOpt: Face | undefined,
  over: boolean,
): Outcome {
  const id = t.resolve(actor, ref);
  const host = t.card(hostId);
  if (host.owner !== actor) fail('not-yours');
  const card = t.card(id);
  if (id === hostId || card.attached.includes(hostId) || host.attached.includes(id)) {
    fail('invalid');
  }
  const hostLoc = t.locate(hostId);
  if (hostLoc.host || (hostLoc.kind !== 'slots' && hostLoc.kind !== 'free')) {
    fail('host-not-on-field');
  }

  const loc = t.locate(id);
  const from = t.logPlace(loc);
  const moving = [id, ...card.attached];
  const before = moving.map((m) => seers(t.card(m)));
  const hostSeen = seers(host);
  pickUp(t, id, loc);

  const face = faceOpt ?? t.zoneDef(hostLoc.zoneId).face;
  const carried = card.attached;
  card.face = face;
  card.rotation = 0;
  if (over) {
    // 新的牌取代宿主的位置；宿主那一疊連同計數器和標記變成新牌的附屬牌。
    const zone = t.zone(actor, hostLoc.zoneId);
    const at = t.locate(hostId);
    if (zone.kind === 'slots') zone.slots[at.index] = id;
    else if (zone.kind === 'free') zone.cards[at.index]!.id = id;
    card.counter = host.counter;
    card.markers = host.markers;
    card.attached = [...carried, hostId, ...host.attached];
    host.attached = [];
    host.counter = null;
    host.markers = [];
    host.rotation = 0;
  } else {
    card.counter = null;
    card.markers = [];
    card.attached = [];
    host.attached.push(id, ...carried);
  }

  return {
    event: {
      type: 'attach',
      card: t.logCard(id, before[0]!),
      from,
      host: t.logCard(hostId, hostSeen),
      over,
    },
    undoable: moving.every((m, i) => before[i]!.includes(actor) || !canSee(t.card(m), actor)),
  };
}

function reveal(t: Table, actor: Seat, cards: InstanceId[]): Outcome {
  if (!Array.isArray(cards) || cards.length === 0) fail('invalid');
  const unique = [...new Set(cards)];
  for (const id of unique) {
    t.resolve(actor, { id });
    if (t.card(id).face === 'none') fail('cannot-reveal');
  }
  return {
    event: { type: 'reveal', cards: unique.map((id) => t.logCard(id, SEATS)) },
    undoable: false,
  };
}

function run(t: Table, actor: Seat, op: Operation, rng: Rng): Outcome {
  switch (op.type) {
    case 'draw':
      return draw(t, actor, op.count);
    case 'shuffle':
      return shuffle(t, actor, op.zone, rng);
    case 'flip':
      return flip(t, actor, op.card);
    case 'move':
      return move(t, actor, op.card, op.to, op.face);
    case 'rotate':
      return rotate(t, actor, op.card, op.rotation);
    case 'attach':
      return attach(t, actor, op.card, op.host, op.face, op.over ?? false);
    case 'reveal':
      return reveal(t, actor, op.cards);
    default:
      return fail('invalid');
  }
}

/**
 * 套用一位玩家的操作。成功時回傳新的牌桌和這筆紀錄，原本的牌桌不變；
 * 失敗時回傳原因，什麼都不改。
 */
export function apply(state: TableState, actor: Seat, op: Operation, rng: Rng): ApplyResult {
  const draft = JSON.parse(JSON.stringify(state)) as TableState;
  try {
    const { event, undoable } = run(new Table(draft), actor, op, rng);
    const entry = { seq: draft.log.length + 1, actor, event, undoable };
    draft.log.push(entry);
    return { ok: true, state: draft, entry: JSON.parse(JSON.stringify(entry)) };
  } catch (e) {
    if (e instanceof OpFailure) return { ok: false, error: { code: e.code } };
    throw e;
  }
}
