/**
 * 產生思源黑體（Noto Sans TC）的子集字型，放進 src/fonts/，讓網站自己提供字型、PWA 離線也能用。
 *
 * 收錄的字：
 * - ASCII 可列印字元、常用的全形標點與符號
 * - Big5 常用字（第一字面 A440 到 C67E，共 5401 字）
 * - 字串檔 src/strings/zh-TW.ts 裡出現的每一個字
 *
 * 字型原始檔和子集化工具不放進專案的相依套件（原始檔約 65 MB），要重新產生時在別的資料夾安裝：
 *
 *   npm i @expo-google-fonts/noto-sans-tc@0.4.4 subset-font@2.9.0
 *   node apps/web/scripts/subset-fonts.mjs <上面那個資料夾的 node_modules 路徑>
 *
 * 字串檔加了新字卻不在常用字裡時，重新執行一次即可。
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const modules = process.argv[2];
if (!modules) {
  console.error('用法：node subset-fonts.mjs <node_modules 路徑>');
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, '..');
const outDir = join(webRoot, 'src', 'fonts');
const require = createRequire(join(modules, 'noop.js'));
const subsetFont = require('subset-font');
const fontDir = join(modules, '@expo-google-fonts', 'noto-sans-tc');

const WEIGHTS = [
  { weight: 400, file: '400Regular/NotoSansTC_400Regular.ttf' },
  { weight: 600, file: '600SemiBold/NotoSansTC_600SemiBold.ttf' },
];

function range(from, to) {
  let s = '';
  for (let c = from; c <= to; c++) s += String.fromCodePoint(c);
  return s;
}

/** Big5 第一字面（常用字）：A440 到 C67E。 */
function big5Common() {
  const decoder = new TextDecoder('big5');
  let s = '';
  for (let lead = 0xa4; lead <= 0xc6; lead++) {
    const trails = [...Array(0x7f - 0x40).keys()]
      .map((i) => 0x40 + i)
      .concat([...Array(0xff - 0xa1).keys()].map((i) => 0xa1 + i));
    for (const trail of trails) {
      if (lead === 0xc6 && trail > 0x7e) break;
      const ch = decoder.decode(new Uint8Array([lead, trail]));
      if (ch.length === 1 && ch !== '�') s += ch;
    }
  }
  return s;
}

const strings = readFileSync(join(webRoot, 'src', 'strings', 'zh-TW.ts'), 'utf8');
const chars = new Set(
  [
    range(0x20, 0x7e),
    '‘’“”…—–×÷°',
    range(0x3000, 0x303f),
    range(0xff01, 0xff5e),
    big5Common(),
    strings,
  ].join(''),
);
chars.delete('\n');
chars.delete('\r');
const text = [...chars].join('');
console.log(`收錄 ${chars.size} 個字元`);

mkdirSync(outDir, { recursive: true });
for (const { weight, file } of WEIGHTS) {
  const source = readFileSync(join(fontDir, file));
  const out = await subsetFont(source, text, { targetFormat: 'woff2' });
  const target = join(outDir, `noto-sans-tc-${weight}.woff2`);
  writeFileSync(target, out);
  console.log(`${target}：${(out.length / 1024).toFixed(0)} KB`);
}
copyFileSync(join(fontDir, 'LICENSE_FONT'), join(outDir, 'OFL.txt'));
