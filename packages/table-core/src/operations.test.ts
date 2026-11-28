import { describe, expect, it } from 'vitest';
import { apply, seededRng, type TableState } from './index';
import { act, free, ids, lastLog, rejected, slots, start, withHand } from './test-helpers';

describe('抽牌', () => {
  it('從牌庫最上面依序拿到手牌區的最右邊', () => {
    const before = start();
    const top2 = ids(before, 0, 'deck').slice(0, 2);
    const { state } = act(before, 0, { type: 'draw', count: 2 });

    expect(ids(state, 0, 'hand')).toEqual(top2);
    expect(ids(state, 0, 'deck')).toHaveLength(4);
    expect(top2.map((id) => state.cards[id]!.face)).toEqual(['owner', 'owner']);
  });

  it('自己的紀錄看得到抽到哪幾張，對手的紀錄只看得到張數', () => {
    const before = start();
    const [first] = ids(before, 0, 'deck');
    const { state } = act(before, 0, { type: 'draw', count: 1 });

    expect(lastLog(state, 0)).toEqual({
      seq: 1,
      actor: 0,
      event: {
        type: 'draw',
        cards: [
          {
            hidden: false,
            id: first,
            owner: 0,
            cardId: state.cards[first!]!.cardId,
            name: state.cards[first!]!.name,
          },
        ],
      },
    });
    expect(lastLog(state, 1)).toEqual({
      seq: 1,
      actor: 0,
      event: { type: 'draw', cards: [{ hidden: true, owner: 0 }] },
    });
  });

  it('牌庫的牌不夠時拒絕，牌桌不變', () => {
    const before = start();
    const result = apply(before, 0, { type: 'draw', count: 7 }, seededRng(1));
    expect(result).toEqual({ ok: false, error: { code: 'not-enough-cards' } });
    expect(ids(before, 0, 'deck')).toHaveLength(6);
  });

  it('套用操作回傳新的牌桌，原本的牌桌不變', () => {
    const before = start();
    act(before, 0, { type: 'draw', count: 3 });
    expect(ids(before, 0, 'hand')).toEqual([]);
    expect(before.log).toEqual([]);
  });

  it('抽牌讓自己看到隱藏資訊，不能撤回', () => {
    const { entry } = act(start(), 0, { type: 'draw', count: 1 });
    expect(entry.undoable).toBe(false);
  });

  it('張數必須是正整數', () => {
    for (const count of [0, -1, 1.5]) {
      expect(apply(start(), 0, { type: 'draw', count }, seededRng(1))).toEqual({
        ok: false,
        error: { code: 'invalid' },
      });
    }
  });
});

function cardIdsOf(state: TableState, list: string[]): string[] {
  return list.map((id) => state.cards[id]!.cardId).sort();
}

describe('洗牌', () => {
  it('洗完牌庫裡還是同樣的牌，順序由亂數決定，同一個種子結果相同', () => {
    const before = start();
    const a = apply(before, 0, { type: 'shuffle', zone: 'deck' }, seededRng(11));
    const b = apply(before, 0, { type: 'shuffle', zone: 'deck' }, seededRng(11));
    if (!a.ok || !b.ok) throw new Error();
    expect(cardIdsOf(a.state, ids(a.state, 0, 'deck'))).toEqual(
      cardIdsOf(before, ids(before, 0, 'deck')),
    );
    expect(a.state).toEqual(b.state);
  });

  it('洗完每張牌都換上新的實例識別碼，之前看過的識別碼追蹤不到', () => {
    const before = start();
    const old = new Set(ids(before, 0, 'deck'));
    const { state } = act(before, 0, { type: 'shuffle', zone: 'deck' });
    const fresh = ids(state, 0, 'deck');
    expect(fresh.some((id) => old.has(id))).toBe(false);
    for (const id of old) expect(state.cards[id]).toBeUndefined();
    expect(fresh.every((id) => state.cards[id]?.id === id)).toBe(true);
  });

  it('洗進牌堆的牌回到牌堆預設的牌面狀態', () => {
    let state = start();
    state = act(state, 0, { type: 'flip', card: { zone: 'deck', index: 0 } }).state;
    state = act(state, 0, { type: 'shuffle', zone: 'deck' }).state;
    expect(ids(state, 0, 'deck').map((id) => state.cards[id]!.face)).toEqual(Array(6).fill('none'));
  });

  it('雙方的紀錄都寫著洗了哪個牌堆、幾張；洗牌不能撤回', () => {
    const { state, entry } = act(start(), 1, { type: 'shuffle', zone: 'deck' });
    for (const viewer of [0, 1] as const) {
      expect(lastLog(state, viewer)?.event).toEqual({ type: 'shuffle', zone: 'deck', count: 6 });
    }
    expect(entry.undoable).toBe(false);
  });

  it('只能洗牌堆', () => {
    expect(apply(start(), 0, { type: 'shuffle', zone: 'hand' }, seededRng(1))).toEqual({
      ok: false,
      error: { code: 'not-a-pile' },
    });
    expect(apply(start(), 0, { type: 'shuffle', zone: 'nope' }, seededRng(1))).toEqual({
      ok: false,
      error: { code: 'no-such-zone' },
    });
  });
});

describe('移動', () => {
  it('從手牌放到棄牌區最上面，牌面變成棄牌區預設的雙方可見', () => {
    const { state: s0, hand } = withHand(2);
    const { state } = act(s0, 0, { type: 'move', card: { id: hand[1]! }, to: { zone: 'discard' } });
    expect(ids(state, 0, 'hand')).toEqual([hand[0]]);
    expect(ids(state, 0, 'discard')).toEqual([hand[1]]);
    expect(state.cards[hand[1]!]!.face).toBe('both');
  });

  it('放到格位區指定的格；那一格已經有牌時拒絕', () => {
    const { state: s0, hand } = withHand(2);
    const { state } = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'row', slot: 2 },
    });
    expect(slots(state, 0, 'row')).toEqual([null, null, hand[0]]);
    expect(
      rejected(state, 0, { type: 'move', card: { id: hand[1]! }, to: { zone: 'row', slot: 2 } }),
    ).toBe('slot-occupied');
  });

  it('放到自由區指定的位置，超出範圍的座標收在 0 到 1 之間', () => {
    const { state: s0, hand } = withHand(1);
    const { state } = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'field', x: 1.4, y: 0.3 },
    });
    expect(free(state, 0, 'field')).toEqual([{ id: hand[0], x: 1, y: 0.3 }]);
  });

  it('在自由區裡換位置，只改座標', () => {
    const { state: s0, hand } = withHand(1);
    const s1 = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'field', x: 0.1, y: 0.1 },
    }).state;
    const { state } = act(s1, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'field', x: 0.8, y: 0.6 },
    });
    expect(free(state, 0, 'field')).toEqual([{ id: hand[0], x: 0.8, y: 0.6 }]);
  });

  it('同一個手牌區裡換位置，牌面狀態不變', () => {
    const { state: s0, hand } = withHand(3);
    const { state } = act(s0, 0, {
      type: 'move',
      card: { id: hand[2]! },
      to: { zone: 'hand', index: 0 },
    });
    expect(ids(state, 0, 'hand')).toEqual([hand[2], hand[0], hand[1]]);
    expect(state.cards[hand[2]!]!.face).toBe('owner');
  });

  it('可以指定牌面狀態，例如背面朝上放到格位區', () => {
    const { state: s0, hand } = withHand(1);
    const { state } = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'row', slot: 0 },
      face: 'none',
    });
    expect(state.cards[hand[0]!]!.face).toBe('none');
  });

  it('手牌區的牌面狀態固定，不能指定成其他狀態', () => {
    const { state, hand } = withHand(1);
    expect(
      rejected(state, 0, {
        type: 'move',
        card: { id: hand[0]! },
        to: { zone: 'hand' },
        face: 'both',
      }),
    ).toBe('hand-face-fixed');
  });

  it('可以放到牌堆最下面或指定的位置', () => {
    const { state: s0, hand } = withHand(2);
    const s1 = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'deck', index: 'bottom' },
    }).state;
    expect(ids(s1, 0, 'deck').at(-1)).toBe(hand[0]);
    const s2 = act(s1, 0, {
      type: 'move',
      card: { id: hand[1]! },
      to: { zone: 'deck', index: 2 },
    }).state;
    expect(ids(s2, 0, 'deck')[2]).toBe(hand[1]);
    expect(s2.cards[hand[1]!]!.face).toBe('none');
  });

  it('可以用位置指定牌堆裡的牌，例如把牌庫最上面那張放到棄牌區', () => {
    const before = start();
    const [top] = ids(before, 0, 'deck');
    const { state } = act(before, 0, {
      type: 'move',
      card: { zone: 'deck', index: 0 },
      to: { zone: 'discard' },
    });
    expect(ids(state, 0, 'discard')).toEqual([top]);
  });

  it('不能移動對手的牌', () => {
    const { state, hand } = withHand(1, 1);
    expect(
      rejected(state, 0, { type: 'move', card: { id: hand[0]! }, to: { zone: 'discard' } }),
    ).toBe('not-yours');
  });

  it('目的地缺少格位或座標、格位超出範圍時拒絕', () => {
    const { state, hand } = withHand(1);
    const card = { id: hand[0]! };
    expect(rejected(state, 0, { type: 'move', card, to: { zone: 'row' } })).toBe('invalid');
    expect(rejected(state, 0, { type: 'move', card, to: { zone: 'row', slot: 3 } })).toBe(
      'invalid',
    );
    expect(rejected(state, 0, { type: 'move', card, to: { zone: 'field' } })).toBe('invalid');
    expect(rejected(state, 0, { type: 'move', card, to: { zone: 'nope' } })).toBe('no-such-zone');
  });
});

describe('移動的紀錄', () => {
  it('從手牌背面朝上放到格位區：自己看得到是哪張，對手看不到', () => {
    const { state: s0, hand } = withHand(2);
    const { state, entry } = act(s0, 0, {
      type: 'move',
      card: { id: hand[1]! },
      to: { zone: 'row', slot: 1 },
      face: 'none',
    });
    const name = state.cards[hand[1]!]!.name;
    expect(lastLog(state, 0)?.event).toEqual({
      type: 'move',
      card: expect.objectContaining({ hidden: false, name }),
      attached: [],
      from: { seat: 0, zone: 'hand', index: 1 },
      to: { seat: 0, zone: 'row', slot: 1 },
      face: 'none',
    });
    expect(lastLog(state, 1)?.event).toMatchObject({
      type: 'move',
      card: { hidden: true, owner: 0 },
    });
    expect(entry.undoable).toBe(true);
  });

  it('把牌庫最上面那張放到棄牌區：雙方都看得到是哪張，自己也是現在才看到所以不能撤回', () => {
    const before = start();
    const [top] = ids(before, 0, 'deck');
    const { state, entry } = act(before, 0, {
      type: 'move',
      card: { zone: 'deck', index: 0 },
      to: { zone: 'discard' },
    });
    for (const viewer of [0, 1] as const) {
      expect(lastLog(state, viewer)?.event).toMatchObject({
        card: { hidden: false, id: top },
        from: { zone: 'deck', index: 0 },
        to: { zone: 'discard', index: 0 },
      });
    }
    expect(entry.undoable).toBe(false);
  });

  it('從手牌放到棄牌區：對手現在才看到，所以對手的紀錄也看得到是哪張', () => {
    const { state: s0, hand } = withHand(1);
    const { state, entry } = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'discard' },
    });
    expect(lastLog(state, 1)?.event).toMatchObject({ card: { hidden: false, id: hand[0] } });
    expect(entry.undoable).toBe(true);
  });
});
