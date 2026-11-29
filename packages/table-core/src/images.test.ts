import { describe, expect, it } from 'vitest';
import { decodeImageFrame, encodeImageFrame, imageFrameId, isImageId, seenImages } from './index';
import { act, ids, start, withHand } from './test-helpers';

const ID = 'a'.repeat(64);

describe('卡圖識別碼', () => {
  it('只接受 64 個小寫十六進位字元', () => {
    expect(isImageId(ID)).toBe(true);
    expect(isImageId('A'.repeat(64))).toBe(false);
    expect(isImageId('a'.repeat(63))).toBe(false);
    expect(isImageId('img-fire')).toBe(false);
    expect(isImageId(null)).toBe(false);
  });
});

describe('卡圖的二進位訊息', () => {
  it('包起來再拆開，內容不變', () => {
    const data = new Uint8Array([1, 2, 3, 250]).buffer;
    const frame = encodeImageFrame(ID, 'image/jpeg', data)!;
    expect(frame.byteLength).toBe(65 + 4);
    const decoded = decodeImageFrame(frame.buffer as ArrayBuffer)!;
    expect(decoded.id).toBe(ID);
    expect(decoded.type).toBe('image/jpeg');
    expect([...new Uint8Array(decoded.data)]).toEqual([1, 2, 3, 250]);
  });

  it('識別碼或格式不對時包不起來', () => {
    const data = new Uint8Array([1]).buffer;
    expect(encodeImageFrame('img-fire', 'image/webp', data)).toBeNull();
    expect(encodeImageFrame(ID, 'image/gif', data)).toBeNull();
  });

  it('拆不開的訊息回傳 null，但內容太大時還讀得出識別碼', () => {
    expect(decodeImageFrame(new ArrayBuffer(10))).toBeNull();
    const empty = encodeImageFrame(ID, 'image/webp', new ArrayBuffer(0))!;
    expect(decodeImageFrame(empty.buffer as ArrayBuffer)).toBeNull();
    const badType = encodeImageFrame(ID, 'image/webp', new Uint8Array([1]).buffer)!;
    badType[64] = 9;
    expect(decodeImageFrame(badType.buffer as ArrayBuffer)).toBeNull();
    expect(imageFrameId(badType.buffer as ArrayBuffer)).toBe(ID);
  });
});

describe('看過哪些對手的卡圖', () => {
  it('開局時只有對手的牌背，手牌和牌庫都看不到', () => {
    const { state } = withHand(3, 0);
    expect(seenImages(state, 1, 0)).toEqual(new Set(['back-alice']));
    // 小安自己看得到手牌，但這份清單只算對手的牌
    expect(seenImages(state, 0, 1)).toEqual(new Set());
  });

  it('打到場上正面朝上的牌，對手就看過了', () => {
    const { state: s0, hand } = withHand(6, 0);
    const card = s0.cards[hand[0]!]!;
    const { state } = act(s0, 0, { type: 'move', card: { id: card.id }, to: { zone: 'discard' } });
    // 其他手牌還是看不到：只多了打出去的那一張
    expect(seenImages(state, 1, 0)).toEqual(new Set(['back-alice', card.cardId]));
  });

  it('公開過又收回手牌，紀錄裡留著，還是算看過', () => {
    const { state: s0, hand } = withHand(1, 0);
    const card = s0.cards[hand[0]!]!;
    const { state } = act(s0, 0, { type: 'reveal', cards: [card.id] });
    expect(seenImages(state, 1, 0)).toContain(card.cardId);
  });

  it('查看牌庫最上面的牌只有自己看得到，對手沒看過', () => {
    const s0 = start();
    const top = s0.cards[ids(s0, 1, 'deck')[0]!]!;
    const { state } = act(s0, 1, { type: 'look', zone: 'deck', count: 1 });
    expect(seenImages(state, 0, 1)).toEqual(new Set());
    expect(state.looking[1]?.ids).toContain(top.id);
  });
});
