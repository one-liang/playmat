import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { pageTitle } from '../app/page-title';
import { Hint } from './Hint';

afterEach(() => window.localStorage.clear());

describe('新手提示', () => {
  it('按「知道了」就收起來，焦點移到頁面標題，之後不再出現', async () => {
    const user = userEvent.setup();
    const page = (
      <main>
        <h1 tabIndex={-1}>收藏</h1>
        <Hint id="test" title="第一次使用嗎？">
          先匯入卡圖。
        </Hint>
      </main>
    );
    const { unmount } = render(page);
    expect(screen.getByRole('complementary', { name: '第一次使用嗎？' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '知道了' }));
    expect(screen.queryByText('先匯入卡圖。')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '收藏' })).toHaveFocus();

    unmount();
    render(page);
    expect(screen.queryByText('先匯入卡圖。')).not.toBeInTheDocument();
  });

  it('不同的提示各自記住', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Hint id="a" title="提示一">
          一
        </Hint>
        <Hint id="b" title="提示二">
          二
        </Hint>
      </>,
    );
    await user.click(screen.getAllByRole('button', { name: '知道了' })[0]!);
    expect(screen.queryByText('一')).not.toBeInTheDocument();
    expect(screen.getByText('二')).toBeInTheDocument();
  });
});

describe('分頁標題', () => {
  it('跟著畫面換', () => {
    expect(pageTitle('')).toBe('playmat');
    expect(pageTitle('#/collection')).toBe('收藏｜playmat');
    expect(pageTitle('#/decks/abc')).toBe('牌組｜playmat');
    expect(pageTitle('#/room/K7M2QX')).toBe('房間 K7M2QX｜playmat');
  });
});
