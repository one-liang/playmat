import { processImage } from './process-image';

export type WorkerRequest = { id: number; file: File };
export type WorkerResponse =
  | { id: number; ok: true; result: Awaited<ReturnType<typeof processImage>> }
  | { id: number; ok: false; error: string };

// 壓縮卡圖的 Web Worker，讓匯入大量圖檔時畫面不會卡住
self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, file } = event.data;
  try {
    const result = await processImage(file);
    const response: WorkerResponse = { id, ok: true, result };
    self.postMessage(response, { transfer: [result.data] });
  } catch (error) {
    const response: WorkerResponse = { id, ok: false, error: String(error) };
    self.postMessage(response);
  }
};
