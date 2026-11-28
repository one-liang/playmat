import {
  ArrowDownToLine,
  ArrowLeft,
  Eye,
  FlipHorizontal2,
  RotateCw,
  Shuffle,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { zhTW } from '../strings/zh-TW';
import { Button } from './Button';
import { Chip } from './Chip';
import { Dialog } from './Dialog';
import { Menu, type MenuEntry } from './Menu';
import { Panel } from './Panel';
import { Tabs } from './Tabs';
import { useToast } from './toast-context';
import styles from './ComponentGallery.module.css';

const s = zhTW.gallery;

const COLOR_GROUPS: { tokens: [string, string][] }[] = [
  {
    tokens: [
      ['--bg', '#1b1c1f'],
      ['--panel', '#24262a'],
      ['--raised', '#2d3035'],
      ['--mat', '#2a2f35'],
      ['--line', '#3a3d43'],
      ['--line-strong', '#4a4e55'],
    ],
  },
  {
    tokens: [
      ['--text', '#ecedef'],
      ['--text-muted', '#a3a7ad'],
      ['--text-faint', '#7d828a'],
      ['--accent', '#f2b33d'],
      ['--ok', '#4cc38a'],
      ['--danger', '#e5534b'],
    ],
  },
  {
    tokens: [
      ['--marker-violet', '#a78bfa'],
      ['--marker-orange', '#f0883e'],
      ['--marker-blue', '#5aa9f5'],
      ['--marker-green', '#4cc38a'],
      ['--marker-pink', '#ec7fb8'],
      ['--marker-gray', '#a3a7ad'],
    ],
  },
];

const TYPE_SCALE: [string, string, string][] = [
  ['--text-3xl', '28px', 'strong'],
  ['--text-2xl', '22px', 'strong'],
  ['--text-xl', '18px', 'strong'],
  ['--text-lg', '16px', 'regular'],
  ['--text-md', '14px', 'regular'],
  ['--text-sm', '13px', 'regular'],
  ['--text-xs', '12px', 'regular'],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {children}
    </section>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.labeled}>
      <span className={styles.caption}>{label}</span>
      <div className={styles.row}>{children}</div>
    </div>
  );
}

/** 元件總覽：所有基本元件的各種狀態，網址是 #/components。 */
export function ComponentGallery() {
  const toast = useToast();
  const [tab, setTab] = useState('log');
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tags, setTags] = useState([s.tagSample]);

  const pick = (label: string) => () => setPicked(label);
  const menuItems: MenuEntry[] = [
    {
      id: 'draw',
      label: s.menuDraw,
      shortcut: 'D',
      icon: <ArrowDownToLine />,
      onSelect: pick(s.menuDraw),
    },
    {
      id: 'flip',
      label: s.menuFlip,
      shortcut: 'F',
      icon: <FlipHorizontal2 />,
      onSelect: pick(s.menuFlip),
    },
    {
      id: 'rotate',
      label: s.menuRotate,
      shortcut: 'R',
      icon: <RotateCw />,
      onSelect: pick(s.menuRotate),
    },
    {
      id: 'reveal',
      label: s.menuReveal,
      icon: <Eye />,
      disabled: true,
      onSelect: pick(s.menuReveal),
    },
    'separator',
    {
      id: 'discard',
      label: s.menuDiscard,
      icon: <Trash2 />,
      onSelect: pick(s.menuDiscard),
    },
  ];

  function openAt(e: MouseEvent) {
    e.preventDefault();
    setMenuAt({ x: e.clientX, y: e.clientY });
  }

  function openBelow(e: MouseEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setMenuAt({ x: r.left, y: r.bottom + 4 });
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <a className={styles.back} href="#/">
          <ArrowLeft size={16} aria-hidden />
          {s.back}
        </a>
        <h1 className={styles.title}>{s.title}</h1>
        <p className={styles.intro}>{s.intro}</p>
      </header>

      <Section title={s.colors}>
        <div className={styles.colorGroups}>
          {COLOR_GROUPS.map((group, i) => (
            <ul key={i} className={styles.swatches}>
              {group.tokens.map(([name, hex]) => (
                <li key={name} className={styles.swatch}>
                  <span className={styles.chipColor} style={{ background: `var(${name})` }} />
                  <code className={styles.token}>{name}</code>
                  <span className={styles.hex}>{hex}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </Section>

      <Section title={s.type}>
        <ul className={styles.typeScale}>
          {TYPE_SCALE.map(([name, px, weight]) => (
            <li key={name} className={styles.typeRow}>
              <code className={styles.token}>
                {name}
                <span className={styles.hex}>{px}</span>
              </code>
              <span
                style={{
                  fontSize: `var(${name})`,
                  fontWeight: `var(--weight-${weight})`,
                }}
              >
                {s.typeSample}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={s.buttons}>
        <div className={styles.row}>
          <Button variant="primary">{s.primary}</Button>
          <Button icon={<Undo2 />}>{s.secondary}</Button>
          <Button variant="ghost">{s.ghost}</Button>
          <Button variant="danger">{s.danger}</Button>
        </div>
        <div className={styles.row}>
          <Button icon={<Shuffle />}>{s.withIcon}</Button>
          <Button disabled>{s.disabled}</Button>
          <Button variant="primary" loading>
            {s.loadingLabel}
          </Button>
          <Button size="sm">{s.small}</Button>
          <Button size="sm" variant="ghost">
            {s.ghost}
          </Button>
        </div>
      </Section>

      <Section title={s.chips}>
        <div className={styles.chipGrid}>
          <Labeled label={s.counter}>
            <Chip variant="count">30</Chip>
            <Chip variant="count">120</Chip>
            <Chip variant="count" size="sm">
              7
            </Chip>
          </Labeled>
          <Labeled label={s.marker}>
            <Chip variant="marker" color="var(--marker-violet)">
              {s.markerPoison}
            </Chip>
            <Chip variant="marker" color="var(--marker-orange)">
              {s.markerBurn}
            </Chip>
          </Labeled>
          <Labeled label={s.tag}>
            <Chip>{s.tagSample}</Chip>
            <Chip variant="turn">{zhTW.ui.yourTurn}</Chip>
          </Labeled>
          <Labeled label={s.removable}>
            {tags.map((t) => (
              <Chip key={t} onRemove={() => setTags((list) => list.filter((x) => x !== t))}>
                {t}
              </Chip>
            ))}
          </Labeled>
        </div>
      </Section>

      <div className={styles.split}>
        <Section title={s.panel}>
          <Panel
            title={s.panelTitle}
            actions={
              <Button size="sm" variant="ghost" icon={<Undo2 />}>
                {s.secondary}
              </Button>
            }
            footer={
              <Button variant="primary" className={styles.grow}>
                {s.primary}
              </Button>
            }
          >
            <p className={styles.muted}>{s.panelBody}</p>
          </Panel>
        </Section>

        <Section title={s.tabs}>
          <Panel className={styles.tabsPanel}>
            <Tabs
              label={s.tabs}
              value={tab}
              onChange={setTab}
              tabs={[
                {
                  id: 'log',
                  label: s.tabLog,
                  count: 12,
                  content: <p className={styles.muted}>{s.tabLogBody}</p>,
                },
                {
                  id: 'cards',
                  label: s.tabCards,
                  content: <p className={styles.muted}>{s.tabCardsBody}</p>,
                },
                {
                  id: 'settings',
                  label: s.tabSettings,
                  content: <p className={styles.muted}>{s.tabSettingsBody}</p>,
                },
              ]}
            />
          </Panel>
        </Section>
      </div>

      <Section title={s.menu}>
        <p className={styles.muted}>{s.menuHint}</p>
        <div className={styles.menuDemo}>
          <div className={styles.menuArea} onContextMenu={openAt}>
            {s.menuArea}
          </div>
          <div className={styles.menuSide}>
            <Button onClick={openBelow} aria-haspopup="menu" aria-expanded={menuAt !== null}>
              {s.menuOpen}
            </Button>
            <p className={styles.picked} aria-live="polite">
              {picked && s.menuSelected.replace('{item}', picked)}
            </p>
          </div>
        </div>
        {menuAt && (
          <Menu label={s.menu} at={menuAt} items={menuItems} onClose={() => setMenuAt(null)} />
        )}
      </Section>

      <div className={styles.split}>
        <Section title={s.dialog}>
          <div className={styles.row}>
            <Button variant="danger" onClick={() => setDialogOpen(true)}>
              {s.dialogOpen}
            </Button>
          </div>
          <Dialog
            open={dialogOpen}
            title={s.dialogTitle}
            onClose={() => setDialogOpen(false)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                  {s.dialogCancel}
                </Button>
                <Button variant="danger" onClick={() => setDialogOpen(false)}>
                  {s.dialogConfirm}
                </Button>
              </>
            }
          >
            <p>{s.dialogBody}</p>
          </Dialog>
        </Section>

        <Section title={s.toast}>
          <div className={styles.row}>
            <Button onClick={() => toast({ message: s.toastInfoText })}>{s.toastInfo}</Button>
            <Button onClick={() => toast({ message: s.toastSuccessText, tone: 'success' })}>
              {s.toastSuccess}
            </Button>
            <Button onClick={() => toast({ message: s.toastErrorText, tone: 'error' })}>
              {s.toastError}
            </Button>
          </div>
        </Section>
      </div>
    </main>
  );
}
