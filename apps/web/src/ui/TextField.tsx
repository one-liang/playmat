import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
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
