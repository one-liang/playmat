import { describe, expect, it } from 'vitest';
import { apply, projectFor, seededRng, type Seat, type TableState } from './index';
import { act, ids, lastLog, rejected, start, withHand, withHost } from './test-helpers';

describe('計數器', () => {
  it('在格位區的牌上放計數器、改數字、拿掉，雙方都看得到', () => {
    const { state: s0, host } = withHost(1, 'none');
    const s1 = act(s0, 0, { type: 'counter', card: { id: host }, value: 3 }).state;
    const row = projectFor(s1, 1).players[0].zones.row;
    expect(row?.kind === 'slots' && row.slots[0]).toMatchObject({ hidden: true, counter: 3 });
    const s2 = act(s1, 0, { type: 'counter', card: { id: host }, value: -2 }).state;
    expect(s2.cards[host]!.counter).toBe(-2);
    const s3 = act(s2, 0, { type: 'counter', card: { id: host }, value: null }).state;
    expect(s3.cards[host]!.counter).toBeNull();
  });

  it('紀錄寫著從幾改成幾，可以撤回', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'counter', card: { id: host }, value: 1 }).state;
    const { state, entry } = act(s1, 0, { type: 'counter', card: { id: host }, value: 4 });
    expect(lastLog(state, 1)?.event).toMatchObject({
      type: 'counter',
      card: { hidden: false, id: host },
      place: { zone: 'row', slot: 0 },
      from: 1,
      to: 4,
    });
    expect(entry.undoable).toBe(true);
  });

  it('只能放在格位區和自由區的牌上，數字必須是整數，不能動對手的牌', () => {
    const { state, host, rest } = withHost(2);
    expect(rejected(state, 0, { type: 'counter', card: { id: rest[0]! }, value: 1 })).toBe(
      'not-on-field',
    );
    expect(rejected(state, 0, { type: 'counter', card: { id: host }, value: 1.5 })).toBe('invalid');
    expect(rejected(state, 1, { type: 'counter', card: { id: host }, value: 1 })).toBe('not-yours');
  });
});

describe('標記', () => {
  const poison = { name: '中毒', color: '#4cc38a' };
  const burn = { name: '灼傷', color: '#e5534b' };

  it('加上和拿掉標記，雙方都看得到', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'addMarker', card: { id: host }, marker: poison }).state;
    const s2 = act(s1, 0, { type: 'addMarker', card: { id: host }, marker: burn }).state;
    expect(s2.cards[host]!.markers).toEqual([poison, burn]);
    const { state, entry } = act(s2, 0, { type: 'removeMarker', card: { id: host }, index: 0 });
    expect(state.cards[host]!.markers).toEqual([burn]);
    expect(lastLog(state, 1)?.event).toMatchObject({
      type: 'marker',
      marker: poison,
      added: false,
    });
    expect(entry.undoable).toBe(true);
  });

  it('標記名稱不可空白，也不可超過 20 個字；拿掉不存在的標記時拒絕', () => {
    const { state, host } = withHost(1);
    const card = { id: host };
    expect(
      rejected(state, 0, { type: 'addMarker', card, marker: { name: ' ', color: '#fff' } }),
    ).toBe('invalid');
    expect(
      rejected(state, 0, {
        type: 'addMarker',
        card,
        marker: { name: '一'.repeat(21), color: '#fff' },
      }),
    ).toBe('invalid');
    expect(rejected(state, 0, { type: 'removeMarker', card, index: 0 })).toBe('invalid');
  });
});

describe('擲硬幣、擲骰子', () => {
  it('擲硬幣的結果由亂數決定，雙方紀錄一樣，不能撤回', () => {
    const results = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const r = apply(start(), 1, { type: 'coin' }, seededRng(seed));
      if (!r.ok || r.entry.event.type !== 'coin') throw new Error();
      results.add(r.entry.event.result);
      expect(r.entry.undoable).toBe(false);
      expect(projectFor(r.state, 0).log.at(-1)).toEqual(projectFor(r.state, 1).log.at(-1));
    }
    expect(results).toEqual(new Set(['heads', 'tails']));
  });

  it('擲骰子的結果落在 1 到面數之間', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 60; seed++) {
      const r = apply(start(), 0, { type: 'die', sides: 6 }, seededRng(seed));
      if (!r.ok || r.entry.event.type !== 'die') throw new Error();
      seen.add(r.entry.event.result);
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('骰子面數必須是 2 到 100 的整數', () => {
    for (const sides of [1, 101, 6.5]) {
      expect(rejected(start(), 0, { type: 'die', sides })).toBe('invalid');
    }
  });
});

describe('從手牌隨機選一張並公開', () => {
  it('選中的牌雙方紀錄都看得到，牌還留在手牌，不能撤回', () => {
    const { state: s0, hand } = withHand(3);
    const r = apply(s0, 0, { type: 'randomReveal' }, seededRng(4));
    if (!r.ok || r.entry.event.type !== 'randomReveal') throw new Error();
    const picked = r.entry.event.card.id;
    expect(hand).toContain(picked);
    expect(ids(r.state, 0, 'hand')).toEqual(hand);
    expect(lastLog(r.state, 1)?.event).toMatchObject({ card: { hidden: false, id: picked } });
    expect(r.entry.undoable).toBe(false);
  });

  it('每張手牌都有機會被選中', () => {
    const { state, hand } = withHand(3);
    const picked = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const r = apply(state, 0, { type: 'randomReveal' }, seededRng(seed));
      if (r.ok && r.entry.event.type === 'randomReveal') picked.add(r.entry.event.card.id);
    }
    expect(picked).toEqual(new Set(hand));
  });

  it('沒有手牌時拒絕', () => {
    expect(rejected(start(), 0, { type: 'randomReveal' })).toBe('empty-hand');
  });
});

describe('查看與搜尋牌堆', () => {
  function deckView(state: TableState, viewer: Seat, owner: Seat = 0) {
    const deck = projectFor(state, viewer).players[owner].zones.deck;
    if (deck?.kind !== 'pile') throw new Error();
    return deck.cards;
  }

  it('查看牌庫最上面 2 張：只有自己看得到那 2 張，對手只知道你在看', () => {
    const before = start();
    const top2 = ids(before, 0, 'deck').slice(0, 2);
    const { state, entry } = act(before, 0, { type: 'look', zone: 'deck', count: 2 });

    const own = deckView(state, 0);
    expect(own.slice(0, 2)).toEqual(
      top2.map((id) => expect.objectContaining({ hidden: false, id })),
    );
    expect(own.slice(2).every((c) => c.hidden)).toBe(true);
    expect(deckView(state, 1).every((c) => c.hidden && !('id' in c))).toBe(true);

    expect(projectFor(state, 1).players[0].looking).toEqual({ zone: 'deck', count: 2 });
    expect(lastLog(state, 0)?.event).toMatchObject({
      type: 'look',
      zone: 'deck',
      count: 2,
      all: false,
      cards: top2.map((id) => expect.objectContaining({ hidden: false, id })),
    });
    expect(lastLog(state, 1)?.event).toMatchObject({
      cards: [
        { hidden: true, owner: 0 },
        { hidden: true, owner: 0 },
      ],
    });
    expect(entry.undoable).toBe(false);
  });

  it('搜尋整個牌庫：自己看得到全部，紀錄不列卡名', () => {
    const { state } = act(start(), 0, { type: 'look', zone: 'deck' });
    expect(deckView(state, 0).every((c) => !c.hidden)).toBe(true);
    expect(lastLog(state, 0)?.event).toEqual({
      type: 'look',
      zone: 'deck',
      count: 6,
      all: true,
      cards: [],
    });
  });

  it('查看中可以用實例識別碼把看到的牌拿出來或換位置，紀錄對自己顯示卡名', () => {
    const before = start();
    const [first, second] = ids(before, 0, 'deck');
    const s1 = act(before, 0, { type: 'look', zone: 'deck', count: 2 }).state;
    const s2 = act(s1, 0, {
      type: 'move',
      card: { id: first! },
      to: { zone: 'deck', index: 'bottom' },
    });
    expect(ids(s2.state, 0, 'deck')[0]).toBe(second);
    expect(ids(s2.state, 0, 'deck').at(-1)).toBe(first);
    expect(lastLog(s2.state, 0)?.event).toMatchObject({ card: { hidden: false, id: first } });
    expect(lastLog(s2.state, 1)?.event).toMatchObject({ card: { hidden: true } });
    expect(s2.entry.undoable).toBe(true);
  });

  it('結束查看後那些牌又看不到了', () => {
    const s1 = act(start(), 0, { type: 'look', zone: 'deck', count: 2 }).state;
    const { state } = act(s1, 0, { type: 'stopLooking' });
    expect(deckView(state, 0).every((c) => c.hidden)).toBe(true);
    expect(projectFor(state, 0).players[0].looking).toBeNull();
    expect(lastLog(state, 1)?.event).toEqual({ type: 'stopLooking', zone: 'deck' });
  });

  it('洗牌也會結束查看', () => {
    const s1 = act(start(), 0, { type: 'look', zone: 'deck' }).state;
    const { state } = act(s1, 0, { type: 'shuffle', zone: 'deck' });
    expect(deckView(state, 0).every((c) => c.hidden)).toBe(true);
    expect(projectFor(state, 0).players[0].looking).toBeNull();
  });

  it('只能查看自己的牌堆，張數不能超過牌堆；沒有在查看時不能結束查看', () => {
    expect(rejected(start(), 0, { type: 'look', zone: 'hand' })).toBe('not-a-pile');
    expect(rejected(start(), 0, { type: 'look', zone: 'deck', count: 7 })).toBe('not-enough-cards');
    expect(rejected(start(), 0, { type: 'look', zone: 'deck', count: 0 })).toBe('invalid');
    expect(rejected(start(), 0, { type: 'stopLooking' })).toBe('not-looking');
  });
});

describe('重抽', () => {
  it('手牌全部洗回牌庫，再抽回同樣張數', () => {
    const { state: s0 } = withHand(3);
    const { state, entry } = act(s0, 0, { type: 'mulligan' });
    expect(ids(state, 0, 'hand')).toHaveLength(3);
    expect(ids(state, 0, 'deck')).toHaveLength(3);
    expect(entry.undoable).toBe(false);
    expect(lastLog(state, 0)?.event).toMatchObject({
      type: 'mulligan',
      count: 3,
      cards: ids(state, 0, 'hand').map((id) => expect.objectContaining({ hidden: false, id })),
    });
    expect(lastLog(state, 1)?.event).toMatchObject({ type: 'mulligan', count: 3 });
    expect(JSON.stringify(lastLog(state, 1))).not.toMatch(/name/);
  });

  it('重抽後手牌的實例識別碼全部換新', () => {
    const { state: s0, hand } = withHand(3);
    const { state } = act(s0, 0, { type: 'mulligan' });
    expect(ids(state, 0, 'hand').some((id) => hand.includes(id))).toBe(false);
  });
});

describe('回合', () => {
  it('輪到的一方結束回合，回合數加一，換對手', () => {
    const { state, entry } = act(start(), 0, { type: 'endTurn' });
    expect(state.turn).toEqual({ number: 2, active: 1 });
    expect(lastLog(state, 1)?.event).toEqual({ type: 'endTurn', turn: 2, next: 1 });
    expect(entry.undoable).toBe(true);
    const next = act(state, 1, { type: 'endTurn' }).state;
    expect(next.turn).toEqual({ number: 3, active: 0 });
  });

  it('沒輪到的一方不能結束回合，但其他操作隨時都能做', () => {
    expect(rejected(start(), 1, { type: 'endTurn' })).toBe('not-your-turn');
    expect(rejected(start(), 1, { type: 'draw', count: 1 })).toBeNull();
  });
});
