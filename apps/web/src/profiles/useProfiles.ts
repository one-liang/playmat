import { validateProfile, type TableProfile } from '@playmat/table-core';
import { useContext, useMemo } from 'react';
import { CollectionContext } from '../collection/collection-context';
import type { ProfileRecord } from '../collection/types';
import { BUILTIN_PROFILES } from './builtin';

/** 自訂設定檔去掉存檔用的欄位，只留下牌桌用得到的部分。 */
export function toTableProfile({
  id,
  name,
  layout,
  deckRules,
  setup,
}: ProfileRecord): TableProfile {
  return { id, name, layout, deckRules, setup };
}

/**
 * 可以選的牌桌設定檔：內建的在前，接著是收藏裡的自訂設定檔。
 * 有問題、不能建立牌桌的自訂設定檔不列出來；不在收藏裡面（例如單獨測試的頁面）時只有內建的。
 */
export function useProfiles(): readonly TableProfile[] {
  const custom = useContext(CollectionContext)?.profiles;
  return useMemo(
    () =>
      custom
        ? [
            ...BUILTIN_PROFILES,
            ...custom.filter((p) => validateProfile(p).length === 0).map(toTableProfile),
          ]
        : BUILTIN_PROFILES,
    [custom],
  );
}
