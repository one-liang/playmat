import { validateLayout } from './profile';
import { newInstanceId, type Rng } from './rng';
import type {
  Card,
  PlayerInput,
  PlayerState,
  Seat,
  TableProfile,
  TableState,
  ZoneDef,
  ZoneState,
} from './types';

function emptyZone(zone: ZoneDef): ZoneState {
  switch (zone.kind) {
    case 'pile':
      return { kind: 'pile', cards: [] };
    case 'hand':
      return { kind: 'hand', cards: [] };
    case 'slots':
      return { kind: 'slots', slots: Array.from({ length: zone.slots ?? 0 }, () => null) };
    case 'free':
      return { kind: 'free', cards: [] };
  }
}

/**
 * 從雙方的牌組建立牌桌：每張牌一個實例，依牌組順序放進擁有者的牌庫。
 * 開局程序（洗牌、抽牌）另外執行。
 */
export function createTable(
  profile: TableProfile,
  players: [PlayerInput, PlayerInput],
  rng: Rng,
): TableState {
  const { layout } = profile;
  const problems = validateLayout(layout);
  if (problems.length > 0) {
    throw new Error(`設定檔的版面不合格，牌庫或區域有問題：${JSON.stringify(problems)}`);
  }
  const deckDef = layout.zones.find((z) => z.id === layout.deckZoneId)!;
  const cards: Record<string, Card> = {};

  const sides = players.map((input, i): PlayerState => {
    const owner = i as Seat;
    const zones: Record<string, ZoneState> = {};
    for (const zone of layout.zones) zones[zone.id] = emptyZone(zone);

    const deck: string[] = [];
    for (const entry of input.cards) {
      for (let n = 0; n < entry.count; n++) {
        const id = newInstanceId(rng, (candidate) => candidate in cards);
        cards[id] = {
          id,
          owner,
          cardId: entry.cardId,
          name: entry.name,
          face: deckDef.face,
          rotation: 0,
          counter: null,
          markers: [],
          attached: [],
        };
        deck.push(id);
      }
    }
    zones[layout.deckZoneId] = { kind: 'pile', cards: deck };
    return { name: input.name, back: input.back, zones };
  }) as [PlayerState, PlayerState];

  return {
    profile,
    players: sides,
    cards,
    turn: { number: 1, active: 0 },
    log: [],
    looking: [null, null],
    undo: null,
    claim: null,
    result: null,
  };
}
