import type { CardView, Seat, ZoneDef, ZoneView } from '@playmat/table-core';
import { ChevronDown } from 'lucide-react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { Chip } from '../ui/Chip';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { mirrorRect, viewPoint, type MatLayout, type PlacedZone } from './geometry';
import styles from './Table.module.css';
import { TableCard, type CardSize } from './TableCard';
import { dropKey, useTable, type CardTarget } from './table-context';
import { attachedTarget, pileTopTarget, topTarget, visibilityNote } from './targets';

const s = zhTW.table;

/** 一張牌連同疊在它底下的附屬牌：附屬牌往下錯開露出一截，每一張都能單獨操作。 */
export function CardStack({ target, size = 'mat' }: { target: CardTarget; size?: CardSize }) {
  const view = target.view as CardView;
  const n = view.attached.length;
  return (
    <div className={styles.stack} style={{ '--stack-n': n } as CSSProperties}>
      {view.attached.map((a, i) => (
        <TableCard
          key={a.id}
          size={size}
          className={styles.attached}
          style={{ '--stack-i': i + 1, zIndex: n - i } as CSSProperties}
          target={attachedTarget(a, target)}
        />
      ))}
      <TableCard target={target} size={size} style={{ zIndex: n + 1 }} />
    </div>
  );
}

function zoneCount(view: ZoneView): number {
  switch (view.kind) {
    case 'pile':
    case 'hand':
      return view.cards.length;
    case 'slots':
      return view.slots.filter(Boolean).length;
    case 'free':
      return view.cards.length;
  }
}

function MatZone({ seat, placed, mat }: { seat: Seat; placed: PlacedZone; mat: MatLayout }) {
  const ctx = useTable();
  const { def } = placed;
  const mirrored = ctx.mirrored(seat);
  const rect = mirrored ? mirrorRect(placed.rect, mat.cols, mat.rows) : placed.rect;
  const view = ctx.sides[seat].zones[def.id];
  const ownerName = ctx.names[seat];
  const key = dropKey(seat, def.id);
  const looking = ctx.sides[seat].looking;
  if (!view) return null;

  const dragging = ctx.dragOwner !== null;
  const className = [
    styles.zone,
    styles[`zone-${def.kind}`],
    dragging ? (ctx.dragOwner === seat ? styles.dropValid : styles.dropDim) : '',
    ctx.dropOver === key ? styles.dropOver : '',
  ]
    .filter(Boolean)
    .join(' ');

  function onContextMenu(e: MouseEvent) {
    e.preventDefault();
    ctx.openZoneMenu(seat, def, { x: e.clientX, y: e.clientY });
  }

  const visibility = visibilityNote(def, ownerName);
  const note =
    looking?.zone === def.id
      ? looking.count === (view.kind === 'pile' ? view.cards.length : -1)
        ? s.searching
        : fill(s.looking, { n: looking.count })
      : visibility;

  return (
    <section
      className={className}
      style={{
        gridColumn: `${rect.x + 1} / span ${rect.w}`,
        gridRow: `${rect.y + 1} / span ${rect.h}`,
      }}
      aria-label={`${def.name}，${fill(s.zoneCount, { n: zoneCount(view) })}`}
      data-drop={def.kind === 'slots' ? undefined : key}
      onContextMenu={onContextMenu}
    >
      <header className={styles.zoneHead}>
        <button
          type="button"
          className={styles.zoneButton}
          data-zone-menu={`${seat}:${def.id}`}
          aria-haspopup="menu"
          aria-label={fill(s.zoneMenu, { name: ownerName, zone: def.name })}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            ctx.openZoneMenu(seat, def, { x: r.left, y: r.bottom + 4 });
          }}
        >
          <span className={styles.zoneName}>{def.name}</span>
          <ChevronDown size={12} aria-hidden className={styles.zoneChevron} />
        </button>
        <span className={styles.zoneCount}>{zoneCount(view)}</span>
      </header>
      <ZoneBody seat={seat} def={def} view={view} mirrored={mirrored} />
      {note && (
        <p className={[styles.zoneNote, visibility ? '' : styles.zoneNoteFloat].join(' ')}>
          {note}
        </p>
      )}
    </section>
  );
}

function ZoneBody({
  seat,
  def,
  view,
  mirrored,
}: {
  seat: Seat;
  def: ZoneDef;
  view: ZoneView;
  mirrored: boolean;
}) {
  const ctx = useTable();
  switch (view.kind) {
    case 'pile': {
      const top = view.cards[0];
      return (
        <div className={styles.pileBody}>
          <div
            className={[styles.pile, view.cards.length > 1 ? styles.pileStacked : ''].join(' ')}
            data-pile={`${seat}:${def.id}`}
          >
            {top ? (
              <TableCard target={pileTopTarget(top, seat, def)} />
            ) : (
              <div className={styles.emptyCard}>{s.empty}</div>
            )}
          </div>
        </div>
      );
    }
    case 'free':
      return (
        <div className={styles.freeBody} data-free={`${seat}:${def.id}`}>
          {view.cards.map(({ card, x, y }) => {
            const p = viewPoint(x, y, mirrored);
            return (
              <div
                key={card.id}
                className={styles.placed}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              >
                <CardStack target={topTarget(card, seat, def)} />
              </div>
            );
          })}
        </div>
      );
    case 'slots':
      return (
        <div className={styles.slotsBody}>
          {view.slots.map((card, i) => {
            const key = dropKey(seat, def.id, i);
            return (
              <div
                key={i}
                className={[styles.slot, ctx.dropOver === key ? styles.dropOver : ''].join(' ')}
                data-drop={key}
              >
                {card ? (
                  <CardStack target={topTarget(card, seat, def)} />
                ) : (
                  <div className={styles.emptyCard} aria-hidden />
                )}
              </div>
            );
          })}
        </div>
      );
    case 'hand':
      return null;
  }
}

/** 一方在牌墊上的區域，依設定檔的格線排；上面那一方整個轉 180 度。 */
export function PlayerMat({ seat, mat }: { seat: Seat; mat: MatLayout }) {
  const ctx = useTable();
  return (
    <div
      className={styles.half}
      style={{
        gridTemplateColumns: `repeat(${mat.cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${mat.rows}, minmax(0, 1fr))`,
      }}
      role="group"
      aria-label={fill(s.seatArea, { name: ctx.names[seat] })}
    >
      {mat.zones.map((placed) => (
        <MatZone key={placed.def.id} seat={seat} placed={placed} mat={mat} />
      ))}
    </div>
  );
}

/** 停靠在牌墊外的手牌：牌多的時候往左疊，最右邊那張完整露出。 */
export function HandDock({
  seat,
  zone,
  position,
}: {
  seat: Seat;
  zone: ZoneDef;
  position: 'top' | 'bottom';
}) {
  const ctx = useTable();
  const view = ctx.sides[seat].zones[zone.id];
  const key = dropKey(seat, zone.id);
  const cards = view?.kind === 'hand' ? view.cards : [];
  const dragging = ctx.dragOwner !== null;
  return (
    <section
      className={[
        styles.hand,
        styles[`hand-${position}`],
        dragging ? (ctx.dragOwner === seat ? styles.dropValid : styles.dropDim) : '',
        ctx.dropOver === key ? styles.dropOver : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={fill(s.hand, { name: ctx.names[seat] })}
      data-drop={key}
      data-hand={seat}
      onContextMenu={(e) => {
        e.preventDefault();
        ctx.openZoneMenu(seat, zone, { x: e.clientX, y: e.clientY });
      }}
    >
      <div className={styles.handCards}>
        {cards.map((card) => (
          <div key={card.id} className={styles.handSlot} data-hand-slot>
            <TableCard
              target={topTarget(card, seat, zone)}
              size={position === 'bottom' ? 'hand' : 'handSmall'}
            />
          </div>
        ))}
        {cards.length === 0 && <p className={styles.handEmpty}>{s.empty}</p>}
      </div>
    </section>
  );
}

/** 名牌：暱稱、手牌張數，輪到的一方亮「目前回合」。 */
export function Nameplate({
  seat,
  handZone,
  extra,
}: {
  seat: Seat;
  handZone: ZoneDef | null;
  /** 暱稱後面的補充，例如連線對戰的棋鐘。 */
  extra?: ReactNode;
}) {
  const ctx = useTable();
  const hand = handZone ? ctx.sides[seat].zones[handZone.id] : undefined;
  const handCount = hand?.kind === 'hand' ? hand.cards.length : 0;
  return (
    <div className={styles.plate} data-plate={seat}>
      <span className={styles.plateName}>{ctx.names[seat]}</span>
      {extra}
      {handZone && (
        <button
          type="button"
          className={styles.plateButton}
          aria-haspopup="menu"
          aria-label={`${fill(s.zoneMenu, { name: ctx.names[seat], zone: handZone.name })}，${fill(s.handCount, { n: handCount })}`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            ctx.openZoneMenu(seat, handZone, { x: r.left, y: r.bottom + 4 });
          }}
        >
          <Chip size="sm" variant="count">
            {fill(s.handCount, { n: handCount })}
          </Chip>
          <ChevronDown size={12} aria-hidden className={styles.zoneChevron} />
        </button>
      )}
      {ctx.active === seat && (
        <Chip size="sm" variant="turn">
          {s.activeTurn}
        </Chip>
      )}
      {handZone && handZone.face !== 'both' && (
        <span className={styles.plateNote}>
          {handZone.face === 'owner'
            ? fill(s.hiddenOwner, { name: ctx.names[seat] })
            : s.hiddenNone}
        </span>
      )}
    </div>
  );
}
