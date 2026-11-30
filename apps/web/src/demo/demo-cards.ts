import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';

/*
 * 內建的示範卡片：playmat 自己畫的中性幾何圖案，讓還沒有卡圖的人也能先試玩牌桌。
 * 卡面只有卡名、一個大圖形和「示範卡片」標示，刻意不模仿任何現有卡牌遊戲的版面。
 * 執行時用 canvas 畫成 PNG，再走一般的匯入流程存進收藏。
 */

const d = zhTW.demo;

export type DemoShape = 'circle' | 'square' | 'triangle' | 'diamond';

interface DemoHue {
  main: string;
  tint: string;
  ink: string;
}

export interface DemoCardSpec {
  /** 匯入用的檔名，匯入時照檔名排序，所以收藏裡的順序跟這裡一樣。 */
  file: string;
  name: string;
  shape: DemoShape;
  hue: DemoHue;
}

const HUES: readonly DemoHue[] = [
  { main: '#d4524c', tint: '#f5dedb', ink: '#6e211d' },
  { main: '#3b78d8', tint: '#dce6f8', ink: '#1b3b73' },
  { main: '#2f9466', tint: '#d6ede1', ink: '#17533a' },
];
const SHAPES: readonly DemoShape[] = ['circle', 'square', 'triangle', 'diamond'];

export const DEMO_CARDS: readonly DemoCardSpec[] = HUES.flatMap((hue, c) =>
  SHAPES.map((shape, s) => {
    const n = c * SHAPES.length + s + 1;
    return {
      file: `demo-${String(n).padStart(2, '0')}.png`,
      name: fill(d.cardName, { color: d.colors[c]!, shape: d.shapes[s]! }),
      shape,
      hue,
    };
  }),
);

/** 示範牌組裡每張卡放幾張。 */
export const DEMO_COPIES = 2;

export const CARD_WIDTH = 600;
export const CARD_HEIGHT = 838;

const FONT =
  "'Noto Sans TC Subset', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
const PAPER = '#f4f2ed';
const TEXT = '#1c1e22';
const TEXT_MUTED = '#4a4d54';

/** 把所有示範卡片畫成 PNG 檔。只能在瀏覽器裡執行。 */
export async function renderDemoCards(): Promise<File[]> {
  const text = [...DEMO_CARDS.map((c) => c.name), d.cardLabel, d.cardBody, '0123456789／'].join('');
  // 字型還沒下載好就畫，卡名會變成系統字型
  await Promise.all([
    document.fonts.load(`600 48px ${FONT}`, text),
    document.fonts.load(`400 26px ${FONT}`, text),
  ]).catch(() => undefined);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援 canvas');

  const files: File[] = [];
  for (const [i, spec] of DEMO_CARDS.entries()) {
    drawCard(ctx, spec, i);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('畫不出示範卡片');
    files.push(new File([blob], spec.file, { type: 'image/png' }));
  }
  return files;
}

function drawCard(ctx: CanvasRenderingContext2D, spec: DemoCardSpec, index: number) {
  const { hue } = spec;
  ctx.save();
  ctx.clearRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 外框
  ctx.strokeStyle = hue.ink;
  ctx.lineWidth = 4;
  roundRect(ctx, 22, 22, CARD_WIDTH - 44, CARD_HEIGHT - 44, 22);
  ctx.stroke();

  // 卡名與編號
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = TEXT;
  ctx.font = `600 46px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(spec.name, 52, 104);
  ctx.fillStyle = hue.ink;
  ctx.font = `400 26px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    fill(zhTW.collection.position, { i: index + 1, n: DEMO_CARDS.length }),
    CARD_WIDTH - 52,
    100,
  );

  // 圖案區：淺色底、點狀網格、正中間一個大圖形
  const art = { x: 44, y: 132, w: CARD_WIDTH - 88, h: 488 };
  ctx.fillStyle = hue.tint;
  roundRect(ctx, art.x, art.y, art.w, art.h, 16);
  ctx.fill();
  ctx.save();
  roundRect(ctx, art.x, art.y, art.w, art.h, 16);
  ctx.clip();
  ctx.fillStyle = hue.ink;
  ctx.globalAlpha = 0.14;
  for (let y = art.y + 20; y < art.y + art.h; y += 32) {
    for (let x = art.x + 20; x < art.x + art.w; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  const cx = CARD_WIDTH / 2;
  const cy = art.y + art.h / 2;
  ctx.strokeStyle = hue.ink;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 3;
  shapePath(ctx, spec.shape, cx, cy, 168);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = hue.main;
  shapePath(ctx, spec.shape, cx, cy, 138);
  ctx.fill();
  ctx.strokeStyle = hue.ink;
  ctx.lineWidth = 4;
  ctx.stroke();

  // 說明與「示範卡片」標示
  ctx.strokeStyle = hue.ink;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, 656);
  ctx.lineTo(CARD_WIDTH - 52, 656);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `400 26px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(d.cardBody, 52, 706);

  ctx.font = `600 26px ${FONT}`;
  const labelWidth = ctx.measureText(d.cardLabel).width + 44;
  ctx.fillStyle = hue.ink;
  roundRect(ctx, 44, 742, labelWidth, 50, 25);
  ctx.fill();
  ctx.fillStyle = PAPER;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(d.cardLabel, 44 + labelWidth / 2, 768);

  ctx.fillStyle = hue.main;
  shapePath(ctx, spec.shape, CARD_WIDTH - 76, 767, 22);
  ctx.fill();
  ctx.strokeStyle = hue.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 以 (cx, cy) 為中心、大約 r 半徑的圖形路徑，視覺上的大小大致相同。 */
function shapePath(
  ctx: CanvasRenderingContext2D,
  shape: DemoShape,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.beginPath();
  switch (shape) {
    case 'circle':
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
    case 'square': {
      const s = r * 0.9;
      ctx.rect(cx - s, cy - s, s * 2, s * 2);
      break;
    }
    case 'triangle': {
      // 重心放在中心，往下挪一點讓視覺上置中
      const R = r * 1.25;
      const oy = cy + R * 0.12;
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 3;
        const x = cx + R * Math.cos(a);
        const y = oy + R * Math.sin(a);
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      break;
    }
    case 'diamond': {
      const R = r * 1.2;
      ctx.moveTo(cx, cy - R);
      ctx.lineTo(cx + R, cy);
      ctx.lineTo(cx, cy + R);
      ctx.lineTo(cx - R, cy);
      break;
    }
  }
  ctx.closePath();
}
