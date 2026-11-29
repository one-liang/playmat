import { describe, expect, it, vi } from 'vitest';
import { BASIC_PROFILE } from '../profiles/builtin';
import { createLocalRunner, type SimulationRequest } from './runner';
import { runInSlices } from './slices';

const request = (runs: number): SimulationRequest => ({
  profile: BASIC_PROFILE,
  cards: [
    { name: '火焰', tags: [], count: 4 },
    { name: '流水', tags: [], count: 56 },
  ],
  targets: [{ kind: 'name', value: '火焰', atLeast: 1 }],
  runs,
});

describe('分批模擬', () => {
  it('跑完指定的次數，進度一路增加到總數', async () => {
    const progress: number[] = [];
    const counts = await runInSlices(
      request(20_000),
      1,
      (n) => progress.push(n),
      () => false,
    );
    expect(counts?.runs).toBe(20_000);
    expect(progress.at(-1)).toBe(20_000);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('同樣的種子結果一樣', async () => {
    const a = await runInSlices(
      request(5_000),
      3,
      () => {},
      () => false,
    );
    const b = await runInSlices(
      request(5_000),
      3,
      () => {},
      () => false,
    );
    expect(a).toEqual(b);
  });

  it('被要求停下來時回傳 null', async () => {
    let stop = false;
    const counts = await runInSlices(
      request(1_000_000),
      1,
      () => {
        stop = true;
      },
      () => stop,
    );
    expect(counts).toBeNull();
  });

  it('不能模擬的設定直接丟出錯誤', async () => {
    await expect(
      runInSlices(
        { ...request(10), cards: [] },
        1,
        () => {},
        () => false,
      ),
    ).rejects.toThrow('empty-deck');
  });
});

describe('主執行緒的模擬', () => {
  it('開始新的一次時，上一次回傳 null；只有最新的一次收到進度和結果', async () => {
    const runner = createLocalRunner({ seed: 5 });
    const first = vi.fn();
    const firstRun = runner.run(request(1_000_000), first);
    const before = first.mock.calls.length;
    const second = runner.run(request(2_000), () => {});
    await expect(firstRun).resolves.toBeNull();
    const counts = await second;
    expect(counts?.runs).toBe(2_000);
    // 被取代之後不再收到進度
    expect(first).toHaveBeenCalledTimes(before);
  });

  it('取消後回傳 null', async () => {
    const runner = createLocalRunner();
    const run = runner.run(request(1_000_000), () => {});
    runner.cancel();
    await expect(run).resolves.toBeNull();
  });

  it('設定不能模擬時回傳錯誤', async () => {
    const runner = createLocalRunner();
    await expect(runner.run({ ...request(10), cards: [] }, () => {})).rejects.toThrow();
  });
});
