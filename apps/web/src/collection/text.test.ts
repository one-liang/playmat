import { describe, expect, it } from 'vitest';
import { collectTags, filterCards } from './filter';
import { nameFromFile, normalizeTags } from './text';

describe('nameFromFile', () => {
  it('去掉圖檔副檔名', () => {
    expect(nameFromFile('火焰.png')).toBe('火焰');
    expect(nameFromFile('Fire Dragon.JPEG')).toBe('Fire Dragon');
    expect(nameFromFile('stage.2.webp')).toBe('stage.2');
  });

  it('macOS 拆開的字元合回來', () => {
    expect(nameFromFile('café.jpg')).toBe('café');
  });

  it('只有副檔名時保留原本的檔名', () => {
    expect(nameFromFile('.png')).toBe('.png');
  });
});

describe('normalizeTags', () => {
  it('去掉空白與重複，不分大小寫和全半形', () => {
    expect(normalizeTags([' 主力 ', '', '主力', 'EX', 'ex', 'ＥＸ', '水  系'])).toEqual([
      '主力',
      'EX',
      '水 系',
    ]);
  });
});

const cards = [
  { name: '火焰龍', tags: ['主力', '火'], note: '' },
  { name: '流水', tags: ['水'], note: '先手用' },
  { name: 'Fire Starter', tags: ['火', '練習'], note: '' },
];

describe('filterCards', () => {
  it('沒有條件時全部都在', () => {
    expect(filterCards(cards, { query: '', tags: [] })).toHaveLength(3);
  });

  it('關鍵字比對卡名、標籤、備註', () => {
    expect(filterCards(cards, { query: '火', tags: [] }).map((c) => c.name)).toEqual([
      '火焰龍',
      'Fire Starter',
    ]);
    expect(filterCards(cards, { query: '先手', tags: [] }).map((c) => c.name)).toEqual(['流水']);
    expect(filterCards(cards, { query: '練習', tags: [] }).map((c) => c.name)).toEqual([
      'Fire Starter',
    ]);
  });

  it('不分大小寫、全半形，多個關鍵字都要符合', () => {
    expect(filterCards(cards, { query: 'ｆｉｒｅ', tags: [] })).toHaveLength(1);
    expect(filterCards(cards, { query: 'fire 練習', tags: [] })).toHaveLength(1);
    expect(filterCards(cards, { query: 'fire 主力', tags: [] })).toHaveLength(0);
  });

  it('選了的標籤全部都要有', () => {
    expect(filterCards(cards, { query: '', tags: ['火'] })).toHaveLength(2);
    expect(filterCards(cards, { query: '', tags: ['火', '主力'] }).map((c) => c.name)).toEqual([
      '火焰龍',
    ]);
    expect(filterCards(cards, { query: '龍', tags: ['練習'] })).toHaveLength(0);
  });
});

describe('collectTags', () => {
  it('依張數排序', () => {
    expect(collectTags(cards)).toEqual([
      { tag: '火', count: 2 },
      expect.objectContaining({ count: 1 }),
      expect.objectContaining({ count: 1 }),
      expect.objectContaining({ count: 1 }),
    ]);
  });
});
