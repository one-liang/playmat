import { useCallback, useState } from 'react';
import { useCollection } from '../collection/collection-context';
import type { CardRecord } from '../collection/types';
import { BASIC_PROFILE } from '../profiles/builtin';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { useToast } from '../ui/toast-context';
import { DEMO_CARDS, DEMO_COPIES, renderDemoCards } from './demo-cards';

const d = zhTW.demo;

/**
 * 載入示範卡片：畫好卡圖、走一般的匯入流程存進收藏，
 * 補上卡名、「示範」標籤和備註，再組一副用基本設定檔的示範牌組。
 */
export function useLoadDemo() {
  const { importFiles, updateCard, createDeck, saveDeck, importing, backupBusy } = useCollection();
  const toast = useToast();
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const files = await renderDemoCards();
      const summary = await importFiles(files, { quiet: true });
      if (!summary) return;
      const specs = new Map(DEMO_CARDS.map((spec) => [spec.file.replace(/\.png$/, ''), spec]));
      const added = [...summary.added].sort((a, b) => a.createdAt - b.createdAt);
      const cards: CardRecord[] = [];
      for (const card of added) {
        const spec = specs.get(card.name);
        if (!spec) continue;
        cards.push(await updateCard(card.id, { name: spec.name, tags: [d.tag], note: d.note }));
      }
      if (cards.length === 0) {
        toast({ tone: 'error', message: d.failed });
        return;
      }
      const deck = await createDeck({ name: d.deckName, profileId: BASIC_PROFILE.id });
      await saveDeck({
        ...deck,
        cards: cards.map((card) => ({ cardId: card.id, count: DEMO_COPIES })),
        updatedAt: Date.now(),
      });
      toast({ tone: 'success', message: fill(d.loaded, { n: cards.length }) });
    } catch {
      toast({ tone: 'error', message: d.failed });
    } finally {
      setLoading(false);
    }
  }, [importFiles, updateCard, createDeck, saveDeck, toast]);

  return { load, loading, busy: loading || importing !== null || backupBusy !== null };
}
