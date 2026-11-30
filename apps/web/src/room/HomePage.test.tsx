import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../ui/Toast';
import { getCredential } from './credentials';
import { HomePage } from './HomePage';

function renderHome() {
  return render(
    <ToastProvider>
      <HomePage />
    </ToastProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('首頁', () => {
  it('建房成功後存下房間憑證，前往房間', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true, code: 'ABC234', seat: 0, token: 't' }), {
          status: 201,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    renderHome();
    await user.type(screen.getByLabelText('暱稱'), '阿哲');
    await user.click(screen.getByRole('button', { name: '建立房間' }));
    await vi.waitFor(() => expect(window.location.hash).toBe('#/room/ABC234'));
    expect(getCredential('ABC234')).toMatchObject({ seat: 0, token: 't' });
    const body = JSON.parse(
      (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body).toMatchObject({ name: '阿哲', profile: { id: 'basic' } });
  });

  it('沒有暱稱時不送出', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    renderHome();
    await user.click(screen.getByRole('button', { name: '建立房間' }));
    expect(screen.getByText('暱稱要 1 到 20 個字。')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('免費額度用完時說明什麼時候恢復', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('<html></html>', { status: 503 }))),
    );
    renderHome();
    await user.type(screen.getByLabelText('暱稱'), '阿哲');
    await user.click(screen.getByRole('button', { name: '建立房間' }));
    expect(await screen.findByText(/早上 8 點重置/)).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });

  it('輸入房間代碼前往房間，大小寫和空白都可以', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(screen.getByLabelText('房間代碼'), 'abc 234');
    await user.click(screen.getByRole('button', { name: '前往房間' }));
    expect(window.location.hash).toBe('#/room/ABC234');
  });

  it('房間代碼格式不對時提示', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(screen.getByLabelText('房間代碼'), 'ABC10O');
    await user.click(screen.getByRole('button', { name: '前往房間' }));
    expect(screen.getByText(/房間代碼是 6 個英文字母或數字/)).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });
});
