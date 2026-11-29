import { ChevronDown } from 'lucide-react';
import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import styles from './TextField.module.css';

interface FieldProps {
  label: string;
  /** 標籤只給螢幕報讀，畫面上不顯示。 */
  hideLabel?: boolean;
  /** 欄位下方的說明或錯誤。 */
  hint?: ReactNode;
  invalid?: boolean;
}

export interface TextInputProps extends FieldProps, InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode;
}

export function TextInput({
  label,
  hideLabel,
  hint,
  invalid,
  icon,
  className,
  id,
  ...rest
}: TextInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
      </label>
      <div className={styles.control}>
        {icon && (
          <span className={styles.icon} aria-hidden>
            {icon}
          </span>
        )}
        <input
          id={inputId}
          className={[styles.input, icon ? styles.withIcon : ''].join(' ')}
          aria-invalid={invalid || undefined}
          aria-describedby={hintId}
          {...rest}
        />
      </div>
      {hint && (
        <p id={hintId} className={invalid ? styles.error : styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}

export interface TextAreaProps extends FieldProps, TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function TextArea({
  label,
  hideLabel,
  hint,
  invalid,
  className,
  id,
  ...rest
}: TextAreaProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
      </label>
      <textarea
        id={inputId}
        className={[styles.input, styles.textarea].join(' ')}
        aria-invalid={invalid || undefined}
        aria-describedby={hintId}
        {...rest}
      />
      {hint && (
        <p id={hintId} className={invalid ? styles.error : styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}

export interface SelectFieldProps extends FieldProps, SelectHTMLAttributes<HTMLSelectElement> {
  /** disabled 的選項當作提示文字，例如「選擇牌組」。 */
  options: { value: string; label: string; disabled?: boolean }[];
}

export function SelectField({
  label,
  hideLabel,
  hint,
  invalid,
  className,
  id,
  options,
  ...rest
}: SelectFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
      </label>
      <div className={styles.control}>
        <select
          id={inputId}
          className={[styles.input, styles.select].join(' ')}
          aria-invalid={invalid || undefined}
          aria-describedby={hintId}
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} className={styles.chevron} aria-hidden />
      </div>
      {hint && (
        <p id={hintId} className={invalid ? styles.error : styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
