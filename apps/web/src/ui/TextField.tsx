import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/*
 * 有標籤和說明的欄位，底層是 shadcn 的 Label、Input、Textarea、NativeSelect。
 * 說明文字接在 aria-describedby，錯誤時改成錯誤色並標上 aria-invalid。
 */

interface FieldProps {
  label: string;
  /** 標籤只給螢幕報讀，畫面上不顯示。 */
  hideLabel?: boolean;
  /** 欄位下方的說明或錯誤。 */
  hint?: ReactNode;
  invalid?: boolean;
}

function Field({
  label,
  hideLabel,
  hint,
  invalid,
  inputId,
  className,
  children,
}: FieldProps & { inputId: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <Label htmlFor={inputId} className={cn(hideLabel && 'visually-hidden')}>
        {label}
      </Label>
      {children}
      {hint && (
        <p
          id={`${inputId}-hint`}
          className={cn('text-xs', invalid ? 'text-destructive-text' : 'text-muted-foreground')}
        >
          {hint}
        </p>
      )}
    </div>
  );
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
  return (
    <Field {...{ label, hideLabel, hint, invalid, inputId, className }}>
      <div className="relative flex items-center">
        {icon && (
          <span
            className="pointer-events-none absolute left-3 inline-flex text-faint [&_svg]:size-4"
            aria-hidden
          >
            {icon}
          </span>
        )}
        <Input
          id={inputId}
          className={cn(icon && 'pl-[calc(0.75rem+16px+0.5rem)]')}
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
          {...rest}
        />
      </div>
    </Field>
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
  return (
    <Field {...{ label, hideLabel, hint, invalid, inputId, className }}>
      <Textarea
        id={inputId}
        aria-invalid={invalid || undefined}
        aria-describedby={hint ? `${inputId}-hint` : undefined}
        {...rest}
      />
    </Field>
  );
}

export interface SelectFieldProps
  extends FieldProps, Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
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
  return (
    <Field {...{ label, hideLabel, hint, invalid, inputId, className }}>
      <NativeSelect
        id={inputId}
        aria-invalid={invalid || undefined}
        aria-describedby={hint ? `${inputId}-hint` : undefined}
        {...rest}
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}
