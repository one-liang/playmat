import { describe, expect, it } from 'vitest';
import {
  MESSAGE_MAX_LENGTH,
  parseClientMessage,
  parseName,
  parseOperation,
  parseProfile,
} from './parse';
import { hostDeck, images, profile } from './test-fixtures';

const A = images.fire.id;
const B = images.water.id;

const msg = (data: unknown) => parseClientMessage(JSON.stringify(data));

describe('暱稱', () => {
  it('去掉前後空白', () => {
    expect(parseName('  小安 ')).toBe('小安');
  });

  it('1 到 20 個字元，以字元而不是 UTF-16 長度計算', () => {
    expect(parseName('')).toBeNull();
    expect(parseName('   ')).toBeNull();
    expect(parseName('字'.repeat(20))).toBe('字'.repeat(20));
    expect(parseName('字'.repeat(21))).toBeNull();
    expect(parseName('🂡'.repeat(20))).toBe('🂡'.repeat(20));
  });

  it('不接受控制字元和非字串', () => {
    expect(parseName('小\n安')).toBeNull();
    expect(parseName(42)).toBeNull();
    expect(parseName(null)).toBeNull();
  });
});

describe('牌桌設定檔', () => {
  it('接受合格的設定檔，丟掉多餘的欄位', () => {
    const parsed = parseProfile({ ...profile, extra: 'x' });
    expect(parsed).toEqual(profile);
    expect(parsed).not.toHaveProperty('extra');
  });

  it('版面不合格時拒絕', () => {
    const noDeck = { ...profile, layout: { ...profile.layout, deckZoneId: 'nope' } };
    expect(parseProfile(noDeck)).toBeNull();
    const outOfGrid = {
      ...profile,
      layout: {
        ...profile.layout,
        zones: profile.layout.zones.map((z) =>
          z.id === 'hand' ? { ...z, rect: { ...z.rect, w: 99 } } : z,
        ),
      },
    };
    expect(parseProfile(outOfGrid)).toBeNull();
  });

  it('開局程序發牌到不存在的區域時拒絕', () => {
    const bad = {
      ...profile,
      setup: [{ kind: 'deal', count: 1, zoneId: 'nowhere', face: 'none' }],
    };
    expect(parseProfile(bad)).toBeNull();
  });

  it('型別或範圍不對時拒絕', () => {
    expect(parseProfile(null)).toBeNull();
    expect(parseProfile({ ...profile, name: '' })).toBeNull();
    expect(parseProfile({ ...profile, setup: [{ kind: 'draw', count: 0 }] })).toBeNull();
    expect(parseProfile({ ...profile, deckRules: { size: 'six' } })).toBeNull();
  });
});

describe('牌桌操作', () => {
  it('重新組出只含已知欄位的操作', () => {
    expect(parseOperation({ type: 'draw', count: 2, hack: true })).toEqual({
      type: 'draw',
      count: 2,
    });
    expect(
      parseOperation({
        type: 'move',
        card: { zone: 'hand', index: 0 },
        to: { zone: 'field', x: 0.5, y: 0.2 },
      }),
    ).toEqual({
      type: 'move',
      card: { zone: 'hand', index: 0 },
      to: { zone: 'field', x: 0.5, y: 0.2 },
    });
    expect(
      parseOperation({ type: 'attach', card: { id: 'abc' }, host: 'def', over: true }),
    ).toEqual({
      type: 'attach',
      card: { id: 'abc' },
      host: 'def',
      over: true,
    });
  });

  it('伺服器專用的棄權和不認得的種類一律拒絕', () => {
    expect(parseOperation({ type: 'forfeit' })).toBeNull();
    expect(parseOperation({ type: 'toString' })).toBeNull();
    expect(parseOperation({ type: 'nope' })).toBeNull();
  });

  it('數字範圍和列舉值不對時拒絕', () => {
    expect(parseOperation({ type: 'draw', count: -1 })).toBeNull();
    expect(parseOperation({ type: 'draw', count: 1.5 })).toBeNull();
    expect(parseOperation({ type: 'die', sides: 1 })).toBeNull();
    expect(parseOperation({ type: 'rotate', card: { id: 'a' }, rotation: 45 })).toBeNull();
    expect(
      parseOperation({ type: 'move', card: { id: 'a' }, to: { zone: 'f', x: Infinity } }),
    ).toBeNull();
    expect(
      parseOperation({
        type: 'addMarker',
        card: { id: 'a' },
        marker: { name: 'x'.repeat(41), color: 'red' },
      }),
    ).toBeNull();
  });
});

describe('WebSocket 訊息', () => {
  it('hello', () => {
    expect(msg({ type: 'hello', protocol: 1, token: 't' })).toEqual({
      ok: true,
      message: { type: 'hello', protocol: 1, token: 't' },
    });
  });

  it('房間動作帶著 id', () => {
    expect(msg({ type: 'deck', id: 3, deck: hostDeck })).toEqual({
      ok: true,
      message: { type: 'deck', id: 3, deck: hostDeck },
    });
    expect(msg({ type: 'op', id: 4, op: { type: 'coin' } })).toEqual({
      ok: true,
      message: { type: 'op', id: 4, op: { type: 'coin' } },
    });
  });

  it('牌組的標籤可以省略，總張數要在範圍內', () => {
    const noTags = { back: null, cards: [{ cardId: A, name: '甲', count: 2 }] };
    expect(msg({ type: 'deck', id: 1, deck: noTags })).toMatchObject({
      ok: true,
      message: { deck: { cards: [{ tags: [] }] } },
    });
    const empty = { back: null, cards: [] };
    expect(msg({ type: 'deck', id: 1, deck: empty })).toEqual({ ok: false, id: 1 });
    const huge = {
      back: null,
      cards: [
        { cardId: A, name: '甲', count: 999 },
        { cardId: B, name: '乙', count: 999 },
      ],
    };
    expect(msg({ type: 'deck', id: 1, deck: huge })).toEqual({ ok: false, id: 1 });
  });

  it('牌組的卡片和牌背都要用卡圖識別碼', () => {
    const named = { back: null, cards: [{ cardId: 'img-fire', name: '甲', count: 2 }] };
    expect(msg({ type: 'deck', id: 1, deck: named })).toEqual({ ok: false, id: 1 });
    const badBack = { back: 'back', cards: [{ cardId: A, name: '甲', count: 2 }] };
    expect(msg({ type: 'deck', id: 2, deck: badBack })).toEqual({ ok: false, id: 2 });
  });

  it('要卡圖：一次最多 100 張，每張都要是卡圖識別碼', () => {
    expect(msg({ type: 'images', ids: [A, B] })).toEqual({
      ok: true,
      message: { type: 'images', ids: [A, B] },
    });
    expect(msg({ type: 'images', ids: ['x'] })).toEqual({ ok: false, id: null });
    expect(msg({ type: 'images', ids: Array(101).fill(A) })).toEqual({ ok: false, id: null });
  });

  it('棋鐘：1 到 120 分鐘的整數或關閉，暫停要說是暫停還是繼續', () => {
    expect(msg({ type: 'clock', id: 1, minutes: 20 })).toEqual({
      ok: true,
      message: { type: 'clock', id: 1, minutes: 20 },
    });
    expect(msg({ type: 'clock', id: 2, minutes: null })).toEqual({
      ok: true,
      message: { type: 'clock', id: 2, minutes: null },
    });
    for (const minutes of [0, 121, 1.5, '20', undefined]) {
      expect(msg({ type: 'clock', id: 3, minutes })).toEqual({ ok: false, id: 3 });
    }
    expect(msg({ type: 'pause', id: 4, paused: true })).toEqual({
      ok: true,
      message: { type: 'pause', id: 4, paused: true },
    });
    expect(msg({ type: 'pause', id: 5 })).toEqual({ ok: false, id: 5 });
  });

  it('格式不對時盡量帶回 id', () => {
    expect(msg({ type: 'op', id: 7, op: { type: 'forfeit' } })).toEqual({ ok: false, id: 7 });
    expect(msg({ type: 'ready', id: 8 })).toEqual({ ok: false, id: 8 });
    expect(msg({ type: 'ready' })).toEqual({ ok: false, id: null });
    expect(parseClientMessage('not json')).toEqual({ ok: false, id: null });
  });

  it('太長的訊息直接拒絕', () => {
    expect(parseClientMessage(' '.repeat(MESSAGE_MAX_LENGTH + 1))).toEqual({ ok: false, id: null });
  });
});
