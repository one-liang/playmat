import { describe, expect, it } from 'vitest';
import { zhTW } from '../strings/zh-TW';
import { allStrings, findTextProblems } from './rules';

describe('介面文字規則', () => {
  it('抓得到 emoji', () => {
    expect(findTextProblems('準備好了 🎉')).toContain('emoji');
  });

  it('抓得到當分隔用的點號', () => {
    for (const dot of ['．', '・', '·']) {
      expect(findTextProblems(`牌庫${dot}棄牌區`)).toContain('dot-separator');
    }
  });

  it('抓得到中文句子裡的半形標點', () => {
    expect(findTextProblems('準備好了,開始吧')).toContain('half-width-punctuation');
    expect(findTextProblems('要結束回合嗎?')).toContain('half-width-punctuation');
    expect(findTextProblems('（備註)')).toContain('half-width-punctuation');
  });

  it('抓得到中文和英數之間少了空白', () => {
    expect(findTextProblems('抽了3張牌')).toContain('missing-space');
    expect(findTextProblems('匯入WebP圖檔')).toContain('missing-space');
  });

  it('合乎規則的句子沒有問題，樣板的大括號不算', () => {
    expect(findTextProblems('{actor}抽了 {n} 張牌：{cards}')).toEqual([]);
    expect(findTextProblems('匯入 WebP 圖檔，最多 200 張。')).toEqual([]);
  });

  it('字串檔裡每一句都合乎規則', () => {
    const problems = allStrings(zhTW)
      .map(([path, text]) => ({ path, problems: findTextProblems(text) }))
      .filter((r) => r.problems.length > 0);
    expect(problems).toEqual([]);
  });
});
