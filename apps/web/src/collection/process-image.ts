import type { ProcessedImage } from './types';

/** 卡圖統一的寬度（像素）。 */
export const CARD_IMAGE_WIDTH = 600;
const WEBP_QUALITY = 0.85;
const JPEG_QUALITY = 0.88;

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 把一張圖檔縮放成統一寬度並壓縮成 WebP。
 * 主執行緒和 Web Worker 都能跑；瀏覽器不能輸出 WebP 時改用 JPEG。
 */
export async function processImage(file: Blob, width = CARD_IMAGE_WIDTH): Promise<ProcessedImage> {
  const source = await file.arrayBuffer();
  const sourceHash = await sha256Hex(source);
  // 支援 resize 選項的瀏覽器在解碼時就縮小，比畫到畫布上再縮清楚又快
  const bitmap = await createImageBitmap(file, { resizeWidth: width, resizeQuality: 'high' });
  try {
    const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
    const blob = await encode(bitmap, width, height);
    const data = await blob.arrayBuffer();
    return { sourceHash, imageId: await sha256Hex(data), type: blob.type, data, width, height };
  } finally {
    bitmap.close();
  }
}

async function encode(bitmap: ImageBitmap, width: number, height: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    draw(canvas.getContext('2d'), bitmap, width, height);
    const webp = await canvas.convertToBlob({ type: 'image/webp', quality: WEBP_QUALITY });
    if (webp.type === 'image/webp') return webp;
    return canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), bitmap, width, height);
  const toBlob = (type: string, quality: number) =>
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('無法輸出圖檔'))), type, quality),
    );
  const webp = await toBlob('image/webp', WEBP_QUALITY);
  return webp.type === 'image/webp' ? webp : toBlob('image/jpeg', JPEG_QUALITY);
}

function draw(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null,
  bitmap: ImageBitmap,
  width: number,
  height: number,
) {
  if (!ctx) throw new Error('無法建立畫布');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
}
