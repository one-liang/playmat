import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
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

/**
 * 每一頁上方的導覽列。
 * 手機直放時六個連結放不下，改成一顆寫著目前頁面的按鈕，按了在導覽列下面展開全部連結。
 */
export function TopBar({ current }: { current?: Section }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const barRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const currentLabel = LINKS.find((link) => link.id === current)?.label ?? zhTW.nav.label;

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      toggleRef.current?.focus();
    };
    window.addEventListener('hashchange', close);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', close);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <header ref={barRef} className={styles.bar}>
      <button type="button" className={styles.skip} onClick={skipToMain}>
        {zhTW.nav.skip}
      </button>
      <a href="#/" className={styles.brand}>
        {zhTW.app.name}
      </a>
      <nav aria-label={zhTW.nav.label} className={styles.nav}>
        <button
          ref={toggleRef}
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
        >
          {currentLabel}
          <span className={styles.srOnly}>{zhTW.nav.label}</span>
          <ChevronDown size={16} className={styles.chevron} aria-hidden />
        </button>
        <ul id={listId} className={[styles.links, open ? styles.open : ''].join(' ')}>
          {LINKS.map((link) => (
            <li key={link.id}>
              <a
                href={link.href}
                className={styles.link}
                aria-current={current === link.id ? 'page' : undefined}
                onClick={() => setOpen(false)}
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

/** 跳過導覽列：焦點移到頁面標題（沒有標題就移到主要內容）。 */
function skipToMain() {
  const target =
    document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus();
}
