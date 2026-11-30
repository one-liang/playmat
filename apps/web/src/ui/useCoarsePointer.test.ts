import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCoarsePointer } from './useCoarsePointer';

function stubPointer(coarse: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: coarse,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return (next: boolean) => {
    query.matches = next;
    for (const l of listeners) l();
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('觸控裝置', () => {
  it('跟著瀏覽器回報的主要指標切換', () => {
    const change = stubPointer(true);
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(true);
    act(() => change(false));
    expect(result.current).toBe(false);
  });

  it('瀏覽器不支援 matchMedia 時當作滑鼠', () => {
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);
  });
});
