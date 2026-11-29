import type { DeckRules, TableProfile } from '@playmat/table-core';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';

const s = zhTW.profiles;

/** 組牌規則的一行摘要，例如「60 張，同名最多 4 張」。 */
export function rulesSummary(rules: DeckRules): string {
  const parts: string[] = [];
  if (rules.size !== undefined) parts.push(fill(s.rulesSize, { n: rules.size }));
  if (rules.copyLimit !== undefined) parts.push(fill(s.rulesCopies, { n: rules.copyLimit }));
  return parts.length > 0 ? parts.join('，') : s.rulesNone;
}

/** 開局程序的一行摘要，例如「開局：洗牌庫、抽 5 張」。 */
export function setupSummary(profile: TableProfile): string {
  if (profile.setup.length === 0) return s.setupNone;
  const zoneName = (id: string) => profile.layout.zones.find((z) => z.id === id)?.name ?? id;
  const steps = profile.setup.map((step) => {
    switch (step.kind) {
      case 'shuffle':
        return s.summaryShuffle;
      case 'draw':
        return fill(s.summaryDraw, { n: step.count });
      case 'deal':
        return fill(s.summaryDeal, { n: step.count, zone: zoneName(step.zoneId) });
    }
  });
  return fill(s.setupLine, { steps: steps.join('、') });
}
