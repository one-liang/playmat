import { describe, expect, it } from 'vitest';
import { testProfile } from './fixtures';
import { validateLayout, type Layout } from './index';

const base = testProfile.layout;

function withZones(
  patch: (zones: Layout['zones']) => Layout['zones'],
  deckZoneId = 'deck',
): Layout {
  return { ...base, deckZoneId, zones: patch(base.zones.map((z) => ({ ...z }))) };
}

describe('檢查版面', () => {
  it('合格的版面沒有任何問題', () => {
    expect(validateLayout(base)).toEqual([]);
  });

  it('指定的牌庫不存在', () => {
    expect(validateLayout({ ...base, deckZoneId: 'nope' })).toContainEqual({
      code: 'deck-missing',
    });
  });

  it('牌庫必須是牌堆', () => {
    expect(validateLayout({ ...base, deckZoneId: 'field' })).toContainEqual({
      code: 'deck-not-pile',
      zoneId: 'field',
    });
  });

  it('手牌區的牌面狀態固定是只有擁有者可見', () => {
    const layout = withZones((zones) =>
      zones.map((z) => (z.id === 'hand' ? { ...z, face: 'both' } : z)),
    );
    expect(validateLayout(layout)).toContainEqual({ code: 'hand-face', zoneId: 'hand' });
  });

  it('區域識別碼不可重複', () => {
    const layout = withZones((zones) => [...zones, { ...zones[1]! }]);
    expect(validateLayout(layout)).toContainEqual({ code: 'duplicate-id', zoneId: 'discard' });
  });

  it('格位區要有至少一格，其他類型不可設定格數', () => {
    const layout = withZones((zones) =>
      zones.map((z) => {
        if (z.id === 'row') return { ...z, slots: 0 };
        if (z.id === 'field') return { ...z, slots: 2 };
        return z;
      }),
    );
    const problems = validateLayout(layout);
    expect(problems).toContainEqual({ code: 'slots-count', zoneId: 'row' });
    expect(problems).toContainEqual({ code: 'slots-count', zoneId: 'field' });
  });

  it('區域必須完整落在格線內', () => {
    const layout = withZones((zones) =>
      zones.map((z) => (z.id === 'field' ? { ...z, rect: { x: 10, y: 0, w: 4, h: 1 } } : z)),
    );
    expect(validateLayout(layout)).toContainEqual({ code: 'out-of-grid', zoneId: 'field' });
  });
});
