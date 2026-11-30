import { apply, seededRng, type PlayerInput, type ZoneView } from '@playmat/table-core';
import { describe, expect, it } from 'vitest';
import { BASIC_PROFILE } from '../profiles/builtin';
import { soloLog, soloSides, startSolo, undoSeat } from './solo';
import { shortcutFor } from './shortcuts';

const cardsOf = (zone: ZoneView | undefined) =>
  zone?.kind === 'hand' || zone?.kind === 'pile' ? zone.cards : [];

const deck = (name: string, count: number): PlayerInput => ({
  name,
  back: null,
  cards: [{ cardId: `${name}-card`, name: `${name}的牌`, count }],
});

function started() {
  const rng = seededRng(7);
  const result = startSolo(
    { profile: BASIC_PROFILE, players: [deck('阿哲', 20), deck('小美', 20)], first: 1 },
    rng,
  );
  if (!result.ok) throw new Error('開局失敗');
  return { state: result.state, rng };
}

describe('單人牌桌', () => {
  it('開局後雙方各抽 5 張，先攻方的回合', () => {
    const { state } = started();
    const [bottom, top] = soloSides(state);
    expect(cardsOf(bottom.zones.hand)).toHaveLength(5);
    expect(cardsOf(top.zones.deck)).toHaveLength(15);
    expect(state.turn).toEqual({ number: 1, active: 1 });
  });

  it('每一方都用擁有者的視角：自己的手牌看得到，牌庫看不到', () => {
    const { state } = started();
    const [bottom, top] = soloSides(state);
    expect(cardsOf(bottom.zones.hand).every((c) => !c.hidden)).toBe(true);
    expect(cardsOf(top.zones.hand).every((c) => !c.hidden)).toBe(true);
    expect(cardsOf(top.zones.deck).every((c) => c.hidden)).toBe(true);
  });

  it('紀錄用做操作那一方的視角，抽到的牌寫得出卡名', () => {
    const { state } = started();
    const log = soloLog(state);
    const draws = log.filter((e) => e.event.type === 'draw');
    expect(draws).toHaveLength(2);
    for (const e of draws) {
      expect(e.event.type === 'draw' && e.event.cards.every((c) => !c.hidden)).toBe(true);
    }
  });

  it('牌不夠執行開局程序時不建立牌桌', () => {
    const result = startSolo(
      { profile: BASIC_PROFILE, players: [deck('阿哲', 3), deck('小美', 20)], first: 0 },
      seededRng(1),
    );
    expect(result.ok).toBe(false);
  });

  it('撤回由做最新一筆操作的那一方執行', () => {
    const { state, rng } = started();
    expect(undoSeat(state)).toBeNull();
    const hand = state.players[0].zones.hand;
    const id = hand?.kind === 'hand' ? hand.cards[0]! : '';
    const moved = apply(state, 0, { type: 'move', card: { id }, to: { zone: 'discard' } }, rng);
    if (!moved.ok) throw new Error(moved.error.code);
    expect(undoSeat(moved.state)).toBe(0);
  });
});

describe('快捷鍵', () => {
  const key = (
    k: string,
    mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
  ) => shortcutFor({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });

  it('單鍵對應牌和牌桌的操作，大小寫都可以', () => {
    expect(key('f')).toEqual({ kind: 'card', action: 'flip' });
    expect(key('F')).toEqual({ kind: 'card', action: 'flip' });
    expect(key('=')).toEqual({ kind: 'card', action: 'counterAdd' });
    expect(key(' ')).toEqual({ kind: 'card', action: 'zoom' });
    expect(key('e')).toEqual({ kind: 'table', action: 'endTurn' });
    expect(key('?')).toEqual({ kind: 'table', action: 'shortcuts' });
  });

  it('Ctrl 或 Cmd 加 Z 是撤回，其他組合鍵不攔', () => {
    expect(key('z', { ctrlKey: true })).toEqual({ kind: 'table', action: 'undo' });
    expect(key('z', { metaKey: true })).toEqual({ kind: 'table', action: 'undo' });
    expect(key('f', { ctrlKey: true })).toBeNull();
    expect(key('f', { altKey: true })).toBeNull();
    expect(key('q')).toBeNull();
  });
});
