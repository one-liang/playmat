import type { WorkerRequest, WorkerResponse } from './image-worker';
import { processImage } from './process-image';
import type { ImageProcessor, ProcessedImage } from './types';

/** 預設的同時壓縮數量：留一個核心給畫面，最多四個。 */
export function defaultConcurrency(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(4, cores - 1));
}

/** 用幾個 Web Worker 壓縮卡圖，每次交給手上工作最少的那個。 */
export function createWorkerProcessor(size = defaultConcurrency()): ImageProcessor {
  type Pending = { resolve: (r: ProcessedImage) => void; reject: (e: Error) => void };
  const pools = Array.from({ length: size }, () => {
    const worker = new Worker(new URL('./image-worker.ts', import.meta.url), { type: 'module' });
    const pending = new Map<number, Pending>();
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      if (event.data.ok) job.resolve(event.data.result);
      else job.reject(new Error(event.data.error));
    };
    worker.onerror = (event) => {
      for (const job of pending.values()) job.reject(new Error(event.message));
      pending.clear();
    };
    return { worker, pending };
  });
  let nextId = 1;

  return {
    process(file) {
      const pool = pools.reduce((a, b) => (b.pending.size < a.pending.size ? b : a));
      const id = nextId++;
      return new Promise<ProcessedImage>((resolve, reject) => {
        pool.pending.set(id, { resolve, reject });
        const request: WorkerRequest = { id, file };
        pool.worker.postMessage(request);
      });
    },
    dispose() {
      for (const { worker } of pools) worker.terminate();
    },
  };
}

/** 不支援在 Worker 裡用畫布時，在主執行緒壓縮。 */
export const mainThreadProcessor: ImageProcessor = { process: (file) => processImage(file) };

export function createDefaultProcessor(): ImageProcessor {
  const canUseWorker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  return canUseWorker ? createWorkerProcessor() : mainThreadProcessor;
}
