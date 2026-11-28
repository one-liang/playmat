import type {
  Card,
  CardView,
  HiddenPileCardView,
  LogCard,
  LogCardView,
  LogEntry,
  LogEntryView,
  LogEvent,
  LogPlace,
  PlayerSideView,
  PlayerView,
  Seat,
  TableState,
  VisibleCardView,
  ZoneState,
  ZoneView,
} from './types';

/** 這位玩家看不看得到這張牌的正面。 */
export function canSee(card: Pick<Card, 'face' | 'owner'>, viewer: Seat): boolean {
  return card.face === 'both' || (card.face === 'owner' && card.owner === viewer);
}

function cardView(state: TableState, id: string, viewer: Seat): CardView {
  const card = state.cards[id]!;
  const shared = {
    id: card.id,
    owner: card.owner,
    face: card.face,
    rotation: card.rotation,
    counter: card.counter,
    markers: card.markers.map((m) => ({ ...m })),
    attached: card.attached.map((a) => cardView(state, a, viewer)),
  };
  if (!canSee(card, viewer)) return { hidden: true, ...shared };
  return { hidden: false, ...shared, cardId: card.cardId, name: card.name };
}

function pileCardView(
  state: TableState,
  id: string,
  viewer: Seat,
): VisibleCardView | HiddenPileCardView {
  const card = state.cards[id]!;
  if (!canSee(card, viewer)) return { hidden: true, owner: card.owner };
  return cardView(state, id, viewer) as VisibleCardView;
}

function zoneView(state: TableState, zone: ZoneState, viewer: Seat): ZoneView {
  switch (zone.kind) {
    case 'pile':
      return { kind: 'pile', cards: zone.cards.map((id) => pileCardView(state, id, viewer)) };
    case 'hand':
      return { kind: 'hand', cards: zone.cards.map((id) => cardView(state, id, viewer)) };
    case 'slots':
      return {
        kind: 'slots',
        slots: zone.slots.map((id) => (id === null ? null : cardView(state, id, viewer))),
      };
    case 'free':
      return {
        kind: 'free',
        cards: zone.cards.map((p) => ({ card: cardView(state, p.id, viewer), x: p.x, y: p.y })),
      };
  }
}

function logCardView(card: LogCard, viewer: Seat): LogCardView {
  if (!card.seenBy.includes(viewer)) return { hidden: true, owner: card.owner };
  return { hidden: false, id: card.id, owner: card.owner, cardId: card.cardId, name: card.name };
}

function placeView(place: LogPlace<LogCard>, viewer: Seat): LogPlace<LogCardView> {
  const { under, ...rest } = place;
  return under ? { ...rest, under: logCardView(under, viewer) } : { ...rest };
}

/** 把紀錄裡每一張牌換成另一種表示方式。 */
export function mapLogEvent<A, B>(
  event: LogEvent<A>,
  card: (c: A) => B,
  place: (p: LogPlace<A>) => LogPlace<B>,
): LogEvent<B> {
  switch (event.type) {
    case 'draw':
    case 'reveal':
      return { ...event, cards: event.cards.map(card) };
    case 'shuffle':
      return { ...event };
    case 'move':
      return {
        ...event,
        card: card(event.card),
        attached: event.attached.map(card),
        from: place(event.from),
        to: place(event.to),
      };
    case 'flip':
    case 'rotate':
      return { ...event, card: card(event.card), place: place(event.place) };
    case 'attach':
      return { ...event, card: card(event.card), from: place(event.from), host: card(event.host) };
  }
}

/** 依玩家投影一筆紀錄：當時看不到的牌只留下是誰的牌。 */
export function projectEntry(entry: LogEntry, viewer: Seat): LogEntryView {
  return {
    seq: entry.seq,
    actor: entry.actor,
    event: mapLogEvent(
      entry.event,
      (c) => logCardView(c, viewer),
      (p) => placeView(p, viewer),
    ),
  };
}

/**
 * 依玩家投影：只留下這位玩家看得到的內容。
 * 看不到正面的牌不帶卡名和卡圖識別碼；牌堆裡看不到的牌連實例識別碼都不給。
 * 回傳的是新的物件，之後狀態再怎麼變都不會影響它。
 */
export function projectFor(state: TableState, viewer: Seat): PlayerView {
  const players = state.players.map((p): PlayerSideView => ({
    name: p.name,
    back: p.back,
    zones: Object.fromEntries(
      Object.entries(p.zones).map(([id, z]) => [id, zoneView(state, z, viewer)]),
    ),
  })) as [PlayerSideView, PlayerSideView];

  return {
    viewer,
    profile: JSON.parse(JSON.stringify(state.profile)) as PlayerView['profile'],
    players,
    turn: { ...state.turn },
    log: state.log.map((e) => projectEntry(e, viewer)),
  };
}
