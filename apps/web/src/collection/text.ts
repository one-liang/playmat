const IMAGE_EXTENSION = /\.(jpe?g|png|webp)$/i;

/** 卡名預設是去掉副檔名的檔名。 */
export function nameFromFile(fileName: string): string {
  const name = fileName.normalize('NFC').replace(IMAGE_EXTENSION, '').trim();
  return name || fileName.normalize('NFC').trim();
}

/** 去掉空白、重複的標籤，保留第一次出現的寫法與順序。 */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
    const key = searchKey(tag);
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
}

/** 搜尋比對用：全形英數轉半形、不分大小寫。 */
export function searchKey(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}
