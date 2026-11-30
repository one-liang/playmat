import { describe, expect, it } from 'vitest';
import type { CardRecord } from '../collection/types';
import { BASIC_PROFILE } from '../profiles/builtin';
import type { CollectionManifest } from './format';
import { planCollectionMerge, type StoreSnapshot } from './merge';

const hash = (c: string) => c.repeat(64);

function card(id: string, image: string, source = image, time = 1): CardRecord {
  return {
    id,
    name: id,
    tags: [],
    note: '',
    imageId: hash(image),
    sourceHash: hash(source),
    width: 600,
    height: 838,
    createdAt: time,
    updatedAt: time,
  };
}

const empty: StoreSnapshot = { cards: [], decks: [], profiles: [], imageIds: new Set() };

function manifest(cards: CardRecord[], deckCards: { cardId: string; count: number }[]) {
  return {
    type: 'playmat-collection',
    version: 1,
    exportedAt: 0,
    cards,
    decks: [
      {
        id: 'deck',
        name: '牌組',
        profileId: BASIC_PROFILE.id,
        back: null,
        cards: deckCards,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    profiles: [],
    images: [],
  } satisfies CollectionManifest;
}

describe('planCollectionMerge', () => {
  it('卡片識別碼被收藏裡另一張卡片用掉時換新的，牌組跟著換', () => {
    const snapshot = { ...empty, cards: [card('x', 'a')], imageIds: new Set([hash('a')]) };
    const plan = planCollectionMerge(
      snapshot,
      manifest([card('x', 'b')], [{ cardId: 'x', count: 2 }]),
      () => 'new-id',
    );
    expect(plan.cards.map((c) => [c.id, c.imageId])).toEqual([['new-id', hash('b')]]);
    expect(plan.decks[0]!.cards).toEqual([{ cardId: 'new-id', count: 2 }]);
    expect(plan.imageIds).toEqual([hash('b')]);
  });

  it('同一個原始圖檔也算同一張；兩張對到同一張時張數加在一起', () => {
    const snapshot = { ...empty, cards: [card('local', 'a', 's')], imageIds: new Set([hash('a')]) };
    const plan = planCollectionMerge(
      snapshot,
      manifest(
        [card('p', 'a'), card('q', 'b', 's')],
        [
          { cardId: 'p', count: 1 },
          { cardId: 'q', count: 2 },
        ],
      ),
    );
    expect(plan.added.cards).toBe(0);
    expect(plan.imageIds).toEqual([]);
    expect(plan.decks[0]!.cards).toEqual([{ cardId: 'local', count: 3 }]);
  });
});
