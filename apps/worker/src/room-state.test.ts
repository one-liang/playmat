import { describe, expect, it } from 'vitest';
import {
  clockLeft,
  seededRng,
  type RoomAction,
  type RoomDeck,
  type Seat,
} from '@playmat/table-core';
import {
  act,
  closeDeadline,
  createRoom,
  dropImages,
  forfeitDeadline,
  imageProblem,
  joinRoom,
  markConnected,
  markDisconnected,
  nextDeadline,
  requiredImages,
  restoreRoom,
  roomViewFor,
  runDeadlines,
  seatOf,
  storeImage,
  tableViewFor,
  unusedImages,
  type RoomState,
  type RoomTiming,
} from './room-state';
import { guestDeck, hostDeck, images, profile, tinyDeck } from './test-fixtures';

const timing: RoomTiming = { forfeitMs: 3000, closeMs: 10000 };
const T0 = 1_000_000;

function newRoom(): RoomState {
  return createRoom({ code: 'ABC234', profile, name: '小安', tokenHash: 'h0', now: T0 });
}

function joined(): RoomState {
  const result = joinRoom(newRoom(), '阿博', 'h1', T0 + 10);
  if (!result.ok) throw new Error('加入失敗');
  return markConnected(markConnected(result.state, 0, T0 + 10), 1, T0 + 10);
}

/** 依序執行動作，任何一步失敗就丟出錯誤。 */
function run(state: RoomState, steps: [Seat, RoomAction][], seed = 1, now = T0 + 100): RoomState {
  const rng = seededRng(seed);
  let current = state;
  for (const [seat, action] of steps) {
    const outcome = act(current, seat, action, rng, now);
    if (!outcome.ok) throw new Error(`${action.type} 失敗：${outcome.error}`);
    current = outcome.state;
  }
  return current;
}

/** 把這副牌組用到的卡圖都記成已經存進房間。 */
function uploadAll(state: RoomState, seat: Seat, deck: RoomDeck): RoomState {
  return requiredImages(deck).reduce((s, id) => storeImage(s, seat, id), state);
}

/** 雙方都選好牌組、傳完卡圖，還沒按準備好了。 */
function uploaded(state = joined(), decks: [RoomDeck, RoomDeck] = [hostDeck, guestDeck]) {
  const chosen = run(state, [
    [0, { type: 'deck', deck: decks[0] }],
    [1, { type: 'deck', deck: decks[1] }],
  ]);
  return uploadAll(uploadAll(chosen, 0, decks[0]), 1, decks[1]);
}

/** 雙方都選好牌組、傳完卡圖、按準備好了。 */
function readied(state = joined(), decks: [RoomDeck, RoomDeck] = [hostDeck, guestDeck]) {
  return run(uploaded(state, decks), [
    [0, { type: 'ready', ready: true }],
    [1, { type: 'ready', ready: true }],
  ]);
}

/** 猜完硬幣、勝方選自己先攻，開始對局。 */
function playing(now = T0 + 100, state = readied()): RoomState {
  const tossed = run(state, [[1, { type: 'callCoin', call: 'heads' }]]);
  return run(tossed, [[tossed.toss!.winner, { type: 'chooseFirst', first: true }]], 2, now);
}

describe('建房與加入', () => {
  it('建房後在選牌組的階段，房主還沒連上', () => {
    const room = newRoom();
    expect(room.phase).toBe('lobby');
    expect(room.seats[0]).toMatchObject({ name: '小安', leftAt: T0 });
    expect(room.seats[1]).toBeNull();
    expect(room.game).toBe(1);
  });

  it('第二個人加入，第三個人進不來', () => {
    const room = joined();
    expect(room.seats[1]?.name).toBe('阿博');
    expect(joinRoom(room, '路人', 'h2', T0)).toEqual({ ok: false, error: 'room-full' });
  });

  it('用憑證的雜湊找出座位', () => {
    const room = joined();
    expect(seatOf(room, 'h0')).toBe(0);
    expect(seatOf(room, 'h1')).toBe(1);
    expect(seatOf(room, 'nope')).toBeNull();
  });

  it('連線狀態沒變時回傳同一個物件', () => {
    const room = joined();
    expect(markConnected(room, 0, T0 + 50)).toBe(room);
    const left = markDisconnected(room, 1, T0 + 50);
    expect(left.seats[1]?.leftAt).toBe(T0 + 50);
    expect(markDisconnected(left, 1, T0 + 99)).toBe(left);
  });
});

describe('選牌組與準備', () => {
  it('沒選牌組不能按準備好了', () => {
    expect(act(joined(), 0, { type: 'ready', ready: true }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'no-deck',
    });
  });

  it('換牌組會取消準備好了', () => {
    const room = run(joined(), [
      [0, { type: 'deck', deck: hostDeck }],
      [0, { type: 'ready', ready: true }],
      [0, { type: 'deck', deck: guestDeck }],
    ]);
    expect(room.seats[0].ready).toBe(false);
  });

  it('對手還沒加入時，自己準備好了也不會開始', () => {
    const room = run(newRoom(), [
      [0, { type: 'deck', deck: hostDeck }],
      [0, { type: 'ready', ready: true }],
    ]);
    expect(room.phase).toBe('lobby');
  });

  it('雙方都準備好了就去猜硬幣', () => {
    expect(readied().phase).toBe('toss');
  });

  it('雙方看得到彼此牌組的總張數和是否符合規則，看不到內容', () => {
    const room = readied();
    const view = roomViewFor(room, 1, timing, T0);
    expect(view.players[0].deck).toEqual({ total: 6, ok: true });
    expect(view.players[1]?.deck).toEqual({ total: 6, ok: false });
    const text = JSON.stringify(view);
    expect(text).not.toContain(images.fire.id);
    expect(text).not.toContain('火焰');
    expect(text).not.toContain('h0');
  });

  it('不在選牌組的階段不能換牌組', () => {
    expect(act(readied(), 0, { type: 'deck', deck: hostDeck }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'wrong-phase',
    });
  });
});

describe('卡圖', () => {
  function chosen() {
    return run(joined(), [
      [0, { type: 'deck', deck: hostDeck }],
      [1, { type: 'deck', deck: guestDeck }],
      [0, { type: 'ready', ready: true }],
      [1, { type: 'ready', ready: true }],
    ]);
  }

  it('測試用卡圖的識別碼是內容的 SHA-256', async () => {
    for (const image of Object.values(images)) {
      const digest = await crypto.subtle.digest('SHA-256', image.data);
      const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      expect(hex, image.label).toBe(image.id);
    }
  });

  it('牌組用到的卡圖是每種卡片一張加上牌背', () => {
    expect(requiredImages(hostDeck).sort()).toEqual(
      [images.fire.id, images.water.id, images.hostBack.id].sort(),
    );
    expect(requiredImages(guestDeck)).toEqual([images.rock.id]);
  });

  it('雙方都準備好了，還要等卡圖都傳完才猜硬幣', () => {
    const room = chosen();
    expect(room.phase).toBe('lobby');
    const host = uploadAll(room, 0, hostDeck);
    expect(host.phase).toBe('lobby');
    expect(storeImage(host, 1, images.rock.id).phase).toBe('toss');
  });

  it('自己看得到還缺哪幾張，對手只知道傳完了沒', () => {
    const room = storeImage(chosen(), 0, images.fire.id);
    const mine = roomViewFor(room, 0, timing, T0);
    expect(mine.upload).toEqual({
      total: 3,
      missing: expect.arrayContaining([images.water.id, images.hostBack.id]),
    });
    expect(mine.upload?.missing).toHaveLength(2);
    const theirs = roomViewFor(room, 1, timing, T0);
    expect(theirs.players[0].uploaded).toBe(false);
    expect(theirs.upload).toEqual({ total: 1, missing: [images.rock.id] });
    const text = JSON.stringify(theirs);
    for (const image of [images.fire, images.water, images.hostBack]) {
      expect(text).not.toContain(image.id);
    }
    const done = uploadAll(room, 0, hostDeck);
    expect(roomViewFor(done, 1, timing, T0).players[0].uploaded).toBe(true);
  });

  it('沒選牌組時沒有上傳狀況', () => {
    expect(roomViewFor(joined(), 0, timing, T0).upload).toBeNull();
    expect(roomViewFor(joined(), 0, timing, T0).players[0].uploaded).toBe(false);
  });

  it('只收現在的牌組用得到的卡圖，而且只在選牌組的階段', () => {
    const room = chosen();
    expect(imageProblem(room, 0, images.fire.id)).toBeNull();
    expect(imageProblem(room, 0, images.rock.id)).toBe('not-needed');
    expect(imageProblem(joined(), 0, images.fire.id)).toBe('not-needed');
    expect(imageProblem(readied(), 0, images.fire.id)).toBe('not-needed');
  });

  it('同一張卡圖存兩次只記一次', () => {
    const once = storeImage(chosen(), 0, images.fire.id);
    expect(storeImage(once, 0, images.fire.id)).toBe(once);
  });

  it('換了牌組之後，舊牌組的卡圖算用不到，可以刪掉', () => {
    const room = run(uploadAll(chosen(), 0, hostDeck), [[0, { type: 'deck', deck: guestDeck }]]);
    expect(unusedImages(room, 0).sort()).toEqual(
      [images.fire.id, images.water.id, images.hostBack.id].sort(),
    );
    const dropped = dropImages(room, 0, unusedImages(room, 0));
    expect(dropped.seats[0].images).toEqual([]);
    expect(roomViewFor(dropped, 0, timing, T0).upload).toEqual({
      total: 1,
      missing: [images.rock.id],
    });
  });

  it('再來一局沒換牌組，雙方準備好了就直接猜硬幣，不必重傳', () => {
    const tossed = run(readied(), [[1, { type: 'callCoin', call: 'heads' }]]);
    const started = run(tossed, [[tossed.toss!.winner, { type: 'chooseFirst', first: true }]], 2);
    const lobby = run(started, [
      [0, { type: 'op', op: { type: 'concede' } }],
      [0, { type: 'rematch' }],
      [1, { type: 'rematch' }],
    ]);
    expect(lobby.phase).toBe('lobby');
    const again = run(lobby, [
      [0, { type: 'ready', ready: true }],
      [1, { type: 'ready', ready: true }],
    ]);
    expect(again.phase).toBe('toss');
  });

  it('舊版存的房間沒有卡圖清單，讀回來時補上', () => {
    const old = joined();
    const raw = JSON.parse(JSON.stringify(old)) as RoomState;
    for (const seat of raw.seats) delete (seat as Partial<RoomState['seats'][0]>).images;
    const restored = restoreRoom(raw);
    expect(restored.seats[0].images).toEqual([]);
    expect(restored.seats[1]?.images).toEqual([]);
  });
});

describe('擲硬幣與先後攻', () => {
  it('由加入的一方猜，猜中的一方勝出', () => {
    expect(act(readied(), 0, { type: 'callCoin', call: 'heads' }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const room = run(readied(), [[1, { type: 'callCoin', call: 'tails' }]], seed);
      expect(room.phase).toBe('choose');
      const toss = room.toss!;
      expect(toss.winner).toBe(toss.result === 'tails' ? 1 : 0);
      expect(toss.first).toBeNull();
    }
  });

  it('只有勝方能選，選了就執行開局程序', () => {
    const tossed = run(readied(), [[1, { type: 'callCoin', call: 'heads' }]]);
    const winner = tossed.toss!.winner;
    const loser: Seat = winner === 0 ? 1 : 0;
    expect(act(tossed, loser, { type: 'chooseFirst', first: true }, seededRng(1), T0).ok).toBe(
      false,
    );

    const room = run(tossed, [[winner, { type: 'chooseFirst', first: false }]], 2, T0 + 500);
    expect(room.phase).toBe('playing');
    expect(room.toss?.first).toBe(loser);
    expect(room.table?.turn.active).toBe(loser);
    expect(room.startedAt).toBe(T0 + 500);
    for (const seat of [0, 1] as const) {
      const hand = room.table!.players[seat].zones.hand!;
      expect(hand.kind === 'hand' && hand.cards.length).toBe(3);
      expect(room.seats[seat]?.ready).toBe(false);
    }
  });

  it('牌不夠執行開局程序時回到選牌組的階段', () => {
    const room = run(readied(joined(), [tinyDeck, guestDeck]), [
      [1, { type: 'callCoin', call: 'heads' }],
    ]);
    const outcome = act(
      room,
      room.toss!.winner,
      { type: 'chooseFirst', first: true },
      seededRng(2),
      T0,
    );
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.error).toBe('setup-failed');
    expect(outcome.state).toMatchObject({ phase: 'lobby', table: null, toss: null });
    expect(outcome.state?.seats[0].deck).toEqual(tinyDeck);
  });
});

describe('對局中', () => {
  it('操作交給 table-core 驗證，被拒絕時帶回原因', () => {
    const room = playing();
    const drawn = run(room, [[0, { type: 'op', op: { type: 'draw', count: 1 } }]]);
    expect(drawn.table?.log.at(-1)?.event.type).toBe('draw');
    expect(act(room, 0, { type: 'op', op: { type: 'draw', count: 99 } }, seededRng(1), T0)).toEqual(
      {
        ok: false,
        error: 'not-enough-cards',
      },
    );
  });

  it('還沒開局時不能操作牌桌', () => {
    expect(act(joined(), 0, { type: 'op', op: { type: 'coin' } }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'wrong-phase',
    });
  });

  it('認輸後記比分、進入結束階段，之後的操作一律拒絕', () => {
    const room = run(playing(), [[1, { type: 'op', op: { type: 'concede' } }]]);
    expect(room.phase).toBe('ended');
    expect(room.score).toEqual([1, 0]);
    expect(act(room, 0, { type: 'op', op: { type: 'coin' } }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'game-over',
    });
  });

  it('雙方都按再來一局才回到選牌組，牌組留著、局數加一', () => {
    const ended = run(playing(), [[0, { type: 'op', op: { type: 'concede' } }]]);
    const one = run(ended, [[0, { type: 'rematch' }]]);
    expect(one.phase).toBe('ended');
    expect(roomViewFor(one, 1, timing, T0).players[0].rematch).toBe(true);

    const both = run(one, [[1, { type: 'rematch' }]]);
    expect(both).toMatchObject({ phase: 'lobby', game: 2, table: null, toss: null, score: [0, 1] });
    expect(both.seats[0].deck).toEqual(hostDeck);
    expect(both.seats[1]?.rematch).toBe(false);
  });
});

describe('棋鐘', () => {
  const MIN = 60 * 1000;
  const START = T0 + 100;

  /** 房主設好棋鐘，雙方重新準備好，開局。回傳開局後的房間和先攻的一方。 */
  function clocked(minutes = 10) {
    const ready = run(uploaded(), [
      [0, { type: 'clock', minutes }],
      [0, { type: 'ready', ready: true }],
      [1, { type: 'ready', ready: true }],
    ]);
    const room = playing(START, ready);
    return { room, first: room.toss!.first!, second: (1 - room.toss!.first!) as Seat };
  }

  /** 在 at 這個時間點由 seat 執行一個動作。 */
  function at(state: RoomState, time: number, seat: Seat, action: RoomAction): RoomState {
    return run(state, [[seat, action]], 3, time);
  }

  const endTurn: RoomAction = { type: 'op', op: { type: 'endTurn' } };
  const left = (room: RoomState, seat: Seat, now: number) => clockLeft(room.clock!, seat, now);

  it('預設關閉，開局後也沒有棋鐘', () => {
    const room = playing();
    expect(room.clockMinutes).toBeNull();
    expect(room.clock).toBeNull();
    expect(roomViewFor(room, 0, timing, T0)).toMatchObject({ clockMinutes: null, clock: null });
  });

  it('只有房主能在選牌組的階段設定，改了之後雙方都要重新準備', () => {
    // 雙方都準備好就進入猜硬幣了，所以只讓對手先準備好
    const waiting = run(joined(), [
      [0, { type: 'deck', deck: hostDeck }],
      [1, { type: 'deck', deck: guestDeck }],
      [1, { type: 'ready', ready: true }],
    ]);
    expect(act(waiting, 1, { type: 'clock', minutes: 10 }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
    const set = run(waiting, [[0, { type: 'clock', minutes: 20 }]]);
    expect(set.clockMinutes).toBe(20);
    expect(set.seats[1]?.ready).toBe(false);
    expect(roomViewFor(set, 1, timing, T0).clockMinutes).toBe(20);
    // 設成一樣的值不算改，不會取消準備
    const readyAgain = run(set, [[1, { type: 'ready', ready: true }]]);
    expect(run(readyAgain, [[0, { type: 'clock', minutes: 20 }]]).seats[1]?.ready).toBe(true);
    expect(run(set, [[0, { type: 'clock', minutes: null }]]).clockMinutes).toBeNull();

    expect(act(readied(), 0, { type: 'clock', minutes: 5 }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'wrong-phase',
    });
  });

  it('開局時雙方各有設定的總時間，從先攻的一方開始扣', () => {
    const { room, first, second } = clocked(10);
    expect(room.clock).toEqual({
      remaining: [10 * MIN, 10 * MIN],
      running: { seat: first, since: START },
      pausedBy: null,
    });
    expect(left(room, first, START + 90_000)).toBe(10 * MIN - 90_000);
    expect(left(room, second, START + 90_000)).toBe(10 * MIN);
    expect(roomViewFor(room, second, timing, T0).clock).toEqual(room.clock);
  });

  it('換手時把用掉的時間記給原本的一方，改扣對手的時間', () => {
    const { room, first, second } = clocked(10);
    const turn2 = at(room, START + 30_000, first, endTurn);
    expect(turn2.clock!.remaining[first]).toBe(10 * MIN - 30_000);
    expect(turn2.clock!.remaining[second]).toBe(10 * MIN);
    expect(turn2.clock!.running).toEqual({ seat: second, since: START + 30_000 });
    const turn3 = at(turn2, START + 75_000, second, endTurn);
    expect(left(turn3, first, START + 80_000)).toBe(10 * MIN - 30_000 - 5_000);
    expect(left(turn3, second, START + 80_000)).toBe(10 * MIN - 45_000);
  });

  it('撤回結束回合，棋鐘也換回來', () => {
    const { room, first, second } = clocked(10);
    const turn2 = at(room, START + 30_000, first, endTurn);
    const undone = at(turn2, START + 40_000, first, { type: 'op', op: { type: 'undo' } });
    expect(undone.clock!.running).toEqual({ seat: first, since: START + 40_000 });
    expect(left(undone, second, START + 50_000)).toBe(10 * MIN - 10_000);
    expect(left(undone, first, START + 50_000)).toBe(10 * MIN - 30_000 - 10_000);
  });

  it('不換手的操作不會動到棋鐘', () => {
    const { room, first } = clocked(10);
    const drawn = at(room, START + 5_000, first, { type: 'op', op: { type: 'draw', count: 1 } });
    expect(drawn.clock).toBe(room.clock);
  });

  it('暫停期間不扣時間，雙方都可以暫停和繼續', () => {
    const { room, first, second } = clocked(10);
    const paused = at(room, START + 20_000, second, { type: 'pause', paused: true });
    expect(paused.clock).toMatchObject({ pausedBy: second, running: null });
    expect(left(paused, first, START + 500_000)).toBe(10 * MIN - 20_000);
    // 已經暫停了再按一次，不會換成另一方暫停
    expect(at(paused, START + 30_000, first, { type: 'pause', paused: true })).toBe(paused);

    // 暫停時照樣可以操作，換手之後繼續，就扣新的一方
    const turn2 = at(paused, START + 100_000, first, endTurn);
    expect(turn2.clock!.running).toBeNull();
    const resumed = at(turn2, START + 200_000, first, { type: 'pause', paused: false });
    expect(resumed.clock).toMatchObject({ pausedBy: null });
    expect(resumed.clock!.running).toEqual({ seat: second, since: START + 200_000 });
    expect(left(resumed, second, START + 210_000)).toBe(10 * MIN - 10_000);
    expect(left(resumed, first, START + 210_000)).toBe(10 * MIN - 20_000);
  });

  it('沒開棋鐘不能暫停，對局結束後也不行', () => {
    expect(act(playing(), 0, { type: 'pause', paused: true }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'not-allowed',
    });
    const { room, first } = clocked(10);
    const ended = at(room, START + 1_000, first, { type: 'op', op: { type: 'concede' } });
    expect(act(ended, first, { type: 'pause', paused: true }, seededRng(1), T0)).toEqual({
      ok: false,
      error: 'game-over',
    });
  });

  it('有人斷線時棋鐘停下，雙方都回來才接著扣', () => {
    const { room, first, second } = clocked(10);
    // 不是輪到的一方斷線，輪到的一方也不扣時間
    const gone = markDisconnected(room, second, START + 10_000);
    expect(gone.clock!.running).toBeNull();
    expect(left(gone, first, START + 70_000)).toBe(10 * MIN - 10_000);
    const back = markConnected(gone, second, START + 70_000);
    expect(back.clock!.running).toEqual({ seat: first, since: START + 70_000 });
    expect(left(back, first, START + 75_000)).toBe(10 * MIN - 15_000);

    // 輪到的一方斷線也一樣
    const selfGone = markDisconnected(back, first, START + 80_000);
    const selfBack = markConnected(selfGone, first, START + 150_000);
    expect(left(selfBack, first, START + 150_000)).toBe(10 * MIN - 20_000);
  });

  it('暫停中有人斷線又回來，還是維持暫停', () => {
    const { room, first, second } = clocked(10);
    const paused = at(room, START + 5_000, first, { type: 'pause', paused: true });
    const back = markConnected(
      markDisconnected(paused, second, START + 6_000),
      second,
      START + 9_000,
    );
    expect(back.clock).toMatchObject({ running: null, pausedBy: first });
  });

  it('時間到了繼續扣成負的，只提示，對局照常進行', () => {
    const { room, first } = clocked(1);
    expect(left(room, first, START + 90_000)).toBe(-30_000);
    const later = at(room, START + 90_000, first, { type: 'op', op: { type: 'draw', count: 1 } });
    expect(later.phase).toBe('playing');
    const turn2 = at(later, START + 95_000, first, endTurn);
    expect(turn2.clock!.remaining[first]).toBe(-35_000);
  });

  it('對局結束時棋鐘停下', () => {
    const { room, first } = clocked(10);
    const ended = at(room, START + 12_000, first, { type: 'op', op: { type: 'concede' } });
    expect(ended.phase).toBe('ended');
    expect(ended.clock!.running).toBeNull();
    expect(left(ended, first, START + 99_000)).toBe(10 * MIN - 12_000);
  });

  it('斷線棄權時棋鐘停下', () => {
    const { room, first, second } = clocked(10);
    const gone = markDisconnected(room, second, START + 1_000);
    const result = runDeadlines(gone, START + 1_000 + timing.forfeitMs, timing);
    if (result.closed) throw new Error('不該關房');
    expect(result.state.phase).toBe('ended');
    expect(result.state.clock!.running).toBeNull();
    expect(result.state.clock!.remaining[first]).toBe(10 * MIN - 1_000);
  });

  it('再來一局時清掉這一局的棋鐘，設定留著，下一局重新計時', () => {
    const { room, first } = clocked(10);
    const ended = at(room, START + 12_000, first, { type: 'op', op: { type: 'concede' } });
    const lobby = run(ended, [
      [0, { type: 'rematch' }],
      [1, { type: 'rematch' }],
    ]);
    expect(lobby).toMatchObject({ phase: 'lobby', clockMinutes: 10, clock: null });
    const ready = run(lobby, [
      [0, { type: 'ready', ready: true }],
      [1, { type: 'ready', ready: true }],
    ]);
    const next = playing(T0 + 900_000, ready);
    expect(next.clock!.remaining).toEqual([10 * MIN, 10 * MIN]);
  });

  it('舊版存的房間沒有棋鐘，讀回來時補上', () => {
    const raw = JSON.parse(JSON.stringify(joined())) as Partial<RoomState>;
    delete raw.clockMinutes;
    delete raw.clock;
    const restored = restoreRoom(raw as RoomState);
    expect(restored.clockMinutes).toBeNull();
    expect(restored.clock).toBeNull();
  });
});

describe('投影', () => {
  it('看不到對手手牌的內容', () => {
    const room = playing();
    const mine = tableViewFor(room, 0, 0)!;
    const myHand = mine.players[0].zones.hand!;
    const theirHand = mine.players[1].zones.hand!;
    expect(myHand.kind === 'hand' && myHand.cards.every((c) => !c.hidden)).toBe(true);
    expect(theirHand.kind === 'hand' && theirHand.cards.every((c) => c.hidden)).toBe(true);
    expect(JSON.stringify(mine)).not.toContain('img-rock');
  });

  it('只投影第 logFrom 筆之後的紀錄，撤回狀態照完整的紀錄判斷', () => {
    const move = {
      type: 'move',
      card: { zone: 'hand', index: 0 },
      to: { zone: 'field', x: 0.5, y: 0.5 },
    } as const;
    const room = run(playing(), [[0, { type: 'op', op: move }]]);
    const total = room.table!.log.length;
    const view = tableViewFor(room, 0, total - 1)!;
    expect(view.log).toHaveLength(1);
    expect(view.log[0]?.seq).toBe(total);
    expect(tableViewFor(room, 0, total)!.log).toHaveLength(0);
    expect(tableViewFor(room, 0, total)!.canUndo).toBe(true);
    expect(tableViewFor(room, 1, 0)!.canUndo).toBe(false);
  });

  it('沒有牌桌時回傳 null', () => {
    expect(tableViewFor(joined(), 0, 0)).toBeNull();
  });
});

describe('斷線與關房的期限', () => {
  it('對局中斷線才會被判棄權，倒數最早從開局算起', () => {
    const lobby = markDisconnected(joined(), 1, T0 + 200);
    expect(forfeitDeadline(lobby, 1, timing)).toBeNull();

    // 開局前就斷線：從開局的時間開始算
    const started = playing(T0 + 1000);
    const early = markDisconnected(started, 1, T0 + 200);
    expect(forfeitDeadline(early, 1, timing)).toBe(T0 + 1000 + 3000);

    const late = markDisconnected(started, 1, T0 + 5000);
    expect(forfeitDeadline(late, 1, timing)).toBe(T0 + 5000 + 3000);
    expect(forfeitDeadline(late, 0, timing)).toBeNull();
    expect(roomViewFor(late, 0, timing, T0).players[1]?.forfeitAt).toBe(T0 + 8000);
  });

  it('期限到了才判棄權，對手獲勝並記比分', () => {
    const room = markDisconnected(playing(), 1, T0 + 5000);
    const before = runDeadlines(room, T0 + 7999, timing);
    expect(before).toEqual({ closed: false, state: room, forfeited: null });

    const after = runDeadlines(room, T0 + 8000, timing);
    expect(after.closed).toBe(false);
    if (after.closed) return;
    expect(after.forfeited).toBe(1);
    expect(after.state.phase).toBe('ended');
    expect(after.state.score).toEqual([1, 0]);
    expect(after.state.table?.result).toEqual({ winner: 0, reason: 'forfeit' });
    expect(after.state.table?.log.at(-1)?.event.type).toBe('forfeit');
  });

  it('雙方都斷線時，先到期的一方棄權', () => {
    const room = markDisconnected(markDisconnected(playing(), 0, T0 + 6000), 1, T0 + 5000);
    const result = runDeadlines(room, T0 + 9000, timing);
    expect(result.closed).toBe(false);
    if (result.closed) return;
    expect(result.forfeited).toBe(1);
    expect(result.state.score).toEqual([1, 0]);
  });

  it('重連就取消倒數', () => {
    const room = markConnected(markDisconnected(playing(), 1, T0 + 5000), 1, T0 + 6000);
    expect(forfeitDeadline(room, 1, timing)).toBeNull();
    expect(nextDeadline(room, timing)).toBeNull();
  });

  it('在場的玩家都離開後才開始關房的倒數', () => {
    const room = newRoom();
    // 剛建房、房主還沒連上，也算離開
    expect(closeDeadline(room, timing)).toBe(T0 + 10000);
    expect(closeDeadline(markConnected(room, 0, T0), timing)).toBeNull();

    const one = markDisconnected(joined(), 0, T0 + 100);
    expect(closeDeadline(one, timing)).toBeNull();
    const both = markDisconnected(one, 1, T0 + 400);
    expect(closeDeadline(both, timing)).toBe(T0 + 400 + 10000);
    expect(runDeadlines(both, T0 + 10399, timing).closed).toBe(false);
    expect(runDeadlines(both, T0 + 10400, timing)).toEqual({ closed: true });
  });

  it('排 Alarm 用最近的期限', () => {
    const room = markDisconnected(markDisconnected(playing(), 0, T0 + 6000), 1, T0 + 5000);
    expect(nextDeadline(room, timing)).toBe(T0 + 8000);
  });
});
