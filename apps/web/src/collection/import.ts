import type { CollectionStore } from './store';
import { nameFromFile } from './text';
import type { CardRecord, ImageProcessor } from './types';

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ACCEPTED_EXTENSION = /\.(jpe?g|png|webp)$/i;

export function isAcceptedImage(file: File): boolean {
  return ACCEPTED_TYPES.has(file.type) || (!file.type && ACCEPTED_EXTENSION.test(file.name));
}

export interface ImportOptions {
  store: CollectionStore;
  processor: ImageProcessor;
  /** 同時壓縮幾張。 */
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  onAdded?: (card: CardRecord) => void;
}

export interface ImportSummary {
  total: number;
  added: CardRecord[];
  /** 已經在收藏裡、略過的檔名。 */
  duplicates: string[];
  /** 讀不出來的檔名。 */
  failed: string[];
  /** 不是支援格式、直接忽略的檔案數。 */
  ignored: number;
  stopped: boolean;
  quotaExceeded: boolean;
}

const byName = (a: File, b: File) =>
  a.name.localeCompare(b.name, 'zh-Hant-TW', { numeric: true, sensitivity: 'base' });

/**
 * 匯入多張圖檔：照檔名排序，邊壓縮邊存，壓縮可以並行，寫入一次一張。
 * 中途停止時，已經存好的卡片會留著。
 */
export async function importFiles(files: File[], options: ImportOptions): Promise<ImportSummary> {
  const { store, processor, concurrency = 3, signal, onProgress, onAdded } = options;
  const accepted = files.filter(isAcceptedImage).sort(byName);
  const summary: ImportSummary = {
    total: accepted.length,
    added: [],
    duplicates: [],
    failed: [],
    ignored: files.length - accepted.length,
    stopped: false,
    quotaExceeded: false,
  };
  const batchStart = Date.now();
  let next = 0;
  let done = 0;
  let writes: Promise<void> = Promise.resolve();
  const halted = () => signal?.aborted || summary.quotaExceeded;

  const finish = () => {
    done++;
    onProgress?.(done, accepted.length);
  };

  async function lane() {
    while (next < accepted.length && !halted()) {
      const index = next++;
      const file = accepted[index]!;
      try {
        const image = await processor.process(file);
        if (halted()) break;
        writes = writes.then(async () => {
          if (halted()) return;
          try {
            const card = await store.addCard(nameFromFile(file.name), image, batchStart + index);
            if (card) {
              summary.added.push(card);
              onAdded?.(card);
            } else {
              summary.duplicates.push(file.name);
            }
          } catch (error) {
            if (error instanceof DOMException && error.name === 'QuotaExceededError') {
              summary.quotaExceeded = true;
            } else {
              summary.failed.push(file.name);
            }
          }
        });
        await writes;
      } catch {
        summary.failed.push(file.name);
      }
      finish();
    }
  }

  onProgress?.(0, accepted.length);
  await Promise.all(Array.from({ length: Math.min(concurrency, accepted.length) }, lane));
  await writes;
  summary.stopped = Boolean(signal?.aborted);
  return summary;
}

/** 從拖放的內容取出所有檔案，資料夾會一路往下找。 */
export async function filesFromDataTransfer(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items]
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.() ?? null);
  if (entries.length === 0 || entries.some((e) => e === null)) return [...data.files];
  const files: File[] = [];
  for (const entry of entries) await collect(entry!, files);
  return files;
}

async function collect(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    out.push(
      await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      ),
    );
    return;
  }
  if (!entry.isDirectory) return;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // readEntries 一次最多回傳 100 筆，要一直讀到空為止
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) break;
    for (const child of batch) await collect(child, out);
  }
}
