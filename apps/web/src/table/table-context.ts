import type {
  CardRef,
  CardView,
  HiddenPileCardView,
  Operation,
  PlayerSideView,
  Seat,
  TableProfile,
  ZoneDef,
} from '@playmat/table-core';
import { createContext, useContext, type PointerEvent as ReactPointerEvent } from 'react';
import type { CardRecord } from '../collection/types';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';

/** 牌桌上可以操作的一張牌：在哪一方、哪個區域、怎麼指定它。 */
export interface CardTarget {
  /** 選取和動畫用的鍵：有實例識別碼就用它，牌堆最上面看不到的牌用位置。 */
  key: string;
  owner: Seat;
  ref: CardRef;
  view: CardView | HiddenPileCardView;
  zone: ZoneDef;
  /** 疊在哪張牌底下；最上層的牌是 null。 */
  host: string | null;
}

export interface TableValue {
  profile: TableProfile;
  sides: [PlayerSideView, PlayerSideView];
  names: readonly [string, string];
  active: Seat;
  cardsById: ReadonlyMap<string, CardRecord>;
  /** 牌墊上那一方是不是在上面（版面轉 180 度）。 */
  mirrored: (seat: Seat) => boolean;
  run: (actor: Seat, op: Operation) => boolean;
  selected: string | null;
  select: (key: string | null) => void;
  /** 正在拖曳的牌的擁有者，用來讓能放的區域亮起。 */
  dragOwner: Seat | null;
  /** 正在拖曳的那張牌，原位置的牌變淡。 */
  dragKey: string | null;
  /** 指標正停在哪個區域上（拖曳時）。 */
  dropOver: string | null;
  /** 正在挑選要疊上去的牌：只有這一方場上的牌可以點。 */
  pickingHost: Seat | null;
  pickHost: (hostId: string) => void;
  hints: boolean;
  onCardPointerDown: (e: ReactPointerEvent<HTMLElement>, target: CardTarget) => void;
  onCardHover: (target: CardTarget | null, el: HTMLElement | null) => void;
  openCardMenu: (target: CardTarget, at: { x: number; y: number }) => void;
  openZoneMenu: (seat: Seat, zone: ZoneDef, at: { x: number; y: number }) => void;
  onCardActivate: (target: CardTarget) => void;
  onCardDoubleClick: (target: CardTarget) => void;
}

export const TableContext = createContext<TableValue | null>(null);

export function useTable(): TableValue {
  const value = useContext(TableContext);
  if (!value) throw new Error('useTable 必須放在牌桌裡面');
  return value;
}

/** 拖曳時放開的位置用 data 屬性標在區域上：data-drop="座位:區域" 或 "座位:區域:格"。 */
export function dropKey(seat: Seat, zoneId: string, slot?: number): string {
  return slot === undefined ? `${seat}:${zoneId}` : `${seat}:${zoneId}:${slot}`;
}

export function parseDropKey(key: string): { seat: Seat; zone: string; slot?: number } | null {
  const [seat, zone, slot] = key.split(':');
  if ((seat !== '0' && seat !== '1') || !zone) return null;
  return {
    seat: Number(seat) as Seat,
    zone,
    ...(slot !== undefined && { slot: Number(slot) }),
  };
}

/** 卡片的名稱給螢幕報讀和提示用；看不到的牌用擁有者稱呼。 */
export function cardLabel(view: CardView | HiddenPileCardView, ownerName: string): string {
  return view.hidden ? fill(zhTW.table.hiddenCard, { name: ownerName }) : view.name;
}
