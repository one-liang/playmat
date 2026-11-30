import type { CardView, Seat } from '@playmat/table-core';
import { Coins, Dices, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { FocusHandoff } from '../ui/FocusHandoff';
import { useCoarsePointer } from '../ui/useCoarsePointer';
import { deckZone } from './card-actions';
import styles from './Overlays.module.css';
import { CardFace, TableCard } from './TableCard';
import { cardLabel, useTable, type CardTarget } from './table-context';
import { topTarget } from './targets';

const s = zhTW.table;

/** 查看或搜尋牌堆時浮在牌墊上的面板：看得到的牌照順序排開，可以拖走或右鍵移走。 */
export function LookPanel({ seat, position }: { seat: Seat; position: 'top' | 'bottom' }) {
  const ctx = useTable();
  const touch = useCoarsePointer();
  const look = ctx.sides[seat].looking;
  const zone = look && ctx.profile.layout.zones.find((z) => z.id === look.zone);
  const view = zone && ctx.sides[seat].zones[zone.id];
  if (!look || !zone || view?.kind !== 'pile') return null;
  const cards = view.cards.filter((c): c is CardView & { hidden: false } => !c.hidden);
  const all = look.count === view.cards.length;
  const name = ctx.names[seat];
  const title = all
    ? fill(s.searchTitle, { name, zone: zone.name, n: look.count })
    : fill(s.lookTitle, { name, zone: zone.name, n: look.count });
  const isDeck = zone.id === deckZone(ctx.profile).id;
  // 停止查看後面板消失，焦點回到牌墊上這一疊的選單按鈕
  const pile = () => document.querySelector<HTMLElement>(`[data-zone-menu="${seat}:${zone.id}"]`);

  return (
    <FocusHandoff target={pile}>
      <section
        className={[styles.look, styles[`look-${position}`]].join(' ')}
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header className={styles.lookHead}>
          <h2 className={styles.lookTitle}>{title}</h2>
          <div className={styles.lookActions}>
            {isDeck && (
              <Button size="sm" onClick={() => ctx.run(seat, { type: 'shuffle', zone: zone.id })}>
                {s.stopAndShuffle}
              </Button>
            )}
            <Button
              size="sm"
              data-card-fallback
              onClick={() => ctx.run(seat, { type: 'stopLooking' })}
            >
              {s.stopLooking}
            </Button>
          </div>
        </header>
        <p className={styles.lookHint}>
          {fill(touch ? s.lookHintTouch : s.lookHint, { zone: zone.name })}
        </p>
        <div className={styles.lookCards}>
          {cards.map((c) => (
            <TableCard key={c.id} target={topTarget(c, seat, zone)} size="look" />
          ))}
        </div>
      </section>
    </FocusHandoff>
  );
}

const PREVIEW_WIDTH = 248;
const GAP = 12;

/** 滑過卡片時在旁邊放大卡圖；操作提示可以在選單裡關掉。 */
export function CardPreview({ target, anchor }: { target: CardTarget; anchor: DOMRect }) {
  const ctx = useTable();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const view = target.view;
  const visible = !view.hidden;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const right = anchor.right + GAP;
    const left = right + width <= window.innerWidth - GAP ? right : anchor.left - GAP - width;
    const top = Math.min(
      Math.max(GAP, anchor.top + anchor.height / 2 - height / 2),
      window.innerHeight - height - GAP,
    );
    setPos({ left: Math.max(GAP, left), top });
  }, [anchor]);

  if (!visible && !ctx.hints) return null;
  const card = view as CardView;
  return createPortal(
    <div
      ref={ref}
      className={[styles.preview, visible ? '' : styles.previewHint].join(' ')}
      style={{
        width: visible ? PREVIEW_WIDTH : undefined,
        left: pos?.left ?? -9999,
        top: pos?.top ?? -9999,
      }}
      aria-hidden
    >
      {visible && (
        <>
          <CardFace
            view={view}
            back={ctx.sides[target.owner].back}
            imageOf={ctx.imageOf}
            className={styles.previewImage}
          />
          <p className={styles.previewName}>{cardLabel(view, ctx.names[target.owner])}</p>
          {(card.counter !== null || card.markers.length > 0) && (
            <ul className={styles.previewMarks}>
              {card.counter !== null && (
                <li className={styles.previewCounter}>{fill(s.counter, { n: card.counter })}</li>
              )}
              {card.markers.map((m, i) => (
                <li key={i} className={styles.previewMarker}>
                  <span className={styles.dot} style={{ background: m.color }} />
                  {m.name}
                </li>
              ))}
            </ul>
          )}
          {card.attached.length > 0 && (
            <p className={styles.previewMeta}>
              {fill(s.attachedCount, { n: card.attached.length })}
            </p>
          )}
        </>
      )}
      {ctx.hints && (
        <p className={styles.previewTip}>
          {visible ? (keyboardFocus() ? s.hoverHintKeys : s.hoverHint) : s.hiddenHint}
        </p>
      )}
    </div>,
    document.body,
  );
}

export interface RollView {
  seq: number;
  actor: Seat;
  kind: 'coin' | 'die';
  sides?: number;
  result: string;
}

/** 擲硬幣、擲骰子的結果：圖示轉一下再停在結果上，幾秒後自動收起。 */
export function RollBadge({
  roll,
  names,
  onDismiss,
}: {
  roll: RollView;
  names: readonly [string, string];
  onDismiss: () => void;
}) {
  const title =
    roll.kind === 'coin'
      ? fill(s.coinResult, { name: names[roll.actor] })
      : fill(s.dieResult, { name: names[roll.actor], sides: roll.sides ?? 6 });
  // 按關閉或自動收起時，焦點回到工具列上擲硬幣、擲骰子的按鈕
  const rollButton = () => document.querySelector<HTMLElement>(`[data-roll="${roll.kind}"]`);
  return (
    <FocusHandoff key={roll.seq} target={rollButton}>
      <div className={styles.roll} role="status">
        <span className={[styles.rollIcon, styles[`roll-${roll.kind}`]].join(' ')} aria-hidden>
          {roll.kind === 'coin' ? <Coins size={22} /> : <Dices size={22} />}
        </span>
        <span className={styles.rollText}>
          <span className={styles.rollTitle}>{title}</span>
          <span className={styles.rollResult}>{roll.result}</span>
        </span>
        <button
          type="button"
          className={styles.rollClose}
          onClick={onDismiss}
          aria-label={zhTW.ui.close}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    </FocusHandoff>
  );
}

/** 拖曳中跟著指標走的牌。位置直接改樣式，不經過重新繪製。 */
export function DragGhost({
  target,
  width,
  ghostRef,
}: {
  target: CardTarget;
  width: number;
  ghostRef: RefObject<HTMLDivElement | null>;
}) {
  const ctx = useTable();
  const rotation = 'rotation' in target.view ? target.view.rotation : 0;
  return createPortal(
    <div ref={ghostRef} className={styles.ghost} style={{ width }} aria-hidden>
      <div style={{ rotate: rotation ? `${rotation}deg` : undefined }}>
        <CardFace
          view={target.view}
          back={ctx.sides[target.owner].back}
          imageOf={ctx.imageOf}
          className={styles.ghostFace}
        />
      </div>
      {ctx.hints && <p className={styles.ghostTip}>{s.dragHint}</p>}
    </div>,
    document.body,
  );
}

/** 現在是不是用鍵盤把焦點移到牌上（這時提示改說鍵盤怎麼操作）。 */
function keyboardFocus(): boolean {
  const active = document.activeElement;
  try {
    return Boolean(active?.closest('[data-card-id]') && active.matches(':focus-visible'));
  } catch {
    return false;
  }
}
