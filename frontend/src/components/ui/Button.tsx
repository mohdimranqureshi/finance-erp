import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'link';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  /** Native button type; defaults to "button" so buttons never submit a form by accident. */
  type?: 'button' | 'submit' | 'reset';
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-500 text-white shadow-theme-xs hover:bg-brand-600 disabled:bg-brand-300',
  outline: 'bg-white text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 hover:text-gray-800 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/[0.03] dark:hover:text-gray-300',
  ghost: 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5',
  danger: 'bg-error-500 text-white shadow-theme-xs hover:bg-error-600 disabled:bg-error-500/50',
  link: 'h-auto px-0 text-brand-500 hover:text-brand-600 dark:text-brand-400',
};

export function Button({ variant = 'outline', size = 'md', type = 'button', loading, icon, block, className, children, disabled, ...rest }: ButtonProps) {
  return <button type={type} disabled={disabled || loading}
    className={cn(
      'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition focus:outline-hidden focus-visible:shadow-focus-ring disabled:cursor-not-allowed disabled:opacity-60',
      size === 'sm' ? 'h-9 px-3.5' : 'h-11 px-5', VARIANTS[variant], block && 'w-full', className)}
    {...rest}>
    {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
    {children}
  </button>;
}

/** Square icon-only button, used in headers and toolbars. */
export function IconButton({ label, className, ...rest }: Omit<ButtonProps, 'size' | 'block'> & { label: string }) {
  return <Button aria-label={label} title={label} variant="outline" className={cn('size-11 rounded-lg px-0', className)} {...rest} />;
}
