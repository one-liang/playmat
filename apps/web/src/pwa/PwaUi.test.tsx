import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from '../app/TopBar';
import { HomePage } from '../room/HomePage';
import { ToastProvider } from '../ui/Toast';
import { listenForInstall, resetInstallForTest } from './install';
import { setPendingUpdate } from './status';
import { UpdateBanner } from './UpdateBanner';

afterEach(() => {
  vi.restoreAllMocks();
  act(() => setPendingUpdate(null));
});

describe('新版本提示', () => {
  it('有新版本時提示，按「重新整理」換上新版本', async () => {
    const user = userEvent.setup();
    const apply = vi.fn();
    render(<UpdateBanner />);
    expect(screen.queryByText('有新版本可以用了')).not.toBeInTheDocument();
    act(() => setPendingUpdate(apply));
    expect(screen.getByRole('status')).toHaveTextContent('有新版本可以用了');
    await user.click(screen.getByRole('button', { name: '重新整理' }));
    expect(apply).toHaveBeenCalledOnce();
  });

  it('按「稍後」先收起來，下一個新版本再提示', async () => {
    const user = userEvent.setup();
    render(<UpdateBanner />);
    act(() => setPendingUpdate(vi.fn()));
    await user.click(screen.getByRole('button', { name: '稍後' }));
    expect(screen.queryByText('有新版本可以用了')).not.toBeInTheDocument();
    act(() => setPendingUpdate(vi.fn()));
    expect(screen.getByText('有新版本可以用了')).toBeInTheDocument();
  });
});

describe('沒有網路時的首頁', () => {
  it('說明哪些功能還能用，不能開房間或加入房間；網路回來後恢復', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(
      <ToastProvider>
        <HomePage />
      </ToastProvider>,
    );
    const notice = screen.getByRole('status', { name: '目前沒有網路連線' });
    expect(notice).toHaveTextContent('單人牌桌');
    expect(screen.getByRole('button', { name: '建立房間' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '前往房間' })).toBeDisabled();

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText('目前沒有網路連線')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '建立房間' })).toBeEnabled();
  });
});

describe('安裝說明', () => {
  beforeEach(() => {
    resetInstallForTest();
    listenForInstall(window);
  });

  it('在 iPhone 上先說明怎麼加到主畫面，並提醒收藏要另外匯入', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    );
    render(<TopBar />);
    await user.click(screen.getByRole('button', { name: '安裝' }));
    const dialog = screen.getByRole('dialog', { name: '安裝 playmat' });
    const headings = within(dialog).getAllByRole('heading', { level: 3 });
    expect(headings[0]).toHaveTextContent('iPad 和 iPhone');
    expect(within(dialog).getByText(/加入主畫面/)).toBeInTheDocument();
    expect(within(dialog).getByText(/先在瀏覽器的收藏頁匯出收藏檔/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/這個瀏覽器不能/)).not.toBeInTheDocument();
  });

  it('瀏覽器可以直接安裝時，按「安裝」叫出瀏覽器的安裝視窗；裝好後按鈕消失', async () => {
    const user = userEvent.setup();
    render(<TopBar />);
    const prompt = vi.fn(() => Promise.resolve());
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);

    await user.click(screen.getByRole('button', { name: '安裝' }));
    const dialog = screen.getByRole('dialog', { name: '安裝 playmat' });
    await user.click(within(dialog).getByRole('button', { name: '安裝' }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.queryByRole('button', { name: '安裝' })).not.toBeInTheDocument();
  });

  it('不能安裝的瀏覽器說明可以改用哪些瀏覽器', async () => {
    const user = userEvent.setup();
    render(<TopBar />);
    await user.click(screen.getByRole('button', { name: '安裝' }));
    expect(screen.getByText(/這個瀏覽器不能把網站安裝成 App/)).toBeInTheDocument();
  });
});
