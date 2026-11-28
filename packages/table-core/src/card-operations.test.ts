import { describe, expect, it } from 'vitest';
import { projectFor } from './index';
import {
  act,
  free,
  ids,
  lastLog,
  rejected,
  slots,
  start,
  withHand,
  withHost,
} from './test-helpers';

describe('翻面', () => {
  it('牌庫最上面那張翻成正面，雙方都看得到；自己也是現在才看到，不能撤回', () => {
    const before = start();
    const [top] = ids(before, 0, 'deck');
    const { state, entry } = act(before, 0, { type: 'flip', card: { zone: 'deck', index: 0 } });
    expect(state.cards[top!]!.face).toBe('both');
    expect(lastLog(state, 1)?.event).toMatchObject({
      type: 'flip',
      card: { hidden: false, id: top },
      place: { zone: 'deck', index: 0 },
      face: 'both',
    });
    expect(entry.undoable).toBe(false);
  });

  it('正面朝上的牌翻成背面，雙方都看不到了，可以撤回', () => {
    const { state: s0, host } = withHost(1);
    const { state, entry } = act(s0, 0, { type: 'flip', card: { id: host } });
    expect(state.cards[host]!.face).toBe('none');
    const row = projectFor(state, 0).players[0].zones.row;
    expect(row?.kind === 'slots' && row.slots[0]).toMatchObject({ hidden: true });
    expect(entry.undoable).toBe(true);
  });

  it('只有擁有者看得到的牌翻面後雙方都看得到', () => {
    const { state: s0, hand } = withHand(1);
    const s1 = act(s0, 0, {
      type: 'move',
      card: { id: hand[0]! },
      to: { zone: 'secret', slot: 0 },
    }).state;
    expect(s1.cards[hand[0]!]!.face).toBe('owner');
    const { state, entry } = act(s1, 0, { type: 'flip', card: { id: hand[0]! } });
    expect(state.cards[hand[0]!]!.face).toBe('both');
    expect(entry.undoable).toBe(true);
  });

  it('手牌不能翻面，也不能翻對手的牌', () => {
    const { state, hand } = withHand(1);
    expect(rejected(state, 0, { type: 'flip', card: { id: hand[0]! } })).toBe('hand-face-fixed');
    expect(rejected(state, 1, { type: 'flip', card: { id: hand[0]! } })).toBe('not-yours');
  });
});

describe('旋轉', () => {
  it('格位區的牌可以轉 90 度、180 度，再轉回來，雙方都看得到', () => {
    const { state: s0, host } = withHost(1, 'none');
    const s1 = act(s0, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    const row = projectFor(s1, 1).players[0].zones.row;
    expect(row?.kind === 'slots' && row.slots[0]).toMatchObject({ hidden: true, rotation: 90 });
    const s2 = act(s1, 0, { type: 'rotate', card: { id: host }, rotation: 180 }).state;
    expect(s2.cards[host]!.rotation).toBe(180);
    const s3 = act(s2, 0, { type: 'rotate', card: { id: host }, rotation: 0 }).state;
    expect(s3.cards[host]!.rotation).toBe(0);
  });

  it('紀錄寫著轉到幾度，看不到的牌不帶卡名；可以撤回', () => {
    const { state: s0, host } = withHost(1, 'none');
    const { state, entry } = act(s0, 0, { type: 'rotate', card: { id: host }, rotation: 90 });
    expect(lastLog(state, 1)?.event).toEqual({
      type: 'rotate',
      card: { hidden: true, owner: 0 },
      place: { seat: 0, zone: 'row', slot: 0 },
      rotation: 90,
    });
    expect(entry.undoable).toBe(true);
  });

  it('只能旋轉格位區和自由區的牌，角度只能是 0、90、180、270', () => {
    const { state, host, rest } = withHost(2);
    expect(rejected(state, 0, { type: 'rotate', card: { id: rest[0]! }, rotation: 90 })).toBe(
      'invalid',
    );
    expect(
      rejected(state, 0, { type: 'rotate', card: { id: host }, rotation: 45 as unknown as 90 }),
    ).toBe('invalid');
  });
});

describe('附屬牌', () => {
  it('把手牌疊到格位區的牌底下，牌面依宿主所在區域預設', () => {
    const { state: s0, host, rest } = withHost(2);
    const { state } = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host });
    expect(ids(state, 0, 'hand')).toEqual([]);
    expect(state.cards[host]!.attached).toEqual([rest[0]]);
    expect(state.cards[rest[0]!]!.face).toBe('both');
  });

  it('可以背面朝上疊在底下，對手看不到是哪張，但看得到宿主', () => {
    const { state: s0, host, rest } = withHost(2);
    const { state } = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host, face: 'none' });
    expect(lastLog(state, 1)?.event).toEqual({
      type: 'attach',
      card: { hidden: true, owner: 0 },
      from: { seat: 0, zone: 'hand', index: 0 },
      host: expect.objectContaining({ hidden: false, id: host }),
      over: false,
    });
  });

  it('放到上面：新的牌取代宿主的位置，宿主那一疊連同計數器和標記變成它的附屬牌', () => {
    const { state: s0, host, rest } = withHost(3);
    const s1 = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host }).state;
    const s2 = act(s1, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    s2.cards[host]!.counter = 4;
    s2.cards[host]!.markers = [{ name: '灼傷', color: '#e5534b' }];
    const { state } = act(s2, 0, { type: 'attach', card: { id: rest[1]! }, host, over: true });

    expect(slots(state, 0, 'row')).toEqual([rest[1], null, null]);
    expect(state.cards[rest[1]!]).toMatchObject({
      face: 'both',
      counter: 4,
      markers: [{ name: '灼傷', color: '#e5534b' }],
      attached: [host, rest[0]],
    });
    expect(state.cards[host]).toMatchObject({ counter: null, markers: [], attached: [] });
    expect(lastLog(state, 1)?.event).toMatchObject({ type: 'attach', over: true });
  });

  it('疊上去的牌自己的附屬牌一起過去，排在後面', () => {
    const { state: s0, host, rest } = withHost(3);
    const s1 = act(s0, 0, {
      type: 'move',
      card: { id: rest[0]! },
      to: { zone: 'row', slot: 1 },
    }).state;
    const s2 = act(s1, 0, { type: 'attach', card: { id: rest[1]! }, host: rest[0]! }).state;
    const { state } = act(s2, 0, { type: 'attach', card: { id: rest[0]! }, host });
    expect(state.cards[host]!.attached).toEqual([rest[0], rest[1]]);
    expect(state.cards[rest[0]!]!.attached).toEqual([]);
    expect(slots(state, 0, 'row')).toEqual([host, null, null]);
  });

  it('移動宿主時附屬牌一起移動', () => {
    const { state: s0, host, rest } = withHost(2);
    const s1 = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host }).state;
    const { state } = act(s1, 0, {
      type: 'move',
      card: { id: host },
      to: { zone: 'field', x: 0.5, y: 0.5 },
    });
    expect(state.cards[host]!.attached).toEqual([rest[0]]);
    expect(free(state, 0, 'field')).toEqual([{ id: host, x: 0.5, y: 0.5 }]);
  });

  it('宿主放進棄牌區時，附屬牌一起進去排在宿主下面，牌上的東西清掉', () => {
    const { state: s0, host, rest } = withHost(2);
    const s1 = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host }).state;
    const s2 = act(s1, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    const { state } = act(s2, 0, { type: 'move', card: { id: host }, to: { zone: 'discard' } });
    expect(ids(state, 0, 'discard')).toEqual([host, rest[0]]);
    expect(state.cards[host]).toMatchObject({ attached: [], rotation: 0 });
    expect(lastLog(state, 1)?.event).toMatchObject({
      attached: [expect.objectContaining({ id: rest[0] })],
    });
  });

  it('把附屬牌拆開放到別的區域，紀錄寫著原本疊在哪張底下', () => {
    const { state: s0, host, rest } = withHost(2);
    const s1 = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host }).state;
    const { state } = act(s1, 0, {
      type: 'move',
      card: { id: rest[0]! },
      to: { zone: 'row', slot: 2 },
    });
    expect(state.cards[host]!.attached).toEqual([]);
    expect(slots(state, 0, 'row')).toEqual([host, null, rest[0]]);
    expect(lastLog(state, 0)?.event).toMatchObject({
      from: { seat: 0, zone: 'row', slot: 0, under: expect.objectContaining({ id: host }) },
    });
  });

  it('宿主必須是自己在格位區或自由區的牌，也不能疊到自己底下', () => {
    const { state, host, rest } = withHost(3);
    expect(rejected(state, 0, { type: 'attach', card: { id: rest[0]! }, host: rest[1]! })).toBe(
      'host-not-on-field',
    );
    expect(rejected(state, 0, { type: 'attach', card: { id: host }, host })).toBe('invalid');
    const { state: other, hand: theirs } = withHand(1, 1);
    const [opponentCard] = ids(other, 0, 'deck');
    expect(
      rejected(other, 1, { type: 'attach', card: { id: theirs[0]! }, host: opponentCard! }),
    ).toBe('not-yours');
  });
});

describe('公開', () => {
  it('公開手牌：牌桌不變，雙方的紀錄都看得到是哪幾張，不能撤回', () => {
    const { state: s0, hand } = withHand(2);
    const { state, entry } = act(s0, 0, { type: 'reveal', cards: hand });
    expect(state.players).toEqual(s0.players);
    expect(state.cards).toEqual(s0.cards);
    expect(lastLog(state, 1)?.event).toEqual({
      type: 'reveal',
      cards: hand.map((id) => expect.objectContaining({ hidden: false, id })),
    });
    expect(entry.undoable).toBe(false);
  });

  it('不能公開沒有人看得到的牌、對手的牌，也不能什麼都不公開', () => {
    const { state, host } = withHost(1, 'none');
    expect(rejected(state, 0, { type: 'reveal', cards: [host] })).toBe('cannot-reveal');
    expect(rejected(state, 1, { type: 'reveal', cards: [host] })).toBe('not-yours');
    expect(rejected(state, 0, { type: 'reveal', cards: [] })).toBe('invalid');
  });
});
