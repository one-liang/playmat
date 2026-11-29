/**
 * 編輯牌桌設定檔用的純函式。編輯器只透過這些函式改設定檔，
 * 所以牌庫一定是牌堆、手牌區恰好一個、區域不重疊也不超出格線。
 */
import {
  PROFILE_LIMITS,
  parseProfile,
  type GridRect,
  type Layout,
  type SetupStep,
  type TableProfile,
  type ZoneDef,
  type ZoneKind,
} from '@playmat/table-core';

/** 編輯器的上限：比檔案格式嚴格，畫面放得下。 */
export const EDITOR_LIMITS = {
  cols: 24,
  /** 牌墊的列數，不含手牌區那一列。 */
  rows: 12,
  slots: 20,
  /** 牌墊上的區域數，不含手牌區。 */
  zones: 24,
  profileName: 40,
  zoneName: 20,
  setupSteps: 20,
  count: PROFILE_LIMITS.count,
  deckSize: PROFILE_LIMITS.deckSize,
} as const;

/** 畫在牌墊上的區域類型；手牌區固定停靠在牌墊外，不能新增。 */
export type MatKind = Exclude<ZoneKind, 'hand'>;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** 牌墊的列數：手牌區固定佔最後一整列。 */
export function matRows(layout: Layout): number {
  return layout.grid.rows - 1;
}

export function handZone(layout: Layout): ZoneDef {
  return layout.zones.find((z) => z.kind === 'hand')!;
}

export function matZones(layout: Layout): ZoneDef[] {
  return layout.zones.filter((z) => z.kind !== 'hand');
}

function withHandRow(layout: Layout, cols: number, rows: number): Layout {
  return {
    ...layout,
    grid: { cols, rows: rows + 1 },
    zones: layout.zones.map((z) =>
      z.kind === 'hand' ? { ...z, rect: { x: 0, y: rows, w: cols, h: 1 } } : z,
    ),
  };
}

/**
 * 整理成編輯器用的固定格式：手牌區獨佔最後一整列，其他區域畫在上面。
 * 只有手牌區用到的列在牌桌上本來就不畫，所以拿掉；完全空著的列保留。
 * 已經是這個格式的版面原樣回傳。
 */
export function normalizeLayout(layout: Layout): Layout {
  const hand = layout.zones.find((z) => z.kind === 'hand');
  if (!hand) return layout;
  const used = new Set<number>();
  for (const z of matZones(layout)) {
    for (let y = z.rect.y; y < z.rect.y + z.rect.h; y++) used.add(y);
  }
  const rowMap = new Map<number, number>();
  let rows = 0;
  for (let y = 0; y < layout.grid.rows; y++) {
    const handOnly = y >= hand.rect.y && y < hand.rect.y + hand.rect.h && !used.has(y);
    if (!handOnly) rowMap.set(y, rows++);
  }
  const zones = layout.zones.map((z) =>
    z.kind === 'hand' ? z : { ...z, rect: { ...z.rect, y: rowMap.get(z.rect.y) ?? z.rect.y } },
  );
  const next = withHandRow({ ...layout, zones }, layout.grid.cols, Math.max(1, rows));
  return JSON.stringify(next) === JSON.stringify(layout) ? layout : next;
}

/** 格線至少要多大才放得下所有區域。 */
export function minGridSize(layout: Layout): { cols: number; rows: number } {
  let cols = 1;
  let rows = 1;
  for (const z of matZones(layout)) {
    cols = Math.max(cols, z.rect.x + z.rect.w);
    rows = Math.max(rows, z.rect.y + z.rect.h);
  }
  return { cols, rows };
}

/** 改格線的欄數和列數，不會小到切掉區域，也不超過編輯器的上限。 */
export function resizeGrid(layout: Layout, cols: number, rows: number): Layout {
  const min = minGridSize(layout);
  return withHandRow(
    layout,
    clamp(cols, min.cols, EDITOR_LIMITS.cols),
    clamp(rows, min.rows, EDITOR_LIMITS.rows),
  );
}

function overlaps(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** 這個位置放不放得下：在牌墊格線內，而且不壓到其他區域（zoneId 是正在移動的區域）。 */
export function canPlace(layout: Layout, zoneId: string | null, rect: GridRect): boolean {
  const inGrid =
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.w >= 1 &&
    rect.h >= 1 &&
    rect.x + rect.w <= layout.grid.cols &&
    rect.y + rect.h <= matRows(layout);
  return inGrid && matZones(layout).every((z) => z.id === zoneId || !overlaps(z.rect, rect));
}

/** 把區域移到新的位置和大小；放不下時回傳 null。 */
export function placeZone(layout: Layout, zoneId: string, rect: GridRect): Layout | null {
  if (!canPlace(layout, zoneId, rect)) return null;
  return {
    ...layout,
    zones: layout.zones.map((z) => (z.id === zoneId ? { ...z, rect: { ...rect } } : z)),
  };
}

/** 方向鍵：move 是移動，否則是調整大小（右、下變大，左、上變小）。放不下時回傳 null。 */
export function nudgeZone(
  layout: Layout,
  zoneId: string,
  dx: number,
  dy: number,
  move: boolean,
): Layout | null {
  const zone = layout.zones.find((z) => z.id === zoneId);
  if (!zone || zone.kind === 'hand') return null;
  const r = zone.rect;
  const rect = move ? { ...r, x: r.x + dx, y: r.y + dy } : { ...r, w: r.w + dx, h: r.h + dy };
  return placeZone(layout, zoneId, rect);
}

function uniqueId(layout: Layout, base: string): string {
  const taken = new Set(layout.zones.map((z) => z.id));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** 新區域的預設大小。 */
const DEFAULT_SIZE: Record<MatKind, { w: number; h: number }> = {
  pile: { w: 2, h: 2 },
  slots: { w: 4, h: 2 },
  free: { w: 4, h: 2 },
};

/** 由上到下、由左到右找第一個放得下 w × h 的位置。 */
function findSpot(layout: Layout, w: number, h: number): GridRect | null {
  for (let y = 0; y + h <= matRows(layout); y++) {
    for (let x = 0; x + w <= layout.grid.cols; x++) {
      const rect = { x, y, w, h };
      if (canPlace(layout, null, rect)) return rect;
    }
  }
  return null;
}

/**
 * 新增一個區域：先找放得下預設大小的空位，沒有就在下面加列，再不行就找 1 × 1 的空位。
 * 區域太多或真的放不下時回傳 null。
 */
export function addZone(
  profile: TableProfile,
  kind: MatKind,
  name: string,
): { profile: TableProfile; zoneId: string } | null {
  let layout = profile.layout;
  if (matZones(layout).length >= EDITOR_LIMITS.zones) return null;
  const { w: dw, h: dh } = DEFAULT_SIZE[kind];
  const w = Math.min(dw, layout.grid.cols);
  let rect = findSpot(layout, w, dh);
  if (!rect && matRows(layout) + dh <= EDITOR_LIMITS.rows) {
    const rows = matRows(layout);
    layout = resizeGrid(layout, layout.grid.cols, rows + dh);
    rect = { x: 0, y: rows, w, h: dh };
  }
  rect ??= findSpot(layout, 1, 1);
  if (!rect) return null;

  const id = uniqueId(layout, 'zone');
  const zone: ZoneDef = { id, kind, name, face: 'both', rect };
  if (kind === 'slots') zone.slots = clamp(rect.w, 1, EDITOR_LIMITS.slots);
  return {
    profile: { ...profile, layout: { ...layout, zones: [...layout.zones, zone] } },
    zoneId: id,
  };
}

/** 能不能刪掉這個區域：牌庫和手牌區不能刪。 */
export function canRemoveZone(layout: Layout, zoneId: string): boolean {
  const zone = layout.zones.find((z) => z.id === zoneId);
  return !!zone && zone.kind !== 'hand' && zone.id !== layout.deckZoneId;
}

/** 刪掉區域，連同開局程序裡發牌到這個區域的步驟。不能刪時回傳 null。 */
export function removeZone(
  profile: TableProfile,
  zoneId: string,
): { profile: TableProfile; removedSteps: number } | null {
  if (!canRemoveZone(profile.layout, zoneId)) return null;
  const setup = profile.setup.filter((s) => !(s.kind === 'deal' && s.zoneId === zoneId));
  return {
    profile: {
      ...profile,
      layout: {
        ...profile.layout,
        zones: profile.layout.zones.filter((z) => z.id !== zoneId),
      },
      setup,
    },
    removedSteps: profile.setup.length - setup.length,
  };
}

/** 修改區域的名稱、牌面狀態或格數。手牌區的牌面狀態固定，格數只有格位區有。 */
export function updateZone(
  layout: Layout,
  zoneId: string,
  patch: Partial<Pick<ZoneDef, 'name' | 'face' | 'slots'>>,
): Layout {
  return {
    ...layout,
    zones: layout.zones.map((z) => {
      if (z.id !== zoneId) return z;
      const next = { ...z };
      if (patch.name !== undefined) {
        next.name = patch.name.normalize('NFC').trim().slice(0, EDITOR_LIMITS.zoneName) || z.name;
      }
      if (patch.face !== undefined && z.kind !== 'hand') next.face = patch.face;
      if (patch.slots !== undefined && z.kind === 'slots') {
        next.slots = clamp(Math.round(patch.slots), 1, EDITOR_LIMITS.slots);
      }
      return next;
    }),
  };
}

/** 換區域類型。牌庫一定是牌堆，所以牌庫不能換；換成格位區時格數預設等於寬度。 */
export function setZoneKind(layout: Layout, zoneId: string, kind: MatKind): Layout {
  if (zoneId === layout.deckZoneId) return layout;
  return {
    ...layout,
    zones: layout.zones.map((z) => {
      if (z.id !== zoneId || z.kind === 'hand' || z.kind === kind) return z;
      const next: ZoneDef = { ...z, kind };
      if (kind === 'slots') next.slots = clamp(z.rect.w, 1, EDITOR_LIMITS.slots);
      else delete next.slots;
      return next;
    }),
  };
}

/** 指定牌庫，只有牌堆可以當牌庫。 */
export function setDeckZone(layout: Layout, zoneId: string): Layout {
  const zone = layout.zones.find((z) => z.id === zoneId);
  return zone?.kind === 'pile' ? { ...layout, deckZoneId: zoneId } : layout;
}

/** 開局程序可以發牌過去的區域：牌庫和手牌區以外的區域（抽到手牌用抽牌步驟）。 */
export function dealTargets(layout: Layout): ZoneDef[] {
  return matZones(layout).filter((z) => z.id !== layout.deckZoneId);
}

export function addStep(profile: TableProfile, step: SetupStep): TableProfile {
  if (profile.setup.length >= EDITOR_LIMITS.setupSteps) return profile;
  return { ...profile, setup: [...profile.setup, step] };
}

export function updateStep(profile: TableProfile, index: number, step: SetupStep): TableProfile {
  return { ...profile, setup: profile.setup.map((s, i) => (i === index ? step : s)) };
}

export function removeStep(profile: TableProfile, index: number): TableProfile {
  return { ...profile, setup: profile.setup.filter((_, i) => i !== index) };
}

/** 把一個步驟往前（-1）或往後（1）移一格；已經在頭尾時不動。 */
export function moveStep(profile: TableProfile, index: number, delta: -1 | 1): TableProfile {
  const to = index + delta;
  if (to < 0 || to >= profile.setup.length) return profile;
  const setup = [...profile.setup];
  [setup[index], setup[to]] = [setup[to]!, setup[index]!];
  return { ...profile, setup };
}

// ---- 匯出、匯入 ----

/** 設定檔檔案的格式名稱和版本。 */
export const PROFILE_FILE_TYPE = 'playmat-table-profile';
export const PROFILE_FILE_VERSION = 1;
/** 設定檔檔案的大小上限（bytes）。 */
export const PROFILE_FILE_MAX_BYTES = 256 * 1024;

/** 匯出成檔案內容。識別碼不匯出，匯入時重新產生。 */
export function profileFile(profile: TableProfile): string {
  const { name, layout, deckRules, setup } = profile;
  return `${JSON.stringify(
    {
      type: PROFILE_FILE_TYPE,
      version: PROFILE_FILE_VERSION,
      profile: { name, layout, deckRules, setup },
    },
    null,
    2,
  )}\n`;
}

/** 匯出的檔名：設定檔名稱拿掉檔名不能用的字元。 */
export function profileFileName(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '').trim();
  return `${safe || '牌桌設定檔'}.json`;
}

export type ProfileFileError = 'not-json' | 'not-profile' | 'newer-version' | 'invalid';

export type ProfileFileResult =
  { ok: true; profile: Omit<TableProfile, 'id'> } | { ok: false; error: ProfileFileError };

/** 讀設定檔檔案：格式和內容都要對，版面整理成編輯器用的格式。 */
export function readProfileFile(text: string): ProfileFileResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not-json' };
  }
  const file = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  if (file.type !== PROFILE_FILE_TYPE || typeof file.version !== 'number') {
    return { ok: false, error: 'not-profile' };
  }
  if (file.version > PROFILE_FILE_VERSION) return { ok: false, error: 'newer-version' };
  const body = typeof file.profile === 'object' && file.profile !== null ? file.profile : {};
  const parsed = parseProfile({ ...body, id: 'imported' });
  if (!parsed) return { ok: false, error: 'invalid' };
  const { name, layout, deckRules, setup } = parsed;
  return { ok: true, profile: { name, layout: normalizeLayout(layout), deckRules, setup } };
}
