import { encodeImageFrame, decodeImageFrame } from '@playmat/table-core';
import { describe, expect, it, vi } from 'vitest';
import { uniqueDbName } from '../collection/test-utils';
import type { ConnectionStatus, ImageEvent, RoomSnapshot } from './connection';
import { ImageCache } from './image-cache';
import { RoomImages } from './room-images';

const FIRE = 'f'.repeat(64);
const ROCK = 'e'.repeat(64);
const OWN = 'd'.repeat(64);

/** 假的連線：記下要了哪些卡圖，測試再假裝伺服器送來。 */
function fakeConnection(status: ConnectionStatus = 'open') {
  let snapshot = { status } as RoomSnapshot;
  const listeners = new Set<() => void>();
  const imageListeners = new Set<(e: ImageEvent) => void>();
  const requests: string[][] = [];
  return {
    requests,
    getSnapshot: () => snapshot,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    onImageEvent: (l: (e: ImageEvent) => void) => {
      imageListeners.add(l);
      return () => imageListeners.delete(l);
    },
    requestImages: vi.fn((ids: readonly string[]) => {
      if (snapshot.status !== 'open') return false;
      requests.push([...ids]);
      return true;
    }),
    setStatus(next: ConnectionStatus) {
      snapshot = { ...snapshot, status: next };
      for (const l of listeners) l();
    },
    emit(event: ImageEvent) {
      for (const l of imageListeners) l(event);
    },
    /** 伺服器送來一張卡圖，內容是識別碼的前幾個字。 */
    deliver(id: string) {
      const frame = encodeImageFrame(id, 'image/webp', new TextEncoder().encode(id).buffer);
      this.emit({ type: 'image', frame: decodeImageFrame(frame!.buffer)! });
    },
  };
}

function setup(options: { cache?: Promise<ImageCache | null>; status?: ConnectionStatus } = {}) {
  const connection = fakeConnection(options.status);
  let next = 0;
  const images = new RoomImages({
    connection,
    // 自己的收藏只有 OWN 這張
    loadLocal: (id) => Promise.resolve(id === OWN ? 'blob:own' : null),
    peekLocal: () => undefined,
    cache: options.cache ?? Promise.resolve(null),
    createUrl: () => `blob:${++next}`,
    revokeUrl: () => {},
  });
  const stop = images.start();
  return { connection, images, stop };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('連線對戰的卡圖來源', () => {
  it('自己收藏裡有的卡圖直接用，不向伺服器要', async () => {
    const { connection, images } = setup();
    expect(await images.load(OWN)).toBe('blob:own');
    expect(connection.requestImages).not.toHaveBeenCalled();
  });

  it('沒有的才向伺服器要，同一輪畫面要的合成一次請求', async () => {
    const { connection, images } = setup();
    const fire = images.load(FIRE);
    const rock = images.load(ROCK);
    const again = images.load(FIRE);
    await tick();
    expect(connection.requests).toEqual([[FIRE, ROCK]]);
    connection.deliver(FIRE);
    connection.deliver(ROCK);
    expect(await fire).toBe('blob:1');
    expect(await again).toBe('blob:1');
    expect(await rock).toBe('blob:2');
    expect(images.peek(FIRE)).toBe('blob:1');
  });

  it('同一張卡圖只下載一次，下一局直接用', async () => {
    const { connection, images } = setup();
    const first = images.load(FIRE);
    await tick();
    connection.deliver(FIRE);
    await first;
    expect(await images.load(FIRE)).toBe('blob:1');
    expect(connection.requests).toEqual([[FIRE]]);
  });

  it('下載過的存進快取，重新整理後不必再下載', async () => {
    const dbName = uniqueDbName();
    const cache = ImageCache.open(dbName);
    const before = setup({ cache });
    const loading = before.images.load(FIRE);
    // 先查過快取才會向伺服器要，打開 IndexedDB 要等幾輪
    await vi.waitFor(() => expect(before.connection.requests).toEqual([[FIRE]]));
    before.connection.deliver(FIRE);
    await loading;
    before.stop();
    await vi.waitFor(async () => expect(await (await cache).get(FIRE)).not.toBeNull());

    // 重新整理：新的連線、新的卡圖來源，同一份快取
    const after = setup({ cache: ImageCache.open(dbName) });
    expect(await after.images.load(FIRE)).toBe('blob:1');
    expect(after.connection.requestImages).not.toHaveBeenCalled();
  });

  it('伺服器給不了的卡圖回傳 null，之後再叫會重新要', async () => {
    const { connection, images } = setup();
    const refused = images.load(FIRE);
    await tick();
    connection.emit({ type: 'imagesMissing', ids: [FIRE] });
    expect(await refused).toBeNull();

    const retry = images.load(FIRE);
    await tick();
    expect(connection.requests).toEqual([[FIRE], [FIRE]]);
    connection.deliver(FIRE);
    expect(await retry).toBe('blob:1');
  });

  it('斷線時要的卡圖，重新連上後補送請求', async () => {
    const { connection, images } = setup({ status: 'reconnecting' });
    const loading = images.load(FIRE);
    await tick();
    expect(connection.requests).toEqual([]);
    connection.setStatus('open');
    expect(connection.requests).toEqual([[FIRE]]);
    connection.deliver(FIRE);
    expect(await loading).toBe('blob:1');
  });

  it('送了請求之後斷線，重新連上再要一次', async () => {
    const { connection, images } = setup();
    const loading = images.load(FIRE);
    await tick();
    connection.setStatus('reconnecting');
    connection.setStatus('open');
    expect(connection.requests).toEqual([[FIRE], [FIRE]]);
    connection.deliver(FIRE);
    expect(await loading).toBe('blob:1');
  });

  it('沒有要的卡圖送來也不收', async () => {
    const { connection, images } = setup();
    connection.deliver(FIRE);
    expect(images.peek(FIRE)).toBeUndefined();
  });
});

describe('對手卡圖的快取', () => {
  it('太久沒用到的卡圖會被清掉', async () => {
    const cache = await ImageCache.open(uniqueDbName());
    const day = 24 * 60 * 60 * 1000;
    await cache.put(FIRE, 'image/webp', new Uint8Array([1]).buffer, 0);
    await cache.put(ROCK, 'image/webp', new Uint8Array([2]).buffer, 40 * day);
    expect(await cache.prune(41 * day, 30 * day)).toBe(1);
    expect(await cache.get(FIRE, 41 * day)).toBeNull();
    const rock = await cache.get(ROCK, 41 * day);
    expect(rock?.type).toBe('image/webp');
    expect(new Uint8Array(await rock!.arrayBuffer())).toEqual(new Uint8Array([2]));
  });

  it('用到時更新最後使用時間，就不會被清掉', async () => {
    const cache = await ImageCache.open(uniqueDbName());
    const day = 24 * 60 * 60 * 1000;
    await cache.put(FIRE, 'image/webp', new Uint8Array([1]).buffer, 0);
    await cache.get(FIRE, 20 * day);
    expect(await cache.prune(45 * day, 30 * day)).toBe(0);
  });
});
