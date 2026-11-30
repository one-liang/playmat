/** 讓瀏覽器把一個檔案存下來。 */
export function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // 點下去之後瀏覽器才開始下載，等一下再收回網址
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 讓瀏覽器把一段文字存成檔案。 */
export function downloadText(fileName: string, text: string, type = 'application/json') {
  downloadBlob(fileName, new Blob([text], { type }));
}

/** 去掉檔名不能用的字元；去掉之後是空的就用 fallback。 */
export function safeFileName(name: string, fallback: string): string {
  return name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '').trim() || fallback;
}
