import { searchKey } from './text';
import type { CardRecord } from './types';

export interface CardFilter {
  /** 空白分開的多個關鍵字，每個都要出現在卡名、標籤或備註裡。 */
  query: string;
  /** 選了的標籤，卡片要全部都有。 */
  tags: readonly string[];
}

type Filterable = Pick<CardRecord, 'name' | 'tags' | 'note'>;

export function filterCards<T extends Filterable>(cards: readonly T[], filter: CardFilter): T[] {
  const terms = searchKey(filter.query).split(/\s+/).filter(Boolean);
  const wanted = filter.tags.map(searchKey);
  if (terms.length === 0 && wanted.length === 0) return [...cards];
  return cards.filter((card) => {
    const tags = card.tags.map(searchKey);
    if (!wanted.every((t) => tags.includes(t))) return false;
    const haystack = [card.name, ...card.tags, card.note].map(searchKey);
    return terms.every((term) => haystack.some((field) => field.includes(term)));
  });
}

export interface TagCount {
  tag: string;
  count: number;
}

/** 收藏裡所有標籤和張數，多的排前面，一樣多照筆畫排。 */
export function collectTags(cards: readonly Filterable[]): TagCount[] {
  const counts = new Map<string, TagCount>();
  for (const card of cards) {
    for (const tag of card.tags) {
      const key = searchKey(tag);
      const entry = counts.get(key);
      if (entry) entry.count++;
      else counts.set(key, { tag, count: 1 });
    }
  }
  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hant-TW'),
  );
}
