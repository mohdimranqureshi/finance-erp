import { useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent, ReactNode } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { cn } from './cn';

/** Props that <FormItem name="…"> injects into its single child. */
interface Injected { id?: string; invalid?: boolean }

const CONTROL = 'w-full rounded-lg border border-gray-300 bg-transparent text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800 dark:disabled:bg-gray-800';
const INVALID = 'border-error-500 focus:border-error-300 focus:ring-error-500/10 dark:border-error-500';
const SIZE = { sm: 'h-9 px-3', md: 'h-11 px-4' };

export interface InputProps extends Injected {
  value?: string; onChange?: (value: string) => void; type?: string; placeholder?: string; disabled?: boolean;
  maxLength?: number; autoFocus?: boolean; autoComplete?: string; required?: boolean; readOnly?: boolean;
  size?: 'sm' | 'md'; className?: string; prefix?: ReactNode; suffix?: ReactNode; name?: string;
  onEnter?: () => void; 'aria-label'?: string;
}

/** Text input. onChange receives the string value, not the DOM event. */
export function Input({ value, onChange, size = 'md', className, invalid, prefix, suffix, onEnter, ...rest }: InputProps) {
  const input = <input {...rest} value={value ?? ''} onChange={e => onChange?.(e.target.value)}
    onKeyDown={onEnter ? (e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } }) : undefined}
    className={cn(CONTROL, SIZE[size], prefix && 'pl-11', suffix && 'pr-11', invalid && INVALID, !prefix && !suffix && className)} />;
  if (!prefix && !suffix) return input;
  return <div className={cn('relative', className)}>
    {prefix && <span className="pointer-events-none absolute inset-y-0 left-0 flex w-11 items-center justify-center text-gray-400 [&_svg]:size-4">{prefix}</span>}
    {input}
    {suffix && <span className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400 [&_svg]:size-4">{suffix}</span>}
  </div>;
}

export function PasswordInput({ className, ...rest }: Omit<InputProps, 'type' | 'suffix'>) {
  const [show, setShow] = useState(false);
  return <Input {...rest} type={show ? 'text' : 'password'} className={className}
    suffix={<button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}
      className="flex size-full items-center justify-center hover:text-gray-600">
      {show ? <EyeOff /> : <Eye />}
    </button>} />;
}

export function TextArea({ value, onChange, rows = 3, className, invalid, placeholder, disabled, maxLength, id }: Injected & {
  value?: string; onChange?: (value: string) => void; rows?: number; className?: string; placeholder?: string; disabled?: boolean; maxLength?: number;
}) {
  return <textarea id={id} rows={rows} value={value ?? ''} placeholder={placeholder} disabled={disabled} maxLength={maxLength}
    onChange={e => onChange?.(e.target.value)} className={cn(CONTROL, 'px-4 py-2.5', invalid && INVALID, className)} />;
}

export interface InputNumberProps extends Injected {
  value?: number | string | null; onChange?: (value: number | string | undefined) => void;
  min?: number | string; max?: number | string; step?: number | string; placeholder?: string; disabled?: boolean;
  /** Emit the raw string (keeps exact decimals) instead of a number. */
  stringMode?: boolean; className?: string; size?: 'sm' | 'md';
}

/** Numeric input. Empty input emits undefined. */
export function InputNumber({ value, onChange, stringMode, className, invalid, size = 'md', step = 'any', ...rest }: InputNumberProps) {
  return <input {...rest} step={step} type="number" inputMode="decimal" value={value ?? ''}
    onChange={e => { const raw = e.target.value; onChange?.(raw === '' ? undefined : stringMode ? raw : Number(raw)); }}
    className={cn(CONTROL, SIZE[size], invalid && INVALID, className)} />;
}

/** Date input; value and onChange use YYYY-MM-DD strings. */
export function DateInput({ value, onChange, className, invalid, size = 'md', ...rest }: Injected & {
  value?: string; onChange?: (value: string) => void; min?: string; max?: string; disabled?: boolean; className?: string; size?: 'sm' | 'md';
}) {
  return <input {...rest} type="date" value={value ?? ''} onChange={e => onChange?.(e.target.value)}
    className={cn(CONTROL, SIZE[size], invalid && INVALID, className)} />;
}

export interface SelectOption<V extends string | number = string | number> { value: V; label: ReactNode; disabled?: boolean }

const CHEVRON = "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 fill=%22none%22 viewBox=%220 0 20 20%22><path stroke=%22%23667085%22 stroke-width=%221.6%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22 d=%22m5 7.5 5 5 5-5%22/></svg>')]";

/** Native select styled like TailAdmin's Select. onChange receives the option's original value (string or number). */
export function Select<V extends string | number>({ value, onChange, options, placeholder, disabled, className, invalid, id, size = 'md', allowClear = false }: Injected & {
  value?: V | null; onChange?: (value: V | undefined) => void; options: SelectOption<V>[]; placeholder?: string; disabled?: boolean;
  className?: string; size?: 'sm' | 'md'; allowClear?: boolean;
}) {
  const hasValue = value !== undefined && value !== null && value !== '';
  return <select id={id} disabled={disabled} value={hasValue ? String(value) : ''}
    onChange={e => { const o = options.find(x => String(x.value) === e.target.value); onChange?.(o?.value); }}
    className={cn(CONTROL, SIZE[size], 'appearance-none bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-10', CHEVRON,
      !hasValue && 'text-gray-400', invalid && INVALID, className)}>
    {(placeholder !== undefined || allowClear || !hasValue) && <option value="">{placeholder ?? 'Select'}</option>}
    {options.map(o => <option key={String(o.value)} value={String(o.value)} disabled={o.disabled} className="text-gray-800">
      {typeof o.label === 'string' || typeof o.label === 'number' ? o.label : String(o.value)}
    </option>)}
  </select>;
}

export function Checkbox({ checked, onChange, disabled, children, id, className }: Injected & {
  checked?: boolean; onChange?: (checked: boolean) => void; disabled?: boolean; children?: ReactNode; className?: string;
}) {
  return <label className={cn('inline-flex cursor-pointer select-none items-center gap-3 text-sm text-gray-700 dark:text-gray-400', disabled && 'cursor-not-allowed opacity-60', className)}>
    <span className="relative flex size-5 shrink-0 items-center justify-center">
      <input id={id} type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange?.(e.target.checked)}
        className="peer size-5 cursor-[inherit] appearance-none rounded-md border-[1.25px] border-gray-300 checked:border-brand-500 checked:bg-brand-500 focus-visible:shadow-focus-ring dark:border-gray-700" />
      <Check className="pointer-events-none absolute size-3.5 text-white opacity-0 peer-checked:opacity-100" strokeWidth={3} />
    </span>
    {children}
  </label>;
}

export function Switch({ checked, onChange, disabled, id, label }: Injected & {
  checked?: boolean; onChange?: (checked: boolean) => void; disabled?: boolean; label?: string;
}) {
  return <button id={id} type="button" role="switch" aria-checked={!!checked} aria-label={label} disabled={disabled}
    onClick={() => onChange?.(!checked)}
    className={cn('relative inline-block h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-60 focus-visible:shadow-focus-ring', checked ? 'bg-brand-500' : 'bg-gray-200 dark:bg-white/10')}>
    <span className={cn('absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-theme-sm transition', checked && 'translate-x-5')} />
  </button>;
}

/** Segmented toggle group (replaces Radio.Group with button style). */
export function RadioGroup<V extends string | number>({ value, onChange, options, size = 'md', className, disabled }: {
  value?: V; onChange?: (value: V) => void; options: { value: V; label: ReactNode }[]; size?: 'sm' | 'md'; className?: string; disabled?: boolean;
}) {
  return <div role="radiogroup" className={cn('inline-flex gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-900', className)}>
    {options.map(o => <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} disabled={disabled}
      onClick={() => onChange?.(o.value)}
      className={cn('rounded-md font-medium transition disabled:opacity-60', size === 'sm' ? 'px-3 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        o.value === value ? 'bg-white text-gray-900 shadow-theme-xs dark:bg-white/[0.03] dark:text-white' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400')}>
      {o.label}
    </button>)}
  </div>;
}

/** One-time-code input: one box per digit, with paste and backspace support. */
export function OtpInput({ length = 6, value, onChange, autoFocus }: { length?: number; value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');
  const set = (i: number, d: string) => { const next = digits.slice(); next[i] = d; onChange(next.join('')); };
  const key = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus();
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!text) return;
    e.preventDefault(); onChange(text); refs.current[Math.min(text.length, length - 1)]?.focus();
  };
  return <div className="flex gap-2">
    {digits.map((d, i) => <input key={i} ref={el => { refs.current[i] = el; }} value={d} inputMode="numeric" maxLength={1}
      autoFocus={autoFocus && i === 0} aria-label={`Digit ${i + 1}`} autoComplete="one-time-code"
      onChange={e => { const c = e.target.value.replace(/\D/g, '').slice(-1); set(i, c); if (c && i < length - 1) refs.current[i + 1]?.focus(); }}
      onKeyDown={e => key(i, e)} onPaste={paste}
      className={cn(CONTROL, 'h-12 w-full min-w-0 px-0 text-center text-lg font-medium')} />)}
  </div>;
}
