import { describe, expect, it } from 'vitest';
import { alice, bob, testProfile } from './fixtures';
import { createTable, seededRng } from './index';

describe('從牌組建立牌桌', () => {
  it('每張牌都是一個實例，全部放進擁有者的牌庫', () => {
    const state = createTable(testProfile, [alice, bob], seededRng(1));

    const aliceDeck = state.players[0].zones.deck;
    const bobDeck = state.players[1].zones.deck;
    expect(aliceDeck).toMatchObject({ kind: 'pile' });
    expect(aliceDeck?.kind === 'pile' && aliceDeck.cards).toHaveLength(6);
    expect(bobDeck?.kind === 'pile' && bobDeck.cards).toHaveLength(6);

    const names = Object.values(state.cards)
      .filter((c) => c.owner === 0)
      .map((c) => c.name)
      .sort();
    expect(names).toEqual(['流水', '流水', '火焰', '火焰', '火焰', '綠葉']);
  });

  it('牌庫裡的牌依牌庫的牌面狀態背面朝上', () => {
    const state = createTable(testProfile, [alice, bob], seededRng(1));
    expect(new Set(Object.values(state.cards).map((c) => c.face))).toEqual(new Set(['none']));
  });

  it('同一個亂數種子建立出完全相同的牌桌', () => {
    const a = createTable(testProfile, [alice, bob], seededRng(42));
    const b = createTable(testProfile, [alice, bob], seededRng(42));
    expect(a).toEqual(b);
  });

  it('實例識別碼不含卡圖識別碼或卡名，也不會重複', () => {
    const state = createTable(testProfile, [alice, bob], seededRng(7));
    const ids = Object.keys(state.cards);
    expect(new Set(ids).size).toBe(12);
    for (const id of ids) {
      expect(id).not.toMatch(/img|火|水|葉|岩|風/);
    }
  });

  it('設定檔的版面不合格時拒絕建立牌桌', () => {
    const noDeck = {
      ...testProfile,
      layout: { ...testProfile.layout, deckZoneId: 'missing' },
    };
    expect(() => createTable(noDeck, [alice, bob], seededRng(1))).toThrow(/牌庫/);
  });
});
