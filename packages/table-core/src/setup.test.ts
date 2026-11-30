import { describe, expect, it } from 'vitest';
import { alice, bob, testProfile } from './fixtures';
import {
  apply,
  createTable,
  projectFor,
  runSetup,
  seededRng,
  type SetupStep,
  type TableState,
} from './index';
import { act, ids, rejected, slots, start } from './test-helpers';

function tableWith(setup: SetupStep[]): TableState {
  return createTable({ ...testProfile, setup }, [alice, bob], seededRng(5));
}

function setUp(setup: SetupStep[], first: 0 | 1 = 0, seed = 8): TableState {
  const result = runSetup(tableWith(setup), seededRng(seed), first);
  if (!result.ok) throw new Error(result.error.code);
  return result.state;
}

const standard: SetupStep[] = [
  { kind: 'shuffle' },
  { kind: 'draw', count: 3 },
  { kind: 'deal', count: 2, zoneId: 'prizes', face: 'none' },
];

describe('開局程序', () => {
  it('雙方依序洗牌庫、抽 3 張、拿 2 張背面朝上放到蓋牌堆', () => {
    const state = setUp(standard);
    for (const seat of [0, 1] as const) {
      expect(ids(state, seat, 'hand')).toHaveLength(3);
      expect(ids(state, seat, 'prizes')).toHaveLength(2);
      expect(ids(state, seat, 'deck')).toHaveLength(1);
      expect(ids(state, seat, 'prizes').map((id) => state.cards[id]!.face)).toEqual([
        'none',
        'none',
      ]);
    }
  });

  it('先攻方先執行每個步驟，回合從先攻方開始', () => {
    const state = setUp(standard, 1);
    expect(state.log.map((e) => [e.actor, e.event.type])).toEqual([
      [1, 'shuffle'],
      [0, 'shuffle'],
      [1, 'draw'],
      [0, 'draw'],
      [1, 'deal'],
      [0, 'deal'],
    ]);
    expect(state.turn).toEqual({ number: 1, active: 1 });
  });

  it('同一個亂數種子結果相同', () => {
    expect(setUp(standard, 0, 3)).toEqual(setUp(standard, 0, 3));
  });

  it('抽到的牌只有自己看得到，放到蓋牌堆的牌雙方都看不到', () => {
    const state = setUp(standard);
    const mine = projectFor(state, 0);
    const theirs = projectFor(state, 1);
    const handOf = (v: typeof mine) => {
      const h = v.players[0].zones.hand;
      return h?.kind === 'hand' ? h.cards : [];
    };
    expect(handOf(mine).every((c) => !c.hidden)).toBe(true);
    expect(handOf(theirs).every((c) => c.hidden)).toBe(true);
    const dealLog = theirs.log.find((e) => e.actor === 0 && e.event.type === 'deal');
    expect(dealLog?.event).toEqual({
      type: 'deal',
      zone: 'prizes',
      face: 'none',
      cards: [
        { hidden: true, owner: 0 },
        { hidden: true, owner: 0 },
      ],
    });
  });

  it('拿牌放到格位區時從左邊的空格依序放，背面朝上', () => {
    const state = setUp([{ kind: 'deal', count: 2, zoneId: 'row', face: 'none' }]);
    const row = slots(state, 0, 'row');
    expect(row[0]).not.toBeNull();
    expect(row[1]).not.toBeNull();
    expect(row[2]).toBeNull();
    expect(state.cards[row[0]!]!.face).toBe('none');
  });

  it('格位不夠或牌庫不夠時開局失敗，牌桌不變', () => {
    const before = tableWith([{ kind: 'deal', count: 4, zoneId: 'row', face: 'none' }]);
    expect(runSetup(before, seededRng(1), 0)).toEqual({ ok: false, error: { code: 'no-room' } });
    const short = tableWith([{ kind: 'draw', count: 7 }]);
    expect(runSetup(short, seededRng(1), 0)).toEqual({
      ok: false,
      error: { code: 'not-enough-cards' },
    });
  });

  it('開局程序執行後不能撤回', () => {
    expect(rejected(setUp(standard), 0, { type: 'undo' })).toBe('cannot-undo');
  });
});

describe('拿牌放到區域（玩家操作）', () => {
  it('從牌庫拿 2 張放到自由區，正面朝上時雙方紀錄都看得到', () => {
    const { state } = act(start(), 0, { type: 'deal', count: 2, zone: 'field' });
    const field = state.players[0].zones.field;
    expect(field?.kind === 'free' && field.cards.map((p) => [p.x, p.y])).toEqual([
      [1 / 3, 0.5],
      [2 / 3, 0.5],
    ]);
    const log = projectFor(state, 1).log.at(-1);
    expect(log?.event).toMatchObject({ type: 'deal', zone: 'field', face: 'both' });
  });

  it('牌庫不夠時拒絕', () => {
    const result = apply(start(), 0, { type: 'deal', count: 9, zone: 'discard' }, seededRng(1));
    expect(result).toEqual({ ok: false, error: { code: 'not-enough-cards' } });
  });
});
