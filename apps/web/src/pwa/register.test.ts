import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './register';
import { setPendingUpdate, usePendingUpdate } from './status';
import { SKIP_WAITING } from './sw-core';

class FakeTarget {
  private listeners = new Map<string, Set<() => void>>();
  addEventListener(type: string, listener: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

class FakeWorker extends FakeTarget {
  state = 'installing';
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatch('statechange');
  }
}

class FakeRegistration extends FakeTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(() => Promise.resolve());
  /** 瀏覽器找到新版本，開始安裝。 */
  found() {
    const worker = new FakeWorker();
    this.installing = worker;
    this.dispatch('updatefound');
    return worker;
  }
}

class FakeContainer extends FakeTarget {
  registration = new FakeRegistration();
  register = vi.fn(() => Promise.resolve(this.registration));
  constructor(public controller: object | null) {
    super();
  }
}

function setup(controller: object | null) {
  const container = new FakeContainer(controller);
  const reload = vi.fn();
  const pending = renderHook(() => usePendingUpdate());
  const start = () =>
    act(() =>
      registerServiceWorker({
        container: container as unknown as ServiceWorkerContainer,
        reload,
      }),
    );
  return { container, reload, pending, start };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  act(() => setPendingUpdate(null));
});

describe('註冊 Service Worker', () => {
  it('第一次安裝時不提示新版本，也不重新載入', async () => {
    const { container, reload, pending, start } = setup(null);
    await start();
    expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    const worker = container.registration.installing ?? container.registration.found();
    act(() => worker.become('installed'));
    act(() => container.dispatch('controllerchange'));
    expect(pending.result.current).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('新版本裝好後先等著，使用者按了才換上並重新載入', async () => {
    const { container, reload, pending, start } = setup({});
    await start();
    const worker = container.registration.found();
    expect(pending.result.current).toBeNull();
    act(() => worker.become('installed'));
    expect(pending.result.current).not.toBeNull();
    expect(worker.postMessage).not.toHaveBeenCalled();

    act(() => pending.result.current!());
    expect(worker.postMessage).toHaveBeenCalledWith({ type: SKIP_WAITING });
    expect(reload).not.toHaveBeenCalled();
    container.dispatch('controllerchange');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('打開時已經有等著的新版本，也會提示', async () => {
    const { container, pending, start } = setup({});
    const worker = new FakeWorker();
    worker.state = 'installed';
    container.registration.waiting = worker;
    await start();
    act(() => pending.result.current!());
    expect(worker.postMessage).toHaveBeenCalledWith({ type: SKIP_WAITING });
  });

  it('別的分頁換上新版本時，這個分頁提示重新整理，不自己重新載入', async () => {
    const { container, reload, pending, start } = setup({});
    await start();
    act(() => container.dispatch('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
    act(() => pending.result.current!());
    expect(reload).toHaveBeenCalledOnce();
  });

  it('分頁一直開著時每小時檢查一次新版本', async () => {
    const { container, start } = setup({});
    await start();
    expect(container.registration.update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(container.registration.update).toHaveBeenCalledOnce();
  });

  it('註冊失敗時不影響網站', async () => {
    const { container, pending, start } = setup({});
    container.register.mockRejectedValueOnce(new Error('blocked'));
    await expect(start()).resolves.toBeUndefined();
    expect(pending.result.current).toBeNull();
  });
});
