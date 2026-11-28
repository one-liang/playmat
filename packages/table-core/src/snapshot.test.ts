import { describe, expect, it } from 'vitest';
import { apply, deserialize, projectFor, seededRng, serialize, type TableState } from './index';
import { act, withHost } from './test-helpers';

/** 做過各種操作、正在查看牌庫、最新一筆可以撤回的牌桌。 */
function busyTable(): TableState {
  const { state: s0, host, rest } = withHost(3);
  let state = act(s0, 0, { type: 'attach', card: { id: rest[0]! }, host }).state;
  state = act(state, 0, { type: 'counter', card: { id: host }, value: 5 }).state;
  state = act(state, 1, { type: 'draw', count: 2 }).state;
  state = act(state, 0, { type: 'look', zone: 'deck', count: 1 }).state;
  state = act(state, 0, { type: 'claimWin' }).state;
  state = act(state, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
  return state;
}

describe('快照', () => {
  it('序列化再還原後，雙方的投影完全一樣', () => {
    const state = busyTable();
    const restored = deserialize(serialize(state));
    for (const viewer of [0, 1] as const) {
      expect(projectFor(restored, viewer)).toEqual(projectFor(state, viewer));
    }
  });

  it('還原後繼續操作，結果和沒有序列化時一樣（包含撤回）', () => {
    const state = busyTable();
    const restored = deserialize(serialize(state));
    const a = apply(state, 0, { type: 'undo' }, seededRng(2));
    const b = apply(restored, 0, { type: 'undo' }, seededRng(2));
    expect(b).toEqual(a);
  });

  it('序列化結果是純文字，不受之後的狀態變化影響', () => {
    const state = busyTable();
    const text = serialize(state);
    state.turn.number = 99;
    expect(deserialize(text).turn.number).not.toBe(99);
  });

  it('版本不符或格式錯誤時拒絕還原', () => {
    const text = serialize(busyTable());
    expect(() => deserialize(text.replace('"v":1', '"v":2'))).toThrow(/版本/);
    expect(() => deserialize('not json')).toThrow();
    expect(() => deserialize('{"v":1}')).toThrow(/格式/);
  });
});
