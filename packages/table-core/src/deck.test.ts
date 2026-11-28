import { describe, expect, it } from 'vitest';
import { checkDeck, type DeckCheckEntry } from './deck';

const entry = (name: string, count: number, tags: string[] = []): DeckCheckEntry => ({
  name,
  count,
  tags,
});

describe('checkDeck', () => {
  it('沒有規則時只算總張數，一律符合', () => {
    const result = checkDeck([entry('火焰', 3), entry('流水', 2)], {});
    expect(result).toEqual({ total: 5, ok: true, size: null, copies: null });
  });

  describe('總張數', () => {
    it('剛好符合', () => {
      const result = checkDeck([entry('火焰', 4), entry('流水', 6)], { size: 10 });
      expect(result.size).toEqual({ expected: 10, actual: 10, ok: true });
      expect(result.ok).toBe(true);
    });

    it('不夠或太多都不符合', () => {
      expect(checkDeck([entry('火焰', 8)], { size: 10 }).size).toEqual({
        expected: 10,
        actual: 8,
        ok: false,
      });
      const over = checkDeck([entry('火焰', 12)], { size: 10 });
      expect(over.size?.ok).toBe(false);
      expect(over.ok).toBe(false);
    });

    it('空牌組也算', () => {
      expect(checkDeck([], { size: 10 }).size).toEqual({ expected: 10, actual: 0, ok: false });
    });
  });

  describe('同名上限', () => {
    it('以卡名計算，卡圖不同但卡名相同的卡片合併計算', () => {
      const result = checkDeck([entry('火焰', 2), entry('火焰', 3), entry('流水', 4)], {
        copyLimit: 4,
      });
      expect(result.copies).toEqual({
        limit: 4,
        exemptTags: [],
        over: [{ name: '火焰', count: 5 }],
        exempt: [],
        ok: false,
      });
      expect(result.ok).toBe(false);
    });

    it('卡名前後空白與全半形不同的寫法視為同名', () => {
      const result = checkDeck([entry('Fire', 2), entry(' Fire ', 2), entry('Ｆｉｒｅ', 1)], {
        copyLimit: 4,
      });
      expect(result.copies?.over).toEqual([{ name: 'Fire', count: 5 }]);
    });

    it('剛好等於上限是符合的', () => {
      expect(checkDeck([entry('火焰', 4)], { copyLimit: 4 }).copies?.ok).toBe(true);
    });

    it('超過的卡名依張數多寡排列', () => {
      const result = checkDeck([entry('甲', 5), entry('乙', 7), entry('丙', 6)], { copyLimit: 4 });
      expect(result.copies?.over.map((o) => o.name)).toEqual(['乙', '丙', '甲']);
    });
  });

  describe('豁免標籤', () => {
    it('有豁免標籤的卡片不受同名上限限制，並列出來', () => {
      const result = checkDeck(
        [entry('基本火', 12, ['基本']), entry('火焰', 4), entry('流水', 2, ['水'])],
        { copyLimit: 4, exemptTags: ['基本'] },
      );
      expect(result.copies).toEqual({
        limit: 4,
        exemptTags: ['基本'],
        over: [],
        exempt: [{ name: '基本火', count: 12 }],
        ok: true,
      });
    });

    it('同名卡片裡只有沒豁免的那些計入上限', () => {
      const result = checkDeck([entry('火焰', 3, ['基本']), entry('火焰', 5)], {
        copyLimit: 4,
        exemptTags: ['基本'],
      });
      expect(result.copies?.over).toEqual([{ name: '火焰', count: 5 }]);
    });

    it('標籤比對不分大小寫和全半形', () => {
      const result = checkDeck([entry('能量', 9, ['ＥＮＥＲＧＹ'])], {
        copyLimit: 4,
        exemptTags: ['energy'],
      });
      expect(result.copies?.ok).toBe(true);
    });

    it('沒有同名上限時，豁免標籤不影響結果', () => {
      const result = checkDeck([entry('能量', 9, ['基本'])], { exemptTags: ['基本'] });
      expect(result.copies).toBeNull();
      expect(result.ok).toBe(true);
    });
  });

  it('張數是 0 的項目不計', () => {
    expect(checkDeck([entry('火焰', 0)], { size: 0, copyLimit: 0 }).ok).toBe(true);
  });

  it('總張數和同名上限同時不符合', () => {
    const result = checkDeck([entry('火焰', 6)], { size: 10, copyLimit: 4 });
    expect(result.size?.ok).toBe(false);
    expect(result.copies?.ok).toBe(false);
    expect(result.ok).toBe(false);
  });
});
