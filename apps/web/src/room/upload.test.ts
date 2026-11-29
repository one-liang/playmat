import { decodeImageFrame, type RoomView, type SeatView } from '@playmat/table-core';
import { describe, expect, it, vi } from 'vitest';
import type { ConnectionStatus, ImageEvent, RoomSnapshot } from './connection';
import { ImageUploader } from './upload';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

const seat = (patch: Partial<SeatView> = {}): SeatView => ({
  name: '阿哲',
  connected: true,
  forfeitAt: null,
  deck: { total: 12, ok: true },
  ready: true,
  uploaded: false,
  rematch: false,
  ...patch,
});

function roomWith(missing: string[], patch: Partial<SeatView> = {}): RoomView {
  return {
    phase: 'lobby',
    you: 0,
    players: [seat(patch), null],
    upload: { total: 3, missing },
  } as unknown as RoomView;
}

/** 假的連線：記下送出的卡圖，測試再假裝伺服器回覆新的清單。 */
function fakeConnection(room: RoomView, status: ConnectionStatus = 'open') {
  let snapshot = { status, room } as RoomSnapshot;
  const listeners = new Set<() => void>();
  const imageListeners = new Set<(e: ImageEvent) => void>();
  const sent: string[] = [];
  return {
    sent,
    getSnapshot: () => snapshot,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    onImageEvent: (l: (e: ImageEvent) => void) => {
      imageListeners.add(l);
      return () => imageListeners.delete(l);
    },
    sendImage: vi.fn((frame: Uint8Array<ArrayBuffer>) => {
      if (snapshot.status !== 'open') return false;
      sent.push(decodeImageFrame(frame.buffer)!.id);
      return true;
    }),
    update(patch: Partial<RoomSnapshot>) {
      snapshot = { ...snapshot, ...patch };
      for (const l of listeners) l();
    },
    emit(event: ImageEvent) {
      for (const l of imageListeners) l(event);
    },
  };
}

const blob = (id: string) => new Blob([id], { type: 'image/webp' });

function setup(
  room: RoomView,
  read: (id: string) => Promise<Blob | null> = (id) => Promise.resolve(blob(id)),
) {
  const connection = fakeConnection(room);
  const uploader = new ImageUploader(connection, read);
  const stop = uploader.start();
  return { connection, uploader, stop };
}

describe('上傳卡圖', () => {
  it('按了準備好了，就把房間還缺的卡圖一次兩張傳上去', async () => {
    const { connection } = setup(roomWith([A, B, C]));
    await vi.waitFor(() => expect(connection.sent).toEqual([A, B]));
    // 伺服器存好 A，新清單少了 A，就送下一張
    connection.update({ room: roomWith([B, C]) });
    await vi.waitFor(() => expect(connection.sent).toEqual([A, B, C]));
    connection.update({ room: roomWith([]) });
    expect(connection.sent).toEqual([A, B, C]);
  });

  it('還沒按準備好了、或不在選牌組的階段就不傳', async () => {
    const { connection } = setup(roomWith([A], { ready: false }));
    connection.update({ room: { ...roomWith([A]), phase: 'toss' } });
    await new Promise((r) => setTimeout(r, 10));
    expect(connection.sendImage).not.toHaveBeenCalled();
  });

  it('斷線時停下，重新連上後照新的清單接著傳，已經存好的不重傳', async () => {
    const { connection } = setup(roomWith([A, B, C]));
    await vi.waitFor(() => expect(connection.sent).toEqual([A, B]));
    connection.update({ status: 'reconnecting' });
    // 斷線前 A 已經存好了，重新連上後的清單裡沒有 A
    connection.update({ status: 'open', room: roomWith([B, C]) });
    await vi.waitFor(() => expect(connection.sent).toEqual([A, B, B, C]));
  });

  it('伺服器拒絕時停下並說明原因，按重試再傳', async () => {
    const { connection, uploader } = setup(roomWith([A]));
    await vi.waitFor(() => expect(connection.sent).toEqual([A]));
    const changed = vi.fn();
    uploader.subscribe(changed);
    connection.emit({ type: 'uploadFailed', id: A, error: 'too-large' });
    expect(uploader.getProblem()).toBe('too-large');
    expect(changed).toHaveBeenCalled();

    uploader.retry();
    expect(uploader.getProblem()).toBeNull();
    await vi.waitFor(() => expect(connection.sent).toEqual([A, A]));
  });

  it('上傳途中換了牌組，伺服器說用不到，照新的清單繼續', async () => {
    const { connection, uploader } = setup(roomWith([A]));
    await vi.waitFor(() => expect(connection.sent).toEqual([A]));
    connection.update({ room: roomWith([C]) });
    connection.emit({ type: 'uploadFailed', id: A, error: 'not-needed' });
    expect(uploader.getProblem()).toBeNull();
    await vi.waitFor(() => expect(connection.sent).toEqual([A, C]));
  });

  it('收藏裡找不到卡圖時停下；取消準備之後問題就清掉', async () => {
    const { connection, uploader } = setup(roomWith([A]), () => Promise.resolve(null));
    await vi.waitFor(() => expect(uploader.getProblem()).toBe('missing'));
    expect(connection.sendImage).not.toHaveBeenCalled();
    connection.update({ room: roomWith([A], { ready: false }) });
    expect(uploader.getProblem()).toBeNull();
  });
});
