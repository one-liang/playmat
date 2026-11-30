import { useState } from 'react';
import { fill } from '../strings/format';
import { zhTW } from '../strings/zh-TW';
import { TextInput } from './TextField';

export interface NumberFieldProps {
  label: string;
  hideLabel?: boolean;
  /** undefined 表示空白；只有 optional 的欄位可以空白。 */
  value: number | undefined;
  min: number;
  max: number;
  /** 空白也算合格（例如組牌規則留空就不檢查）。 */
  optional?: boolean;
  /** 輸入合格的整數（或 optional 欄位清空）時馬上呼叫。 */
  onCommit: (value: number | undefined) => void;
  placeholder?: string;
  hint?: string;
  className?: string;
}

const show = (value: number | undefined) => (value === undefined ? '' : String(value));

/**
 * 整數欄位：輸入合格的整數就馬上存檔，不合格時標出錯誤、不存；
 * 離開欄位時改回目前存的值。
 */
export function NumberField({
  label,
  hideLabel,
  value,
  min,
  max,
  optional = false,
  onCommit,
  placeholder,
  hint,
  className,
}: NumberFieldProps) {
  const [text, setText] = useState(() => show(value));
  const [shown, setShown] = useState(value);
  // 外面的值變了（例如換了選取的區域）就跟著換
  if (value !== shown) {
    setShown(value);
    setText(show(value));
  }

  const trimmed = text.trim();
  const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
  const valid = trimmed === '' ? optional : parsed >= min && parsed <= max;

  return (
    <TextInput
      label={label}
      hideLabel={hideLabel}
      className={className}
      inputMode="numeric"
      autoComplete="off"
      value={text}
      placeholder={placeholder}
      invalid={!valid}
      hint={valid ? hint : fill(zhTW.profiles.numberRange, { min, max })}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        const t = next.trim();
        if (t === '' && optional) {
          setShown(undefined);
          onCommit(undefined);
        } else if (/^\d+$/.test(t) && Number(t) >= min && Number(t) <= max) {
          setShown(Number(t));
          onCommit(Number(t));
        }
      }}
      onBlur={() => setText(show(value))}
    />
  );
}
