import { describe, expect, it } from 'vitest';
import { cryptoRng, seededRng, type RandomSource } from './index';

function fakeSource(values: number[]): RandomSource {
  return {
    getRandomValues(array) {
      array[0] = values.shift()!;
      return array;
    },
  };
}

describe('亂數', () => {
  it('密碼學亂數丟掉會造成偏差的值，再重抽一次', () => {
    // 2^32 除以 3 餘 1，所以最大值 0xFFFFFFFF 會造成偏差，要丟掉。
    const rng = cryptoRng(fakeSource([0xffffffff, 5]));
    expect(rng.int(3)).toBe(2);
  });

  it('密碼學亂數拒絕不合理的範圍', () => {
    const rng = cryptoRng(fakeSource([]));
    expect(() => rng.int(0)).toThrow(RangeError);
    expect(() => rng.int(1.5)).toThrow(RangeError);
  });

  it('固定種子的亂數每次產生同樣的序列，而且落在範圍內', () => {
    const a = seededRng(9);
    const b = seededRng(9);
    const seqA = Array.from({ length: 50 }, () => a.int(6));
    const seqB = Array.from({ length: 50 }, () => b.int(6));
    expect(seqA).toEqual(seqB);
    expect(seqA.every((n) => n >= 0 && n < 6)).toBe(true);
    expect(new Set(seqA).size).toBe(6);
  });
});
