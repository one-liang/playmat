import { sha256Hex } from './process-image';
import type { ImageProcessor } from './types';

/** 圖檔內容是一段文字，假裝壓縮完的卡圖就是那段文字。內容寫 broken 會讀取失敗。 */
export function imageFile(name: string, content = name, type = 'image/png'): File {
  return new File([content], name, { type });
}

/** delays：指定某些檔名要晚多久才壓縮完，用來模擬完成順序跟檔名順序不同。 */
export function fakeProcessor(
  delays: Record<string, number> = {},
): ImageProcessor & { calls: number } {
  return {
    calls: 0,
    async process(file) {
      this.calls++;
      const wait = delays[file.name];
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const text = await file.text();
      if (text === 'broken') throw new Error('讀不出來');
      const data = new TextEncoder().encode(text).buffer as ArrayBuffer;
      // 跟正式的一樣用 SHA-256 當識別碼，備份檔會檢查卡圖內容和識別碼對不對得上
      return {
        sourceHash: await sha256Hex(new TextEncoder().encode(`src-${text}`).buffer as ArrayBuffer),
        imageId: await sha256Hex(data),
        type: 'image/webp',
        data,
        width: 600,
        height: 838,
      };
    },
  };
}

export const uniqueDbName = () => `test-${crypto.randomUUID()}`;
