import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TopBar } from './TopBar';

/** 手機直放時導覽列只顯示目前頁面的按鈕（寬畫面用 CSS 藏起來），按了展開全部連結。 */
describe('導覽列', () => {
  const toggle = () => screen.getByRole('button', { name: /主選單/ });

  it('按鈕寫著目前的頁面，按了展開、再按收起', async () => {
    const user = userEvent.setup();
    render(<TopBar current="decks" />);
    expect(toggle()).toHaveTextContent('牌組');
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: '牌組' })).toHaveAttribute('aria-current', 'page');
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('沒有目前頁面時寫「主選單」', () => {
    render(<TopBar />);
    expect(toggle()).toHaveTextContent('主選單');
  });

  it('點了連結、換頁、按 Escape 或點外面都會收起', async () => {
    const user = userEvent.setup();
    render(
      <>
        <TopBar current="collection" />
        <p>外面</p>
      </>,
    );

    await user.click(toggle());
    await user.click(screen.getByRole('link', { name: '單人牌桌' }));
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle());
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle());
    await user.keyboard('{Escape}');
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(toggle()).toHaveFocus();

    await user.click(toggle());
    fireEvent.pointerDown(screen.getByText('外面'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });
});
