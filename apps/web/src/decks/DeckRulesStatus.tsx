import type { DeckCheck } from '@playmat/table-core';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import styles from './DeckRulesStatus.module.css';

const s = zhTW.decks;
const sep = zhTW.log.listSeparator;

/** 組牌規則的即時提醒：每一項用圖示和文字標出符合或不符合，不只靠顏色。 */
export function DeckRulesStatus({ check }: { check: DeckCheck }) {
  if (!check.size && !check.copies) return <p className={styles.none}>{s.rulesNone}</p>;

  const { size, copies } = check;
  return (
    <ul className={styles.rules}>
      {size && (
        <Rule tone={size.ok ? 'ok' : 'bad'}>
          {size.ok
            ? fill(s.sizeOk, { actual: size.actual, expected: size.expected })
            : fill(size.actual < size.expected ? s.sizeShort : s.sizeOver, {
                actual: size.actual,
                expected: size.expected,
                n: Math.abs(size.expected - size.actual),
              })}
        </Rule>
      )}
      {copies && (
        <Rule tone={copies.ok ? 'ok' : 'bad'}>
          {copies.ok ? (
            fill(s.copiesOk, { limit: copies.limit })
          ) : (
            <>
              {fill(s.copiesOver, { limit: copies.limit })}
              <ul className={styles.names}>
                {copies.over.map((o) => (
                  <li key={o.name}>{fill(s.copiesItem, { name: o.name, n: o.count })}</li>
                ))}
              </ul>
            </>
          )}
        </Rule>
      )}
      {copies && copies.exemptTags.length > 0 && (
        <Rule tone="info">
          {fill(s.exempt, {
            tags: copies.exemptTags.map((tag) => fill(s.exemptTag, { tag })).join(sep),
          })}
          {copies.exempt.length > 0 && (
            <span className={styles.detail}>
              {fill(s.exemptCards, {
                names: copies.exempt
                  .map((e) => fill(s.copiesItem, { name: e.name, n: e.count }))
                  .join(sep),
              })}
            </span>
          )}
        </Rule>
      )}
    </ul>
  );
}

function Rule({ tone, children }: { tone: 'ok' | 'bad' | 'info'; children: ReactNode }) {
  const Icon = tone === 'ok' ? CircleCheck : tone === 'bad' ? CircleAlert : Info;
  return (
    <li className={[styles.rule, styles[tone]].join(' ')}>
      <Icon size={16} className={styles.icon} aria-hidden />
      <div className={styles.text}>{children}</div>
    </li>
  );
}
