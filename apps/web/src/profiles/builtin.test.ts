import { validateLayout } from '@playmat/table-core';
import { describe, expect, it } from 'vitest';
import { BASIC_PROFILE, findProfile } from './builtin';

describe('內建設定檔', () => {
  it('基本版面可以用來建立牌桌，有牌庫、棄牌區、手牌區、自由區', () => {
    expect(validateLayout(BASIC_PROFILE.layout)).toEqual([]);
    expect(BASIC_PROFILE.layout.zones.map((z) => z.name).sort()).toEqual(
      ['牌庫', '棄牌區', '手牌區', '自由區'].sort(),
    );
  });

  it('找不到的設定檔改用基本設定檔', () => {
    expect(findProfile('不存在').id).toBe('basic');
  });
});
