import type {
  DeckRules,
  Face,
  GridRect,
  Layout,
  SetupStep,
  TableProfile,
  ZoneDef,
  ZoneKind,
} from './types';

/** 版面的問題。介面依 code 顯示對應的說明文字。 */
export type LayoutProblem =
  | { code: 'deck-missing' }
  | { code: 'deck-not-pile'; zoneId: string }
  | { code: 'hand-face'; zoneId: string }
  | { code: 'hand-count'; count: number }
  | { code: 'duplicate-id'; zoneId: string }
  | { code: 'slots-count'; zoneId: string }
  | { code: 'out-of-grid'; zoneId: string }
  | { code: 'overlap'; zoneId: string; otherId: string };

/** 設定檔的問題：版面的問題，加上開局程序的問題。 */
export type ProfileProblem =
  LayoutProblem | { code: 'setup-zone'; step: number } | { code: 'setup-no-room'; step: number };

function overlaps(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * 檢查版面是否能用來建立牌桌，回傳所有問題；沒有問題時回傳空陣列。
 * 手牌區固定停靠在牌墊外，所以每個版面恰好一個，也不跟其他區域比較是否重疊。
 */
export function validateLayout(layout: Layout): LayoutProblem[] {
  const problems: LayoutProblem[] = [];
  const seen = new Set<string>();

  for (const zone of layout.zones) {
    if (seen.has(zone.id)) problems.push({ code: 'duplicate-id', zoneId: zone.id });
    seen.add(zone.id);

    if (zone.kind === 'hand' && zone.face !== 'owner') {
      problems.push({ code: 'hand-face', zoneId: zone.id });
    }

    const slotsOk =
      zone.kind === 'slots'
        ? Number.isInteger(zone.slots) && (zone.slots ?? 0) >= 1
        : zone.slots === undefined;
    if (!slotsOk) problems.push({ code: 'slots-count', zoneId: zone.id });

    const { x, y, w, h } = zone.rect;
    const inGrid =
      x >= 0 &&
      y >= 0 &&
      w >= 1 &&
      h >= 1 &&
      x + w <= layout.grid.cols &&
      y + h <= layout.grid.rows;
    if (!inGrid) problems.push({ code: 'out-of-grid', zoneId: zone.id });
  }

  const onMat = layout.zones.filter((z) => z.kind !== 'hand');
  onMat.forEach((zone, i) => {
    const other = onMat.slice(0, i).find((o) => overlaps(o.rect, zone.rect));
    if (other) problems.push({ code: 'overlap', zoneId: zone.id, otherId: other.id });
  });

  const hands = layout.zones.length - onMat.length;
  if (hands !== 1) problems.push({ code: 'hand-count', count: hands });

  const deck = layout.zones.find((z) => z.id === layout.deckZoneId);
  if (!deck) problems.push({ code: 'deck-missing' });
  else if (deck.kind !== 'pile') problems.push({ code: 'deck-not-pile', zoneId: deck.id });

  return problems;
}

/**
 * 檢查整份設定檔：版面，加上開局程序的發牌步驟要指向牌庫和手牌區以外、確實存在的區域
 * （抽到手牌用抽牌步驟），而且發到格位區的張數不能超過格數，否則對局開不了。
 * 回傳所有問題；沒有問題時回傳空陣列。
 */
export function validateProfile(profile: TableProfile): ProfileProblem[] {
  const problems: ProfileProblem[] = validateLayout(profile.layout);
  const { zones, deckZoneId } = profile.layout;
  const dealt = new Map<string, number>();
  profile.setup.forEach((step, i) => {
    if (step.kind !== 'deal') return;
    const zone = zones.find((z) => z.id === step.zoneId);
    if (!zone || zone.kind === 'hand' || zone.id === deckZoneId) {
      problems.push({ code: 'setup-zone', step: i });
      return;
    }
    if (zone.kind !== 'slots') return;
    const total = (dealt.get(zone.id) ?? 0) + step.count;
    dealt.set(zone.id, total);
    if (total > (zone.slots ?? 0)) problems.push({ code: 'setup-no-room', step: i });
  });
  return problems;
}

/** 設定檔各欄位的上限。檔案和網路送來的設定檔超過就拒絕。 */
export const PROFILE_LIMITS = {
  idLength: 64,
  nameLength: 100,
  zones: 64,
  setupSteps: 50,
  /** 格線的欄數和列數。 */
  grid: 100,
  slots: 100,
  /** 開局程序一步的張數，也是同名上限。 */
  count: 999,
  deckSize: 9999,
  exemptTags: 50,
  tagLength: 40,
} as const;

// ---- 解析不可信的設定檔 ----

class Invalid extends Error {}

function invalid(): never {
  throw new Invalid();
}

type Obj = Record<string, unknown>;

function obj(v: unknown): Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : invalid();
}

function arr(v: unknown, max: number): unknown[] {
  return Array.isArray(v) && v.length <= max ? v : invalid();
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : invalid();
}

function int(v: unknown, min: number, max: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : invalid();
}

function oneOf<T extends string>(v: unknown, options: readonly T[]): T {
  return options.includes(v as T) ? (v as T) : invalid();
}

function optional<T>(v: unknown, parse: (v: unknown) => T): T | undefined {
  return v === undefined ? undefined : parse(v);
}

const L = PROFILE_LIMITS;
const FACES: readonly Face[] = ['both', 'owner', 'none'];
const ZONE_KINDS: readonly ZoneKind[] = ['pile', 'slots', 'free', 'hand'];

function rect(v: unknown): GridRect {
  const o = obj(v);
  return {
    x: int(o.x, 0, L.grid),
    y: int(o.y, 0, L.grid),
    w: int(o.w, 1, L.grid),
    h: int(o.h, 1, L.grid),
  };
}

function zoneDef(v: unknown): ZoneDef {
  const o = obj(v);
  const kind = oneOf(o.kind, ZONE_KINDS);
  const zone: ZoneDef = {
    id: str(o.id, L.idLength),
    kind,
    name: str(o.name, L.nameLength),
    face: oneOf(o.face, FACES),
    rect: rect(o.rect),
  };
  if (kind === 'slots') zone.slots = int(o.slots, 1, L.slots);
  return zone;
}

function deckRules(v: unknown): DeckRules {
  const o = obj(v);
  const rules: DeckRules = {};
  const size = optional(o.size, (x) => int(x, 1, L.deckSize));
  const copyLimit = optional(o.copyLimit, (x) => int(x, 1, L.count));
  const exemptTags = optional(o.exemptTags, (x) =>
    arr(x, L.exemptTags).map((t) => str(t, L.tagLength)),
  );
  if (size !== undefined) rules.size = size;
  if (copyLimit !== undefined) rules.copyLimit = copyLimit;
  if (exemptTags !== undefined) rules.exemptTags = exemptTags;
  return rules;
}

function setupStep(v: unknown): SetupStep {
  const o = obj(v);
  switch (o.kind) {
    case 'shuffle':
      return { kind: 'shuffle' };
    case 'draw':
      return { kind: 'draw', count: int(o.count, 1, L.count) };
    case 'deal':
      return {
        kind: 'deal',
        count: int(o.count, 1, L.count),
        zoneId: str(o.zoneId, L.idLength),
        face: oneOf(o.face, FACES),
      };
    default:
      return invalid();
  }
}

/**
 * 解析從網路或檔案來的設定檔：型別和範圍都要對，而且通過 validateProfile。
 * 通過的話重新組出只含已知欄位的物件，多餘的欄位一律丟掉；不合格回傳 null。
 */
export function parseProfile(v: unknown): TableProfile | null {
  try {
    const o = obj(v);
    const layout = obj(o.layout);
    const grid = obj(layout.grid);
    const profile: TableProfile = {
      id: str(o.id, L.idLength),
      name: str(o.name, L.nameLength),
      layout: {
        grid: { cols: int(grid.cols, 1, L.grid), rows: int(grid.rows, 1, L.grid) },
        zones: arr(layout.zones, L.zones).map(zoneDef),
        deckZoneId: str(layout.deckZoneId, L.idLength),
      },
      deckRules: deckRules(o.deckRules),
      setup: arr(o.setup, L.setupSteps).map(setupStep),
    };
    return validateProfile(profile).length === 0 ? profile : null;
  } catch (e) {
    if (e instanceof Invalid) return null;
    throw e;
  }
}
