import { needsSpace } from '../text/spacing';

/**
 * 把字串裡的 {key} 換成對應的值。
 * 代入的值跟前後的中文、英數接在一起時，自動補上半形空白，例如卡名是英文時。
 */
export function fill(template: string, values: Record<string, string | number>): string {
  let out = '';
  let last = 0;
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    const key = match[1]!;
    if (!(key in values)) continue;
    const before = template.slice(last, match.index);
    const value = String(values[key]);
    const after = template.slice(match.index + match[0].length);
    out += before;
    if (needsSpace(out, value)) out += ' ';
    out += value;
    if (needsSpace(value, after)) out += ' ';
    last = match.index + match[0].length;
  }
  return out + template.slice(last);
}
