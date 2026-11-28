import type { Face, LogCardView, LogEntryView, LogPlace, Seat, ZoneDef } from '@playmat/table-core';
import { zhTW } from '../strings/zh-TW';
import { needsSpace } from '../text/spacing';

const s = zhTW.log;

type VisibleLogCard = Extract<LogCardView, { hidden: false }>;

/** 紀錄的一個片段：一般文字，或可以點開看卡圖的卡名。 */
export type Segment = { kind: 'text'; text: string } | { kind: 'card'; card: VisibleLogCard };

export interface LogContext {
  /** 看這份紀錄的玩家；單人牌桌是 null，雙方都用暱稱稱呼。 */
  viewer: Seat | null;
  names: readonly [string, string];
  zones: readonly Pick<ZoneDef, 'id' | 'kind' | 'name' | 'face'>[];
  deckZoneId: string;
}

type Value = string | number | Segment[];

const text = (t: string): Segment[] => [{ kind: 'text', text: t }];

/** 把樣板裡的 {名稱} 換成內容，回傳片段。 */
function fill(template: string, values: Record<string, Value>): Segment[] {
  const out: Segment[] = [];
  for (const part of template.split(/(\{\w+\})/)) {
    if (part === '') continue;
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    const value = key === undefined ? undefined : values[key];
    if (value === undefined) out.push(...text(part));
    else if (typeof value === 'object') out.push(...value);
    else out.push(...text(String(value)));
  }
  return out;
}

function who(seat: Seat, ctx: LogContext): string {
  return ctx.viewer === seat ? s.you : ctx.names[seat];
}

function cardSegments(card: LogCardView): Segment[] {
  return card.hidden ? fill(s.someCards, { n: 1 }) : [{ kind: 'card', card }];
}

function cardList(cards: LogCardView[]): Segment[] {
  return cards.flatMap((c, i) =>
    i === 0 ? cardSegments(c) : [...text(s.listSeparator), ...cardSegments(c)],
  );
}

function zoneDef(id: string, ctx: LogContext) {
  return ctx.zones.find((z) => z.id === id);
}

function placeSegments(place: LogPlace<LogCardView>, ctx: LogContext): Segment[] {
  if (place.under) return fill(s.placeUnder, { card: cardSegments(place.under) });
  const def = zoneDef(place.zone, ctx);
  const zone = def?.name ?? place.zone;
  if (place.slot !== undefined) return fill(s.placeSlot, { zone, n: place.slot + 1 });
  if (def?.kind === 'pile') {
    if (place.index === 'bottom') return fill(s.placeBottom, { zone });
    if (place.index === 0) return fill(s.placeTop, { zone });
    if (typeof place.index === 'number') return fill(s.placeNth, { zone, n: place.index + 1 });
  }
  return text(zone);
}

/** 牌面跟目的地區域的預設不同時加註，手牌區不加。 */
function faceNote(face: Face, zoneId: string, owner: Seat, ctx: LogContext): Segment[] {
  const def = zoneDef(zoneId, ctx);
  if (!def || def.kind === 'hand' || def.face === face) return [];
  if (face === 'none') return text(s.noteFaceDown);
  if (face === 'both') return text(s.noteFaceUp);
  return fill(s.noteOwnerOnly, { owner: who(owner, ctx) });
}

function segmentText(seg: Segment): string {
  return seg.kind === 'text' ? seg.text : seg.card.name;
}

/** 合併相鄰的文字片段，並在中文與英數交界補上半形空白。 */
function spaced(segments: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const seg of segments) {
    const prev = out.at(-1);
    if (prev && needsSpace(segmentText(prev), segmentText(seg))) out.push(...text(' '));
    const last = out.at(-1);
    if (seg.kind === 'text' && last?.kind === 'text') last.text += seg.text;
    else out.push(seg.kind === 'text' ? { ...seg } : seg);
  }
  return out;
}

function eventSegments(entry: LogEntryView, ctx: LogContext): Segment[] {
  const actor = who(entry.actor, ctx);
  const e = entry.event;
  switch (e.type) {
    case 'draw': {
      const visible = e.cards.filter((c) => !c.hidden);
      return visible.length > 0
        ? fill(s.drawList, { actor, n: e.cards.length, cards: cardList(visible) })
        : fill(s.draw, { actor, n: e.cards.length });
    }
    case 'shuffle':
      return fill(s.shuffle, {
        actor,
        zone: zoneDef(e.zone, ctx)?.name ?? e.zone,
        n: e.count,
      });
    case 'reveal':
      return fill(s.reveal, { actor, n: e.cards.length, cards: cardList(e.cards) });
    case 'move':
      if (e.from.zone === e.to.zone && !e.from.under) {
        return fill(s.moveWithin, {
          actor,
          zone: zoneDef(e.to.zone, ctx)?.name ?? e.to.zone,
          card: cardSegments(e.card),
        });
      }
      return [
        ...fill(s.move, {
          actor,
          card: cardSegments(e.card),
          from: placeSegments(e.from, ctx),
          to: placeSegments(e.to, ctx),
        }),
        ...faceNote(e.face, e.to.zone, e.card.owner, ctx),
        ...(e.attached.length > 0 ? fill(s.withAttached, { n: e.attached.length }) : []),
      ];
    case 'flip':
      return fill(s.flip, {
        actor,
        place: placeSegments(e.place, ctx),
        card: cardSegments(e.card),
        face: e.face === 'none' ? s.faceDown : s.faceUp,
      });
    case 'rotate':
      return fill(e.rotation === 0 ? s.rotateUpright : s.rotate, {
        actor,
        place: placeSegments(e.place, ctx),
        card: cardSegments(e.card),
        deg: e.rotation,
      });
    case 'attach':
      return fill(e.over ? s.attachOver : s.attachUnder, {
        actor,
        card: cardSegments(e.card),
        from: placeSegments(e.from, ctx),
        host: cardSegments(e.host),
      });
    case 'counter': {
      const template =
        e.from === null ? s.counterSet : e.to === null ? s.counterRemove : s.counterChange;
      return fill(template, {
        actor,
        place: placeSegments(e.place, ctx),
        card: cardSegments(e.card),
        from: e.from ?? '',
        to: e.to ?? '',
      });
    }
    case 'marker':
      return fill(e.added ? s.markerAdd : s.markerRemove, {
        actor,
        place: placeSegments(e.place, ctx),
        card: cardSegments(e.card),
        marker: e.marker.name,
      });
    case 'coin':
      return fill(s.coin, { actor, result: e.result === 'heads' ? s.coinHeads : s.coinTails });
    case 'die':
      return fill(s.die, { actor, sides: e.sides, result: e.result });
    case 'randomReveal':
      return fill(s.randomReveal, { actor, card: cardSegments(e.card) });
    case 'look': {
      const zone = zoneDef(e.zone, ctx)?.name ?? e.zone;
      if (e.all) return fill(s.search, { actor, zone, n: e.count });
      const visible = e.cards.filter((c) => !c.hidden);
      return visible.length > 0
        ? fill(s.lookList, { actor, zone, n: e.count, cards: cardList(visible) })
        : fill(s.look, { actor, zone, n: e.count });
    }
    case 'stopLooking':
      return fill(s.stopLooking, { actor, zone: zoneDef(e.zone, ctx)?.name ?? e.zone });
    case 'mulligan': {
      const visible = e.cards.filter((c) => !c.hidden);
      return visible.length > 0
        ? fill(s.mulliganList, { actor, n: e.count, cards: cardList(visible) })
        : fill(s.mulligan, { actor, n: e.count });
    }
    case 'endTurn':
      return fill(s.endTurn, { actor, next: who(e.next, ctx), n: e.turn });
    case 'deal': {
      const visible = e.cards.filter((c) => !c.hidden);
      const values = {
        actor,
        deck: zoneDef(ctx.deckZoneId, ctx)?.name ?? ctx.deckZoneId,
        n: e.cards.length,
        zone: zoneDef(e.zone, ctx)?.name ?? e.zone,
      };
      return [
        ...(visible.length > 0
          ? fill(s.dealList, { ...values, cards: cardList(visible) })
          : fill(s.deal, values)),
        ...faceNote(e.face, e.zone, entry.actor, ctx),
      ];
    }
    case 'undo':
      return fill(s.undo, { actor });
    case 'concede':
      return fill(s.concede, { actor, winner: who(e.result.winner, ctx) });
    case 'claimWin':
      return fill(s.claimWin, { actor, opponent: who(entry.actor === 0 ? 1 : 0, ctx) });
    case 'answerClaim':
      return e.result
        ? fill(s.claimAccepted, { actor, winner: who(e.result.winner, ctx) })
        : fill(s.claimDeclined, { actor });
    case 'forfeit':
      return fill(s.forfeit, { actor, winner: who(e.result.winner, ctx) });
  }
}

/** 把一筆投影後的紀錄寫成句子片段，相鄰的中文和英數之間會補上半形空白。 */
export function describeEntry(entry: LogEntryView, ctx: LogContext): Segment[] {
  return spaced(eventSegments(entry, ctx));
}

/** 片段轉成純文字，給螢幕報讀和測試使用。 */
export function plainText(segments: Segment[]): string {
  return segments.map(segmentText).join('');
}
