import { normalizeRoomCode, type RoomInfo } from '@playmat/table-core';
import { LoaderCircle, RotateCw } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { TopBar } from '../app/TopBar';
import { CollectionContext } from '../collection/collection-context';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { TextInput } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { joinRoom, roomInfo, type ApiResult } from './api';
import type { CloseReason } from './connection';
import {
  forgetCredential,
  getCredential,
  lastNickname,
  rememberNickname,
  saveCredential,
  type RoomCredential,
} from './credentials';
import { OnlineTable } from './OnlineTable';
import { RoomLobby } from './RoomLobby';
import styles from './Room.module.css';
import { useRoomConnection, useRoomImages } from './useRoom';

const r = zhTW.room;

function goHome() {
  window.location.hash = '#/';
}

/** 房間頁 #/room/代碼：這個瀏覽器沒有憑證時先加入，有憑證就連上房間。 */
export function RoomPage({ code: raw }: { code: string }) {
  const code = normalizeRoomCode(raw);
  const [credential, setCredential] = useState(() => (code ? getCredential(code) : null));
  if (!code) return <RoomMessage title={r.notFoundTitle} text={r.notFoundText} />;
  if (!credential) return <JoinGate code={code} onJoined={setCredential} />;
  return <RoomSession code={code} credential={credential} />;
}

/** 整頁的訊息：找不到房間、房間關閉、額度用完之類。 */
export function RoomMessage({
  title,
  text,
  actions,
}: {
  title: string;
  text: string;
  actions?: ReactNode;
}) {
  return (
    <>
      <TopBar current="online" />
      <main className={styles.messagePage}>
        <section className={styles.message} aria-labelledby="room-message-title">
          <h1 id="room-message-title" className={styles.messageTitle}>
            {title}
          </h1>
          <p className={styles.messageText}>{text}</p>
          <div className={styles.messageActions}>
            {actions ?? (
              <Button variant="primary" onClick={goHome}>
                {r.home}
              </Button>
            )}
          </div>
        </section>
      </main>
    </>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <>
      <TopBar current="online" />
      <main className={styles.messagePage}>
        <p className={styles.loading} role="status">
          {text}
        </p>
      </main>
    </>
  );
}

function ErrorScreen({ error, onRetry }: { error: string; onRetry: () => void }) {
  switch (error) {
    case 'not-found':
      return <RoomMessage title={r.notFoundTitle} text={r.notFoundText} />;
    case 'room-full':
      return <RoomMessage title={r.fullTitle} text={r.fullText} />;
    case 'unavailable':
      return <RoomMessage title={r.unavailableTitle} text={r.unavailableText} />;
    default:
      return (
        <RoomMessage
          title={r.networkTitle}
          text={r.networkText}
          actions={
            <>
              <Button onClick={goHome}>{r.home}</Button>
              <Button variant="primary" icon={<RotateCw size={16} />} onClick={onRetry}>
                {r.retry}
              </Button>
            </>
          }
        />
      );
  }
}

/** 加入房間：先看房主和牌桌設定檔，再輸入暱稱。 */
function JoinGate({ code, onJoined }: { code: string; onJoined: (c: RoomCredential) => void }) {
  const toast = useToast();
  const [info, setInfo] = useState<ApiResult<RoomInfo> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState(lastNickname);
  const [nameError, setNameError] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let alive = true;
    void roomInfo(code).then((result) => {
      if (alive) setInfo(result);
    });
    return () => {
      alive = false;
    };
  }, [code, attempt]);

  const retry = () => {
    setInfo(null);
    setAttempt((n) => n + 1);
  };

  if (!info) return <Loading text={r.loading} />;
  if (!info.ok) return <ErrorScreen error={info.error} onRetry={retry} />;
  if (info.data.full) return <ErrorScreen error="room-full" onRetry={retry} />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(true);
      return;
    }
    setJoining(true);
    const result = await joinRoom(code, trimmed);
    setJoining(false);
    if (!result.ok) {
      if (result.error === 'bad-name') setNameError(true);
      else if (result.error === 'network') toast({ tone: 'error', message: r.networkText });
      else setInfo(result);
      return;
    }
    const { seat, token } = result.data;
    saveCredential(code, seat, token);
    rememberNickname(trimmed);
    onJoined({ seat, token, savedAt: Date.now() });
  }

  return (
    <>
      <TopBar current="online" />
      <main className={styles.messagePage}>
        <form className={styles.message} onSubmit={submit} aria-labelledby="join-title" noValidate>
          <h1 id="join-title" className={styles.messageTitle}>
            {fill(r.joinTitle, { host: info.data.host })}
          </h1>
          <p className={styles.messageText}>
            {fill(r.joinMeta, { code, profile: info.data.profileName })}
          </p>
          <TextInput
            label={zhTW.home.nickname}
            value={name}
            maxLength={20}
            autoComplete="nickname"
            invalid={nameError}
            hint={nameError ? r.nameInvalid : undefined}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(false);
            }}
          />
          <div className={styles.messageActions}>
            <Button type="submit" variant="primary" loading={joining}>
              {r.joinSubmit}
            </Button>
          </div>
        </form>
      </main>
    </>
  );
}

const CLOSED: Record<Exclude<CloseReason, 'replaced' | 'protocol'>, [string, string]> = {
  'room-closed': [r.closedTitle, r.closedText],
  'bad-token': [r.badTokenTitle, r.badTokenText],
  unavailable: [r.unavailableTitle, r.unavailableText],
};

function ClosedScreen({ reason, onRetry }: { reason: CloseReason | null; onRetry: () => void }) {
  if (reason === 'replaced') {
    return (
      <RoomMessage
        title={r.replacedTitle}
        text={r.replacedText}
        actions={
          <>
            <Button onClick={goHome}>{r.home}</Button>
            <Button variant="primary" onClick={onRetry}>
              {r.continueHere}
            </Button>
          </>
        }
      />
    );
  }
  if (reason === 'protocol') {
    return (
      <RoomMessage
        title={r.protocolTitle}
        text={r.protocolText}
        actions={
          <Button
            variant="primary"
            icon={<RotateCw size={16} />}
            onClick={() => window.location.reload()}
          >
            {r.reload}
          </Button>
        }
      />
    );
  }
  const [title, text] = CLOSED[reason ?? 'room-closed'];
  return (
    <RoomMessage
      title={title}
      text={text}
      actions={
        reason === 'unavailable' ? (
          <>
            <Button onClick={goHome}>{r.home}</Button>
            <Button variant="primary" icon={<RotateCw size={16} />} onClick={onRetry}>
              {r.retry}
            </Button>
          </>
        ) : undefined
      }
    />
  );
}

/** 連上房間之後：依房間的階段顯示選牌組、猜硬幣或牌桌。 */
function RoomSession({ code, credential }: { code: string; credential: RoomCredential }) {
  const toast = useToast();
  const { connection, snapshot } = useRoomConnection(code, credential.token);
  const { uploader, uploadProblem, tableCollection } = useRoomImages(connection);

  useEffect(
    () =>
      connection.onNotice((notice) => {
        if (notice === 'setup-failed') toast({ tone: 'error', message: r.setupFailed });
      }),
    [connection, toast],
  );

  // 房間不在了或憑證對不上，留著也回不去
  const gone = snapshot.reason === 'room-closed' || snapshot.reason === 'bad-token';
  useEffect(() => {
    if (gone) forgetCredential(code);
  }, [gone, code]);

  if (snapshot.status === 'closed') {
    return <ClosedScreen reason={snapshot.reason} onRetry={() => connection.retry()} />;
  }
  const room = snapshot.room;
  if (!room) {
    return <Loading text={snapshot.status === 'reconnecting' ? r.reconnecting : r.connecting} />;
  }

  const inGame = room.phase === 'playing' || room.phase === 'ended';
  return (
    <>
      {!inGame ? (
        <RoomLobby
          room={room}
          connection={connection}
          uploadProblem={uploadProblem}
          onRetryUpload={() => uploader.retry()}
        />
      ) : snapshot.view ? (
        <CollectionContext.Provider value={tableCollection}>
          <OnlineTable
            key={room.game}
            room={room}
            view={snapshot.view}
            clockOffset={snapshot.clockOffset}
            connection={connection}
          />
        </CollectionContext.Provider>
      ) : (
        <Loading text={r.connecting} />
      )}
      {snapshot.status === 'reconnecting' && (
        <div className={styles.reconnecting} role="status">
          <LoaderCircle size={16} className={styles.spinner} aria-hidden />
          <span>{r.reconnecting}</span>
          <Button size="sm" variant="ghost" onClick={() => connection.retry()}>
            {r.retryNow}
          </Button>
        </div>
      )}
    </>
  );
}
