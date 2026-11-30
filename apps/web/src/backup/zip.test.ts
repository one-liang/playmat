import { describe, expect, it } from 'vitest';
import { crc32, createZip, openZip, ZipError } from './zip';

const text = (s: string) => new TextEncoder().encode(s);

describe('ZIP', () => {
  it('CRC32 跟標準值一樣', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('寫進去的檔案可以原封不動讀回來，中文檔名也可以', async () => {
    const image = new Uint8Array(5000).map((_, i) => (i * 7) % 256);
    const zip = createZip([
      { path: 'playmat.json', data: text('{"type":"測試"}') },
      { path: 'images/卡圖.webp', data: image },
      { path: 'empty.txt', data: new Uint8Array() },
    ]);
    const reader = await openZip(zip);
    expect(reader.paths).toEqual(['playmat.json', 'images/卡圖.webp', 'empty.txt']);
    expect(new TextDecoder().decode((await reader.read('playmat.json'))!)).toBe('{"type":"測試"}');
    expect(await reader.read('images/卡圖.webp')).toEqual(image);
    expect(await reader.read('empty.txt')).toEqual(new Uint8Array());
    expect(reader.has('images/卡圖.webp')).toBe(true);
    expect(await reader.read('nope')).toBeNull();
  });

  it('不是 ZIP 的檔案說明原因', async () => {
    await expect(openZip(new Blob(['{"hello":1}']))).rejects.toMatchObject({ code: 'not-zip' });
    await expect(openZip(new Blob([]))).rejects.toBeInstanceOf(ZipError);
  });

  it('內容被改過時讀得出來', async () => {
    const zip = createZip([{ path: 'a.bin', data: new Uint8Array([1, 2, 3, 4]) }]);
    const raw = new Uint8Array(await zip.arrayBuffer());
    // 資料在第一個項目的檔頭（30 位元組）和檔名（5 位元組）後面
    raw[30 + 5] = 99;
    const reader = await openZip(new Blob([raw]));
    await expect(reader.read('a.bin')).rejects.toMatchObject({ code: 'corrupted' });
  });

  it('檔案被截斷時讀得出來', async () => {
    const zip = createZip([{ path: 'a.bin', data: new Uint8Array(100) }]);
    const cut = zip.slice(0, zip.size - 10);
    await expect(openZip(cut)).rejects.toBeInstanceOf(ZipError);
  });
});
