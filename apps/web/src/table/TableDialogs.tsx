import { Check } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { CardImage } from '../collection/CardImage';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { TextInput } from '../ui/TextField';
import { CARD_KEYS, TABLE_KEYS, type CardAction, type TableAction } from './shortcuts';
import styles from './TableDialogs.module.css';

const s = zhTW.table;

/** 輸入一個數字：抽幾張、查看幾張、骰子幾面、計數器的數字。 */
export function NumberDialog({
  title,
  label,
  initial,
  min,
  max,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  initial: number;
  min: number;
  max?: number;
  onSubmit: (n: number) => void;
  onClose: () => void;
}) {
  const formId = useId();
  const [value, setValue] = useState(String(initial));
  const n = Number(value);
  const valid =
    value.trim() !== '' && Number.isInteger(n) && n >= min && (max === undefined || n <= max);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onSubmit(n);
    onClose();
  }

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {s.cancel}
          </Button>
          <Button variant="primary" type="submit" form={formId} disabled={!valid}>
            {s.confirm}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        <TextInput
          label={label}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          data-autofocus
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
      </form>
    </Dialog>
  );
}

const MARKER_COLORS = [
  { id: 'violet', value: 'var(--marker-violet)' },
  { id: 'orange', value: 'var(--marker-orange)' },
  { id: 'blue', value: 'var(--marker-blue)' },
  { id: 'green', value: 'var(--marker-green)' },
  { id: 'pink', value: 'var(--marker-pink)' },
  { id: 'gray', value: 'var(--marker-gray)' },
] as const;

/** 加上標記：名稱自訂，顏色從六個標記色挑。 */
export function MarkerDialog({
  onSubmit,
  onClose,
}: {
  onSubmit: (marker: { name: string; color: string }) => void;
  onClose: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(MARKER_COLORS[0].value);
  const valid = name.trim() !== '' && [...name.trim()].length <= 20;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onSubmit({ name: name.trim(), color });
    onClose();
  }

  return (
    <Dialog
      open
      title={s.markerTitle}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {s.cancel}
          </Button>
          <Button variant="primary" type="submit" form={formId} disabled={!valid}>
            {s.confirm}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className={styles.form}>
        <TextInput
          label={s.markerName}
          value={name}
          maxLength={20}
          data-autofocus
          onChange={(e) => setName(e.target.value)}
        />
        <fieldset className={styles.colors}>
          <legend className={styles.legend}>{s.markerColor}</legend>
          {MARKER_COLORS.map((c) => (
            <label key={c.id} className={styles.color}>
              <input
                type="radio"
                name="marker-color"
                value={c.value}
                checked={color === c.value}
                onChange={() => setColor(c.value)}
                className={styles.colorInput}
              />
              <span className={styles.swatch} style={{ background: c.value }} aria-hidden>
                {color === c.value && <Check size={12} strokeWidth={3.5} />}
              </span>
              <span>{s.markerColors[c.id]}</span>
            </label>
          ))}
        </fieldset>
      </form>
    </Dialog>
  );
}

export function ConfirmDialog({
  title,
  text,
  confirm,
  tone = 'danger',
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  confirm: string;
  /** danger 用在認輸這類不能反悔的動作。 */
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {s.cancel}
          </Button>
          <Button
            variant={tone}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <p>{text}</p>
    </Dialog>
  );
}

const CARD_ROWS: [CardAction, string][] = [
  ['flip', `${s.flipUp}／${s.flipDown}`],
  ['rotate', `${s.rotate90}／${s.upright}`],
  ['counterAdd', s.counterAdd],
  ['counterSub', s.counterSub],
  ['marker', s.markerAdd],
  // 移動類的說明依設定檔的區域名稱另外產生
  ['toHand', ''],
  ['toTop', ''],
  ['toBottom', ''],
  ['toDiscard', ''],
  ['attach', s.attach],
  ['reveal', s.reveal],
  ['zoom', s.zoom],
];

const KEYBOARD_ROWS: [string, string][] = [
  [s.keyboardRows.move, 'Tab'],
  [s.keyboardRows.select, 'Enter'],
  [s.keyboardRows.menu, 'Shift+F10'],
  [s.keyboardRows.cancel, 'Esc'],
];

const TABLE_ROWS: [TableAction, string][] = [
  ['draw', s.draw],
  ['shuffle', s.shuffle],
  ['coin', s.coin],
  ['undo', s.undo],
  ['endTurn', s.endTurn],
  ['shortcuts', s.shortcuts],
];

/** 快捷鍵對照表。區域名稱用目前設定檔的名字。 */
export function ShortcutsDialog({
  zoneNames,
  note = s.shortcutsNote,
  onClose,
}: {
  zoneNames: { hand: string; deck: string; discard: string | null };
  /** 表格最後的附註：不指定牌的快捷鍵作用在哪一方。 */
  note?: string;
  onClose: () => void;
}) {
  const rows = CARD_ROWS.filter(([a]) => a !== 'toDiscard' || zoneNames.discard).map(
    ([action, label]): [CardAction, string] => {
      switch (action) {
        case 'toHand':
          return [action, fill(s.moveTo, { zone: zoneNames.hand })];
        case 'toTop':
          return [action, fill(s.moveTop, { zone: zoneNames.deck })];
        case 'toBottom':
          return [action, fill(s.moveBottom, { zone: zoneNames.deck })];
        case 'toDiscard':
          return [action, fill(s.moveTo, { zone: zoneNames.discard ?? '' })];
        default:
          return [action, label];
      }
    },
  );
  return (
    <Dialog open title={s.shortcutsTitle} onClose={onClose}>
      <div className={styles.shortcuts}>
        <section>
          <h3 className={styles.shortcutHead}>{s.shortcutsCard}</h3>
          <dl className={styles.keys}>
            {rows.map(([action, label]) => (
              <div key={action} className={styles.keyRow}>
                <dt>{label}</dt>
                <dd>
                  <kbd className={styles.kbd}>{CARD_KEYS[action]}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h3 className={styles.shortcutHead}>{s.shortcutsTable}</h3>
          <dl className={styles.keys}>
            {TABLE_ROWS.map(([action, label]) => (
              <div key={action} className={styles.keyRow}>
                <dt>{label}</dt>
                <dd>
                  <kbd className={styles.kbd}>{TABLE_KEYS[action]}</kbd>
                </dd>
              </div>
            ))}
          </dl>
          <p className={styles.note}>{note}</p>
          <h3 className={styles.shortcutHead}>{s.shortcutsKeyboard}</h3>
          <dl className={styles.keys}>
            {KEYBOARD_ROWS.map(([label, key]) => (
              <div key={key} className={styles.keyRow}>
                <dt>{label}</dt>
                <dd>
                  <kbd className={styles.kbd}>{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  );
}

/** 放大看一張牌。找不到卡圖時只顯示卡名。 */
export function ZoomDialog({
  card,
  imageId,
  onClose,
}: {
  card: { cardId: string; name: string };
  imageId: string | null;
  onClose: () => void;
}) {
  const name = <p>{card.name}</p>;
  return (
    <Dialog open title={card.name} onClose={onClose} size="lg">
      <div className={styles.zoom}>
        {imageId ? (
          <CardImage
            imageId={imageId}
            alt={card.name}
            className={styles.zoomImage}
            fallback={name}
          />
        ) : (
          name
        )}
      </div>
    </Dialog>
  );
}
