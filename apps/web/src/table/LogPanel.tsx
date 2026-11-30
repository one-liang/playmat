import type { LogEntryView, Seat, TableProfile } from '@playmat/table-core';
import { Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Hint } from '../ui/Hint';
import { describeEntry, type LogContext } from './log-text';
import { TABLE_KEYS } from './shortcuts';
import styles from './LogPanel.module.css';

const s = zhTW.table;

export interface LogPanelProps {
  log: LogEntryView[];
  profile: TableProfile;
  names: readonly [string, string];
  /** 紀錄裡用「你」稱呼的一方；null 時雙方都用暱稱。 */
  viewer: Seat | null;
  active: Seat;
  /** 這個畫面能不能替目前回合的一方結束回合。 */
  canEndTurn: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onEndTurn: () => void;
  onShowCard: (card: { cardId: string; name: string }) => void;
  gameOver: boolean;
  /** 顯示第一次上牌桌的操作提示（操作提示關掉時不顯示）。 */
  showHint?: boolean;
}

/** 右側的對戰紀錄：最新的在最下面，底部固定撤回和結束回合。 */
export function LogPanel({
  log,
  profile,
  names,
  viewer,
  active,
  canEndTurn,
  canUndo,
  onUndo,
  onEndTurn,
  onShowCard,
  gameOver,
  showHint = false,
}: LogPanelProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const ctx: LogContext = useMemo(
    () => ({
      viewer,
      names,
      zones: profile.layout.zones,
      deckZoneId: profile.layout.deckZoneId,
    }),
    [viewer, names, profile],
  );

  // 被撤回的紀錄留著，但變淡並標上「已撤回」
  const undone = useMemo(
    () => new Set(log.flatMap((e) => (e.event.type === 'undo' ? [e.event.seq] : []))),
    [log],
  );

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length]);

  return (
    <aside className={styles.panel} aria-label={s.log}>
      {showHint && (
        <Hint
          id="table"
          title={zhTW.hints.tableTitle}
          className={styles.hint}
          onDismissFocus={() => titleRef.current}
        >
          {zhTW.hints.tableBody}
        </Hint>
      )}
      <h2 ref={titleRef} tabIndex={-1} className={styles.title}>
        {s.log}
      </h2>
      <ol ref={listRef} className={styles.list} aria-live="polite" aria-relevant="additions">
        {log.length === 0 && <li className={styles.empty}>{s.logEmpty}</li>}
        {log.map((entry) => {
          const segments = describeEntry(entry, ctx);
          const isUndone = undone.has(entry.seq);
          const turnBreak = entry.event.type === 'endTurn' && !isUndone ? entry.event.turn : null;
          return (
            <li key={entry.seq} className={styles.entryWrap}>
              <p className={[styles.entry, isUndone ? styles.undone : ''].join(' ')}>
                <span>
                  {segments.map((seg, i) =>
                    seg.kind === 'text' ? (
                      <span key={i}>{seg.text}</span>
                    ) : (
                      <button
                        key={i}
                        type="button"
                        className={styles.cardName}
                        onClick={() => onShowCard({ cardId: seg.card.cardId, name: seg.card.name })}
                      >
                        {seg.card.name}
                      </button>
                    ),
                  )}
                </span>
                {isUndone && <span className={styles.undoneTag}>{s.undone}</span>}
              </p>
              {turnBreak !== null && (
                <p className={styles.turnBreak}>{fill(s.logTurn, { n: turnBreak })}</p>
              )}
            </li>
          );
        })}
      </ol>
      <footer className={styles.footer}>
        <Button
          icon={<Undo2 size={16} />}
          onClick={onUndo}
          disabled={!canUndo || gameOver}
          className={styles.undo}
        >
          {s.undo}
          <kbd className={styles.kbd}>{TABLE_KEYS.undo}</kbd>
        </Button>
        <Button
          variant="primary"
          onClick={onEndTurn}
          disabled={gameOver || !canEndTurn}
          aria-label={fill(s.endTurnFor, { name: names[active] })}
          className={styles.endTurn}
        >
          {s.endTurn}
          <kbd className={styles.kbdOnAccent}>{TABLE_KEYS.endTurn}</kbd>
        </Button>
      </footer>
    </aside>
  );
}
