import { describe, expect, it } from 'vitest';
import type {
  Face,
  LogCardView,
  LogEntryView,
  LogEvent,
  LogPlace,
  Seat,
  ZoneDef,
} from '@playmat/table-core';
import { describeEntry, plainText, type LogContext } from './log-text';

const zones: Pick<ZoneDef, 'id' | 'kind' | 'name' | 'face'>[] = [
  { id: 'deck', kind: 'pile', name: '牌庫', face: 'none' },
  { id: 'discard', kind: 'pile', name: '棄牌區', face: 'both' },
  { id: 'hand', kind: 'hand', name: '手牌區', face: 'owner' },
  { id: 'field', kind: 'free', name: '自由區', face: 'both' },
  { id: 'row', kind: 'slots', name: '格位區', face: 'both' },
];

const ctx: LogContext = { viewer: 0, names: ['小安', '阿博'], zones, deckZoneId: 'deck' };

function card(name: string, owner: Seat = 0): LogCardView {
  return { hidden: false, id: `id-${name}`, owner, cardId: `img-${name}`, name };
}
const hidden = (owner: Seat = 0): LogCardView => ({ hidden: true, owner });

function text(actor: Seat, event: LogEvent<LogCardView>, context: LogContext = ctx): string {
  const entry: LogEntryView = { seq: 1, actor, event };
  return plainText(describeEntry(entry, context));
}

describe('紀錄文字：抽牌、洗牌、公開', () => {
  it('自己抽牌時列出抽到的卡名', () => {
    expect(text(0, { type: 'draw', cards: [card('火焰'), card('流水')] })).toBe(
      '你抽了 2 張牌：火焰、流水',
    );
  });

  it('對手抽牌時只寫張數', () => {
    expect(text(1, { type: 'draw', cards: [hidden(1)] })).toBe('阿博抽了 1 張牌');
  });

  it('洗牌寫出牌堆名稱和張數', () => {
    expect(text(1, { type: 'shuffle', zone: 'deck', count: 6 })).toBe('阿博洗了牌庫（6 張）');
  });

  it('公開列出卡名', () => {
    expect(text(0, { type: 'reveal', cards: [card('火焰'), card('流水')] })).toBe(
      '你公開了 2 張牌：火焰、流水',
    );
  });

  it('單人牌桌兩邊都用暱稱，不用「你」', () => {
    expect(text(0, { type: 'draw', cards: [card('火焰')] }, { ...ctx, viewer: null })).toBe(
      '小安抽了 1 張牌：火焰',
    );
  });
});

describe('紀錄文字：移動', () => {
  const move = (
    c: LogCardView,
    from: LogPlace<LogCardView>,
    to: LogPlace<LogCardView>,
    face: Face,
    attached: LogCardView[] = [],
  ): LogEvent<LogCardView> => ({ type: 'move', card: c, attached, from, to, face });

  it('從手牌放到棄牌區最上面', () => {
    expect(
      text(
        0,
        move(
          card('火焰'),
          { seat: 0, zone: 'hand', index: 0 },
          { seat: 0, zone: 'discard', index: 0 },
          'both',
        ),
      ),
    ).toBe('你把火焰從手牌區放到棄牌區最上面');
  });

  it('看不到的牌寫成「1 張牌」，牌面跟區域預設不同時加註', () => {
    expect(
      text(
        1,
        move(
          hidden(1),
          { seat: 1, zone: 'hand', index: 2 },
          { seat: 1, zone: 'row', slot: 1 },
          'none',
        ),
      ),
    ).toBe('阿博把 1 張牌從手牌區放到格位區第 2 格（背面朝上）');
  });

  it('放到牌堆最下面或中間的位置', () => {
    expect(
      text(
        0,
        move(
          card('流水'),
          { seat: 0, zone: 'hand', index: 0 },
          { seat: 0, zone: 'deck', index: 'bottom' },
          'none',
        ),
      ),
    ).toBe('你把流水從手牌區放到牌庫最下面');
    expect(
      text(
        0,
        move(
          card('流水'),
          { seat: 0, zone: 'hand', index: 0 },
          { seat: 0, zone: 'deck', index: 2 },
          'none',
        ),
      ),
    ).toBe('你把流水從手牌區放到牌庫第 3 張');
  });

  it('連同附屬牌一起移動時寫出底下幾張', () => {
    expect(
      text(
        0,
        move(
          card('火焰'),
          { seat: 0, zone: 'row', slot: 0 },
          { seat: 0, zone: 'discard', index: 0 },
          'both',
          [card('流水')],
        ),
      ),
    ).toBe('你把火焰從格位區第 1 格放到棄牌區最上面（連同底下 1 張牌）');
  });

  it('把附屬牌拆開時寫出原本疊在哪張底下', () => {
    expect(
      text(
        0,
        move(
          card('流水'),
          { seat: 0, zone: 'row', slot: 0, under: card('火焰') },
          { seat: 0, zone: 'row', slot: 2 },
          'both',
        ),
      ),
    ).toBe('你把流水從火焰底下放到格位區第 3 格');
  });

  it('在同一個區域裡移動', () => {
    expect(
      text(0, move(card('火焰'), { seat: 0, zone: 'field' }, { seat: 0, zone: 'field' }, 'both')),
    ).toBe('你在自由區移動了火焰');
    expect(
      text(
        1,
        move(
          hidden(1),
          { seat: 1, zone: 'hand', index: 3 },
          { seat: 1, zone: 'hand', index: 0 },
          'owner',
        ),
      ),
    ).toBe('阿博在手牌區移動了 1 張牌');
  });

  it('英文卡名前後自動加半形空白', () => {
    expect(
      text(
        0,
        move(
          card('Fire'),
          { seat: 0, zone: 'hand', index: 0 },
          { seat: 0, zone: 'discard', index: 0 },
          'both',
        ),
      ),
    ).toBe('你把 Fire 從手牌區放到棄牌區最上面');
  });
});

describe('紀錄文字：翻面、旋轉、附屬牌', () => {
  it('翻面', () => {
    expect(
      text(0, {
        type: 'flip',
        card: card('火焰'),
        place: { seat: 0, zone: 'deck', index: 0 },
        face: 'both',
      }),
    ).toBe('你把牌庫最上面的火焰翻成正面');
    expect(
      text(1, {
        type: 'flip',
        card: hidden(1),
        place: { seat: 1, zone: 'row', slot: 0 },
        face: 'none',
      }),
    ).toBe('阿博把格位區第 1 格的 1 張牌翻成背面');
  });

  it('旋轉', () => {
    const place = { seat: 0 as Seat, zone: 'row', slot: 0 };
    expect(text(0, { type: 'rotate', card: card('火焰'), place, rotation: 90 })).toBe(
      '你把格位區第 1 格的火焰轉到 90 度',
    );
    expect(text(0, { type: 'rotate', card: card('火焰'), place, rotation: 0 })).toBe(
      '你把格位區第 1 格的火焰轉正',
    );
  });

  it('疊到底下和放到上面', () => {
    const from = { seat: 0 as Seat, zone: 'hand', index: 0 };
    expect(
      text(0, { type: 'attach', card: card('流水'), from, host: card('火焰'), over: false }),
    ).toBe('你把流水從手牌區疊到火焰底下');
    expect(
      text(0, { type: 'attach', card: card('疾風'), from, host: card('火焰'), over: true }),
    ).toBe('你把疾風從手牌區放到火焰上面');
  });
});

describe('紀錄文字：可以點的卡名', () => {
  it('看得到的牌會變成卡片片段，看不到的牌只是文字', () => {
    const segments = describeEntry(
      { seq: 1, actor: 0, event: { type: 'reveal', cards: [card('火焰')] } },
      ctx,
    );
    expect(segments).toContainEqual({ kind: 'card', card: card('火焰') });
    const hiddenSegments = describeEntry(
      { seq: 2, actor: 1, event: { type: 'draw', cards: [hidden(1)] } },
      ctx,
    );
    expect(hiddenSegments.every((s) => s.kind === 'text')).toBe(true);
  });
});

describe('紀錄文字：計數器、標記、隨機與回合', () => {
  const place = { seat: 0 as Seat, zone: 'row', slot: 0 };

  it('計數器', () => {
    const c = card('火焰');
    expect(text(0, { type: 'counter', card: c, place, from: null, to: 3 })).toBe(
      '你在格位區第 1 格的火焰放上計數器 3',
    );
    expect(text(0, { type: 'counter', card: c, place, from: 1, to: 4 })).toBe(
      '你把格位區第 1 格的火焰計數器從 1 改成 4',
    );
    expect(text(0, { type: 'counter', card: c, place, from: 4, to: null })).toBe(
      '你拿掉格位區第 1 格的火焰計數器',
    );
  });

  it('標記', () => {
    const marker = { name: '中毒', color: '#4cc38a' };
    expect(text(1, { type: 'marker', card: hidden(1), place, marker, added: true })).toBe(
      '阿博在格位區第 1 格的 1 張牌加上標記「中毒」',
    );
    expect(text(0, { type: 'marker', card: card('火焰'), place, marker, added: false })).toBe(
      '你拿掉格位區第 1 格的火焰標記「中毒」',
    );
  });

  it('擲硬幣、擲骰子、隨機公開', () => {
    expect(text(0, { type: 'coin', result: 'heads' })).toBe('你擲硬幣：正面');
    expect(text(1, { type: 'coin', result: 'tails' })).toBe('阿博擲硬幣：反面');
    expect(text(0, { type: 'die', sides: 6, result: 4 })).toBe('你擲 6 面骰：4');
    expect(text(1, { type: 'randomReveal', card: card('岩石', 1) })).toBe(
      '阿博從手牌隨機公開了岩石',
    );
  });

  it('查看與搜尋牌堆', () => {
    expect(
      text(0, {
        type: 'look',
        zone: 'deck',
        count: 2,
        all: false,
        cards: [card('火焰'), card('流水')],
      }),
    ).toBe('你查看了牌庫最上面 2 張：火焰、流水');
    expect(
      text(1, { type: 'look', zone: 'deck', count: 2, all: false, cards: [hidden(1), hidden(1)] }),
    ).toBe('阿博查看了牌庫最上面 2 張');
    expect(text(1, { type: 'look', zone: 'deck', count: 40, all: true, cards: [] })).toBe(
      '阿博搜尋了牌庫（40 張）',
    );
    expect(text(1, { type: 'stopLooking', zone: 'deck' })).toBe('阿博看完了牌庫');
  });

  it('重抽', () => {
    expect(text(0, { type: 'mulligan', count: 2, cards: [card('火焰'), card('流水')] })).toBe(
      '你重抽，抽回 2 張牌：火焰、流水',
    );
    expect(text(1, { type: 'mulligan', count: 7, cards: Array(7).fill(hidden(1)) })).toBe(
      '阿博重抽，抽回 7 張牌',
    );
  });

  it('結束回合', () => {
    expect(text(0, { type: 'endTurn', turn: 2, next: 1 })).toBe('你結束回合，換阿博（第 2 回合）');
    expect(text(1, { type: 'endTurn', turn: 3, next: 0 })).toBe('阿博結束回合，換你（第 3 回合）');
  });
});

describe('紀錄文字：開局、撤回、對局結束', () => {
  it('從牌庫拿牌放到區域', () => {
    expect(
      text(0, { type: 'deal', zone: 'field', face: 'both', cards: [card('火焰'), card('流水')] }),
    ).toBe('你從牌庫拿了 2 張牌放到自由區：火焰、流水');
    expect(text(1, { type: 'deal', zone: 'row', face: 'none', cards: [hidden(1)] })).toBe(
      '阿博從牌庫拿了 1 張牌放到格位區（背面朝上）',
    );
  });

  it('撤回', () => {
    expect(text(1, { type: 'undo', seq: 4 })).toBe('阿博撤回了上一個操作');
  });

  it('認輸、宣告獲勝、棄權', () => {
    expect(text(0, { type: 'concede', result: { winner: 1, reason: 'concede' } })).toBe(
      '你認輸了，阿博獲勝',
    );
    expect(text(0, { type: 'claimWin' })).toBe('你宣告獲勝，等待阿博回覆');
    expect(
      text(1, { type: 'answerClaim', accept: true, result: { winner: 0, reason: 'claim' } }),
    ).toBe('阿博同意了，你獲勝');
    expect(text(1, { type: 'answerClaim', accept: false, result: null })).toBe(
      '阿博不同意，對局繼續',
    );
    expect(text(1, { type: 'forfeit', result: { winner: 0, reason: 'forfeit' } })).toBe(
      '阿博斷線超過時限，視同認輸，你獲勝',
    );
  });
});
