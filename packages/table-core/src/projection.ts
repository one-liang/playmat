import type {
  Card,
  CardView,
  HiddenPileCardView,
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
  };
}
