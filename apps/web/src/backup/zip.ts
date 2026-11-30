/**
 * 最小的 ZIP 讀寫：只用「不壓縮」（stored）的方式存，卡圖本來就壓縮過，再壓也小不了多少。
 * 寫出的檔案可以用一般的解壓縮工具打開；讀的時候只接受不壓縮、沒有加密的項目。
 * 不支援 ZIP64，所以最多 65535 個項目、每個項目和整個檔案都要小於 4 GB。
 */

export const ZIP_MAX_ENTRIES = 0xffff;

export interface ZipInput {
  path: string;
  data: Uint8Array;
}

export class ZipError extends Error {
  constructor(
    readonly code: 'not-zip' | 'unsupported' | 'corrupted' | 'too-large',
    message: string,
  ) {
    super(message);
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const UTF8_FLAG = 0x0800;
const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const END_SIG = 0x06054b50;
const LIMIT = 0xffffffff;

/** ZIP 用的 DOS 日期時間（當地時間，精確到 2 秒）。 */
function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** 把幾個檔案包成一個 ZIP。資料直接放進 Blob，不會另外複製成一大塊記憶體。 */
export function createZip(files: readonly ZipInput[], modified = new Date()): Blob {
  if (files.length > ZIP_MAX_ENTRIES) throw new ZipError('too-large', '項目太多');
  const encoder = new TextEncoder();
  const stamp = dosDateTime(modified);
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.path);
    const size = file.data.length;
    if (size >= LIMIT || offset >= LIMIT) throw new ZipError('too-large', '檔案太大');
    const crc = crc32(file.data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, LOCAL_SIG, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, UTF8_FLAG, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, stamp.time, true);
    local.setUint16(12, stamp.date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(local.buffer, name as BlobPart, file.data as BlobPart);

    const entry = new Uint8Array(46 + name.length);
    const view = new DataView(entry.buffer);
    view.setUint32(0, CENTRAL_SIG, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, UTF8_FLAG, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, stamp.time, true);
    view.setUint16(14, stamp.date, true);
    view.setUint32(16, crc, true);
    view.setUint32(20, size, true);
    view.setUint32(24, size, true);
    view.setUint16(28, name.length, true);
    view.setUint32(42, offset, true);
    entry.set(name, 46);
    central.push(entry);

    offset += 30 + name.length + size;
  }

  const centralSize = central.reduce((sum, e) => sum + e.length, 0);
  if (offset + centralSize >= LIMIT) throw new ZipError('too-large', '檔案太大');
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END_SIG, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...(central as BlobPart[]), end.buffer], { type: 'application/zip' });
}

interface Entry {
  offset: number;
  size: number;
  crc: number;
}

export interface ZipReader {
  /** 檔案裡所有項目的路徑。 */
  paths: string[];
  has(path: string): boolean;
  /** 讀一個項目，順便檢查 CRC；沒有這個項目時回傳 null。 */
  read(path: string): Promise<Uint8Array | null>;
}

async function bytes(blob: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

/** 打開 ZIP：只讀檔尾的目錄，項目要用的時候才讀。 */
export async function openZip(blob: Blob): Promise<ZipReader> {
  const tailStart = Math.max(0, blob.size - (22 + 0xffff));
  const tail = await bytes(blob, tailStart, blob.size);
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let endAt = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === END_SIG) {
      endAt = i;
      break;
    }
  }
  if (endAt < 0) throw new ZipError('not-zip', '找不到 ZIP 目錄');

  const count = tailView.getUint16(endAt + 10, true);
  const centralSize = tailView.getUint32(endAt + 12, true);
  const centralOffset = tailView.getUint32(endAt + 16, true);
  if (centralOffset + centralSize > blob.size) throw new ZipError('corrupted', 'ZIP 目錄超出檔案');

  const dir = await bytes(blob, centralOffset, centralOffset + centralSize);
  const view = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, Entry>();
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > dir.length || view.getUint32(at, true) !== CENTRAL_SIG) {
      throw new ZipError('corrupted', 'ZIP 目錄損毀');
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const offset = view.getUint32(at + 42, true);
    const name = decoder.decode(dir.subarray(at + 46, at + 46 + nameLength));
    if (flags & 0x1 || method !== 0 || packed !== size) {
      throw new ZipError('unsupported', `不支援的 ZIP 項目：${name}`);
    }
    entries.set(name, { offset, size, crc });
    at += 46 + nameLength + extraLength + commentLength;
  }

  return {
    paths: [...entries.keys()],
    has: (path) => entries.has(path),
    async read(path) {
      const entry = entries.get(path);
      if (!entry) return null;
      const header = await bytes(blob, entry.offset, entry.offset + 30);
      const h = new DataView(header.buffer, header.byteOffset, header.byteLength);
      if (header.length < 30 || h.getUint32(0, true) !== LOCAL_SIG) {
        throw new ZipError('corrupted', `ZIP 項目損毀：${path}`);
      }
      const start = entry.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      if (start + entry.size > blob.size)
        throw new ZipError('corrupted', `ZIP 項目不完整：${path}`);
      const data = await bytes(blob, start, start + entry.size);
      if (crc32(data) !== entry.crc) throw new ZipError('corrupted', `ZIP 項目內容不符：${path}`);
      return data;
    },
  };
}
