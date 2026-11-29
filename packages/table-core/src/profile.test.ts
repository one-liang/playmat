import { describe, expect, it } from 'vitest';
import { testProfile } from './fixtures';
import {
  parseProfile,
  validateLayout,
  validateProfile,
  type Layout,
  type TableProfile,
} from './index';

const base = testProfile.layout;
const deal = (zoneId: string) => ({ kind: 'deal', count: 1, zoneId, face: 'none' }) as const;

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

  it('每個版面恰好一個手牌區', () => {
    const none = withZones((zones) => zones.filter((z) => z.kind !== 'hand'));
    expect(validateLayout(none)).toContainEqual({ code: 'hand-count', count: 0 });
    const two = withZones((zones) => [
      ...zones,
      { ...zones.find((z) => z.kind === 'hand')!, id: 'hand2' },
    ]);
    expect(validateLayout(two)).toContainEqual({ code: 'hand-count', count: 2 });
  });

  it('牌墊上的區域不可重疊，手牌區停靠在牌墊外不算', () => {
    const layout = withZones((zones) =>
      zones.map((z) => (z.id === 'discard' ? { ...z, rect: { x: 10, y: 1, w: 2, h: 2 } } : z)),
    );
    expect(validateLayout(layout)).toContainEqual({
      code: 'overlap',
      zoneId: 'discard',
      otherId: 'deck',
    });
    const handOverField = withZones((zones) =>
      zones.map((z) => (z.kind === 'hand' ? { ...z, rect: { x: 0, y: 0, w: 12, h: 1 } } : z)),
    );
    expect(validateLayout(handOverField)).toEqual([]);
  });
});

describe('檢查設定檔', () => {
  it('發牌步驟要指向牌庫和手牌區以外、確實存在的區域', () => {
    const profile: TableProfile = {
      ...testProfile,
      setup: [{ kind: 'shuffle' }, deal('prizes'), deal('nowhere'), deal('deck'), deal('hand')],
    };
    expect(validateProfile(profile)).toEqual([
      { code: 'setup-zone', step: 2 },
      { code: 'setup-zone', step: 3 },
      { code: 'setup-zone', step: 4 },
    ]);
  });

  it('發到格位區的張數加起來不能超過格數', () => {
    const profile: TableProfile = {
      ...testProfile,
      setup: [
        { kind: 'deal', count: 2, zoneId: 'row', face: 'none' },
        { kind: 'deal', count: 1, zoneId: 'row', face: 'both' },
        { kind: 'deal', count: 1, zoneId: 'row', face: 'both' },
      ],
    };
    expect(validateProfile(profile)).toEqual([{ code: 'setup-no-room', step: 2 }]);
  });

  it('也包含版面的問題', () => {
    const profile = { ...testProfile, layout: { ...base, deckZoneId: 'nope' } };
    expect(validateProfile(profile)).toContainEqual({ code: 'deck-missing' });
  });
});

describe('解析設定檔', () => {
  it('接受合格的設定檔，丟掉多餘的欄位', () => {
    const parsed = parseProfile({ ...testProfile, extra: 'x' });
    expect(parsed).toEqual(testProfile);
    expect(parsed).not.toHaveProperty('extra');
  });

  it('版面不合格時拒絕', () => {
    expect(parseProfile({ ...testProfile, layout: { ...base, deckZoneId: 'nope' } })).toBeNull();
    const outOfGrid = withZones((zones) =>
      zones.map((z) => (z.id === 'hand' ? { ...z, rect: { ...z.rect, w: 99 } } : z)),
    );
    expect(parseProfile({ ...testProfile, layout: outOfGrid })).toBeNull();
  });

  it('開局程序發牌到不存在的區域時拒絕', () => {
    expect(parseProfile({ ...testProfile, setup: [deal('nowhere')] })).toBeNull();
  });

  it('型別或範圍不對時拒絕', () => {
    expect(parseProfile(null)).toBeNull();
    expect(parseProfile('設定檔')).toBeNull();
    expect(parseProfile({ ...testProfile, name: '' })).toBeNull();
    expect(parseProfile({ ...testProfile, setup: [{ kind: 'draw', count: 0 }] })).toBeNull();
    expect(parseProfile({ ...testProfile, setup: [{ kind: 'mill' }] })).toBeNull();
    expect(parseProfile({ ...testProfile, deckRules: { size: 'six' } })).toBeNull();
  });
});
