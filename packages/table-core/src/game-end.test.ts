import { describe, expect, it } from 'vitest';
import { addWin, forfeit, projectFor } from './index';
import { act, lastLog, rejected, start } from './test-helpers';

describe('認輸', () => {
  it('認輸後對局立即結束，由對手獲勝，之後任何操作都被拒絕', () => {
    const { state, entry } = act(start(), 0, { type: 'concede' });
    expect(state.result).toEqual({ winner: 1, reason: 'concede' });
    expect(projectFor(state, 1).result).toEqual({ winner: 1, reason: 'concede' });
    expect(lastLog(state, 1)?.event).toEqual({
      type: 'concede',
      result: { winner: 1, reason: 'concede' },
    });
    expect(entry.undoable).toBe(false);
    expect(rejected(state, 1, { type: 'draw', count: 1 })).toBe('game-over');
    expect(rejected(state, 0, { type: 'undo' })).toBe('game-over');
  });
});

describe('宣告獲勝', () => {
  it('對手同意後宣告方獲勝', () => {
    const s1 = act(start(), 0, { type: 'claimWin' }).state;
    expect(s1.claim).toEqual({ by: 0 });
    expect(projectFor(s1, 1).claim).toEqual({ by: 0 });
    expect(s1.result).toBeNull();
    const { state } = act(s1, 1, { type: 'answerClaim', accept: true });
    expect(state.result).toEqual({ winner: 0, reason: 'claim' });
    expect(state.claim).toBeNull();
    expect(lastLog(state, 0)?.event).toEqual({
      type: 'answerClaim',
      accept: true,
      result: { winner: 0, reason: 'claim' },
    });
  });

  it('對手拒絕後對局繼續', () => {
    const s1 = act(start(), 0, { type: 'claimWin' }).state;
    const { state } = act(s1, 1, { type: 'answerClaim', accept: false });
    expect(state.result).toBeNull();
    expect(state.claim).toBeNull();
    expect(rejected(state, 0, { type: 'draw', count: 1 })).toBeNull();
  });

  it('等待回覆時雙方仍然可以操作', () => {
    const s1 = act(start(), 0, { type: 'claimWin' }).state;
    expect(rejected(s1, 0, { type: 'draw', count: 1 })).toBeNull();
    expect(rejected(s1, 1, { type: 'draw', count: 1 })).toBeNull();
  });

  it('宣告方不能自己回覆，沒有宣告時不能回覆，已有宣告時不能再宣告', () => {
    const s1 = act(start(), 0, { type: 'claimWin' }).state;
    expect(rejected(s1, 0, { type: 'answerClaim', accept: true })).toBe('no-claim');
    expect(rejected(start(), 1, { type: 'answerClaim', accept: true })).toBe('no-claim');
    expect(rejected(s1, 1, { type: 'claimWin' })).toBe('claim-pending');
  });
});

describe('棄權', () => {
  it('斷線超過時限視同認輸，紀錄寫著棄權', () => {
    const result = forfeit(start(), 1);
    if (!result.ok) throw new Error();
    expect(result.state.result).toEqual({ winner: 0, reason: 'forfeit' });
    expect(lastLog(result.state, 0)?.event).toEqual({
      type: 'forfeit',
      result: { winner: 0, reason: 'forfeit' },
    });
  });

  it('對局已經結束時不能再棄權', () => {
    const over = act(start(), 0, { type: 'concede' }).state;
    expect(forfeit(over, 1)).toEqual({ ok: false, error: { code: 'game-over' } });
  });
});

describe('比分', () => {
  it('勝方的比分加一', () => {
    expect(addWin([0, 0], 1)).toEqual([0, 1]);
    expect(addWin([2, 1], 0)).toEqual([3, 1]);
  });
});
