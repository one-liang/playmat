import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { TextArea, TextInput } from '../ui/TextField';
import { useToast } from '../ui/toast-context';
import { CardImage } from './CardImage';
import { useCollection } from './collection-context';
import { TagInput } from './TagInput';
import type { CardRecord } from './types';
import styles from './CardDialog.module.css';

const s = zhTW.collection;

export interface CardDialogProps {
  /** 目前篩選後的卡片，左右鍵在這些卡片之間切換。 */
  cards: CardRecord[];
  cardId: string | null;
  onNavigate: (cardId: string) => void;
  onClose: () => void;
  allTags: string[];
}

/** 放大檢視卡圖，同時可以改卡名、標籤、備註。改完離開欄位就存檔。 */
export function CardDialog({ cards, cardId, onNavigate, onClose, allTags }: CardDialogProps) {
  const index = cards.findIndex((c) => c.id === cardId);
  const card = index >= 0 ? cards[index] : undefined;

  function go(step: number) {
    const target = cards[index + step];
    if (target) onNavigate(target.id);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDialogElement>) {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea')) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else return;
    e.preventDefault();
  }

  return (
    <Dialog
      open={card !== undefined}
      title={card?.name ?? ''}
      onClose={onClose}
      size="lg"
      onKeyDown={onKeyDown}
      actions={
        card && (
          <div className={styles.nav}>
            <Button
              size="sm"
              variant="ghost"
              icon={<ChevronLeft />}
              disabled={index <= 0}
              onClick={() => go(-1)}
            >
              {s.prev}
            </Button>
            <span className={styles.position}>
              {fill(s.position, { i: index + 1, n: cards.length })}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={index >= cards.length - 1}
              onClick={() => go(1)}
            >
              {s.next}
              <ChevronRight size={16} aria-hidden className={styles.trailingIcon} />
            </Button>
          </div>
        )
      }
    >
      {card && <CardEditor key={card.id} card={card} allTags={allTags} onDeleted={onClose} />}
    </Dialog>
  );
}

function CardEditor({
  card,
  allTags,
  onDeleted,
}: {
  card: CardRecord;
  allTags: string[];
  onDeleted: () => void;
}) {
  const { updateCard, deleteCard, decks } = useCollection();
  const usedIn = decks.filter((d) => d.cards.some((c) => c.cardId === card.id)).length;
  const toast = useToast();
  const [name, setName] = useState(card.name);
  const [note, setNote] = useState(card.note);
  // 標籤先改畫面上的，存檔在背景進行，連續加好幾個也不會互相蓋掉
  const [tags, setTags] = useState(card.tags);
  const [nameReset, setNameReset] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function save(patch: Parameters<typeof updateCard>[1]) {
    await updateCard(card.id, patch);
    setSaved(true);
  }

  function saveName() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(card.name);
      setNameReset(true);
      return;
    }
    setNameReset(false);
    if (trimmed !== card.name) void save({ name: trimmed });
  }

  async function remove() {
    await deleteCard(card.id);
    toast({ message: fill(s.deleted, { name: card.name }) });
    onDeleted();
  }

  return (
    <div className={styles.layout}>
      <CardImage
        imageId={card.imageId}
        alt={fill(s.imageAlt, { name: card.name })}
        className={styles.image}
      />
      <div className={styles.form}>
        <TextInput
          label={s.name}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          onBlur={saveName}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
          }}
          hint={nameReset ? s.nameEmpty : undefined}
          invalid={nameReset}
          autoComplete="off"
        />
        <TagInput
          label={s.tags}
          value={tags}
          onChange={(next) => {
            setTags(next);
            void save({ tags: next });
          }}
          suggestions={allTags}
          placeholder={s.tagPlaceholder}
        />
        <TextArea
          label={s.note}
          value={note}
          placeholder={s.notePlaceholder}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
          onBlur={() => {
            if (note.trim() !== card.note) void save({ note });
          }}
          rows={4}
        />
        <p className={styles.saved} aria-live="polite">
          {saved && s.saved}
        </p>
        <div className={styles.danger}>
          {confirming ? (
            <div className={styles.confirm} role="group" aria-label={s.deleteCard}>
              <p>
                {s.deleteConfirm}
                {usedIn > 0 && <> {fill(s.deleteConfirmUsed, { n: usedIn })}</>}
              </p>
              <div className={styles.confirmActions}>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                  {s.deleteCancel}
                </Button>
                <Button size="sm" variant="danger" onClick={() => void remove()}>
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
              {s.deleteCard}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
