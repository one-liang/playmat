import type { Layout } from './types';

/** 版面的問題。介面依 code 顯示對應的說明文字。 */
export type LayoutProblem =
  | { code: 'deck-missing' }
  | { code: 'deck-not-pile'; zoneId: string }
  | { code: 'hand-face'; zoneId: string }
  | { code: 'duplicate-id'; zoneId: string }
  | { code: 'slots-count'; zoneId: string }
  | { code: 'out-of-grid'; zoneId: string };

/** 檢查版面是否能用來建立牌桌，回傳所有問題；沒有問題時回傳空陣列。 */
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

  const deck = layout.zones.find((z) => z.id === layout.deckZoneId);
  if (!deck) problems.push({ code: 'deck-missing' });
  else if (deck.kind !== 'pile') problems.push({ code: 'deck-not-pile', zoneId: deck.id });

  return problems;
}
