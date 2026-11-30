import type { RoomAction, RoomView, SeatView } from '@playmat/table-core';
import { CircleAlert, CircleCheck, Copy, LoaderCircle, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TopBar } from '../app/TopBar';
import { useCollection } from '../collection/collection-context';
import { deckTotal } from '../decks/deck-utils';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { other } from '../table/solo';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { shareUrl } from './api';
import { CLOCK_PRESETS, clockSetting } from './clock';
import type { RoomConnection } from './connection';
import styles from './Room.module.css';
import { lastRoomDeck, rememberRoomDeck, roomDeck } from './room-deck';
import type { UploadProblem } from './upload';
import { actionErrorText } from './useRoom';

const r = zhTW.room;

export interface RoomLobbyProps {
  room: RoomView;
  connection: RoomConnection;
  /** 上傳卡圖停下來的原因；沒有問題時是 null。 */
  uploadProblem?: UploadProblem | null;
  onRetryUpload?: () => void;
}

/**
 * 開局前的房間：分享連結、選牌組、準備好了、傳卡圖、猜硬幣、選先後攻。
 * 每一步只顯示下一個要做的動作。
 */
export function RoomLobby({
  room,
  connection,
  uploadProblem = null,
  onRetryUpload,
}: RoomLobbyProps) {
  const toast = useToast();
  const you = room.you;
  const opp = other(you);
  const me = room.players[you]!;
  const them = room.players[opp];
  const [busy, setBusy] = useState(false);

  async function send(action: RoomAction): Promise<boolean> {
    setBusy(true);
    const result = await connection.act(action);
    setBusy(false);
    if (result) toast({ tone: 'error', message: actionErrorText(result), duration: 5000 });
    return result === null;
  }

  const hasScore = room.game > 1 || room.score[0] + room.score[1] > 0;
  const host = room.players[0];
  const guest = room.players[1];
  // 棋鐘只有房主能設定，而且只在選牌組的階段；其他時候大家都只看得到設定
  const canSetClock = you === 0 && room.phase === 'lobby';

  // 房主改了棋鐘，對手的「準備好了」會被取消，告訴對手為什麼
  const clockMinutes = room.clockMinutes;
  const lastClock = useRef(clockMinutes);
  useEffect(() => {
    if (lastClock.current === clockMinutes) return;
    lastClock.current = clockMinutes;
    if (you === 0) return;
    toast({
      message: fill(r.clockChanged, { name: host?.name ?? '', value: clockSetting(clockMinutes) }),
      duration: 5000,
    });
  }, [clockMinutes, you, host?.name, toast]);

  return (
    <>
      <TopBar current="online" />
      <main className={styles.page}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 className={styles.title}>{fill(r.title, { code: room.code })}</h1>
            <p className={styles.meta}>{fill(r.profileLine, { name: room.profile.name })}</p>
            {!canSetClock && (
              <p className={styles.meta}>
                {fill(r.clockLine, { value: clockSetting(room.clockMinutes) })}
              </p>
            )}
          </div>
          <div className={styles.headerSide}>
            {hasScore && guest && (
              <p className={styles.score}>
                {fill(r.scoreLine, {
                  a: host!.name,
                  sa: room.score[0],
                  b: guest.name,
                  sb: room.score[1],
                })}
              </p>
            )}
            {canSetClock && <ClockPicker minutes={room.clockMinutes} busy={busy} send={send} />}
          </div>
        </header>

        <NextStep
          room={room}
          me={me}
          them={them}
          busy={busy}
          send={send}
          uploadProblem={uploadProblem}
          onRetryUpload={onRetryUpload}
        />

        <div className={styles.seats}>
          <SeatPanel view={me} you>
            <DeckPicker room={room} me={me} alone={!them} busy={busy} send={send} />
          </SeatPanel>
          {them ? (
            <SeatPanel view={them} />
          ) : (
            <section className={styles.emptySeat}>
              <p>{r.waitingGuest}</p>
            </section>
          )}
        </div>
      </main>
    </>
  );
}

/** 房主設定棋鐘：關閉或每人幾分鐘。改了之後雙方都要重新按準備好了。 */
function ClockPicker({
  minutes,
  busy,
  send,
}: {
  minutes: number | null;
  busy: boolean;
  send: (action: RoomAction) => Promise<boolean>;
}) {
  const presets: number[] = [...CLOCK_PRESETS];
  if (minutes !== null && !presets.includes(minutes)) presets.push(minutes);
  presets.sort((a, b) => a - b);
  return (
    <SelectField
      label={r.clockLabel}
      className={styles.clockPicker}
      value={minutes === null ? '' : String(minutes)}
      aria-busy={busy || undefined}
      onChange={(e) => {
        // 跟牌組選單一樣，送出中不停用，變更先忽略
        if (busy) return;
        void send({
          type: 'clock',
          minutes: e.target.value === '' ? null : Number(e.target.value),
        });
      }}
      options={[
        { value: '', label: clockSetting(null) },
        ...presets.map((n) => ({ value: String(n), label: clockSetting(n) })),
      ]}
    />
  );
}

/** 現在該做的事：一句說明，加上這一步需要的按鈕。 */
function NextStep({
  room,
  me,
  them,
  busy,
  send,
  uploadProblem,
  onRetryUpload,
}: {
  room: RoomView;
  me: SeatView;
  them: SeatView | null;
  busy: boolean;
  send: (action: RoomAction) => Promise<boolean>;
  uploadProblem: UploadProblem | null;
  onRetryUpload?: () => void;
}) {
  const you = room.you;
  const side = (c: 'heads' | 'tails') => (c === 'heads' ? r.heads : r.tails);

  if (room.phase === 'lobby' && !them) return <SharePanel code={room.code} />;

  let text: string;
  let detail: string | null = null;
  // note 放在主句（和進度條）下面，補充說明；detail 放在主句上面，交代前因
  let note: string | null = null;
  let actions: ReactNode = null;
  let progress: ReactNode = null;
  const theirName = them?.name ?? '';
  const toss = room.toss;

  if (room.phase === 'toss') {
    if (you === 1) {
      text = r.stepCall;
      actions = (
        <>
          <Button onClick={() => void send({ type: 'callCoin', call: 'tails' })} disabled={busy}>
            {r.callTails}
          </Button>
          <Button
            variant="primary"
            onClick={() => void send({ type: 'callCoin', call: 'heads' })}
            disabled={busy}
          >
            {r.callHeads}
          </Button>
        </>
      );
    } else {
      text = fill(r.stepWaitCall, { name: theirName });
    }
  } else if (room.phase === 'choose' && toss) {
    detail = fill(r.tossResult, {
      caller: toss.caller === you ? r.tossYou : (room.players[toss.caller]?.name ?? ''),
      call: side(toss.call),
      result: side(toss.result),
    });
    if (toss.first !== null) {
      text = fill(r.stepStarting, { name: room.players[toss.first]?.name ?? '' });
    } else if (toss.winner === you) {
      text = r.stepChoose;
      actions = (
        <>
          <Button onClick={() => void send({ type: 'chooseFirst', first: false })} disabled={busy}>
            {r.second}
          </Button>
          <Button
            variant="primary"
            onClick={() => void send({ type: 'chooseFirst', first: true })}
            disabled={busy}
          >
            {r.first}
          </Button>
        </>
      );
    } else {
      text = fill(r.stepWaitChoose, { name: theirName });
    }
  } else if (!me.deck) {
    text = r.stepDeck;
  } else if (!me.ready) {
    text = r.stepReady;
  } else if (!me.uploaded && uploadProblem) {
    text = r.stepUploadFailed;
    note = r.uploadErrors[uploadProblem];
    actions = (
      <Button variant="primary" onClick={onRetryUpload}>
        {r.retryUpload}
      </Button>
    );
  } else if (!me.uploaded) {
    const total = room.upload?.total ?? 0;
    const done = total - (room.upload?.missing.length ?? 0);
    text = fill(r.stepUpload, { done, total });
    note = r.uploadPrivacy;
    progress = (
      <div
        className={styles.progress}
        role="progressbar"
        aria-label={r.uploadProgress}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div
          className={styles.progressFill}
          style={{ transform: `scaleX(${total > 0 ? done / total : 0})` }}
        />
      </div>
    );
  } else if (them && them.ready && !them.uploaded) {
    text = fill(r.stepWaitUpload, { name: theirName });
  } else {
    text = fill(r.stepWaitReady, { name: theirName });
  }

  return (
    <section className={styles.step} aria-live="polite">
      <div className={styles.stepText}>
        {detail && <p className={styles.stepDetail}>{detail}</p>}
        <p className={styles.stepMain}>{text}</p>
        {progress}
        {note && <p className={styles.stepDetail}>{note}</p>}
      </div>
      {actions && <div className={styles.stepActions}>{actions}</div>}
    </section>
  );
}

/** 對手還沒加入：分享連結和房間代碼。 */
function SharePanel({ code }: { code: string }) {
  const toast = useToast();
  const url = shareUrl(code, window.location);
  const inputRef = useRef<HTMLInputElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast({ message: r.copied, duration: 2500 });
    } catch {
      inputRef.current?.select();
      toast({ tone: 'error', message: r.copyFailed, duration: 5000 });
    }
  }

  return (
    <section className={styles.step} aria-labelledby="share-title">
      <div className={styles.stepText}>
        <h2 id="share-title" className={styles.stepMain}>
          {r.shareTitle}
        </h2>
        <p className={styles.stepDetail}>{r.shareText}</p>
        <div className={styles.share}>
          <label className="visually-hidden" htmlFor="share-link">
            {r.shareLink}
          </label>
          <input
            ref={inputRef}
            id="share-link"
            className={styles.shareInput}
            value={url}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button variant="primary" icon={<Copy size={16} />} onClick={() => void copy()}>
            {r.copy}
          </Button>
        </div>
      </div>
      <div className={styles.code}>
        <span className={styles.codeLabel}>{r.codeLabel}</span>
        <span className={styles.codeValue}>{code}</span>
      </div>
    </section>
  );
}

/** 一位玩家的狀態：連線、牌組張數與是否符合規則、準備好了沒。雙方看到的一樣。 */
function SeatPanel({
  view,
  you = false,
  children,
}: {
  view: SeatView;
  you?: boolean;
  children?: ReactNode;
}) {
  const deck = view.deck;
  return (
    <section className={styles.seat} aria-label={view.name}>
      <header className={styles.seatHeader}>
        <h2 className={styles.seatName}>{you ? fill(r.you, { name: view.name }) : view.name}</h2>
        {view.ready &&
          (view.uploaded ? (
            <span className={styles.ready}>
              <CircleCheck size={14} aria-hidden />
              {r.readyChip}
            </span>
          ) : (
            <span className={styles.uploading}>
              <LoaderCircle size={14} className={styles.spinner} aria-hidden />
              {r.uploadingChip}
            </span>
          ))}
      </header>
      <ul className={styles.facts}>
        <li className={view.connected ? styles.fact : styles.factWarn}>
          {view.connected ? <Wifi size={16} aria-hidden /> : <WifiOff size={16} aria-hidden />}
          {view.connected ? r.connected : r.disconnected}
        </li>
        <li className={!deck ? styles.factMuted : deck.ok ? styles.fact : styles.factWarn}>
          {deck &&
            (deck.ok ? (
              <CircleCheck size={16} aria-hidden />
            ) : (
              <CircleAlert size={16} aria-hidden />
            ))}
          {!deck ? r.deckNone : fill(deck.ok ? r.deckOk : r.deckBad, { n: deck.total })}
        </li>
      </ul>
      {children}
    </section>
  );
}

/** 自己的牌組選單和「準備好了」。換牌組會取消準備。 */
function DeckPicker({
  room,
  me,
  alone,
  busy,
  send,
}: {
  room: RoomView;
  me: SeatView;
  /** 對手還沒加入：這時候的主要按鈕是複製連結。 */
  alone: boolean;
  busy: boolean;
  send: (action: RoomAction) => Promise<boolean>;
}) {
  const toast = useToast();
  const { status, decks, cards } = useCollection();
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const [deckId, setDeckId] = useState(() => (me.deck ? (lastRoomDeck(room.code) ?? '') : ''));
  const known = decks.some((d) => d.id === deckId);
  const inLobby = room.phase === 'lobby';

  if (status === 'loading') {
    return (
      <p className={styles.noDecks} role="status">
        {zhTW.collection.loading}
      </p>
    );
  }
  if (status === 'error') {
    return (
      <p className={styles.noDecks} role="alert">
        {zhTW.collection.loadFailed}
      </p>
    );
  }
  if (decks.length === 0) {
    return (
      <div className={styles.noDecks}>
        <p>{r.noDecks}</p>
        <a className={styles.link} href="#/decks">
          {r.goDecks}
        </a>
      </div>
    );
  }

  async function choose(id: string) {
    // 送出中不停用選單（停用會讓鍵盤焦點掉出去），這時的變更直接忽略，選單會回到原本的值
    if (busy) return;
    const deck = decks.find((d) => d.id === id);
    if (!deck) return;
    const payload = roomDeck(deck, cardsById);
    if (!payload) {
      toast({ tone: 'error', message: fill(r.emptyDeck, { name: deck.name }), duration: 5000 });
      return;
    }
    const previous = deckId;
    setDeckId(id);
    if (await send({ type: 'deck', deck: payload })) rememberRoomDeck(room.code, id);
    else setDeckId(previous);
  }

  // 重新整理後不知道伺服器上是哪一副時，先顯示「已選的牌組」
  const placeholder =
    me.deck && !known ? fill(r.deckChosen, { n: me.deck.total }) : r.deckPlaceholder;
  const readyPrimary = !alone && me.deck !== null && !me.ready;

  return (
    <div className={styles.picker}>
      <SelectField
        label={r.deckLabel}
        value={known ? deckId : ''}
        disabled={!inLobby}
        aria-busy={busy || undefined}
        onChange={(e) => void choose(e.target.value)}
        options={[
          { value: '', label: placeholder, disabled: true },
          ...decks.map((d) => ({
            value: d.id,
            label: fill(r.deckOption, { name: d.name, n: deckTotal(d) }),
          })),
        ]}
      />
      {inLobby && (
        <Button
          variant={readyPrimary ? 'primary' : 'secondary'}
          disabled={busy || !me.deck}
          onClick={() => void send({ type: 'ready', ready: !me.ready })}
        >
          {me.ready ? r.unready : r.ready}
        </Button>
      )}
    </div>
  );
}
