import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Inbox, Loader2, XCircle } from 'lucide-react';
import { cn } from './cn';

type Tone = 'info' | 'success' | 'warning' | 'error';

const ALERT: Record<Tone, { box: string; icon: ReactNode }> = {
  info: { box: 'border-blue-light-500 bg-blue-light-50 dark:border-blue-light-500/30 dark:bg-blue-light-500/15', icon: <Info className="size-5 text-blue-light-500" /> },
  success: { box: 'border-success-500 bg-success-50 dark:border-success-500/30 dark:bg-success-500/15', icon: <CheckCircle2 className="size-5 text-success-500" /> },
  warning: { box: 'border-warning-500 bg-warning-50 dark:border-warning-500/30 dark:bg-warning-500/15', icon: <AlertTriangle className="size-5 text-warning-500" /> },
  error: { box: 'border-error-500 bg-error-50 dark:border-error-500/30 dark:bg-error-500/15', icon: <XCircle className="size-5 text-error-500" /> },
};

/** Inline message box. Provide `message` (heading) and optional `description`, or just children. */
export function Alert({ type, kind, message, description, icon, className, children }: {
  type?: Tone; kind?: Tone; message?: ReactNode; description?: ReactNode; icon?: ReactNode; className?: string; children?: ReactNode;
}) {
  const tone = ALERT[type ?? kind ?? 'info'];
  const heading = message ?? children;
  return <div role="alert" className={cn('flex gap-3 rounded-xl border p-4 text-sm', tone.box, className)}>
    <span className="mt-0.5 shrink-0">{icon ?? tone.icon}</span>
    <div className="min-w-0 space-y-1 text-gray-700 dark:text-gray-300">
      <div className={cn(description && 'font-medium text-gray-800 dark:text-white/90')}>{heading}</div>
      {description && <div>{description}</div>}
    </div>
  </div>;
}

export type BadgeColor = 'primary' | 'success' | 'warning' | 'error' | 'info' | 'gray';

const BADGE: Record<BadgeColor, string> = {
  primary: 'bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-400',
  success: 'bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500',
  warning: 'bg-warning-50 text-warning-600 dark:bg-warning-500/15 dark:text-orange-400',
  error: 'bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500',
  info: 'bg-blue-light-50 text-blue-light-500 dark:bg-blue-light-500/15 dark:text-blue-light-500',
  gray: 'bg-gray-100 text-gray-700 dark:bg-white/5 dark:text-white/80',
};

// Accepts the old Ant Design Tag colour names too, so call sites can migrate gradually.
const ALIAS: Record<string, BadgeColor> = {
  blue: 'primary', processing: 'primary', geekblue: 'primary', purple: 'primary', green: 'success', lime: 'success',
  orange: 'warning', gold: 'warning', yellow: 'warning', red: 'error', magenta: 'error', volcano: 'error',
  cyan: 'info', default: 'gray',
};

/** Pill badge. Replaces Tag. */
export function Badge({ color = 'gray', className, children }: { color?: BadgeColor | string; className?: string; children?: ReactNode }) {
  const tone = BADGE[color as BadgeColor] ?? BADGE[ALIAS[color] ?? 'gray'];
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-theme-xs font-medium', tone, className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 role="status" aria-label="Loading" className={cn('size-5 animate-spin text-brand-500', className)} />;
}

export function Empty({ description = 'No data', className }: { description?: ReactNode; className?: string }) {
  return <div className={cn('flex flex-col items-center gap-2 py-10 text-center text-sm text-gray-500 dark:text-gray-400', className)}>
    <Inbox className="size-10 text-gray-300 dark:text-gray-600" strokeWidth={1.25} />
    <div>{description}</div>
  </div>;
}

/** Hover hint using the native title tooltip. */
export function Tooltip({ title, children }: { title: string; children: ReactNode }) {
  return <span title={title} className="inline-flex">{children}</span>;
}

/** Inline monospace snippet. */
export function Code({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cn('rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[0.85em] text-gray-800 dark:bg-white/10 dark:text-white/90', className)}>{children}</code>;
}

/** Secondary (muted) text. */
export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-gray-500 dark:text-gray-400', className)}>{children}</span>;
}
