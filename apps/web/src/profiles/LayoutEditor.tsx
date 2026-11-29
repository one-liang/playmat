import type { GridRect, Layout, ZoneDef } from '@playmat/table-core';
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { mirrorRect } from '../table/geometry';
import { canPlace, handZone, matRows, matZones, nudgeZone, placeZone } from './editing';
import styles from './LayoutEditor.module.css';

const s = zhTW.profiles;
/** 格線間隔（px），要跟 LayoutEditor.module.css 的 --gap 對得上。 */
const GAP = 8;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const sameRect = (a: GridRect, b: GridRect) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** 區域的類型、格數和牌面狀態，例如「格位區 5 格，正面朝上」。 */
function zoneMeta(zone: ZoneDef): string {
  const kind = s.kind[zone.kind];
  const face = s.faceShort[zone.face];
  return zone.kind === 'slots'
    ? fill(s.zoneMetaSlots, { kind, n: zone.slots ?? 0, face })
    : fill(s.zoneMeta, { kind, face });
}

const area = (rect: GridRect): CSSProperties => ({
  gridColumn: `${rect.x + 1} / span ${rect.w}`,
  gridRow: `${rect.y + 1} / span ${rect.h}`,
});

interface Drag {
  id: string;
  mode: 'move' | 'resize';
  pointerId: number;
  startX: number;
  startY: number;
  origin: GridRect;
  stepX: number;
  stepY: number;
}

interface Preview {
  id: string;
  rect: GridRect;
  valid: boolean;
}

export interface LayoutEditorProps {
  layout: Layout;
  selected: string | null;
  /** reveal 為 true 時（點選、按 Enter）把區域設定切到畫面上；只是用 Tab 經過時是 false。 */
  onSelect: (zoneId: string, reveal: boolean) => void;
  onChange: (layout: Layout) => void;
}

/**
 * 版面編輯：下方是自己這一方，可以拖曳移動、拖右下角調整大小、用方向鍵微調；
 * 上方是對手那一方，轉 180 度鏡像，只能看。手牌區固定停靠在牌墊外。
 */
export function LayoutEditor({ layout, selected, onSelect, onChange }: LayoutEditorProps) {
  const hintId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const previewRef = useRef<Preview | null>(null);
  const [preview, setPreviewState] = useState<Preview | null>(null);

  const cols = layout.grid.cols;
  const rows = matRows(layout);
  const zones = matZones(layout);
  const hand = handZone(layout);
  const gridStyle = { '--cols': cols, '--rows': rows } as CSSProperties;
  const rectOf = (zone: ZoneDef) => (preview?.id === zone.id ? preview.rect : zone.rect);

  function setPreview(next: Preview | null) {
    previewRef.current = next;
    setPreviewState(next);
  }

  function begin(e: PointerEvent<HTMLElement>, zone: ZoneDef, mode: Drag['mode']) {
    const grid = gridRef.current;
    if (e.button !== 0 || !grid) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.closest<HTMLElement>('[data-zone]')?.focus();
    onSelect(zone.id, true);
    const box = grid.getBoundingClientRect();
    drag.current = {
      id: zone.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origin: zone.rect,
      stepX: (box.width + GAP) / cols,
      stepY: (box.height + GAP) / rows,
    };
    // 拖出區域外也繼續收到指標事件；不支援的環境（例如測試）就算了
    if ('setPointerCapture' in e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
    setPreview({ id: zone.id, rect: zone.rect, valid: true });
  }

  function track(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = Math.round((e.clientX - d.startX) / d.stepX);
    const dy = Math.round((e.clientY - d.startY) / d.stepY);
    const o = d.origin;
    const rect =
      d.mode === 'move'
        ? { ...o, x: clamp(o.x + dx, 0, cols - o.w), y: clamp(o.y + dy, 0, rows - o.h) }
        : { ...o, w: clamp(o.w + dx, 1, cols - o.x), h: clamp(o.h + dy, 1, rows - o.y) };
    const current = previewRef.current;
    if (current && sameRect(current.rect, rect)) return;
    setPreview({ id: d.id, rect, valid: canPlace(layout, d.id, rect) });
  }

  function finish(e: PointerEvent<HTMLElement>, commit: boolean) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    const p = previewRef.current;
    setPreview(null);
    if (!commit || !p?.valid || sameRect(p.rect, d.origin)) return;
    const next = placeZone(layout, d.id, p.rect);
    if (next) onChange(next);
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>, zone: ZoneDef) {
    const dirs: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = dirs[e.key];
    if (dir) {
      e.preventDefault();
      const next = nudgeZone(layout, zone.id, dir[0], dir[1], !e.shiftKey);
      if (next) onChange(next);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(zone.id, true);
    }
  }

  const emptyRows = Array.from({ length: rows }, (_, y) => y).some(
    (y) => !zones.some((z) => y >= z.rect.y && y < z.rect.y + z.rect.h),
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.board}>
        <div className={cx(styles.half, styles.mirrored)} aria-hidden>
          <div className={cx(styles.handDock, styles.handStatic)}>
            <span className={styles.zoneName}>{hand.name}</span>
            <span className={styles.sideLabel}>{s.opponentSide}</span>
          </div>
          <div className={styles.grid} style={gridStyle}>
            {zones.map((zone) => (
              <div
                key={zone.id}
                className={cx(styles.ghost, zone.kind === 'free' && styles.zoneFree)}
                style={area(mirrorRect(rectOf(zone), cols, rows))}
              >
                <span className={styles.zoneName}>{zone.name}</span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.midline} />

        <div className={styles.half}>
          <div
            ref={gridRef}
            className={styles.grid}
            style={gridStyle}
            role="group"
            aria-label={s.yourSide}
          >
            {Array.from({ length: cols * rows }, (_, i) => (
              <span
                key={i}
                className={styles.cell}
                style={area({ x: i % cols, y: Math.floor(i / cols), w: 1, h: 1 })}
              />
            ))}
            {zones.map((zone) => {
              const rect = rectOf(zone);
              const dragging = preview?.id === zone.id;
              return (
                <div
                  key={zone.id}
                  data-zone={zone.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected === zone.id}
                  aria-label={fill(s.zoneLabel, {
                    name: zone.name,
                    meta: zoneMeta(zone),
                    x: rect.x + 1,
                    y: rect.y + 1,
                    w: rect.w,
                    h: rect.h,
                  })}
                  aria-describedby={hintId}
                  className={cx(
                    styles.zone,
                    zone.kind === 'free' && styles.zoneFree,
                    selected === zone.id && styles.selected,
                    dragging && styles.dragging,
                    dragging && !preview.valid && styles.invalid,
                  )}
                  style={area(rect)}
                  onPointerDown={(e) => begin(e, zone, 'move')}
                  onPointerMove={track}
                  onPointerUp={(e) => finish(e, true)}
                  onPointerCancel={(e) => finish(e, false)}
                  onKeyDown={(e) => onKeyDown(e, zone)}
                  onFocus={() => onSelect(zone.id, false)}
                >
                  <span className={styles.zoneHead}>
                    <span className={styles.zoneName}>{zone.name}</span>
                    {zone.id === layout.deckZoneId && (
                      <span className={styles.badge}>{s.deckBadge}</span>
                    )}
                  </span>
                  <span className={styles.zoneMeta}>{zoneMeta(zone)}</span>
                  <ZoneArt zone={zone} />
                  <span
                    className={styles.resize}
                    onPointerDown={(e) => begin(e, zone, 'resize')}
                    aria-hidden
                  />
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className={cx(styles.handDock, selected === hand.id && styles.selected)}
            aria-pressed={selected === hand.id}
            aria-label={fill(s.handLabel, { name: hand.name })}
            onClick={() => onSelect(hand.id, true)}
          >
            <span className={styles.zoneName}>{hand.name}</span>
            <span className={styles.zoneMeta}>{s.handDock}</span>
          </button>
        </div>
      </div>
      <p id={hintId} className={styles.hint}>
        {s.layoutHint}
        {emptyRows && <> {s.emptyRows}</>}
      </p>
    </div>
  );
}

/** 區域裡的示意：牌堆是一疊牌的外框，格位區是一排格位，自由區留白。 */
function ZoneArt({ zone }: { zone: ZoneDef }) {
  if (zone.kind === 'pile') {
    return (
      <span className={styles.art} aria-hidden>
        <span className={styles.pileArt} />
      </span>
    );
  }
  if (zone.kind === 'slots') {
    const n = zone.slots ?? 1;
    return (
      <span
        className={cx(styles.art, styles.slotsArt)}
        style={{ '--slots': n } as CSSProperties}
        aria-hidden
      >
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className={styles.slot} />
        ))}
      </span>
    );
  }
  return null;
}
