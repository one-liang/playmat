import { canUndo, isLookedAt, seesCard } from './rules';
import type {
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
  if (!seesCard(state, id, viewer)) return { hidden: true, ...shared };
  return { hidden: false, ...shared, cardId: card.cardId, name: card.name };
}

function pileCardView(
  state: TableState,
  id: string,
  viewer: Seat,
): VisibleCardView | HiddenPileCardView {
  const card = state.cards[id]!;
  if (!seesCard(state, id, viewer)) return { hidden: true, owner: card.owner };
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
    case 'look':
    case 'mulligan':
    case 'deal':
      return { ...event, cards: event.cards.map(card) };
    case 'shuffle':
    case 'coin':
    case 'die':
    case 'stopLooking':
    case 'endTurn':
    case 'undo':
    case 'claimWin':
      return { ...event };
    case 'concede':
    case 'forfeit':
      return { ...event, result: { ...event.result } };
    case 'answerClaim':
      return { ...event, result: event.result ? { ...event.result } : null };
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
    case 'counter':
      return { ...event, card: card(event.card), place: place(event.place) };
    case 'marker':
      return {
        ...event,
        card: card(event.card),
        place: place(event.place),
        marker: { ...event.marker },
      };
    case 'attach':
      return { ...event, card: card(event.card), from: place(event.from), host: card(event.host) };
    case 'randomReveal':
      return { ...event, card: card(event.card) };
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
  const players = state.players.map((p, seat): PlayerSideView => {
    const look = state.looking[seat];
    return {
      name: p.name,
      back: p.back,
      zones: Object.fromEntries(
        Object.entries(p.zones).map(([id, z]) => [id, zoneView(state, z, viewer)]),
      ),
      looking: look
        ? {
            zone: look.zone,
            count: look.ids.filter((id) => isLookedAt(state, id, seat as Seat)).length,
          }
        : null,
    };
  }) as [PlayerSideView, PlayerSideView];

  return {
    viewer,
    profile: JSON.parse(JSON.stringify(state.profile)) as PlayerView['profile'],
    players,
    turn: { ...state.turn },
    log: state.log.map((e) => projectEntry(e, viewer)),
    canUndo: canUndo(state, viewer),
    claim: state.claim ? { ...state.claim } : null,
    result: state.result ? { ...state.result } : null,
  };
}

/**
 * 這位玩家看過哪些屬於 owner 的卡圖：現在看得到正面的牌、紀錄裡當時看得到的牌，再加上 owner 的牌背。
 * 伺服器依這份清單決定能不能把對手的卡圖給這位玩家，沒看過的一律不給。
 */
export function seenImages(state: TableState, viewer: Seat, owner: Seat): Set<string> {
  const seen = new Set<string>();
  const back = state.players[owner].back;
  if (back) seen.add(back);
  for (const card of Object.values(state.cards)) {
    if (card.owner === owner && seesCard(state, card.id, viewer)) seen.add(card.cardId);
  }
  const visit = (card: LogCard) => {
    if (card.owner === owner && card.seenBy.includes(viewer)) seen.add(card.cardId);
    return card;
  };
  for (const entry of state.log) {
    mapLogEvent(entry.event, visit, (place) => {
      if (place.under) visit(place.under);
      return place;
    });
  }
  return seen;
}
