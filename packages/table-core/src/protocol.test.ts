import { describe, expect, it } from 'vitest';
import { normalizeRoomCode, ROOM_CODE_CHARS, ROOM_CODE_LENGTH } from './protocol';

describe('房間代碼', () => {
  it('不含容易看錯的字', () => {
    for (const c of '0O1IL') expect(ROOM_CODE_CHARS).not.toContain(c);
    expect(new Set(ROOM_CODE_CHARS).size).toBe(ROOM_CODE_CHARS.length);
  });

  it('去掉空白和連字號、轉成大寫', () => {
    expect(normalizeRoomCode(' abc-234 ')).toBe('ABC234');
    expect(normalizeRoomCode('ab c2 34')).toBe('ABC234');
  });

  it('長度或字元不對時回傳 null', () => {
    expect(normalizeRoomCode('ABC23')).toBeNull();
    expect(normalizeRoomCode('ABC2345')).toBeNull();
    expect(normalizeRoomCode('ABC10O')).toBeNull();
    expect(normalizeRoomCode('ABCDE１')).toBeNull();
    expect(normalizeRoomCode('A'.repeat(ROOM_CODE_LENGTH))).toBe('AAAAAA');
  });
});
