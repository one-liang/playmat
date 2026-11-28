import { zhTW } from '../strings/zh-TW';

/** 作用在選取（或滑過）那張牌的操作。 */
export type CardAction =
  | 'flip'
  | 'rotate'
  | 'counterAdd'
  | 'counterSub'
  | 'toHand'
  | 'toTop'
  | 'toBottom'
  | 'toDiscard'
  | 'attach'
  | 'marker'
  | 'reveal'
  | 'zoom';

/** 作用在整個牌桌的操作；抽牌、洗牌庫、擲硬幣由目前回合的一方執行。 */
export type TableAction = 'draw' | 'shuffle' | 'endTurn' | 'undo' | 'coin' | 'shortcuts';

export type Shortcut =
  { kind: 'card'; action: CardAction } | { kind: 'table'; action: TableAction };

/** 選單和快捷鍵說明裡顯示的按鍵。 */
export const CARD_KEYS: Record<CardAction, string> = {
  flip: 'F',
  rotate: 'R',
  counterAdd: '+',
  counterSub: '-',
  toHand: 'H',
  toTop: 'T',
  toBottom: 'B',
  toDiscard: 'X',
  attach: 'A',
  marker: 'M',
  reveal: 'V',
  zoom: zhTW.table.keySpace,
};

export const TABLE_KEYS: Record<TableAction, string> = {
  draw: 'D',
  shuffle: 'S',
  endTurn: 'E',
  undo: 'Ctrl+Z',
  coin: 'C',
  shortcuts: '?',
};

const CARD_BY_KEY: Record<string, CardAction> = {
  f: 'flip',
  r: 'rotate',
  '+': 'counterAdd',
  '=': 'counterAdd',
  '-': 'counterSub',
  _: 'counterSub',
  h: 'toHand',
  t: 'toTop',
  b: 'toBottom',
  x: 'toDiscard',
  a: 'attach',
  m: 'marker',
  v: 'reveal',
  ' ': 'zoom',
};

const TABLE_BY_KEY: Record<string, TableAction> = {
  d: 'draw',
  s: 'shuffle',
  e: 'endTurn',
  c: 'coin',
  '?': 'shortcuts',
};

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/** 把按鍵換成牌桌操作；有按 Ctrl、Alt 的組合鍵只認撤回。 */
export function shortcutFor(e: KeyLike): Shortcut | null {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey || e.metaKey) {
    return key === 'z' && !e.altKey ? { kind: 'table', action: 'undo' } : null;
  }
  if (e.altKey) return null;
  const card = CARD_BY_KEY[key];
  if (card) return { kind: 'card', action: card };
  const table = TABLE_BY_KEY[key];
  return table ? { kind: 'table', action: table } : null;
}

/** 輸入框裡打字時不觸發快捷鍵。 */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}
