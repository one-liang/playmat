import { canUndo, seesCard } from './rules';
import { newInstanceId, shuffled, type Rng } from './rng';
import type {
  ApplyResult,
  Card,
  GameResult,
  CardRef,
  Face,
  InstanceId,
  LogCard,
  LogEvent,
  LogPlace,
  Marker,
  OpErrorCode,
  Operation,
  Rotation,
  Seat,
  SetupStep,
  TableState,
  Target,
  UndoSnapshot,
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

interface Location {
  seat: Seat;
  zoneId: string;
  kind: ZoneDef['kind'];
  /** 在區域裡的位置；是附屬牌時是宿主的位置。 */
  index: number;
  /** 是附屬牌時，疊在哪張牌底下。 */
  host?: InstanceId;
}

/** 牌桌操作中共用的工具，包著正在修改的草稿。 */
class Table {
  constructor(
    readonly state: TableState,
    readonly rng: Rng,
  ) {}

  zoneDef(zoneId: string): ZoneDef {
    return this.state.profile.layout.zones.find((z) => z.id === zoneId) ?? fail('no-such-zone');
  }

  zone(seat: Seat, zoneId: string): ZoneState {
    this.zoneDef(zoneId);
    return this.state.players[seat].zones[zoneId] ?? fail('no-such-zone');
  }

  pile(seat: Seat, zoneId: string): Extract<ZoneState, { kind: 'pile' }> {
    const zone = this.zone(seat, zoneId);
    return zone.kind === 'pile' ? zone : fail('not-a-pile');
  }

  hand(seat: Seat): Extract<ZoneState, { kind: 'hand' }> {
    const def = this.state.profile.layout.zones.find((z) => z.kind === 'hand');
    const zone = def && this.state.players[seat].zones[def.id];
    return zone?.kind === 'hand' ? zone : fail('no-such-zone');
  }

  get deckZoneId(): string {
    return this.state.profile.layout.deckZoneId;
  }

  card(id: InstanceId): Card {
    return this.state.cards[id] ?? fail('no-such-card');
  }

  /** 現在看得到這張牌正面的玩家。 */
  seers(id: InstanceId): Seat[] {
    return SEATS.filter((v) => seesCard(this.state, id, v));
  }

  /** 找出操作者指定的牌；只能指定自己的牌。 */
  resolve(actor: Seat, ref: CardRef): InstanceId {
    if ('id' in ref) {
      if (this.card(ref.id).owner !== actor) fail('not-yours');
      return ref.id;
    }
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

  /** 找出一張在格位區或自由區的牌（可以是附屬牌）。 */
  onField(actor: Seat, ref: CardRef): { id: InstanceId; loc: Location } {
    const id = this.resolve(actor, ref);
    const loc = this.locate(id);
    if (loc.kind !== 'slots' && loc.kind !== 'free') fail('not-on-field');
    return { id, loc };
  }

  /** 把位置寫成紀錄用的格式。 */
  logPlace(loc: Location): LogPlace<LogCard> {
    const place: LogPlace<LogCard> = { seat: loc.seat, zone: loc.zoneId };
    if (loc.kind === 'pile' || loc.kind === 'hand') place.index = loc.index;
    if (loc.kind === 'slots') place.slot = loc.index;
    if (loc.host) place.under = this.logCard(loc.host, this.seers(loc.host));
    return place;
  }

  /** 記下一張牌，seenBy 是操作前看得到的玩家加上現在看得到的玩家。 */
  logCard(id: InstanceId, seenBefore: readonly Seat[]): LogCard {
    const card = this.card(id);
    const now = this.seers(id);
    const seenBy = SEATS.filter((v) => seenBefore.includes(v) || now.includes(v));
    return { id, owner: card.owner, cardId: card.cardId, name: card.name, seenBy };
  }

  /** 洗一個牌堆：打亂順序、換上新的實例識別碼、牌面回到牌堆預設，並結束對它的查看。 */
  shufflePile(seat: Seat, zoneId: string): void {
    const def = this.zoneDef(zoneId);
    const zone = this.pile(seat, zoneId);
    const old = new Set(zone.cards);
    zone.cards = shuffled(zone.cards, this.rng).map((oldId) => {
      const card = this.card(oldId);
      delete this.state.cards[oldId];
      const id = newInstanceId(this.rng, (c) => old.has(c) || c in this.state.cards);
      this.state.cards[id] = { ...card, id, face: def.face };
      return id;
    });
    if (this.state.looking[seat]?.zone === zoneId) this.state.looking[seat] = null;
  }

  /** 從牌庫最上面抽 count 張到手牌區，回傳抽到的牌和抽之前看得到它們的玩家。 */
  drawCards(seat: Seat, count: number): { ids: InstanceId[]; before: Seat[][] } {
    const deck = this.pile(seat, this.deckZoneId);
    const hand = this.hand(seat);
    if (deck.cards.length < count) fail('not-enough-cards');
    const ids = deck.cards.splice(0, count);
    const before = ids.map((id) => this.seers(id));
    for (const id of ids) this.card(id).face = 'owner';
    hand.cards.push(...ids);
    return { ids, before };
  }
}

interface Outcome {
  event: LogEvent<LogCard>;
  undoable: boolean;
}

function isPositiveInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0;
}

/** 操作後操作者有沒有看到原本看不到的牌。 */
function actorLearned(t: Table, actor: Seat, ids: InstanceId[], before: Seat[][]): boolean {
  return ids.some((id, i) => !before[i]!.includes(actor) && t.seers(id).includes(actor));
}

function draw(t: Table, actor: Seat, count: number): Outcome {
  if (!isPositiveInt(count)) fail('invalid');
  const { ids, before } = t.drawCards(actor, count);
  return {
    event: { type: 'draw', cards: ids.map((id, i) => t.logCard(id, before[i]!)) },
    undoable: false,
  };
}

function shuffle(t: Table, actor: Seat, zoneId: string): Outcome {
  t.shufflePile(actor, zoneId);
  const count = t.pile(actor, zoneId).cards.length;
  return { event: { type: 'shuffle', zone: zoneId, count }, undoable: false };
}

function flip(t: Table, actor: Seat, ref: CardRef): Outcome {
  const id = t.resolve(actor, ref);
  const loc = t.locate(id);
  if (loc.kind === 'hand' && !loc.host) fail('hand-face-fixed');
  const card = t.card(id);
  const before = t.seers(id);
  card.face = card.face === 'both' ? 'none' : 'both';
  return {
    event: { type: 'flip', card: t.logCard(id, before), place: t.logPlace(loc), face: card.face },
    undoable: !actorLearned(t, actor, [id], [before]),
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

/** 檢查目的地是否合格。 */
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
  const before = moving.map((m) => t.seers(m));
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
    undoable: !actorLearned(t, actor, moving, before),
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
    event: { type: 'rotate', card: t.logCard(id, []), place: t.logPlace(loc), rotation },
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
  const before = moving.map((m) => t.seers(m));
  const hostSeen = t.seers(hostId);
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
    undoable: !actorLearned(t, actor, moving, before),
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

function counter(t: Table, actor: Seat, ref: CardRef, value: number | null): Outcome {
  const { id, loc } = t.onField(actor, ref);
  if (value !== null && !Number.isSafeInteger(value)) fail('invalid');
  const card = t.card(id);
  const fromValue = card.counter;
  card.counter = value;
  return {
    event: {
      type: 'counter',
      card: t.logCard(id, []),
      place: t.logPlace(loc),
      from: fromValue,
      to: value,
    },
    undoable: true,
  };
}

const MARKER_NAME_MAX = 20;

function addMarker(t: Table, actor: Seat, ref: CardRef, marker: Marker): Outcome {
  const { id, loc } = t.onField(actor, ref);
  const name = typeof marker?.name === 'string' ? marker.name.trim() : '';
  if (name === '' || [...name].length > MARKER_NAME_MAX || typeof marker.color !== 'string') {
    fail('invalid');
  }
  const added = { name, color: marker.color };
  t.card(id).markers.push(added);
  return {
    event: {
      type: 'marker',
      card: t.logCard(id, []),
      place: t.logPlace(loc),
      marker: added,
      added: true,
    },
    undoable: true,
  };
}

function removeMarker(t: Table, actor: Seat, ref: CardRef, index: number): Outcome {
  const { id, loc } = t.onField(actor, ref);
  const card = t.card(id);
  const removed = Number.isInteger(index) ? card.markers[index] : undefined;
  if (!removed) fail('invalid');
  card.markers.splice(index, 1);
  return {
    event: {
      type: 'marker',
      card: t.logCard(id, []),
      place: t.logPlace(loc),
      marker: removed,
      added: false,
    },
    undoable: true,
  };
}

function die(t: Table, sides: number): Outcome {
  if (!Number.isInteger(sides) || sides < 2 || sides > 100) fail('invalid');
  return { event: { type: 'die', sides, result: t.rng.int(sides) + 1 }, undoable: false };
}

function randomReveal(t: Table, actor: Seat): Outcome {
  const hand = t.hand(actor);
  if (hand.cards.length === 0) fail('empty-hand');
  const id = hand.cards[t.rng.int(hand.cards.length)]!;
  return { event: { type: 'randomReveal', card: t.logCard(id, SEATS) }, undoable: false };
}

function look(t: Table, actor: Seat, zoneId: string, count: number | undefined): Outcome {
  const pile = t.pile(actor, zoneId);
  const all = count === undefined;
  if (!all && !isPositiveInt(count)) fail('invalid');
  if (!all && pile.cards.length < count) fail('not-enough-cards');
  const ids = all ? pile.cards.slice() : pile.cards.slice(0, count);
  const before = ids.map((id) => t.seers(id));
  t.state.looking[actor] = { zone: zoneId, ids };
  return {
    event: {
      type: 'look',
      zone: zoneId,
      count: ids.length,
      all,
      cards: all ? [] : ids.map((id, i) => t.logCard(id, before[i]!)),
    },
    undoable: false,
  };
}

function stopLooking(t: Table, actor: Seat): Outcome {
  const current = t.state.looking[actor];
  if (!current) fail('not-looking');
  t.state.looking[actor] = null;
  return { event: { type: 'stopLooking', zone: current.zone }, undoable: false };
}

function mulligan(t: Table, actor: Seat): Outcome {
  const hand = t.hand(actor);
  const deck = t.pile(actor, t.deckZoneId);
  const count = hand.cards.length;
  const deckFace = t.zoneDef(t.deckZoneId).face;
  for (const id of hand.cards) resetForStack(t.card(id), deckFace);
  deck.cards.push(...hand.cards.splice(0));
  t.shufflePile(actor, t.deckZoneId);
  const { ids, before } = t.drawCards(actor, count);
  return {
    event: { type: 'mulligan', count, cards: ids.map((id, i) => t.logCard(id, before[i]!)) },
    undoable: false,
  };
}

function endTurn(t: Table, actor: Seat): Outcome {
  if (t.state.turn.active !== actor) fail('not-your-turn');
  const next: Seat = actor === 0 ? 1 : 0;
  t.state.turn = { number: t.state.turn.number + 1, active: next };
  return { event: { type: 'endTurn', turn: t.state.turn.number, next }, undoable: true };
}

function deal(t: Table, actor: Seat, count: number, zoneId: string, faceOpt?: Face): Outcome {
  if (!isPositiveInt(count) || zoneId === t.deckZoneId) fail('invalid');
  const def = t.zoneDef(zoneId);
  const zone = t.zone(actor, zoneId);
  if (zone.kind === 'hand' && faceOpt !== undefined && faceOpt !== 'owner') fail('hand-face-fixed');
  const face: Face = zone.kind === 'hand' ? 'owner' : (faceOpt ?? def.face);
  const emptySlots =
    zone.kind === 'slots' ? zone.slots.flatMap((c, i) => (c === null ? [i] : [])) : [];
  if (zone.kind === 'slots' && emptySlots.length < count) fail('no-room');
  const deck = t.pile(actor, t.deckZoneId);
  if (deck.cards.length < count) fail('not-enough-cards');

  const dealt = deck.cards.splice(0, count);
  const before = dealt.map((id) => t.seers(id));
  dealt.forEach((id, i) => {
    t.card(id).face = face;
    if (zone.kind === 'pile') zone.cards.unshift(id);
    else if (zone.kind === 'hand') zone.cards.push(id);
    else if (zone.kind === 'slots') zone.slots[emptySlots[i]!] = id;
    else zone.cards.push({ id, x: (i + 1) / (count + 1), y: 0.5 });
  });
  return {
    event: {
      type: 'deal',
      zone: zoneId,
      face,
      cards: dealt.map((id, i) => t.logCard(id, before[i]!)),
    },
    undoable: !actorLearned(t, actor, dealt, before),
  };
}

function undo(t: Table, actor: Seat): Outcome {
  if (!canUndo(t.state, actor)) fail('cannot-undo');
  const { seq, players, cards, turn, looking, claim } = t.state.undo!;
  Object.assign(t.state, { players, cards, turn, looking, claim });
  return { event: { type: 'undo', seq }, undoable: false };
}

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

function concede(t: Table, actor: Seat): Outcome {
  const result: GameResult = { winner: other(actor), reason: 'concede' };
  t.state.result = result;
  t.state.claim = null;
  return { event: { type: 'concede', result }, undoable: false };
}

function claimWin(t: Table, actor: Seat): Outcome {
  if (t.state.claim) fail('claim-pending');
  t.state.claim = { by: actor };
  return { event: { type: 'claimWin' }, undoable: true };
}

function answerClaim(t: Table, actor: Seat, accept: boolean): Outcome {
  const claim = t.state.claim;
  if (!claim || claim.by === actor) fail('no-claim');
  const result: GameResult | null = accept === true ? { winner: claim.by, reason: 'claim' } : null;
  t.state.claim = null;
  t.state.result = result;
  return { event: { type: 'answerClaim', accept: accept === true, result }, undoable: false };
}

function forfeitOp(t: Table, actor: Seat): Outcome {
  const result: GameResult = { winner: other(actor), reason: 'forfeit' };
  t.state.result = result;
  t.state.claim = null;
  return { event: { type: 'forfeit', result }, undoable: false };
}

/** 伺服器代替玩家執行的操作，玩家不能自己送出。 */
type SystemOperation = { type: 'forfeit' };

function run(t: Table, actor: Seat, op: Operation | SystemOperation): Outcome {
  switch (op.type) {
    case 'draw':
      return draw(t, actor, op.count);
    case 'shuffle':
      return shuffle(t, actor, op.zone);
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
    case 'counter':
      return counter(t, actor, op.card, op.value);
    case 'addMarker':
      return addMarker(t, actor, op.card, op.marker);
    case 'removeMarker':
      return removeMarker(t, actor, op.card, op.index);
    case 'coin':
      return {
        event: { type: 'coin', result: t.rng.int(2) === 0 ? 'heads' : 'tails' },
        undoable: false,
      };
    case 'die':
      return die(t, op.sides);
    case 'randomReveal':
      return randomReveal(t, actor);
    case 'look':
      return look(t, actor, op.zone, op.count);
    case 'stopLooking':
      return stopLooking(t, actor);
    case 'mulligan':
      return mulligan(t, actor);
    case 'endTurn':
      return endTurn(t, actor);
    case 'deal':
      return deal(t, actor, op.count, op.zone, op.face);
    case 'undo':
      return undo(t, actor);
    case 'concede':
      return concede(t, actor);
    case 'claimWin':
      return claimWin(t, actor);
    case 'answerClaim':
      return answerClaim(t, actor, op.accept);
    case 'forfeit':
      return forfeitOp(t, actor);
    default:
      return fail('invalid');
  }
}

function snapshotOf(state: TableState, seq: number): UndoSnapshot {
  const { players, cards, turn, looking, claim } = state;
  return JSON.parse(JSON.stringify({ seq, players, cards, turn, looking, claim })) as UndoSnapshot;
}

function applyAny(
  state: TableState,
  actor: Seat,
  op: Operation | SystemOperation,
  rng: Rng,
): ApplyResult {
  if (state.result) return { ok: false, error: { code: 'game-over' } };
  const draft = JSON.parse(JSON.stringify(state)) as TableState;
  try {
    const { event, undoable } = run(new Table(draft, rng), actor, op);
    const entry = { seq: draft.log.length + 1, actor, event, undoable };
    draft.log.push(entry);
    draft.undo = undoable ? snapshotOf(state, entry.seq) : null;
    return { ok: true, state: draft, entry: JSON.parse(JSON.stringify(entry)) };
  } catch (e) {
    if (e instanceof OpFailure) return { ok: false, error: { code: e.code } };
    throw e;
  }
}

/**
 * 套用一位玩家的操作。成功時回傳新的牌桌和這筆紀錄，原本的牌桌不變；
 * 失敗時回傳原因，什麼都不改。對局結束後一律拒絕。
 */
export function apply(state: TableState, actor: Seat, op: Operation, rng: Rng): ApplyResult {
  return applyAny(state, actor, op, rng);
}

const NO_RNG: Rng = {
  int() {
    throw new Error('這個操作不該用到亂數');
  },
};

/** 斷線超過時限：由伺服器代替這位玩家棄權，視同認輸。 */
export function forfeit(state: TableState, seat: Seat): ApplyResult {
  return applyAny(state, seat, { type: 'forfeit' }, NO_RNG);
}

export type SetupResult =
  { ok: true; state: TableState } | { ok: false; error: { code: OpErrorCode } };

function stepOp(step: SetupStep, deckZoneId: string): Operation {
  switch (step.kind) {
    case 'shuffle':
      return { type: 'shuffle', zone: deckZoneId };
    case 'draw':
      return { type: 'draw', count: step.count };
    case 'deal':
      return { type: 'deal', count: step.count, zone: step.zoneId, face: step.face };
  }
}

/**
 * 執行開局程序：依設定檔的步驟，每一步先攻方先做、後攻方再做。
 * 開局程序的紀錄都不能撤回。任何一步失敗就回傳原因，牌桌不變。
 */
export function runSetup(state: TableState, rng: Rng, first: Seat): SetupResult {
  let current: TableState = { ...state, turn: { number: 1, active: first } };
  for (const step of state.profile.setup) {
    for (const seat of [first, other(first)]) {
      const result = apply(current, seat, stepOp(step, state.profile.layout.deckZoneId), rng);
      if (!result.ok) return result;
      current = result.state;
    }
  }
  const setupFrom = state.log.length;
  current.log.forEach((entry, i) => {
    if (i >= setupFrom) entry.undoable = false;
  });
  return { ok: true, state: { ...current, undo: null } };
}

/** 房間比分：勝方加一。 */
export function addWin(score: readonly [number, number], winner: Seat): [number, number] {
  return winner === 0 ? [score[0] + 1, score[1]] : [score[0], score[1] + 1];
}
