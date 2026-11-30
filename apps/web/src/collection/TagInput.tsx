import { useId, useState, type KeyboardEvent } from 'react';
import { zhTW } from '../strings/zh-TW';
import { Chip } from '../ui/Chip';
import { normalizeTags } from './text';
import styles from './TagInput.module.css';

export interface TagInputProps {
  label: string;
  value: string[];
  onChange: (tags: string[]) => void;
  /** 輸入時的建議，通常是收藏裡已有的標籤。 */
  suggestions?: string[];
  placeholder?: string;
}

/** 標籤輸入：Enter、逗號或頓號加入，輸入框空的時候按退格刪掉最後一個。 */
export function TagInput({ label, value, onChange, suggestions = [], placeholder }: TagInputProps) {
  const id = useId();
  const [draft, setDraft] = useState('');

  function commit(text = draft) {
    const parts = text.split(/[,，、]/);
    const next = normalizeTags([...value, ...parts]);
    setDraft('');
    if (next.length !== value.length) onChange(next);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' || e.key === ',' || e.key === '、') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  const unused = suggestions.filter((t) => !value.includes(t));
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.box}>
        {value.map((tag) => (
          <Chip
            key={tag}
            size="sm"
            onRemove={() => onChange(value.filter((t) => t !== tag))}
            removeLabel={zhTW.ui.remove.replace('{name}', tag)}
          >
            {tag}
          </Chip>
        ))}
        <input
          id={id}
          className={styles.input}
          value={draft}
          list={unused.length > 0 ? `${id}-list` : undefined}
          placeholder={value.length === 0 ? placeholder : undefined}
          onChange={(e) => {
            const text = e.target.value;
            if (/[,，、]/.test(text)) commit(text);
            else setDraft(text);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (draft.trim()) commit();
          }}
        />
        {unused.length > 0 && (
          <datalist id={`${id}-list`}>
            {unused.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        )}
      </div>
    </div>
  );
}
