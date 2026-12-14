import { Children, cloneElement, createContext, isValidElement, useCallback, useContext, useRef, useState } from 'react';
import type { FormEvent, ReactElement, ReactNode } from 'react';
import { cn } from './cn';

export interface Rule {
  required?: boolean; message?: string; type?: 'email'; min?: number; max?: number; len?: number;
  pattern?: RegExp; whitespace?: boolean;
  /** Return an error message, or undefined when valid. */
  validator?: (value: unknown) => string | undefined;
}

type Values = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface FormApi<T extends Values = Values> {
  values: Partial<T>;
  errors: Record<string, string>;
  getFieldsValue: () => Partial<T>;
  setFieldValue: <K extends keyof T>(name: K, value: T[K] | undefined) => void;
  setFieldsValue: (patch: Partial<T>) => void;
  /** Restore the initial value of the given fields (or all fields). */
  resetFields: (names?: (keyof T)[]) => void;
  /** Runs every registered rule; returns true when the form is valid. */
  validate: () => boolean;
  _rules: React.MutableRefObject<Record<string, Rule[]>>;
}

/** Holds form values and validation errors. Read live values from form.values (replaces Form.useWatch). */
export function useForm<T extends Values = Values>(initial: Partial<T> = {}): FormApi<T> {
  const initialRef = useRef(initial);
  const [values, setValues] = useState<Partial<T>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const live = useRef<Partial<T>>(initial);
  const rules = useRef<Record<string, Rule[]>>({});

  const commit = useCallback((next: Partial<T>) => { live.current = next; setValues(next); }, []);
  const clearErrors = useCallback((names: string[]) => setErrors(e => {
    if (!names.some(n => n in e)) return e;
    const next = { ...e }; names.forEach(n => delete next[n]); return next;
  }), []);

  const setFieldValue: FormApi<T>['setFieldValue'] = useCallback((name, value) => {
    commit({ ...live.current, [name]: value }); clearErrors([String(name)]);
  }, [commit, clearErrors]);
  const setFieldsValue = useCallback((patch: Partial<T>) => {
    commit({ ...live.current, ...patch }); clearErrors(Object.keys(patch));
  }, [commit, clearErrors]);
  const resetFields = useCallback((names?: (keyof T)[]) => {
    if (!names) { commit({ ...initialRef.current }); setErrors({}); return; }
    const next = { ...live.current };
    names.forEach(n => { next[n] = initialRef.current[n]; });
    commit(next); clearErrors(names.map(String));
  }, [commit, clearErrors]);
  const validate = useCallback(() => {
    const found: Record<string, string> = {};
    for (const [name, list] of Object.entries(rules.current)) {
      const message = firstError(live.current[name], list);
      if (message) found[name] = message;
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  }, []);

  return { values, errors, getFieldsValue: () => live.current, setFieldValue, setFieldsValue, resetFields, validate, _rules: rules };
}

function firstError(value: unknown, list: Rule[]): string | undefined {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value);
  for (const r of list) {
    const empty = value === undefined || value === null || text === '' || (r.whitespace && text.trim() === '');
    if (r.required && empty) return r.message ?? 'This field is required';
    if (empty) continue;
    if (r.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return r.message ?? 'Enter a valid email address';
    if (r.min !== undefined && text.length < r.min) return r.message ?? `Use at least ${r.min} characters`;
    if (r.max !== undefined && text.length > r.max) return r.message ?? `Use at most ${r.max} characters`;
    if (r.len !== undefined && text.length !== r.len) return r.message ?? `Enter exactly ${r.len} characters`;
    if (r.pattern && !r.pattern.test(text)) return r.message ?? 'Invalid format';
    const custom = r.validator?.(value);
    if (custom) return custom;
  }
  return undefined;
}

const FormContext = createContext<FormApi | null>(null);

/** Form wrapper: validates on submit, then calls onFinish with the current values. */
export function Form<T extends Values>({ form, onFinish, layout = 'vertical', className, children }: {
  form: FormApi<T>; onFinish?: (values: Partial<T>) => unknown; layout?: 'vertical' | 'inline'; className?: string; children: ReactNode;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form.validate()) void onFinish?.(form.getFieldsValue());
  };
  return <FormContext.Provider value={form as unknown as FormApi}>
    <form noValidate onSubmit={submit}
      className={cn(layout === 'inline' ? 'flex flex-wrap items-end gap-x-4 gap-y-4' : 'space-y-4', className)}>
      {children}
    </form>
  </FormContext.Provider>;
}

/**
 * Label + control wrapper. With `name`, it injects value/onChange/invalid into its single child and
 * shows the field's validation error. Use valuePropName="checked" for Checkbox and Switch.
 */
export function FormItem({ label, name, rules, required, valuePropName = 'value', help, tooltip, className, children }: {
  label?: ReactNode; name?: string; rules?: Rule[]; required?: boolean; valuePropName?: 'value' | 'checked';
  help?: ReactNode; tooltip?: string; className?: string; children: ReactNode;
}) {
  const form = useContext(FormContext);
  if (form && name) form._rules.current[name] = rules ?? [];
  const error = name ? form?.errors[name] : undefined;
  const id = name ? `field-${name}` : undefined;
  const isRequired = required ?? rules?.some(r => r.required);

  let control = children;
  if (form && name) {
    const only = Children.only(children);
    if (isValidElement(only)) {
      control = cloneElement(only as ReactElement<Record<string, unknown>>, {
        id, invalid: !!error, [valuePropName]: form.values[name],
        onChange: (v: unknown) => form.setFieldValue(name, v),
      });
    }
  }
  return <div className={cn('min-w-0', className)}>
    {label && <label htmlFor={id} title={tooltip} className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
      {label}{isRequired && <span className="ml-0.5 text-error-500">*</span>}
    </label>}
    {control}
    {error ? <p role="alert" className="mt-1.5 text-theme-xs text-error-500">{error}</p>
      : help && <p className="mt-1.5 text-theme-xs text-gray-500 dark:text-gray-400">{help}</p>}
  </div>;
}
