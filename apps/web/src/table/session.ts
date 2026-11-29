import type {
  GameResult,
  LogEntryView,
  OpErrorCode,
  Operation,
  PlayerSideView,
  PlayerView,
  Seat,
  TableProfile,
  TableState,
  TurnState,
} from '@playmat/table-core';
import { useCallback, useMemo } from 'react';
import { useCollection } from '../collection/collection-context';
import { zhTW } from '../strings/zh-TW';
import { soloLog, soloSides, undoSeat } from './solo';

/** 操作的結果：null 是成功，字串是要顯示給玩家的錯誤說明。連線對戰要等伺服器回覆，所以是 Promise。 */
export type ActOutcome = string | null | Promise<string | null>;

/**
 * 牌桌畫面需要的一切：雙方看得到的內容、誰能操作哪一方、怎麼送出操作。
 * 單人牌桌和連線對戰各自組出一份，牌桌畫面不必知道是哪一種。
 * 每個欄位都要在內容沒變時保持同一個物件，畫面才不會一直重算。
 */
export interface TableSession {
  profile: TableProfile;
  sides: [PlayerSideView, PlayerSideView];
  log: LogEntryView[];
  names: readonly [string, string];
  turn: TurnState;
  result: GameResult | null;
  claim: { by: Seat } | null;
  /** 畫在下方的一方：單人牌桌是 0，連線對戰是自己。 */
  bottom: Seat;
  /** 紀錄用「你」稱呼的一方；單人牌桌是 null，雙方都用暱稱。 */
  viewer: Seat | null;
  /** 這個畫面能不能操作這一方。單人牌桌雙方都可以，連線對戰只有自己。 */
  controls: (seat: Seat) => boolean;
  /** 不指定牌的操作（快捷鍵抽牌、擲硬幣、結束回合）由誰做。 */
  defaultActor: Seat;
  /** 現在能撤回的一方。 */
  undoBy: Seat | null;
  /** 一張看得到的牌用哪一張卡圖；找不到時是 null，畫面改顯示卡名。 */
  imageOf: (cardId: string) => string | null;
  act: (actor: Seat, op: Operation) => ActOutcome;
}

const everyone = () => true;
/** 連線對戰的牌組直接用卡圖識別碼當卡片的識別碼。 */
const sameId = (cardId: string) => cardId;

/** 單人牌桌：一個人操作雙方，自己在下方，快捷鍵作用在目前回合的一方。 */
export function useSoloSession(
  state: TableState,
  act: (actor: Seat, op: Operation) => OpErrorCode | null,
): TableSession {
  const sides = useMemo(() => soloSides(state), [state]);
  const log = useMemo(() => soloLog(state), [state]);
  // 單人牌桌的牌組用收藏裡卡片的識別碼，卡圖從收藏查
  const { cards } = useCollection();
  const imageOf = useMemo(() => {
    const images = new Map(cards.map((c) => [c.id, c.imageId]));
    return (cardId: string) => images.get(cardId) ?? null;
  }, [cards]);
  const run = useCallback(
    (actor: Seat, op: Operation) => {
      const error = act(actor, op);
      return error ? zhTW.table.errors[error] : null;
    },
    [act],
  );
  return useMemo(
    () => ({
      profile: state.profile,
      sides,
      log,
      names: [state.players[0].name, state.players[1].name] as const,
      turn: state.turn,
      result: state.result,
      claim: state.claim,
      bottom: 0,
      viewer: null,
      controls: everyone,
      defaultActor: state.turn.active,
      undoBy: undoSeat(state),
      imageOf,
      act: run,
    }),
    [state, sides, log, imageOf, run],
  );
}

/** 連線對戰：只能操作自己，自己在下方，紀錄用「你」稱呼自己。 */
export function useOnlineSession(
  view: PlayerView,
  act: (op: Operation) => Promise<string | null>,
): TableSession {
  const seat = view.viewer;
  const controls = useCallback((s: Seat) => s === seat, [seat]);
  const run = useCallback((_actor: Seat, op: Operation) => act(op), [act]);
  return useMemo(
    () => ({
      profile: view.profile,
      sides: view.players,
      log: view.log,
      names: [view.players[0].name, view.players[1].name] as const,
      turn: view.turn,
      result: view.result,
      claim: view.claim,
      bottom: seat,
      viewer: seat,
      controls,
      defaultActor: seat,
      undoBy: view.canUndo ? seat : null,
      imageOf: sameId,
      act: run,
    }),
    [view, seat, controls, run],
  );
}
