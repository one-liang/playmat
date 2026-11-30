import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';

afterEach(() => {
  window.location.hash = '';
});

function go(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('App', () => {
  it('顯示產品名稱', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'playmat' })).toBeTruthy();
  });

  // 這個測試要排在其他會打開單人牌桌的測試前面：載入過一次之後就不會再出現讀取中
  it('按需載入的頁面：先顯示讀取中，頁面出來後焦點移到它的標題', async () => {
    render(<App />);
    go('#/play');
    expect(screen.getByText('正在讀取這一頁…')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: '單人牌桌' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );

    const title = await screen.findByRole('heading', { level: 1, name: '單人牌桌' });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.queryByText('正在讀取這一頁…')).not.toBeInTheDocument();
    expect(document.title).toBe('單人牌桌｜playmat');
  });

  it('#/components 顯示元件總覽，選單選了會顯示結果', async () => {
    const user = userEvent.setup();
    render(<App />);
    go('#/components');
    expect(await screen.findByRole('heading', { level: 1, name: '元件總覽' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '打開選單' }));
    await user.click(screen.getByRole('menuitem', { name: /翻面/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByText('選了：翻面')).toBeInTheDocument();
  });
});
