import {
  validateProfile,
  type DeckRules,
  type Face,
  type Layout,
  type ProfileProblem,
  type SetupStep,
  type TableProfile,
  type ZoneDef,
} from '@playmat/table-core';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, Minus, Plus, Trash2 } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { TopBar } from '../app/TopBar';
import { useCollection } from '../collection/collection-context';
import { collectTags } from '../collection/filter';
import { TagInput } from '../collection/TagInput';
import type { ProfileRecord } from '../collection/types';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Menu } from '../ui/Menu';
import { NumberField } from '../ui/NumberField';
import { Tabs } from '../ui/Tabs';
import { SelectField, TextInput } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { downloadText } from '../ui/download';
import {
  EDITOR_LIMITS,
  addStep,
  addZone,
  dealTargets,
  handZone,
  matRows,
  minGridSize,
  moveStep,
  normalizeLayout,
  profileFile,
  profileFileName,
  removeStep,
  removeZone,
  resizeGrid,
  setDeckZone,
  setZoneKind,
  updateStep,
  updateZone,
  type MatKind,
} from './editing';
import { LayoutEditor } from './LayoutEditor';
import { problemText } from './problems';
import styles from './ProfileEditorPage.module.css';

const s = zhTW.profiles;
const FACES: Face[] = ['both', 'owner', 'none'];
const MAT_KINDS: MatKind[] = ['pile', 'slots', 'free'];
type Tab = 'zone' | 'rules' | 'setup';

export function ProfileEditorPage({ profileId }: { profileId: string }) {
  const { status, profiles } = useCollection();
  const profile = profiles.find((p) => p.id === profileId);
  return (
    <>
      <TopBar current="profiles" />
      {!profile && (
        // 讀取中、讀不到、找不到時也放在 main 裡，換頁時焦點才有地方去
        <main>
          {status === 'loading' && (
            <p className={styles.status} role="status">
              {zhTW.collection.loading}
            </p>
          )}
          {status === 'error' && (
            <p className={styles.status} role="alert">
              {zhTW.collection.loadFailed}
            </p>
          )}
          {status === 'ready' && !profile && (
            <div className={styles.status}>
              <p>{s.notFound}</p>
              <a className={styles.backLink} href="#/profiles">
                <ArrowLeft size={16} aria-hidden />
                {s.allProfiles}
              </a>
            </div>
          )}
        </main>
      )}
      {profile && <ProfileEditor key={profile.id} record={profile} />}
    </>
  );
}

/** 新區域的預設名稱：類型名稱，重複時加上編號。 */
function newZoneName(layout: Layout, kind: MatKind): string {
  const base = s.kind[kind];
  const names = new Set(layout.zones.map((z) => z.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

const menuAt = (e: MouseEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left, y: r.bottom + 4 };
};

function ProfileEditor({ record }: { record: ProfileRecord }) {
  const { cards, decks, saveProfile, createProfile, deleteProfile } = useCollection();
  const toast = useToast();
  const layoutTitle = useId();
  const layout = useMemo(() => normalizeLayout(record.layout), [record.layout]);
  const profile = useMemo<ProfileRecord>(
    () => (layout === record.layout ? record : { ...record, layout }),
    [record, layout],
  );
  // 用 ref 拿最新的設定檔，連續修改時不會用到舊的內容
  const latest = useRef(profile);
  latest.current = profile;

  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('zone');
  const [name, setName] = useState(record.name);
  const [addMenu, setAddMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  const problems = validateProfile(profile);
  const tags = useMemo(() => collectTags(cards).map((t) => t.tag), [cards]);
  const selectedZone = layout.zones.find((z) => z.id === selected) ?? null;
  const usedBy = decks.filter((d) => d.profileId === record.id).length;
  const min = minGridSize(layout);
  const rows = matRows(layout);

  function save(next: TableProfile) {
    const merged: ProfileRecord = { ...latest.current, ...next, id: record.id };
    latest.current = merged;
    void saveProfile(merged);
  }

  const updateLayout = (next: Layout) => save({ ...latest.current, layout: next });

  function select(zoneId: string, reveal: boolean) {
    setSelected(zoneId);
    if (reveal) setTab('zone');
  }

  function add(kind: MatKind) {
    const current = latest.current;
    const result = addZone(current, kind, newZoneName(current.layout, kind));
    if (!result) {
      toast({ tone: 'error', message: s.zoneFull });
      return;
    }
    save(result.profile);
    select(result.zoneId, true);
    // 新區域畫出來之後把焦點移過去，馬上可以用方向鍵調整
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-zone="${result.zoneId}"]`)?.focus(),
    );
  }

  function remove(zone: ZoneDef) {
    const result = removeZone(latest.current, zone.id);
    if (!result) return;
    // 刪除鈕跟著區域設定一起消失，先把焦點移到「區域」分頁，不要掉回頁首
    panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    save(result.profile);
    setSelected(null);
    toast({
      message:
        result.removedSteps > 0
          ? fill(s.zoneRemovedSteps, { name: zone.name, n: result.removedSteps })
          : fill(s.zoneRemoved, { name: zone.name }),
    });
  }

  function exportFile() {
    const file = profileFileName(latest.current.name);
    downloadText(file, profileFile(latest.current));
    toast({ tone: 'success', message: fill(s.exported, { file }) });
  }

  async function duplicate() {
    const current = latest.current;
    const copyName = fill(s.copyName, { name: current.name }).slice(0, EDITOR_LIMITS.profileName);
    const copy = await createProfile(current, copyName);
    toast({ tone: 'success', message: fill(s.duplicated, { name: copy.name }) });
    window.location.hash = `#/profiles/${copy.id}`;
  }

  async function removeProfile() {
    await deleteProfile(record.id);
    toast({ message: fill(s.deleted, { name: record.name }) });
    window.location.hash = '#/profiles';
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <a className={styles.backLink} href="#/profiles">
          <ArrowLeft size={16} aria-hidden />
          {s.allProfiles}
        </a>
        <div className={styles.heading}>
          <h1 className={styles.title}>{profile.name}</h1>
          <span className={styles.autosave}>{s.autosave}</span>
        </div>
        <div className={styles.actions}>
          <Button variant="ghost" icon={<Copy />} onClick={() => void duplicate()}>
            {s.duplicate}
          </Button>
          <Button icon={<Download />} onClick={exportFile}>
            {s.export}
          </Button>
        </div>
      </header>

      {problems.length > 0 && (
        <section className={styles.problems} aria-live="polite">
          <p className={styles.problemsTitle}>{s.problemsTitle}</p>
          <ul className={styles.problemList}>
            {problems.map((p, i) => (
              <li key={i}>{problemText(p, profile)}</li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.layout}>
        <section className={styles.canvas} aria-labelledby={layoutTitle}>
          <div className={styles.toolbar}>
            <h2 id={layoutTitle} className={styles.sectionTitle}>
              {s.layout}
            </h2>
            <div className={styles.tools}>
              <GridStepper
                label={s.cols}
                value={layout.grid.cols}
                min={min.cols}
                max={EDITOR_LIMITS.cols}
                onChange={(cols) => updateLayout(resizeGrid(latest.current.layout, cols, rows))}
              />
              <GridStepper
                label={s.rows}
                value={rows}
                min={min.rows}
                max={EDITOR_LIMITS.rows}
                onChange={(r) =>
                  updateLayout(
                    resizeGrid(latest.current.layout, latest.current.layout.grid.cols, r),
                  )
                }
              />
              <Button
                size="sm"
                icon={<Plus />}
                aria-haspopup="menu"
                onClick={(e) => setAddMenu(menuAt(e))}
              >
                {s.addZone}
              </Button>
            </div>
          </div>
          <LayoutEditor
            layout={layout}
            selected={selected}
            onSelect={select}
            onChange={updateLayout}
          />
        </section>

        <aside ref={panelRef} className={styles.panel} aria-label={s.settings}>
          <section className={styles.panelSection}>
            <TextInput
              label={s.name}
              value={name}
              maxLength={EDITOR_LIMITS.profileName}
              autoComplete="off"
              onChange={(e) => {
                const value = e.target.value;
                setName(value);
                if (value.trim()) save({ ...latest.current, name: value.trim() });
              }}
              onBlur={() => setName(latest.current.name)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
              }}
            />
          </section>
          <div className={styles.tabs}>
            <Tabs
              label={s.tabsLabel}
              value={tab}
              onChange={(id) => setTab(id as Tab)}
              tabs={[
                {
                  id: 'zone',
                  label: s.zone,
                  content: selectedZone ? (
                    <ZoneInspector
                      key={selectedZone.id}
                      layout={layout}
                      zone={selectedZone}
                      onChange={updateLayout}
                      onRemove={() => remove(selectedZone)}
                    />
                  ) : (
                    <p className={styles.empty}>{s.zoneNone}</p>
                  ),
                },
                {
                  id: 'rules',
                  label: s.rules,
                  content: (
                    <RulesEditor
                      rules={profile.deckRules}
                      tags={tags}
                      onChange={(deckRules) => save({ ...latest.current, deckRules })}
                    />
                  ),
                },
                {
                  id: 'setup',
                  label: s.setup,
                  count: profile.setup.length,
                  content: (
                    <SetupEditor
                      profile={profile}
                      problems={problems}
                      onChange={(next) => save(next)}
                    />
                  ),
                },
              ]}
            />
          </div>
          <footer className={styles.panelFooter}>
            {confirming ? (
              <div className={styles.confirm} role="group" aria-label={s.deleteProfile}>
                <p>{fill(s.deleteConfirm, { name: profile.name })}</p>
                {usedBy > 0 && <p>{fill(s.deleteConfirmUsed, { n: usedBy })}</p>}
                <div className={styles.confirmActions}>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                    {s.deleteCancel}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void removeProfile()}>
                    {s.deleteYes}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 />}
                className={styles.deleteButton}
                onClick={() => setConfirming(true)}
              >
                {s.deleteProfile}
              </Button>
            )}
          </footer>
        </aside>
      </div>

      {addMenu && (
        <Menu
          label={s.addZoneMenu}
          at={addMenu}
          onClose={() => setAddMenu(null)}
          items={MAT_KINDS.map((kind) => ({
            id: kind,
            label: s.kind[kind],
            onSelect: () => add(kind),
          }))}
        />
      )}
    </main>
  );
}

/** 格線的欄數或列數：減號、數字、加號。 */
function GridStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className={styles.stepper} role="group" aria-label={label}>
      <span className={styles.stepperLabel} aria-hidden>
        {label}
      </span>
      <button
        type="button"
        className={styles.iconButton}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        aria-label={fill(s.fewer, { what: label })}
      >
        <Minus size={14} aria-hidden />
      </button>
      <span className={styles.stepperValue} aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className={styles.iconButton}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        aria-label={fill(s.more, { what: label })}
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  );
}

function ZoneInspector({
  layout,
  zone,
  onChange,
  onRemove,
}: {
  layout: Layout;
  zone: ZoneDef;
  onChange: (layout: Layout) => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState(zone.name);
  const isDeck = zone.id === layout.deckZoneId;
  const isHand = zone.kind === 'hand';
  const r = zone.rect;

  return (
    <div className={styles.form}>
      <TextInput
        label={s.zoneName}
        value={name}
        maxLength={EDITOR_LIMITS.zoneName}
        autoComplete="off"
        onChange={(e) => {
          const value = e.target.value;
          setName(value);
          if (value.trim()) onChange(updateZone(layout, zone.id, { name: value }));
        }}
        onBlur={() => setName(zone.name)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
        }}
      />

      {isHand ? (
        <div className={styles.readOnly}>
          <span className={styles.fieldLabel}>{s.zoneKind}</span>
          <span>{s.kind.hand}</span>
          <p className={styles.hint}>{s.kindHint.hand}</p>
        </div>
      ) : (
        <SelectField
          label={s.zoneKind}
          value={zone.kind}
          disabled={isDeck}
          hint={isDeck ? s.deckKindFixed : s.kindHint[zone.kind]}
          options={MAT_KINDS.map((k) => ({ value: k, label: s.kind[k] }))}
          onChange={(e) => onChange(setZoneKind(layout, zone.id, e.target.value as MatKind))}
        />
      )}

      {zone.kind === 'slots' && (
        <NumberField
          label={s.slots}
          value={zone.slots}
          min={1}
          max={EDITOR_LIMITS.slots}
          onCommit={(slots) => {
            if (slots !== undefined) onChange(updateZone(layout, zone.id, { slots }));
          }}
        />
      )}

      <fieldset className={styles.radios} disabled={isHand}>
        <legend className={styles.fieldLabel}>{s.zoneFace}</legend>
        {FACES.map((face) => (
          <label key={face} className={styles.radio}>
            <input
              type="radio"
              name={`face-${zone.id}`}
              checked={zone.face === face}
              onChange={() => onChange(updateZone(layout, zone.id, { face }))}
            />
            {s.face[face]}
          </label>
        ))}
        {isHand && <p className={styles.hint}>{s.faceHandFixed}</p>}
      </fieldset>

      {zone.kind === 'pile' && (
        <div className={styles.group}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={isDeck}
              disabled={isDeck}
              onChange={() => onChange(setDeckZone(layout, zone.id))}
            />
            {s.isDeck}
          </label>
          <p className={styles.hint}>{s.isDeckHint}</p>
        </div>
      )}

      {!isHand && (
        <div className={styles.group}>
          <p className={styles.hint}>
            {fill(s.position, { x: r.x + 1, y: r.y + 1, w: r.w, h: r.h })}
          </p>
          {r.h === 1 && <p className={styles.hint}>{s.shortZone}</p>}
          <div>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 />}
              disabled={isDeck}
              onClick={onRemove}
            >
              {s.removeZone}
            </Button>
          </div>
          {isDeck && <p className={styles.hint}>{s.removeZoneDeck}</p>}
        </div>
      )}
    </div>
  );
}

/** 組牌規則：留空的項目從物件裡拿掉，表示不檢查。 */
function withRule<K extends keyof DeckRules>(
  rules: DeckRules,
  key: K,
  value: DeckRules[K] | undefined,
): DeckRules {
  const next = { ...rules };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

function RulesEditor({
  rules,
  tags,
  onChange,
}: {
  rules: DeckRules;
  tags: string[];
  onChange: (rules: DeckRules) => void;
}) {
  return (
    <div className={styles.form}>
      <p className={styles.hint}>{s.rulesHint}</p>
      <div className={styles.pair}>
        <NumberField
          label={s.deckSize}
          value={rules.size}
          optional
          min={1}
          max={EDITOR_LIMITS.deckSize}
          placeholder={s.noCheck}
          onCommit={(size) => onChange(withRule(rules, 'size', size))}
        />
        <NumberField
          label={s.copyLimit}
          value={rules.copyLimit}
          optional
          min={1}
          max={EDITOR_LIMITS.count}
          placeholder={s.noCheck}
          onCommit={(copyLimit) => onChange(withRule(rules, 'copyLimit', copyLimit))}
        />
      </div>
      <div className={styles.group}>
        <TagInput
          label={s.exemptTags}
          value={rules.exemptTags ?? []}
          suggestions={tags}
          placeholder={zhTW.collection.tagPlaceholder}
          onChange={(list) =>
            onChange(withRule(rules, 'exemptTags', list.length > 0 ? list : undefined))
          }
        />
        <p className={styles.hint}>{s.exemptHint}</p>
      </div>
    </div>
  );
}

type StepAction = 'up' | 'down' | 'remove';

function SetupEditor({
  profile,
  problems,
  onChange,
}: {
  profile: TableProfile;
  problems: ProfileProblem[];
  onChange: (profile: TableProfile) => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const { layout, setup } = profile;
  const listRef = useRef<HTMLOListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // 上移、下移、刪除之後焦點要跟著那一步走；等新的步驟畫出來再移過去
  const pending = useRef<{ index: number; action: StepAction } | null>(null);

  useLayoutEffect(() => {
    const want = pending.current;
    if (!want) return;
    pending.current = null;
    if (setup.length === 0) {
      addRef.current?.focus();
      return;
    }
    const index = Math.min(want.index, setup.length - 1);
    const last = setup.length - 1;
    // 移到最上面或最下面時那個方向的按鈕停用了，改聚焦另一個方向
    let action = want.action;
    if (action === 'up' && index === 0) action = last > 0 ? 'down' : 'remove';
    if (action === 'down' && index === last) action = last > 0 ? 'up' : 'remove';
    listRef.current
      ?.querySelector<HTMLElement>(`[data-step="${index}"][data-action="${action}"]`)
      ?.focus();
  }, [setup]);

  function act(index: number, action: StepAction, next: TableProfile) {
    pending.current = { index, action };
    onChange(next);
  }
  const deck = layout.zones.find((z) => z.id === layout.deckZoneId)?.name ?? '';
  const hand = handZone(layout).name;
  const targets = dealTargets(layout);
  const full = setup.length >= EDITOR_LIMITS.setupSteps;

  function stepProblem(index: number): string | null {
    const problem = problems.find(
      (p) => (p.code === 'setup-zone' || p.code === 'setup-no-room') && p.step === index,
    );
    return problem ? problemText(problem, profile) : null;
  }

  function newStep(kind: SetupStep['kind']): SetupStep | null {
    if (kind === 'shuffle') return { kind };
    if (kind === 'draw') return { kind, count: 1 };
    const zone = targets[0];
    return zone ? { kind, count: 1, zoneId: zone.id, face: zone.face } : null;
  }

  return (
    <div className={styles.form}>
      <p className={styles.hint}>{s.setupHint}</p>
      {setup.length === 0 ? (
        <p className={styles.empty}>{s.setupEmpty}</p>
      ) : (
        <ol ref={listRef} className={styles.steps}>
          {setup.map((step, i) => {
            const n = i + 1;
            const problem = stepProblem(i);
            const zoneOptions = targets.some((z) => step.kind === 'deal' && z.id === step.zoneId)
              ? targets
              : [
                  ...targets,
                  ...layout.zones.filter((z) => step.kind === 'deal' && z.id === step.zoneId),
                ];
            return (
              <li key={i} className={[styles.step, problem ? styles.stepBad : ''].join(' ')}>
                <span className={styles.stepNo} aria-hidden>
                  {n}
                </span>
                <div className={styles.stepBody} role="group" aria-label={fill(s.stepLabel, { n })}>
                  {step.kind === 'shuffle' && (
                    <span className={styles.stepText}>{fill(s.stepShuffle, { deck })}</span>
                  )}
                  {step.kind === 'draw' && (
                    <span className={styles.stepLine}>
                      <span className={styles.stepText}>{s.stepDrawBefore}</span>
                      <NumberField
                        label={fill(s.stepCount, { n })}
                        hideLabel
                        value={step.count}
                        min={1}
                        max={EDITOR_LIMITS.count}
                        className={styles.count}
                        onCommit={(count) => {
                          if (count !== undefined)
                            onChange(updateStep(profile, i, { ...step, count }));
                        }}
                      />
                      <span className={styles.stepText}>{fill(s.stepDrawAfter, { hand })}</span>
                    </span>
                  )}
                  {step.kind === 'deal' && (
                    <>
                      <span className={styles.stepLine}>
                        <span className={styles.stepText}>{fill(s.stepDealBefore, { deck })}</span>
                        <NumberField
                          label={fill(s.stepCount, { n })}
                          hideLabel
                          value={step.count}
                          min={1}
                          max={EDITOR_LIMITS.count}
                          className={styles.count}
                          onCommit={(count) => {
                            if (count !== undefined)
                              onChange(updateStep(profile, i, { ...step, count }));
                          }}
                        />
                        <span className={styles.stepText}>{s.stepDealAfter}</span>
                      </span>
                      <span className={styles.stepLine}>
                        <SelectField
                          label={fill(s.stepZone, { n })}
                          hideLabel
                          className={styles.grow}
                          value={step.zoneId}
                          options={zoneOptions.map((z) => ({ value: z.id, label: z.name }))}
                          onChange={(e) =>
                            onChange(updateStep(profile, i, { ...step, zoneId: e.target.value }))
                          }
                        />
                        <SelectField
                          label={fill(s.stepFace, { n })}
                          hideLabel
                          className={styles.grow}
                          value={step.face}
                          options={FACES.map((f) => ({ value: f, label: s.faceShort[f] }))}
                          onChange={(e) =>
                            onChange(
                              updateStep(profile, i, { ...step, face: e.target.value as Face }),
                            )
                          }
                        />
                      </span>
                    </>
                  )}
                  {problem && <p className={styles.stepError}>{problem}</p>}
                </div>
                <div className={styles.stepActions}>
                  <button
                    type="button"
                    className={styles.iconButton}
                    disabled={i === 0}
                    data-step={i}
                    data-action="up"
                    onClick={() => act(i - 1, 'up', moveStep(profile, i, -1))}
                    aria-label={fill(s.stepUp, { n })}
                  >
                    <ArrowUp size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    disabled={i === setup.length - 1}
                    data-step={i}
                    data-action="down"
                    onClick={() => act(i + 1, 'down', moveStep(profile, i, 1))}
                    aria-label={fill(s.stepDown, { n })}
                  >
                    <ArrowDown size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    data-step={i}
                    data-action="remove"
                    onClick={() => act(i, 'remove', removeStep(profile, i))}
                    aria-label={fill(s.stepRemove, { n })}
                  >
                    <Trash2 size={14} aria-hidden />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className={styles.group}>
        <div>
          <Button
            ref={addRef}
            size="sm"
            icon={<Plus />}
            aria-haspopup="menu"
            disabled={full}
            onClick={(e) => setMenu(menuAt(e))}
          >
            {s.addStep}
          </Button>
        </div>
        {full && (
          <p className={styles.hint}>{fill(s.stepsFull, { n: EDITOR_LIMITS.setupSteps })}</p>
        )}
        {targets.length === 0 && <p className={styles.hint}>{s.noDealTargets}</p>}
      </div>
      {menu && (
        <Menu
          label={s.addStepMenu}
          at={menu}
          onClose={() => setMenu(null)}
          items={(['shuffle', 'draw', 'deal'] as const).map((kind) => ({
            id: kind,
            label: s.stepKind[kind],
            disabled: kind === 'deal' && targets.length === 0,
            onSelect: () => {
              const step = newStep(kind);
              if (step) onChange(addStep(profile, step));
            },
          }))}
        />
      )}
    </div>
  );
}
