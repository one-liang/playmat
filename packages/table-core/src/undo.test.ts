import { describe, expect, it } from 'vitest';
import { projectFor } from './index';
import { act, ids, lastLog, rejected, slots, start, withHand, withHost } from './test-helpers';

describe('撤回', () => {
  it('撤回自己的上一個移動：牌回到原位，原本那筆紀錄還在，多一筆撤回', () => {
    const { state: s0, hand } = withHand(2);
    const s1 = act(s0, 0, { type: 'move', card: { id: hand[0]! }, to: { zone: 'row', slot: 1 } });
    const { state, entry } = act(s1.state, 0, { type: 'undo' });

    expect(ids(state, 0, 'hand')).toEqual(hand);
    expect(slots(state, 0, 'row')).toEqual([null, null, null]);
    expect(state.log.map((e) => e.event.type)).toEqual(['draw', 'move', 'undo']);
    for (const viewer of [0, 1] as const) {
      expect(lastLog(state, viewer)?.event).toEqual({ type: 'undo', seq: s1.entry.seq });
    }
    expect(entry.undoable).toBe(false);
  });

  it('撤回之後不能再撤回', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    const s2 = act(s1, 0, { type: 'undo' }).state;
    expect(rejected(s2, 0, { type: 'undo' })).toBe('cannot-undo');
  });

  it('對手之後有任何操作，就不能撤回了', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    const s2 = act(s1, 1, { type: 'coin' }).state;
    expect(rejected(s2, 0, { type: 'undo' })).toBe('cannot-undo');
  });

  it('不能撤回對手的操作', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    expect(rejected(s1, 1, { type: 'undo' })).toBe('cannot-undo');
  });

  it('讓自己看到隱藏資訊的操作不能撤回：抽牌、查看、搜尋、翻開背面的牌', () => {
    const drawn = act(start(), 0, { type: 'draw', count: 1 }).state;
    expect(rejected(drawn, 0, { type: 'undo' })).toBe('cannot-undo');
    const peeked = act(start(), 0, { type: 'look', zone: 'deck', count: 2 }).state;
    expect(rejected(peeked, 0, { type: 'undo' })).toBe('cannot-undo');
    const searched = act(start(), 0, { type: 'look', zone: 'deck' }).state;
    expect(rejected(searched, 0, { type: 'undo' })).toBe('cannot-undo');
    const flipped = act(start(), 0, { type: 'flip', card: { zone: 'deck', index: 0 } }).state;
    expect(rejected(flipped, 0, { type: 'undo' })).toBe('cannot-undo');
  });

  it('用到亂數的操作不能撤回：洗牌、擲硬幣', () => {
    const shuffled = act(start(), 0, { type: 'shuffle', zone: 'deck' }).state;
    expect(rejected(shuffled, 0, { type: 'undo' })).toBe('cannot-undo');
    const coin = act(start(), 0, { type: 'coin' }).state;
    expect(rejected(coin, 0, { type: 'undo' })).toBe('cannot-undo');
  });

  it('撤回結束回合：回合數和輪到誰都還原', () => {
    const s1 = act(start(), 0, { type: 'endTurn' }).state;
    const { state } = act(s1, 0, { type: 'undo' });
    expect(state.turn).toEqual({ number: 1, active: 0 });
  });

  it('撤回計數器和標記', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'counter', card: { id: host }, value: 2 }).state;
    expect(act(s1, 0, { type: 'undo' }).state.cards[host]!.counter).toBeNull();
    const s2 = act(s0, 0, {
      type: 'addMarker',
      card: { id: host },
      marker: { name: '中毒', color: '#4cc38a' },
    }).state;
    expect(act(s2, 0, { type: 'undo' }).state.cards[host]!.markers).toEqual([]);
  });

  it('投影告訴每位玩家現在能不能撤回', () => {
    const { state: s0, host } = withHost(1);
    const s1 = act(s0, 0, { type: 'rotate', card: { id: host }, rotation: 90 }).state;
    expect(projectFor(s1, 0).canUndo).toBe(true);
    expect(projectFor(s1, 1).canUndo).toBe(false);
    expect(projectFor(start(), 0).canUndo).toBe(false);
  });
});
