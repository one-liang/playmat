import type {
  CardView,
  HiddenPileCardView,
  PlayerSideView,
  Seat,
  TableProfile,
  VisibleCardView,
  ZoneDef,
} from '@playmat/table-core';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import type { CardTarget } from './table-context';

export function topTarget(view: CardView, owner: Seat, zone: ZoneDef): CardTarget {
  return { key: view.id, owner, ref: { id: view.id }, view, zone, host: null };
}

export function attachedTarget(view: CardView, host: CardTarget): CardTarget {
  return {
    key: view.id,
    owner: host.owner,
    ref: { id: view.id },
    view,
    zone: host.zone,
    host: host.key,
  };
}

/** 牌堆最上面那張：看得到就用實例識別碼，看不到就用位置指定。 */
export function pileTopTarget(
  view: VisibleCardView | HiddenPileCardView,
  owner: Seat,
  zone: ZoneDef,
): CardTarget {
  return view.hidden
    ? {
        key: `${owner}:${zone.id}:top`,
        owner,
        ref: { zone: zone.id, index: 0 },
        view,
        zone,
        host: null,
      }
    : topTarget(view, owner, zone);
}

/** 牌桌上每一張能操作的牌，用來把選取和滑過的鍵換回最新的狀態。 */
export function collectTargets(
  sides: readonly [PlayerSideView, PlayerSideView],
  profile: TableProfile,
): Map<string, CardTarget> {
  const map = new Map<string, CardTarget>();
  const addStack = (t: CardTarget) => {
    map.set(t.key, t);
    for (const a of (t.view as CardView).attached) addStack(attachedTarget(a, t));
  };
  sides.forEach((side, i) => {
    const seat = i as Seat;
    for (const zone of profile.layout.zones) {
      const view = side.zones[zone.id];
      if (!view) continue;
      switch (view.kind) {
        case 'pile': {
          const top = view.cards[0];
          if (top) map.set(pileTopTarget(top, seat, zone).key, pileTopTarget(top, seat, zone));
          for (const c of view.cards.slice(1)) {
            if (!c.hidden) map.set(c.id, topTarget(c, seat, zone));
          }
          break;
        }
        case 'hand':
          for (const c of view.cards) map.set(c.id, topTarget(c, seat, zone));
          break;
        case 'free':
          for (const p of view.cards) addStack(topTarget(p.card, seat, zone));
          break;
        case 'slots':
          for (const c of view.slots) if (c) addStack(topTarget(c, seat, zone));
          break;
      }
    }
  });
  return map;
}

/** 區域下方的小字：隱藏資訊說明誰看得到。公開的區域沒有。 */
export function visibilityNote(def: ZoneDef, ownerName: string): string | null {
  if (def.face === 'none') return zhTW.table.hiddenNone;
  if (def.face === 'owner') return fill(zhTW.table.hiddenOwner, { name: ownerName });
  return null;
}
