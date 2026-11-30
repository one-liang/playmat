const CJK = /[㐀-鿿豈-﫿]/;
const ALNUM = /[A-Za-z0-9]/;

/** 兩段文字接在一起時，交界處是否該補半形空白（中文和英數之間）。 */
export function needsSpace(before: string, after: string): boolean {
  const a = before.at(-1);
  const b = after.at(0);
  if (!a || !b) return false;
  return (CJK.test(a) && ALNUM.test(b)) || (ALNUM.test(a) && CJK.test(b));
}
