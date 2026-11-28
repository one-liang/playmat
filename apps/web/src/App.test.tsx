import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';

afterEach(() => {
  window.location.hash = '';
});

describe('App', () => {
  it('顯示產品代號', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'playmat' })).toBeTruthy();
  });

  it('#/components 顯示元件總覽，選單選了會顯示結果', async () => {
    const user = userEvent.setup();
    render(<App />);
    act(() => {
      window.location.hash = '#/components';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { level: 1, name: '元件總覽' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '打開選單' }));
    await user.click(screen.getByRole('menuitem', { name: /翻面/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByText('選了：翻面')).toBeInTheDocument();
  });
});
