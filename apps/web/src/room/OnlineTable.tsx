import type { Operation, PlayerView, RoomView } from '@playmat/table-core';
import { useCallback, useState } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { useOnlineSession } from '../table/session';
import { other } from '../table/solo';
import { ConfirmDialog } from '../table/TableDialogs';
import { TableScreen } from '../table/TableScreen';
import { Button } from '../ui/Button';
import { useToast } from '../ui/toast-context';
import type { RoomConnection } from './connection';
import styles from './Room.module.css';
import { actionErrorText, formatLeft, useNow } from './useRoom';

const r = zhTW.room;
const t = zhTW.table;

function goHome() {
  window.location.hash = '#/';
}

/** 連線對戰的牌桌：只能操作自己，對手斷線時顯示倒數，結束後雙方按「再來一局」回到選牌組。 */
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
          {fill(r.opponentGone, {
            name: them.name,
            time: formatLeft(them.forfeitAt! - (now + clockOffset)),
          })}
        </span>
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
