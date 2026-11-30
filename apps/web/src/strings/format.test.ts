import { describe, expect, it } from 'vitest';
import { fill } from './format';

describe('fill', () => {
  it('代入值', () => {
    expect(fill('匯入了 {n} 張卡片', { n: 3 })).toBe('匯入了 3 張卡片');
    expect(fill('已刪除「{name}」', { name: '火焰' })).toBe('已刪除「火焰」');
  });

  it('英數跟中文接在一起時補空白，已經有空白或標點就不補', () => {
    expect(fill('{name}的卡圖', { name: 'Fire' })).toBe('Fire 的卡圖');
    expect(fill('{name}的卡圖', { name: '火焰' })).toBe('火焰的卡圖');
    expect(fill('共{n}張', { n: 12 })).toBe('共 12 張');
    expect(fill('{done}／{total}', { done: 1, total: 9 })).toBe('1／9');
  });

  it('沒給的值保留原樣', () => {
    expect(fill('{a} 和 {b}', { a: 'x' })).toBe('x 和 {b}');
  });
});
