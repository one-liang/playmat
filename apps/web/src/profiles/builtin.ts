import type { TableProfile } from '@playmat/table-core';

/**
 * 內建的基本牌桌設定檔：牌庫、棄牌區、手牌區、自由區。
 * 組牌規則全部留空，表示不檢查；開局時洗牌庫、抽 5 張。
 */
export const BASIC_PROFILE: TableProfile = {
  id: 'basic',
  name: '基本',
  layout: {
    grid: { cols: 12, rows: 5 },
    deckZoneId: 'deck',
    zones: [
      {
        id: 'field',
        kind: 'free',
        name: '自由區',
        face: 'both',
        rect: { x: 0, y: 0, w: 10, h: 4 },
      },
      { id: 'deck', kind: 'pile', name: '牌庫', face: 'none', rect: { x: 10, y: 0, w: 2, h: 2 } },
      {
        id: 'discard',
        kind: 'pile',
        name: '棄牌區',
        face: 'both',
        rect: { x: 10, y: 2, w: 2, h: 2 },
      },
      {
        id: 'hand',
        kind: 'hand',
        name: '手牌區',
        face: 'owner',
        rect: { x: 0, y: 4, w: 12, h: 1 },
      },
    ],
  },
  deckRules: {},
  setup: [{ kind: 'shuffle' }, { kind: 'draw', count: 5 }],
};

export const BUILTIN_PROFILES: readonly TableProfile[] = [BASIC_PROFILE];

export function findProfile(
  id: string,
  profiles: readonly TableProfile[] = BUILTIN_PROFILES,
): TableProfile {
  return profiles.find((p) => p.id === id) ?? BASIC_PROFILE;
}
