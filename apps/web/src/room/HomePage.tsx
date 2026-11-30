import { normalizeRoomCode, PROTOCOL_VERSION, type TableProfile } from '@playmat/table-core';
import { ArrowRight, Plus, WifiOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { TopBar } from '../app/TopBar';
import { findProfile } from '../profiles/builtin';
import { useProfiles } from '../profiles/useProfiles';
import { useOnline } from '../pwa/status';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Hint } from '../ui/Hint';
import { SelectField, TextInput } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { createRoom } from './api';
import { lastNickname, recentRooms, rememberNickname, saveCredential } from './credentials';
import styles from './HomePage.module.css';

const h = zhTW.home;

const WELCOME_STEPS = [
  { key: 'collection', href: '#/collection' },
  { key: 'decks', href: '#/decks' },
  { key: 'play', href: '#/play' },
  // 開房間就在這一頁，不用連結
  { key: 'online', href: null },
] as const;

/** 首頁：開房間、用代碼加入房間、回到最近的房間。 */
export function HomePage({ profiles: given }: { profiles?: readonly TableProfile[] }) {
  const all = useProfiles();
  const profiles = given ?? all;
  const toast = useToast();
  const online = useOnline();
  const [name, setName] = useState(lastNickname);
  const [nameError, setNameError] = useState(false);
  const [profileId, setProfileId] = useState(profiles[0]!.id);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [recent] = useState(() => recentRooms().slice(0, 3));

  async function create(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(true);
      return;
    }
    setCreating(true);
    const result = await createRoom({ name: trimmed, profile: findProfile(profileId, profiles) });
    setCreating(false);
    if (!result.ok) {
      if (result.error === 'bad-name') setNameError(true);
      else
        toast({
          tone: 'error',
          message:
            result.error === 'unavailable'
              ? h.createUnavailable
              : result.error === 'network'
                ? h.networkError
                : h.createFailed,
        });
      return;
    }
    const { code: created, seat, token } = result.data;
    saveCredential(created, seat, token);
    rememberNickname(trimmed);
    window.location.hash = `#/room/${created}`;
  }

  function join(e: FormEvent) {
    e.preventDefault();
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      setCodeError(true);
      return;
    }
    window.location.hash = `#/room/${normalized}`;
  }

  return (
    <>
      <TopBar current="online" />
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.name} tabIndex={-1}>
            {zhTW.app.name}
          </h1>
          <p className={styles.tagline}>{h.tagline}</p>
        </header>

        <Hint id="welcome" title={zhTW.hints.welcomeTitle} className={styles.welcome}>
          <ol className={styles.steps}>
            {WELCOME_STEPS.map(({ key, href }) => (
              <li key={key}>
                {href ? (
                  <a href={href}>{zhTW.nav[key]}</a>
                ) : (
                  <span className={styles.stepName}>{zhTW.nav[key]}</span>
                )}
                <span>{zhTW.hints.welcomeSteps[key]}</span>
              </li>
            ))}
          </ol>
        </Hint>

        {!online && (
          <section className={styles.offline} role="status" aria-labelledby="offline-title">
            <WifiOff size={20} className={styles.offlineIcon} aria-hidden />
            <div>
              <h2 id="offline-title" className={styles.offlineTitle}>
                {zhTW.pwa.offlineTitle}
              </h2>
              <p className={styles.offlineBody}>{zhTW.pwa.offlineBody}</p>
            </div>
          </section>
        )}

        <div className={styles.columns}>
          <form
            className={styles.panel}
            onSubmit={create}
            aria-labelledby="create-title"
            noValidate
          >
            <h2 id="create-title" className={styles.panelTitle}>
              {h.createTitle}
            </h2>
            <p className={styles.panelIntro}>{h.createIntro}</p>
            <TextInput
              label={h.nickname}
              value={name}
              maxLength={20}
              autoComplete="nickname"
              invalid={nameError}
              hint={nameError ? zhTW.room.nameInvalid : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(false);
              }}
            />
            {profiles.length > 1 && (
              <SelectField
                label={h.profile}
                value={profileId}
                onChange={(e) => setProfileId(e.target.value)}
                options={profiles.map((p) => ({ value: p.id, label: p.name }))}
              />
            )}
            <div className={styles.actions}>
              <Button
                type="submit"
                variant="primary"
                icon={<Plus size={16} />}
                loading={creating}
                disabled={!online}
              >
                {h.create}
              </Button>
            </div>
          </form>

          <div className={styles.side}>
            <form className={styles.panel} onSubmit={join} aria-labelledby="join-title" noValidate>
              <h2 id="join-title" className={styles.panelTitle}>
                {h.joinTitle}
              </h2>
              <p className={styles.panelIntro}>{h.joinIntro}</p>
              <TextInput
                label={h.code}
                value={code}
                placeholder={h.codePlaceholder}
                maxLength={12}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className={styles.codeField}
                invalid={codeError}
                hint={codeError ? h.badCode : undefined}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeError(false);
                }}
              />
              <div className={styles.actions}>
                <Button type="submit" icon={<ArrowRight size={16} />} disabled={!online}>
                  {h.join}
                </Button>
              </div>
            </form>

            {recent.length > 0 && (
              <section className={styles.recent} aria-labelledby="recent-title">
                <h2 id="recent-title" className={styles.recentTitle}>
                  {h.recentTitle}
                </h2>
                <ul className={styles.recentList}>
                  {recent.map((c) => (
                    <li key={c}>
                      <a className={styles.recentLink} href={`#/room/${c}`}>
                        {fill(h.recentRoom, { code: c })}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>

        <footer className={styles.footer}>
          <span>{fill(zhTW.app.protocolVersion, { n: PROTOCOL_VERSION })}</span>
          <a className={styles.footerLink} href="#/components">
            {zhTW.gallery.open}
          </a>
        </footer>
      </main>
    </>
  );
}
