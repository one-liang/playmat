import { validateProfile, type Layout, type TableProfile } from '@playmat/table-core';
import { describe, expect, it } from 'vitest';
import { BASIC_PROFILE } from './builtin';
import {
  addStep,
  addZone,
  canPlace,
  dealTargets,
  EDITOR_LIMITS,
  matRows,
  minGridSize,
  moveStep,
  normalizeLayout,
  nudgeZone,
  placeZone,
  profileFile,
  profileFileName,
  readProfileFile,
  removeZone,
  resizeGrid,
  setDeckZone,
  setZoneKind,
  updateZone,
} from './editing';

const basic = BASIC_PROFILE;
const zone = (layout: Layout, id: string) => layout.zones.find((z) => z.id === id)!;

describe('整理版面', () => {
  it('基本版面已經是編輯器的格式，原樣回傳', () => {
    expect(normalizeLayout(basic.layout)).toBe(basic.layout);
    expect(matRows(basic.layout)).toBe(4);
  });

  it('拿掉只有手牌區用到的列，手牌區移到最後一整列，空的列保留', () => {
    const layout: Layout = {
      grid: { cols: 6, rows: 5 },
      deckZoneId: 'deck',
      zones: [
        { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 0, y: 0, w: 1, h: 1 } },
        { id: 'hand', kind: 'hand', name: '手牌', face: 'owner', rect: { x: 0, y: 1, w: 3, h: 1 } },
        { id: 'free', kind: 'free', name: '場上', face: 'both', rect: { x: 0, y: 3, w: 6, h: 2 } },
      ],
    };
    const next = normalizeLayout(layout);
    expect(next.grid).toEqual({ cols: 6, rows: 5 });
    expect(zone(next, 'deck').rect).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    // 第 1 列只有手牌區，拿掉；第 2 列是空的，保留
    expect(zone(next, 'free').rect).toEqual({ x: 0, y: 2, w: 6, h: 2 });
    expect(zone(next, 'hand').rect).toEqual({ x: 0, y: 4, w: 6, h: 1 });
    expect(normalizeLayout(next)).toBe(next);
  });
});

describe('格線大小', () => {
  it('不會小到切掉區域，也不超過上限；手牌區跟著最後一列', () => {
    expect(minGridSize(basic.layout)).toEqual({ cols: 12, rows: 4 });
    const smaller = resizeGrid(basic.layout, 3, 1);
    expect(smaller.grid).toEqual({ cols: 12, rows: 5 });
    const bigger = resizeGrid(basic.layout, 99, 6);
    expect(bigger.grid).toEqual({ cols: EDITOR_LIMITS.cols, rows: 7 });
    expect(zone(bigger, 'hand').rect).toEqual({ x: 0, y: 6, w: EDITOR_LIMITS.cols, h: 1 });
  });
});

describe('擺放區域', () => {
  const wide = resizeGrid(basic.layout, 14, 4);

  it('要在牌墊格線內、不壓到其他區域；手牌那一列不算牌墊', () => {
    expect(canPlace(wide, 'deck', { x: 12, y: 0, w: 2, h: 2 })).toBe(true);
    expect(canPlace(wide, 'deck', { x: 13, y: 0, w: 2, h: 2 })).toBe(false);
    expect(canPlace(wide, 'deck', { x: 12, y: 3, w: 2, h: 2 })).toBe(false);
    expect(canPlace(wide, 'deck', { x: 9, y: 0, w: 2, h: 2 })).toBe(false);
    expect(canPlace(wide, null, { x: 10, y: 0, w: 1, h: 1 })).toBe(false);
  });

  it('放得下就移過去，放不下回傳 null', () => {
    const moved = placeZone(wide, 'deck', { x: 12, y: 2, w: 2, h: 2 })!;
    expect(zone(moved, 'deck').rect).toEqual({ x: 12, y: 2, w: 2, h: 2 });
    expect(placeZone(wide, 'deck', { x: 0, y: 0, w: 2, h: 2 })).toBeNull();
  });

  it('方向鍵移動或調整大小', () => {
    const moved = nudgeZone(wide, 'deck', 1, 0, true)!;
    expect(zone(moved, 'deck').rect).toEqual({ x: 11, y: 0, w: 2, h: 2 });
    const grown = nudgeZone(moved, 'deck', 1, 0, false)!;
    expect(zone(grown, 'deck').rect).toEqual({ x: 11, y: 0, w: 3, h: 2 });
    expect(nudgeZone(grown, 'deck', 1, 0, true)).toBeNull();
    expect(nudgeZone(wide, 'deck', 0, -1, false)!.zones.find((z) => z.id === 'deck')!.rect.h).toBe(
      1,
    );
    expect(nudgeZone(wide, 'hand', 1, 0, true)).toBeNull();
  });
});

describe('新增和刪除區域', () => {
  it('找第一個放得下預設大小的空位', () => {
    const wide = { ...basic, layout: resizeGrid(basic.layout, 16, 4) };
    const added = addZone(wide, 'slots', '格位區')!;
    const z = zone(added.profile.layout, added.zoneId);
    expect(z).toMatchObject({ kind: 'slots', name: '格位區', face: 'both', slots: 4 });
    expect(z.rect).toEqual({ x: 12, y: 0, w: 4, h: 2 });
    expect(validateProfile(added.profile)).toEqual([]);
  });

  it('沒有空位時在下面加列', () => {
    const added = addZone(basic, 'pile', '牌堆')!;
    const layout = added.profile.layout;
    expect(matRows(layout)).toBe(6);
    expect(zone(layout, added.zoneId).rect).toEqual({ x: 0, y: 4, w: 2, h: 2 });
    expect(zone(layout, 'hand').rect.y).toBe(6);
    expect(validateProfile(added.profile)).toEqual([]);
  });

  it('識別碼不重複', () => {
    const a = addZone(basic, 'pile', '甲')!;
    const b = addZone(a.profile, 'pile', '乙')!;
    expect(a.zoneId).not.toBe(b.zoneId);
  });

  it('牌庫和手牌區不能刪；刪區域時一併拿掉發牌到那裡的步驟', () => {
    expect(removeZone(basic, 'deck')).toBeNull();
    expect(removeZone(basic, 'hand')).toBeNull();
    const profile: TableProfile = {
      ...basic,
      setup: [
        { kind: 'shuffle' },
        { kind: 'deal', count: 2, zoneId: 'discard', face: 'none' },
        { kind: 'deal', count: 1, zoneId: 'field', face: 'both' },
      ],
    };
    const result = removeZone(profile, 'discard')!;
    expect(result.removedSteps).toBe(1);
    expect(result.profile.layout.zones.map((z) => z.id)).not.toContain('discard');
    expect(result.profile.setup).toEqual([
      { kind: 'shuffle' },
      { kind: 'deal', count: 1, zoneId: 'field', face: 'both' },
    ]);
  });
});

describe('修改區域', () => {
  it('名稱、牌面狀態、格數；手牌區的牌面狀態固定', () => {
    let layout = updateZone(basic.layout, 'discard', { name: '墓地', face: 'none' });
    expect(zone(layout, 'discard')).toMatchObject({ name: '墓地', face: 'none' });
    layout = updateZone(layout, 'discard', { name: '' });
    expect(zone(layout, 'discard').name).toBe('墓地');
    layout = updateZone(layout, 'hand', { face: 'both' });
    expect(zone(layout, 'hand').face).toBe('owner');
    layout = updateZone(layout, 'discard', { slots: 3 });
    expect(zone(layout, 'discard').slots).toBeUndefined();
  });

  it('換成格位區時格數預設等於寬度，換回來就拿掉格數；牌庫不能換類型', () => {
    let layout = setZoneKind(basic.layout, 'discard', 'slots');
    expect(zone(layout, 'discard')).toMatchObject({ kind: 'slots', slots: 2 });
    layout = updateZone(layout, 'discard', { slots: 99 });
    expect(zone(layout, 'discard').slots).toBe(EDITOR_LIMITS.slots);
    layout = setZoneKind(layout, 'discard', 'free');
    expect(zone(layout, 'discard')).not.toHaveProperty('slots');
    expect(setZoneKind(layout, 'deck', 'free')).toBe(layout);
  });

  it('只有牌堆可以當牌庫', () => {
    expect(setDeckZone(basic.layout, 'discard').deckZoneId).toBe('discard');
    expect(setDeckZone(basic.layout, 'field').deckZoneId).toBe('deck');
  });

  it('發牌的目的地不含牌庫和手牌區', () => {
    expect(dealTargets(basic.layout).map((z) => z.id)).toEqual(['field', 'discard']);
  });
});

describe('開局程序', () => {
  it('新增、往前往後移、頭尾不動', () => {
    let profile = addStep(basic, { kind: 'deal', count: 1, zoneId: 'discard', face: 'none' });
    expect(profile.setup).toHaveLength(3);
    profile = moveStep(profile, 2, -1);
    expect(profile.setup.map((s) => s.kind)).toEqual(['shuffle', 'deal', 'draw']);
    expect(moveStep(profile, 0, -1)).toBe(profile);
    expect(moveStep(profile, 2, 1)).toBe(profile);
  });
});

describe('匯出、匯入', () => {
  it('匯出再匯入得到同樣的內容，識別碼不匯出', () => {
    const text = profileFile(basic);
    expect(text).not.toContain('"id": "basic"');
    const result = readProfileFile(text);
    expect(result).toEqual({
      ok: true,
      profile: {
        name: basic.name,
        layout: basic.layout,
        deckRules: basic.deckRules,
        setup: basic.setup,
      },
    });
  });

  it('不是 JSON、不是設定檔、版本太新、內容不合格', () => {
    expect(readProfileFile('{')).toEqual({ ok: false, error: 'not-json' });
    expect(readProfileFile('[1, 2]')).toEqual({ ok: false, error: 'not-profile' });
    expect(readProfileFile('{"type":"other","version":1}')).toEqual({
      ok: false,
      error: 'not-profile',
    });
    const file = JSON.parse(profileFile(basic)) as { version: number; profile: TableProfile };
    expect(readProfileFile(JSON.stringify({ ...file, version: 2 }))).toEqual({
      ok: false,
      error: 'newer-version',
    });
    const noHand = {
      ...file,
      profile: {
        ...file.profile,
        layout: {
          ...file.profile.layout,
          zones: file.profile.layout.zones.filter((z) => z.kind !== 'hand'),
        },
      },
    };
    expect(readProfileFile(JSON.stringify(noHand))).toEqual({ ok: false, error: 'invalid' });
  });

  it('檔名拿掉不能用的字元', () => {
    expect(profileFileName('我的/設定:檔')).toBe('我的設定檔.json');
    expect(profileFileName('  ')).toBe('牌桌設定檔.json');
  });
});
