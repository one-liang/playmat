import { describe, expect, it } from 'vitest';
import { alice, bob, testProfile } from './fixtures';
import {
  createTable,
  projectFor,
  seededRng,
  type Face,
  type Seat,
  type TableState,
  type ZoneView,
} from './index';

/**
 * 測試用：把某位玩家牌庫最上面的牌直接搬到指定區域並設定牌面狀態。
 * 操作要到 T05 才有，這裡先直接改純資料來布置牌桌。
 */
function place(state: TableState, seat: Seat, zoneId: string, face: Face, count = 1): string[] {
  const deck = state.players[seat].zones.deck;
  const zone = state.players[seat].zones[zoneId];
  if (deck?.kind !== 'pile' || !zone) throw new Error('bad fixture');
  const ids = deck.cards.splice(0, count);
  for (const id of ids) {
    state.cards[id]!.face = face;
    if (zone.kind === 'pile' || zone.kind === 'hand') zone.cards.push(id);
    else if (zone.kind === 'free') zone.cards.push({ id, x: 0.5, y: 0.25 });
    else zone.slots[zone.slots.indexOf(null)] = id;
  }
  return ids;
}

function table(): TableState {
  return createTable(testProfile, [alice, bob], seededRng(3));
}

function zone(view: ReturnType<typeof projectFor>, seat: Seat, id: string): ZoneView {
  const z = view.players[seat].zones[id];
  if (!z) throw new Error(`no zone ${id}`);
  return z;
}

describe('依玩家投影：雙方可見', () => {
  it('棄牌區正面朝上的牌，雙方都看得到卡名和卡圖', () => {
    const state = table();
    const [id] = place(state, 0, 'discard', 'both');
    const card = state.cards[id!]!;

    for (const viewer of [0, 1] as const) {
      const discard = zone(projectFor(state, viewer), 0, 'discard');
      expect(discard).toEqual({
        kind: 'pile',
        cards: [
          expect.objectContaining({
            hidden: false,
            id,
            cardId: card.cardId,
            name: card.name,
          }),
        ],
      });
    }
  });

  it('自由區正面朝上的牌，雙方都看得到，也看得到位置', () => {
    const state = table();
    const [id] = place(state, 1, 'field', 'both');
    for (const viewer of [0, 1] as const) {
      const field = zone(projectFor(state, viewer), 1, 'field');
      expect(field).toEqual({
        kind: 'free',
        cards: [{ card: expect.objectContaining({ hidden: false, id }), x: 0.5, y: 0.25 }],
      });
    }
  });
});

describe('依玩家投影：只有擁有者可見', () => {
  it('手牌只有擁有者看得到正面', () => {
    const state = table();
    const [id] = place(state, 0, 'hand', 'owner');
    const card = state.cards[id!]!;

    const own = zone(projectFor(state, 0), 0, 'hand');
    expect(own).toEqual({
      kind: 'hand',
      cards: [expect.objectContaining({ hidden: false, cardId: card.cardId, name: card.name })],
    });
  });

  it('對手只看得到手牌的牌背和位置，不帶卡名或卡圖識別碼', () => {
    const state = table();
    const [id] = place(state, 0, 'hand', 'owner');

    const theirs = zone(projectFor(state, 1), 0, 'hand');
    expect(theirs).toEqual({
      kind: 'hand',
      cards: [
        {
          hidden: true,
          id,
          owner: 0,
          face: 'owner',
          rotation: 0,
          counter: null,
          markers: [],
          attached: [],
        },
      ],
    });
  });

  it('格位區裡只有擁有者可見的牌，對手看不到正面', () => {
    const state = table();
    place(state, 1, 'secret', 'owner');

    const own = zone(projectFor(state, 1), 1, 'secret');
    const theirs = zone(projectFor(state, 0), 1, 'secret');
    expect(own.kind === 'slots' && own.slots[0]).toMatchObject({ hidden: false });
    expect(theirs.kind === 'slots' && theirs.slots).toEqual([
      expect.objectContaining({ hidden: true }),
      null,
    ]);
    expect(theirs.kind === 'slots' && theirs.slots[0]).not.toHaveProperty('name');
    expect(theirs.kind === 'slots' && theirs.slots[0]).not.toHaveProperty('cardId');
  });
});

describe('依玩家投影：沒有人可見', () => {
  it('牌庫的牌雙方都看不到，連實例識別碼都不給，只剩張數', () => {
    const state = table();
    for (const viewer of [0, 1] as const) {
      const deck = zone(projectFor(state, viewer), 0, 'deck');
      expect(deck).toEqual({
        kind: 'pile',
        cards: Array.from({ length: 6 }, () => ({ hidden: true, owner: 0 })),
      });
    }
  });

  it('背面朝上放在格位區的牌，連擁有者也看不到正面，但看得到位置', () => {
    const state = table();
    const [id] = place(state, 0, 'row', 'none');
    for (const viewer of [0, 1] as const) {
      const row = zone(projectFor(state, viewer), 0, 'row');
      expect(row.kind === 'slots' && row.slots).toEqual([
        expect.objectContaining({ hidden: true, id, face: 'none' }),
        null,
        null,
      ]);
    }
  });

  it('牌堆裡正反面混在一起時，各張分別判斷', () => {
    const state = table();
    const [up] = place(state, 0, 'prizes', 'both');
    place(state, 0, 'prizes', 'none');
    const prizes = zone(projectFor(state, 1), 0, 'prizes');
    expect(prizes).toEqual({
      kind: 'pile',
      cards: [expect.objectContaining({ hidden: false, id: up }), { hidden: true, owner: 0 }],
    });
  });
});

describe('依玩家投影：附屬牌與牌上的東西', () => {
  it('附屬牌各自依牌面狀態投影', () => {
    const state = table();
    const [host] = place(state, 0, 'row', 'both');
    const deck = state.players[0].zones.deck;
    if (deck?.kind !== 'pile') throw new Error();
    const under = deck.cards.shift()!;
    state.cards[under]!.face = 'none';
    state.cards[host!]!.attached.push(under);

    const row = zone(projectFor(state, 1), 0, 'row');
    const shown = row.kind === 'slots' ? row.slots[0] : null;
    expect(shown).toMatchObject({ hidden: false, id: host });
    expect(shown?.attached).toEqual([expect.objectContaining({ hidden: true, id: under })]);
    expect(shown?.attached[0]).not.toHaveProperty('name');
  });

  it('背面朝上的牌上的計數器、標記和旋轉，雙方都看得到', () => {
    const state = table();
    const [id] = place(state, 0, 'row', 'none');
    Object.assign(state.cards[id!]!, {
      rotation: 90,
      counter: 3,
      markers: [{ name: '中毒', color: '#4cc38a' }],
    });
    const row = zone(projectFor(state, 1), 0, 'row');
    expect(row.kind === 'slots' && row.slots[0]).toMatchObject({
      hidden: true,
      rotation: 90,
      counter: 3,
      markers: [{ name: '中毒', color: '#4cc38a' }],
    });
  });
});

describe('依玩家投影：整體', () => {
  it('對手的投影裡完全找不到自己看不到的牌的卡名或卡圖識別碼', () => {
    const state = table();
    place(state, 0, 'hand', 'owner', 2);
    place(state, 0, 'row', 'none');
    place(state, 0, 'secret', 'owner');
    const hiddenToBob = Object.values(state.cards).filter((c) => c.owner === 0);

    const json = JSON.stringify(projectFor(state, 1));
    for (const card of hiddenToBob) {
      expect(json).not.toContain(card.cardId);
      expect(json).not.toContain(card.name);
    }
  });

  it('投影帶有雙方暱稱、牌背、回合與設定檔', () => {
    const view = projectFor(table(), 1);
    expect(view.viewer).toBe(1);
    expect(view.players.map((p) => [p.name, p.back])).toEqual([
      ['小安', 'back-alice'],
      ['阿博', null],
    ]);
    expect(view.turn).toEqual({ number: 1, active: 0 });
    expect(view.profile.id).toBe('test');
  });

  it('投影不會跟著之後的狀態變化而改變', () => {
    const state = table();
    const view = projectFor(state, 0);
    place(state, 0, 'discard', 'both');
    expect(zone(view, 0, 'discard')).toEqual({ kind: 'pile', cards: [] });
  });
});
