import {
  apply,
  cryptoRng,
  deserialize,
  serialize,
  type OpErrorCode,
  type RandomSource,
  type Operation,
  type Seat,
  type TableState,
} from '@playmat/table-core';
import { useCallback, useMemo, useRef, useState } from 'react';
import { startSolo, type SoloSetup, type StartResult } from './solo';

/** 選牌畫面的選擇，存起來給「再來一局」和下次開啟時用。 */
export interface SoloChoice {
  deckIds: [string, string];
  names: [string, string];
  profileId: string;
  /** null 表示擲硬幣決定先攻。 */
  first: Seat | null;
}

interface Saved {
  version: 1;
  choice: SoloChoice;
  state: string;
}

const KEY = 'playmat:solo';

function load(): { choice: SoloChoice; state: TableState } | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (saved.version !== 1) return null;
    return { choice: saved.choice, state: deserialize(saved.state) };
  } catch {
    return null;
  }
}

function save(choice: SoloChoice, state: TableState | null) {
  try {
    if (!state) window.localStorage.removeItem(KEY);
    else {
      const saved: Saved = { version: 1, choice, state: serialize(state) };
      window.localStorage.setItem(KEY, JSON.stringify(saved));
    }
  } catch {
    // 儲存空間滿了或被瀏覽器擋下時，牌桌照樣能玩，只是重新整理後不會回來
  }
}

export interface SoloGame {
  state: TableState | null;
  choice: SoloChoice | null;
  /** 每開一局加一，換局時用來重設牌桌畫面。 */
  gameId: number;
  start: (choice: SoloChoice, setup: SoloSetup) => StartResult;
  /** 套用一個操作；失敗時回傳原因，牌桌不變。 */
  act: (actor: Seat, op: Operation) => OpErrorCode | null;
  /** 回到選牌畫面，放棄這一局。 */
  close: () => void;
}

/** 單人牌桌的狀態：完全在這台裝置上執行，每一步都存進 localStorage，重新整理也回得來。 */
export function useSoloGame(): SoloGame {
  const rng = useMemo(() => cryptoRng(crypto as unknown as RandomSource), []);
  const [initial] = useState(load);
  const [state, setState] = useState<TableState | null>(initial?.state ?? null);
  const [choice, setChoice] = useState<SoloChoice | null>(initial?.choice ?? null);
  const [gameId, setGameId] = useState(0);
  // 同一個事件裡連續送出好幾個操作時，每個都要接在上一個的結果後面；
  // 狀態只會經由下面三個函式改變，它們同時更新這裡。
  const latest = useRef({ state, choice });

  const start = useCallback(
    (nextChoice: SoloChoice, setup: SoloSetup) => {
      const result = startSolo(setup, rng);
      if (result.ok) {
        latest.current = { state: result.state, choice: nextChoice };
        setState(result.state);
        setChoice(nextChoice);
        setGameId((n) => n + 1);
        save(nextChoice, result.state);
      }
      return result;
    },
    [rng],
  );

  const act = useCallback(
    (actor: Seat, op: Operation): OpErrorCode | null => {
      const { state: current, choice: currentChoice } = latest.current;
      if (!current || !currentChoice) return 'game-over';
      const result = apply(current, actor, op, rng);
      if (!result.ok) return result.error.code;
      latest.current = { state: result.state, choice: currentChoice };
      setState(result.state);
      save(currentChoice, result.state);
      return null;
    },
    [rng],
  );

  const close = useCallback(() => {
    const { choice: currentChoice } = latest.current;
    latest.current = { state: null, choice: currentChoice };
    setState(null);
    if (currentChoice) save(currentChoice, null);
  }, []);

  return { state, choice, gameId, start, act, close };
}

/** 上次選的牌組和暱稱，沒有存過就是 null。 */
export function lastChoice(): SoloChoice | null {
  try {
    const raw = window.localStorage.getItem(`${KEY}:choice`);
    return raw ? (JSON.parse(raw) as SoloChoice) : null;
  } catch {
    return null;
  }
}

export function rememberChoice(choice: SoloChoice) {
  try {
    window.localStorage.setItem(`${KEY}:choice`, JSON.stringify(choice));
  } catch {
    // 記不住也沒關係，下次重選
  }
}
