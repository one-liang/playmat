/** 讓瀏覽器把一段文字存成檔案。 */
export function downloadText(fileName: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // 點下去之後瀏覽器才開始下載，等一下再收回網址
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
