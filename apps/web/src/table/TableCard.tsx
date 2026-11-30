import type { CardView, HiddenPileCardView } from '@playmat/table-core';
import type { CSSProperties, KeyboardEvent } from 'react';
import { CardImage } from '../collection/CardImage';
import { CardBack } from '../decks/CardBack';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import styles from './Table.module.css';
import { cardLabel, useTable, type CardTarget } from './table-context';

const s = zhTW.table;

/**
 * 卡面：看得到就是卡圖，看不到就是那一方的牌背。
 * 找不到卡圖時（收藏裡刪掉了，或對手的卡圖拿不到）改顯示卡名。
 */
export function CardFace({
  view,
  back,
  imageOf,
  className,
}: {
  view: CardView | HiddenPileCardView;
  back: string | null;
  imageOf: (cardId: string) => string | null;
  className?: string;
}) {
  if (view.hidden) return <CardBack back={back} alt="" className={className} />;
  const imageId = imageOf(view.cardId);
  const missing = (
    <div className={[styles.missingFace, className].filter(Boolean).join(' ')}>{view.name}</div>
  );
  if (!imageId) return missing;
  return <CardImage imageId={imageId} alt="" className={className} fallback={missing} />;
}

export type CardSize = 'mat' | 'hand' | 'handSmall' | 'look';

export interface TableCardProps {
  target: CardTarget;
  size?: CardSize;
  style?: CSSProperties;
  className?: string;
}

/** 牌桌上的一張牌：點一下選取，拖曳移動，右鍵或長按開選單，鍵盤也能操作。 */
export function TableCard({ target, size = 'mat', style, className }: TableCardProps) {
  const ctx = useTable();
  const { view, owner } = target;
  const ownerName = ctx.names[owner];
  const id = 'id' in view ? view.id : undefined;
  const rotation = 'rotation' in view ? view.rotation : 0;
  const counter = 'counter' in view ? view.counter : null;
  const markers = 'markers' in view ? view.markers : [];
  const selected = ctx.selected === target.key;
  const pickable =
    ctx.pickingHost === owner &&
    target.host === null &&
    (target.zone.kind === 'free' || target.zone.kind === 'slots') &&
    id !== undefined;

  const label = [
    fill(s.cardAria, { name: cardLabel(view, ownerName), zone: target.zone.name }),
    counter !== null ? fill(s.counter, { n: counter }) : '',
    ...markers.map((m) => m.name),
  ]
    .filter(Boolean)
    .join('，');

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (pickable && id) ctx.pickHost(id);
      else ctx.onCardActivate(target);
    } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      ctx.openCardMenu(target, { x: r.right, y: r.top });
    }
  }

  return (
    <button
      type="button"
      className={[
        styles.card,
        styles[`card-${size}`],
        selected ? styles.selected : '',
        pickable ? styles.pickable : '',
        ctx.dragKey === target.key ? styles.dragSource : '',
        rotation % 180 !== 0 ? styles.sideways : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          rotate: rotation ? `${rotation}deg` : undefined,
          '--rot': `${rotation}deg`,
          ...style,
        } as CSSProperties
      }
      data-card-id={id}
      data-owner={owner}
      data-shown={String(!view.hidden)}
      aria-label={label}
      aria-pressed={selected}
      onPointerDown={(e) => {
        if (pickable && id) {
          e.preventDefault();
          ctx.pickHost(id);
          return;
        }
        ctx.onCardPointerDown(e, target);
      }}
      // 手指點牌時不跳出放大預覽（會蓋住牌桌而且收不起來），要看大圖用長按選單
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') ctx.onCardHover(target, e.currentTarget);
      }}
      onPointerLeave={() => ctx.onCardHover(null, null)}
      onFocus={(e) => ctx.onCardHover(target, e.currentTarget)}
      onBlur={() => ctx.onCardHover(null, null)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.openCardMenu(target, { x: e.clientX, y: e.clientY });
      }}
      onDoubleClick={() => ctx.onCardDoubleClick(target)}
      onKeyDown={onKeyDown}
    >
      <CardFace
        view={view}
        back={ctx.sides[owner].back}
        imageOf={ctx.imageOf}
        className={styles.face}
      />
      {(counter !== null || markers.length > 0) && (
        // 計數器和標記不跟著牌轉，橫放的牌也照樣正著讀
        <span className={styles.chips} aria-hidden>
          {counter !== null && <span className={styles.counter}>{counter}</span>}
          {markers.length > 0 && (
            <span className={styles.markers}>
              {markers.map((m, i) => (
                <span key={i} className={styles.marker}>
                  <span className={styles.markerDot} style={{ background: m.color }} />
                  <span className={styles.markerName}>{m.name}</span>
                  <span className={styles.markerInitial}>{Array.from(m.name)[0]}</span>
                </span>
              ))}
            </span>
          )}
        </span>
      )}
    </button>
  );
}
