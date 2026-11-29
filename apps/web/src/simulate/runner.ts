import type { SimCounts } from '@playmat/table-core';
import { runInSlices, type FromWorker, type SimulationRequest, type ToWorker } from './slices';

export type { SimulationRequest } from './slices';

export interface SimulationRunner {
  /**
   * 開始模擬，還沒跑完的上一次會先取消。onProgress 收到已經完成的次數。
   * 跑完回傳統計；被取消時回傳 null。
   */
  run(request: SimulationRequest, onProgress: (done: number) => void): Promise<SimCounts | null>;
  /** 取消正在跑的模擬。 */
  cancel(): void;
  dispose(): void;
}

function randomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]!;
}

interface Job {
  id: number;
  resolve: (counts: SimCounts | null) => void;
  reject: (error: Error) => void;
  onProgress: (done: number) => void;
}

/** 記住目前這一次模擬；開始新的一次或取消時，舊的那次回傳 null。 */
function jobs() {
  let nextId = 1;
  let current: Job | null = null;
  return {
    start(onProgress: Job['onProgress']) {
      current?.resolve(null);
      const id = nextId++;
      const promise = new Promise<SimCounts | null>((resolve, reject) => {
        current = { id, resolve, reject, onProgress };
      });
      return { id, promise };
    },
    get(id: number) {
      return current?.id === id ? current : null;
    },
    finish(id: number) {
      const job = current?.id === id ? current : null;
      if (job) current = null;
      return job;
    },
    cancel() {
      current?.resolve(null);
      current = null;
    },
    rejectAll(error: Error) {
      current?.reject(error);
      current = null;
    },
  };
}

/** 在主執行緒分批模擬，給測試和不支援 Web Worker 的環境用。可以指定亂數種子讓結果固定。 */
export function createLocalRunner({ seed }: { seed?: number } = {}): SimulationRunner {
  const list = jobs();
  return {
    run(request, onProgress) {
      const { id, promise } = list.start(onProgress);
      runInSlices(
        request,
        seed ?? randomSeed(),
        (done) => list.get(id)?.onProgress(done),
        () => list.get(id) === null,
      ).then(
        (counts) => {
          if (counts) list.finish(id)?.resolve(counts);
        },
        (error: unknown) => list.finish(id)?.reject(error as Error),
      );
      return promise;
    },
    cancel: () => list.cancel(),
    dispose: () => list.cancel(),
  };
}

/**
 * 在 Web Worker 裡模擬，大量次數也不會卡住畫面。
 * Worker 第一次模擬時才建立，dispose 之後再模擬會重新建立。
 */
export function createWorkerRunner(): SimulationRunner {
  const list = jobs();
  let worker: Worker | null = null;

  function ensureWorker(): Worker {
    if (worker) return worker;
    const created = new Worker(new URL('./simulate-worker.ts', import.meta.url), {
      type: 'module',
    });
    created.onmessage = (event: MessageEvent<FromWorker>) => {
      const msg = event.data;
      if (msg.type === 'progress') list.get(msg.id)?.onProgress(msg.done);
      else if (msg.type === 'done') list.finish(msg.id)?.resolve(msg.counts);
      else list.finish(msg.id)?.reject(new Error(msg.message));
    };
    created.onerror = (event) => list.rejectAll(new Error(event.message));
    worker = created;
    return created;
  }

  return {
    run(request, onProgress) {
      const { id, promise } = list.start(onProgress);
      const msg: ToWorker = { type: 'run', id, request, seed: randomSeed() };
      ensureWorker().postMessage(msg);
      return promise;
    },
    cancel() {
      list.cancel();
      const msg: ToWorker = { type: 'cancel' };
      worker?.postMessage(msg);
    },
    dispose() {
      list.cancel();
      worker?.terminate();
      worker = null;
    },
  };
}

export function createDefaultRunner(): SimulationRunner {
  return typeof Worker !== 'undefined' ? createWorkerRunner() : createLocalRunner();
}
