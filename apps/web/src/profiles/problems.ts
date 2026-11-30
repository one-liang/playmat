import type { ProfileProblem, TableProfile } from '@playmat/table-core';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';

const s = zhTW.profiles;

/** 設定檔問題的說明文字，區域用名稱、步驟用第幾步表示。 */
export function problemText(problem: ProfileProblem, profile: TableProfile): string {
  const zoneName = (id: string) => profile.layout.zones.find((z) => z.id === id)?.name ?? id;
  switch (problem.code) {
    case 'deck-missing':
      return s.problem['deck-missing'];
    case 'hand-count':
      return fill(s.problem['hand-count'], { n: problem.count });
    case 'overlap':
      return fill(s.problem.overlap, {
        zone: zoneName(problem.zoneId),
        other: zoneName(problem.otherId),
      });
    case 'setup-zone':
      return fill(s.problem['setup-zone'], { n: problem.step + 1 });
    case 'setup-no-room': {
      const step = profile.setup[problem.step];
      const zone = step?.kind === 'deal' ? zoneName(step.zoneId) : '';
      return fill(s.problem['setup-no-room'], { n: problem.step + 1, zone });
    }
    default:
      return fill(s.problem[problem.code], { zone: zoneName(problem.zoneId) });
  }
}
