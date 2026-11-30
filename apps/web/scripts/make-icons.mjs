/**
 * 產生 App 圖示，放進 public/：
 * - favicon.svg：瀏覽器分頁用
 * - icons/icon-192.png、icons/icon-512.png：一般圖示，圓角方形、四角透明
 * - icons/maskable-512.png：Android 會裁成各種形狀，內容縮在中間的安全範圍
 * - icons/apple-touch-icon.png：iPad、iPhone 主畫面用，滿版方形，系統自己加圓角
 *
 * 圖案：深灰底上兩張牌，後面一張是內建牌背的石板灰，前面一張是琥珀黃、中間一個菱形。
 * 不用任何套件：自己用超取樣畫，再用 zlib 壓成 PNG。改了圖案就重新執行：
 *
 *   node apps/web/scripts/make-icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const COLORS = {
  bg: '#1b1c1f',
  backFill: '#3d4550',
  backEdge: '#8b95a3',
  front: '#f2b33d',
  mark: '#1b1c1f',
};

/** 牌的大小（以圖示邊長為 1）：63 × 88 的比例。 */
const CARD = { hw: 0.19, hh: 0.19 * (88 / 63), r: 0.035 };
/** 兩張牌的位置和角度（度）。 */
const BACK = { x: 0.42, y: 0.5, angle: -14 };
const FRONT = { x: 0.59, y: 0.52, angle: 6 };
const EDGE = 0.02;
const DIAMOND = { hw: 0.075, hh: 0.115 };

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function inRoundRect(x, y, hw, hh, r) {
  const qx = Math.abs(x) - hw + r;
  const qy = Math.abs(y) - hh + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - r <= 0;
}

/** 把點轉到某張牌自己的座標（牌的中心是原點、沒有旋轉）。 */
function local(x, y, card, scale) {
  const a = (-card.angle * Math.PI) / 180;
  const dx = (x - 0.5) / scale + 0.5 - card.x;
  const dy = (y - 0.5) / scale + 0.5 - card.y;
  return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
}

/** 一個取樣點的顏色；null 表示透明。radius 是底色方塊的圓角，scale 是圖案縮放。 */
function sample(x, y, { radius, scale }) {
  if (!inRoundRect(x - 0.5, y - 0.5, 0.5, 0.5, radius)) return null;
  const [fx, fy] = local(x, y, FRONT, scale);
  if (inRoundRect(fx, fy, CARD.hw, CARD.hh, CARD.r)) {
    return Math.abs(fx) / DIAMOND.hw + Math.abs(fy) / DIAMOND.hh <= 1 ? COLORS.mark : COLORS.front;
  }
  const [bx, by] = local(x, y, BACK, scale);
  if (inRoundRect(bx, by, CARD.hw, CARD.hh, CARD.r)) {
    const inner = inRoundRect(bx, by, CARD.hw - EDGE, CARD.hh - EDGE, CARD.r - EDGE / 2);
    return inner ? COLORS.backFill : COLORS.backEdge;
  }
  return COLORS.bg;
}

const SS = 5;

function render(size, options) {
  const pixels = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) {
    const row = py * (size * 4 + 1);
    pixels[row] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const color = sample(
            (px + (sx + 0.5) / SS) / size,
            (py + (sy + 0.5) / SS) / size,
            options,
          );
          if (!color) continue;
          const [cr, cg, cb] = hex(color);
          r += cr;
          g += cg;
          b += cb;
          a++;
        }
      }
      const at = row + 1 + px * 4;
      if (a > 0) {
        pixels[at] = Math.round(r / a);
        pixels[at + 1] = Math.round(g / a);
        pixels[at + 2] = Math.round(b / a);
      }
      pixels[at + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return png(size, pixels);
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 每個色版 8 位元
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function svg() {
  const n = (v) => +(v * 512).toFixed(2);
  const card = (c, body) => `<g transform="rotate(${c.angle} ${n(c.x)} ${n(c.y)})">${body}</g>`;
  const rect = (c, inset, fill) =>
    `<rect x="${n(c.x - CARD.hw + inset)}" y="${n(c.y - CARD.hh + inset)}" width="${n(2 * (CARD.hw - inset))}" height="${n(2 * (CARD.hh - inset))}" rx="${n(CARD.r - inset / 2)}" fill="${fill}"/>`;
  const d = `M${n(FRONT.x)} ${n(FRONT.y - DIAMOND.hh)}L${n(FRONT.x + DIAMOND.hw)} ${n(FRONT.y)}L${n(FRONT.x)} ${n(FRONT.y + DIAMOND.hh)}L${n(FRONT.x - DIAMOND.hw)} ${n(FRONT.y)}Z`;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">',
    `<rect width="512" height="512" rx="${n(0.22)}" fill="${COLORS.bg}"/>`,
    card(BACK, rect(BACK, 0, COLORS.backEdge) + rect(BACK, EDGE, COLORS.backFill)),
    card(FRONT, rect(FRONT, 0, COLORS.front) + `<path d="${d}" fill="${COLORS.mark}"/>`),
    '</svg>',
    '',
  ].join('\n');
}

mkdirSync(join(out, 'icons'), { recursive: true });
const files = [
  ['icons/icon-192.png', render(192, { radius: 0.22, scale: 1 })],
  ['icons/icon-512.png', render(512, { radius: 0.22, scale: 1 })],
  // 安全範圍是中間直徑 80% 的圓，圖案縮小一點才不會被裁到
  ['icons/maskable-512.png', render(512, { radius: 0, scale: 0.78 })],
  ['icons/apple-touch-icon.png', render(180, { radius: 0, scale: 0.9 })],
  ['favicon.svg', svg()],
];
for (const [name, data] of files) {
  writeFileSync(join(out, name), data);
  console.log(`${name}：${(data.length / 1024).toFixed(1)} KB`);
}
