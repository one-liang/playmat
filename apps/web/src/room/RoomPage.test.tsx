import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../ui/Toast';
import { RoomPage } from './RoomPage';
import { actionErrorText, formatLeft } from './useRoom';

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );
}

function renderRoom(code: string) {
  return render(
    <ToastProvider>
      <RoomPage code={code} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('加入房間', () => {
  it('這個瀏覽器沒有憑證時，先顯示房主和牌桌設定檔，再輸入暱稱', async () => {
    answer(200, { ok: true, code: 'ABC234', profileName: '基本', host: '阿哲', full: false });
    renderRoom('abc234');
    expect(await screen.findByRole('heading', { name: '加入阿哲的房間' })).toBeInTheDocument();
    expect(screen.getByText('房間代碼 ABC234，牌桌設定檔：基本')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '加入房間' })).toBeInTheDocument();
  });

  it('房間滿了', async () => {
    answer(200, { ok: true, code: 'ABC234', profileName: '基本', host: '阿哲', full: true });
    renderRoom('ABC234');
    expect(await screen.findByRole('heading', { name: '房間已經滿了' })).toBeInTheDocument();
  });

  it('找不到房間', async () => {
    answer(404, { ok: false, error: 'not-found' });
    renderRoom('ABC234');
    expect(await screen.findByRole('heading', { name: '找不到這個房間' })).toBeInTheDocument();
  });

  it('代碼格式不對時不必問伺服器', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    renderRoom('nope');
    expect(screen.getByRole('heading', { name: '找不到這個房間' })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('免費額度用完', async () => {
    answer(503, { ok: false, error: 'unavailable' });
    renderRoom('ABC234');
    expect(
      await screen.findByRole('heading', { name: '今天的免費額度用完了' }),
    ).toBeInTheDocument();
  });
});

describe('房間的小工具', () => {
  it('倒數寫成分和秒，不會變成負的', () => {
    expect(formatLeft(125_000)).toBe('2 分 05 秒');
    expect(formatLeft(400)).toBe('0 分 01 秒');
    expect(formatLeft(-3000)).toBe('0 分 00 秒');
  });

  it('房間的錯誤和牌桌操作的錯誤都有說明', () => {
    expect(actionErrorText('no-deck')).toBe('先選一副牌組。');
    expect(actionErrorText('disconnected')).toBe('沒有連線，這個動作沒有送出。');
    expect(actionErrorText('game-over')).not.toBe(actionErrorText('bad-message'));
  });
});
