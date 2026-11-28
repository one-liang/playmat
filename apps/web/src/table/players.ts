import type { PlayerInput } from '@playmat/table-core';
import type { CardRecord, DeckRecord } from '../collection/types';

export type PlayersResult =
  | { ok: true; players: [PlayerInput, PlayerInput] }
  | { ok: false; reason: 'missing-deck' }
  | { ok: false; reason: 'empty-deck'; deck: string };

/** 把選好的兩副牌組換成牌桌要的玩家資料；收藏裡已經刪掉的卡片略過。 */
export function buildPlayers(
  deckIds: readonly [string, string],
  names: readonly [string, string],
  decks: readonly DeckRecord[],
  cardsById: ReadonlyMap<string, CardRecord>,
): PlayersResult {
  const players: PlayerInput[] = [];
  for (const i of [0, 1] as const) {
    const deck = decks.find((d) => d.id === deckIds[i]);
    if (!deck) return { ok: false, reason: 'missing-deck' };
    const cards = deck.cards.flatMap((c) => {
      const card = cardsById.get(c.cardId);
      return card && c.count > 0 ? [{ cardId: card.id, name: card.name, count: c.count }] : [];
    });
    if (cards.length === 0) return { ok: false, reason: 'empty-deck', deck: deck.name };
    players.push({ name: names[i].trim() || names[i], back: deck.back, cards });
  }
  return { ok: true, players: players as [PlayerInput, PlayerInput] };
}
