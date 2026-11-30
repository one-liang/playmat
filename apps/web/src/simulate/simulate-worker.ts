import { runInSlices, type FromWorker, type ToWorker } from './slices';

// 起手模擬的 Web Worker：分批模擬，每批之間收得到新的要求或取消，舊的那次就停下來
let current = 0;
const post = (msg: FromWorker) => self.postMessage(msg);

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    current = 0;
    return;
  }
  const { id, request, seed } = msg;
  current = id;
  try {
    const counts = await runInSlices(
      request,
      seed,
      (done) => post({ type: 'progress', id, done }),
      () => current !== id,
    );
    if (counts) post({ type: 'done', id, counts });
  } catch (error) {
    post({ type: 'error', id, message: String(error) });
  }
};
