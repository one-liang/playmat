import type { Operation, PlayerView, RoomView, Seat } from '@playmat/table-core';
import { Pause, Play } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { useOnlineSession } from '../table/session';
import { other } from '../table/solo';
import { ConfirmDialog } from '../table/TableDialogs';
import { TableScreen, type ToolAction } from '../table/TableScreen';
import { Button } from '../ui/Button';
import { useToast } from '../ui/toast-context';
import type { RoomConnection } from './connection';
import styles from './Room.module.css';
import { SeatClock } from './RoomClock';
import { actionErrorText, formatLeft, useNow } from './useRoom';
import { useTimeUpToast } from './useTimeUpToast';

const r = zhTW.room;
const t = zhTW.table;

function goHome() {
  window.location.hash = '#/';
}

/**
 * 連線對戰的牌桌：只能操作自己，對手斷線時顯示倒數，結束後雙方按「再來一局」回到選牌組。
 * 開了棋鐘時，名牌上顯示雙方剩下的時間，工具列可以暫停。
 */
export function OnlineTable({
  room,
  view,
  clockOffset,
  connection,
}: {
  room: RoomView;
  view: PlayerView;
  clockOffset: number;
  connection: RoomConnection;
}) {
  const toast = useToast();
  const you = room.you;
  const opp = other(you);
  const me = room.players[you];
  const them = room.players[opp];
  const [leaving, setLeaving] = useState(false);

  const act = useCallback(
    async (op: Operation) => {
      const result = await connection.act({ type: 'op', op });
      return result ? actionErrorText(result) : null;
    },
    [connection],
  );
  const session = useOnlineSession(view, act);

  const ended = room.phase === 'ended';
  const askedRematch = me?.rematch ?? false;
  const rematch = useCallback(async () => {
    const result = await connection.act({ type: 'rematch' });
    if (result) toast({ tone: 'error', message: actionErrorText(result), duration: 5000 });
  }, [connection, toast]);

  const countdown = !ended && them && !them.connected && them.forfeitAt !== null;
  const now = useNow(Boolean(countdown));

  const clock = room.clock;
  const name0 = room.players[0]?.name ?? '';
  const name1 = room.players[1]?.name ?? '';
  const names = useMemo(() => [name0, name1] as const, [name0, name1]);
  useTimeUpToast(clock, clockOffset, you, names);
  const plateExtra = useCallback(
    (seat: Seat) =>
      clock && <SeatClock clock={clock} seat={seat} name={names[seat]} clockOffset={clockOffset} />,
    [clock, names, clockOffset],
  );
  const setPaused = useCallback(
    async (paused: boolean) => {
      const result = await connection.act({ type: 'pause', paused });
      if (result) toast({ tone: 'error', message: actionErrorText(result), duration: 5000 });
    },
    [connection, toast],
  );
  const pausedBy = clock?.pausedBy ?? null;
  const extraTools: ToolAction[] =
    clock && !ended
      ? [
          {
            key: 'clock',
            label: pausedBy === null ? r.clockPause : r.clockResume,
            icon: pausedBy === null ? <Pause size={16} /> : <Play size={16} />,
            onClick: () => void setPaused(pausedBy === null),
          },
        ]
      : [];

  const rematchStatus = askedRematch
    ? fill(r.rematchWaiting, { name: them?.name ?? '' })
    : them?.rematch
      ? fill(r.rematchAsked, { name: them.name })
      : null;

  const rematchButton = (
    <Button variant="primary" disabled={askedRematch} onClick={() => void rematch()}>
      {r.rematch}
    </Button>
  );

  let notice = null;
  if (ended) {
    notice = (
      <div className={styles.notice} role="status">
        <span>{rematchStatus ?? r.endedBanner}</span>
        {!askedRematch && (
          <Button size="sm" onClick={() => void rematch()}>
            {r.rematch}
          </Button>
        )}
      </div>
    );
  } else if (countdown) {
    notice = (
      <div className={styles.notice} role="status">
        <span>
          {fill(clock ? r.opponentGoneClock : r.opponentGone, {
            name: them.name,
            time: formatLeft(them.forfeitAt! - (now + clockOffset)),
          })}
        </span>
      </div>
    );
  } else if (pausedBy !== null) {
    notice = (
      <div className={styles.notice} role="status">
        <span>
          {pausedBy === you ? r.clockPausedYou : fill(r.clockPausedBy, { name: names[pausedBy] })}
        </span>
        <Button size="sm" onClick={() => void setPaused(false)}>
          {r.clockResume}
        </Button>
      </div>
    );
  }

  const host = room.players[0];
  const guest = room.players[1];

  return (
    <>
      <TableScreen
        session={session}
        modeLabel={fill(r.mode, { code: room.code, n: room.game })}
        menuItems={[]}
        concedeSeats={[you]}
        claimSeat={you}
        resultActions={(close) => (
          <>
            <Button variant="ghost" onClick={close}>
              {t.review}
            </Button>
            {rematchButton}
          </>
        )}
        resultExtra={
          <>
            {host && guest && (
              <p className={styles.resultScore}>
                {fill(r.scoreLine, {
                  a: host.name,
                  sa: room.score[0],
                  b: guest.name,
                  sb: room.score[1],
                })}
              </p>
            )}
            {rematchStatus && <p className={styles.resultNote}>{rematchStatus}</p>}
          </>
        }
        onLeave={() => (room.phase === 'playing' ? setLeaving(true) : goHome())}
        notice={notice}
        shortcutsNote={r.shortcutsNote}
        plateExtra={plateExtra}
        extraTools={extraTools}
      />
      {leaving && (
        <ConfirmDialog
          title={r.leaveTitle}
          text={r.leaveText}
          confirm={r.leaveConfirm}
          onConfirm={goHome}
          onClose={() => setLeaving(false)}
        />
      )}
    </>
  );
}
