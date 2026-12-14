import { cloneElement, useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './Button';
import { cn } from './cn';

function useEscape(open: boolean, onClose?: () => void) {
  useEffect(() => {
    if (!open || !onClose) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);
}

/**
 * Centered dialog. Pass footer={null} to hide the footer, or your own node.
 * Default footer shows Cancel and OK buttons wired to onCancel/onOk.
 */
export function Modal({ open, onCancel, onOk, title, okText = 'OK', cancelText = 'Cancel', okDanger, confirmLoading, footer, width = 520, closable = true, maskClosable = true, children }: {
  open: boolean; onCancel?: () => void; onOk?: () => void; title?: ReactNode; okText?: string; cancelText?: string; okDanger?: boolean;
  confirmLoading?: boolean; footer?: ReactNode | null; width?: number; closable?: boolean; maskClosable?: boolean; children?: ReactNode;
}) {
  useEscape(open && closable, onCancel);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-99999 flex items-start justify-center overflow-y-auto p-4 sm:p-8" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-gray-400/50 backdrop-blur-[16px]" onClick={() => maskClosable && onCancel?.()} />
      <div className="relative my-auto w-full rounded-3xl bg-white p-6 shadow-theme-xl dark:bg-gray-900 sm:p-8" style={{ maxWidth: width }}>
        {closable && <button type="button" aria-label="Close" onClick={onCancel}
          className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-white/5 dark:hover:bg-white/10">
          <X className="size-5" />
        </button>}
        {title && <h4 className="mb-5 flex items-center gap-2 pr-10 text-lg font-semibold text-gray-800 dark:text-white/90">{title}</h4>}
        <div>{children}</div>
        {footer !== null && <div className="mt-6 flex justify-end gap-3">
          {footer ?? <>
            <Button onClick={onCancel} disabled={confirmLoading}>{cancelText}</Button>
            <Button variant={okDanger ? 'danger' : 'primary'} onClick={onOk} loading={confirmLoading}>{okText}</Button>
          </>}
        </div>}
      </div>
    </div>, document.body);
}

/** Side panel that slides in from the right. */
export function Drawer({ open, onClose, title, extra, width = 440, mask = true, children }: {
  open: boolean; onClose: () => void; title?: ReactNode; extra?: ReactNode; width?: number; mask?: boolean; children?: ReactNode;
}) {
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className={cn('fixed inset-0 z-99999', !mask && 'pointer-events-none')}>
      {mask && <div className="absolute inset-0 bg-gray-400/50 backdrop-blur-[8px]" onClick={onClose} />}
      <aside role="dialog" aria-label={typeof title === 'string' ? title : 'Panel'}
        className="pointer-events-auto absolute inset-y-0 right-0 flex w-full flex-col border-l border-gray-200 bg-white shadow-theme-xl dark:border-gray-800 dark:bg-gray-900"
        style={{ maxWidth: width }}>
        <header className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <h4 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">{title}</h4>
          <div className="flex items-center gap-2">
            {extra}
            <button type="button" aria-label="Close" onClick={onClose}
              className="flex size-9 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5"><X className="size-5" /></button>
          </div>
        </header>
        <div className="custom-scrollbar flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>, document.body);
}

export interface MenuItem { key: string; label: ReactNode; icon?: ReactNode; onClick?: () => void; disabled?: boolean; danger?: boolean }

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: globalThis.MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, close]);
  return ref;
}

/** Click-to-open menu anchored to its trigger (the single child). */
export function Dropdown({ items, align = 'right', direction = 'down', children }: {
  items: MenuItem[]; align?: 'left' | 'right'; direction?: 'up' | 'down'; children: ReactElement<{ onClick?: (e: MouseEvent) => void }>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  return <div ref={ref} className="relative inline-block">
    {cloneElement(children, { onClick: () => setOpen(o => !o), 'aria-haspopup': 'menu', 'aria-expanded': open } as object)}
    {open && <ul role="menu" className={cn('absolute z-99999 min-w-48 rounded-2xl border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900',
      align === 'right' ? 'right-0' : 'left-0', direction === 'down' ? 'top-full mt-2' : 'bottom-full mb-2')}>
      {items.map(i => <li key={i.key} role="none">
        <button type="button" role="menuitem" disabled={i.disabled} onClick={() => { setOpen(false); i.onClick?.(); }}
          className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-theme-sm font-medium disabled:cursor-default disabled:text-gray-400',
            i.danger ? 'text-error-600 hover:bg-error-50' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300',
            i.disabled && 'hover:bg-transparent')}>
          {i.icon}{i.label}
        </button>
      </li>)}
    </ul>}
  </div>;
}

/** Wraps a trigger element and asks for confirmation in a small popover before calling onConfirm. */
export function Popconfirm({ title, onConfirm, okText = 'Yes', cancelText = 'No', danger, disabled, children }: {
  title: ReactNode; onConfirm: () => void; okText?: string; cancelText?: string; danger?: boolean; disabled?: boolean;
  children: ReactElement<{ onClick?: (e: MouseEvent) => void }>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  return <div ref={ref} className="relative inline-block">
    {cloneElement(children, { onClick: () => { if (!disabled) setOpen(true); } })}
    {open && <div role="alertdialog" className="absolute left-0 top-full z-99999 mt-2 w-72 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900">
      <p className="text-theme-sm text-gray-700 dark:text-gray-300">{title}</p>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" onClick={() => setOpen(false)}>{cancelText}</Button>
        <Button size="sm" variant={danger ? 'danger' : 'primary'} onClick={() => { setOpen(false); onConfirm(); }}>{okText}</Button>
      </div>
    </div>}
  </div>;
}
