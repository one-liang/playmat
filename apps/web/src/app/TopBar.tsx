import { InstallButton } from '../pwa/InstallButton';
import { zhTW } from '../strings/zh-TW';
import styles from './TopBar.module.css';

export type Section = 'collection' | 'decks' | 'profiles' | 'play' | 'simulate' | 'online';

const LINKS: { id: Section; href: string; label: string }[] = [
  { id: 'collection', href: '#/collection', label: zhTW.nav.collection },
  { id: 'decks', href: '#/decks', label: zhTW.nav.decks },
  { id: 'profiles', href: '#/profiles', label: zhTW.nav.profiles },
  { id: 'play', href: '#/play', label: zhTW.nav.play },
  { id: 'simulate', href: '#/simulate', label: zhTW.nav.simulate },
  { id: 'online', href: '#/', label: zhTW.nav.online },
];

/** 每一頁上方的導覽列。 */
export function TopBar({ current }: { current?: Section }) {
  return (
    <header className={styles.bar}>
      <a href="#/" className={styles.brand}>
        {zhTW.app.name}
      </a>
      <nav aria-label={zhTW.nav.label}>
        <ul className={styles.links}>
          {LINKS.map((link) => (
            <li key={link.id}>
              <a
                href={link.href}
                className={styles.link}
                aria-current={current === link.id ? 'page' : undefined}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className={styles.end}>
        <InstallButton />
      </div>
    </header>
  );
}
