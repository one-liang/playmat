/**
 * 介面文字規則（PRD 3.11）的檢查。
 */

export type TextProblem = 'emoji' | 'dot-separator' | 'half-width-punctuation' | 'missing-space';

const CJK = '\\u3400-\\u9fff\\uf900-\\ufaff\\u3000-\\u303f\\uff00-\\uffef';
const EMOJI = /\p{Extended_Pictographic}/u;
const DOTS = /[．・·]/;
const HALF_PUNCT = new RegExp(`[${CJK}][,.:;?!()]|[,.:;?!()][${CJK}]`);
const MISSING_SPACE = /[㐀-鿿豈-﫿][A-Za-z0-9]|[A-Za-z0-9][㐀-鿿豈-﫿]/;

/** 回傳一句介面文字違反的規則。 */
export function findTextProblems(text: string): TextProblem[] {
  const problems: TextProblem[] = [];
  if (EMOJI.test(text)) problems.push('emoji');
  if (DOTS.test(text)) problems.push('dot-separator');
  if (HALF_PUNCT.test(text)) problems.push('half-width-punctuation');
  if (MISSING_SPACE.test(text)) problems.push('missing-space');
  return problems;
}

/** 列出字串檔裡每一句文字和它的路徑。 */
export function allStrings(tree: unknown, path = ''): [string, string][] {
  if (typeof tree === 'string') return [[path, tree]];
  if (typeof tree !== 'object' || tree === null) return [];
  return Object.entries(tree).flatMap(([key, value]) =>
    allStrings(value, path ? `${path}.${key}` : key),
  );
}
