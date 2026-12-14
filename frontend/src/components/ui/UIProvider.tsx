import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { Modal } from './overlay';
import { cn } from './cn';

type ToastKind = 'success' | 'error' | 'info' | 'warning';
interface ToastItem { id: number; kind: ToastKind; text: string }
interface ToastApi { success: (text: string, ms?: number) => void; error: (text: string, ms?: number) => void; info: (text: string, ms?: number) => void; warning: (text: string, ms?: number) => void }
interface ConfirmOptions { title: ReactNode; content?: ReactNode; okText?: string; cancelText?: string; danger?: boolean }
type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ToastContext = createContext<ToastApi | null>(null);
const ConfirmContext = createContext<ConfirmFn | null>(null);

const TOAST_STYLE: Record<ToastKind, { box: string; icon: ReactNode }> = {
  success: { box: 'border-success-500/40', icon: <CheckCircle2 className="size-5 text-success-500" /> },
  error: { box: 'border-error-500/40', icon: <XCircle className="size-5 text-error-500" /> },
  warning: { box: 'border-warning-500/40', icon: <AlertTriangle className="size-5 text-warning-500" /> },
  info: { box: 'border-blue-light-500/40', icon: <Info className="size-5 text-blue-light-500" /> },
};

/** Provides toasts and confirmation dialogs to the whole app. Mount once near the root. */
export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [asking, setAsking] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts(list => list.filter(t => t.id !== id)), []);
  const push = useCallback((kind: ToastKind, text: string, ms: number) => {
    const id = nextId.current++;
    // Replace an identical visible toast instead of stacking duplicates.
    setToasts(list => [...list.filter(t => !(t.kind === kind && t.text === text)), { id, kind, text }]);
    window.setTimeout(() => dismiss(id), ms);
  }, [dismiss]);

  const api = useMemo<ToastApi>(() => ({
    success: (t, ms = 5000) => push('success', t, ms), error: (t, ms = 9000) => push('error', t, ms),
    info: (t, ms = 5000) => push('info', t, ms), warning: (t, ms = 7000) => push('warning', t, ms),
  }), [push]);

  const confirm = useCallback<ConfirmFn>(options => new Promise<boolean>(resolve => {
    setAsking({ ...(typeof options === 'string' ? { title: options } : options), resolve });
  }), []);
  const answer = (ok: boolean) => { asking?.resolve(ok); setAsking(null); };

  return <ToastContext.Provider value={api}>
    <ConfirmContext.Provider value={confirm}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-999999 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3" aria-live="polite">
        {toasts.map(t => <div key={t.id} className={cn('pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 shadow-theme-lg dark:bg-gray-900', TOAST_STYLE[t.kind].box)}>
          <span className="mt-0.5 shrink-0">{TOAST_STYLE[t.kind].icon}</span>
          <p className="min-w-0 flex-1 text-theme-sm text-gray-700 dark:text-gray-300">{t.text}</p>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-gray-400 hover:text-gray-600"><X className="size-4" /></button>
        </div>)}
      </div>
      <Modal open={!!asking} title={asking?.title} width={440} okText={asking?.okText ?? 'Confirm'} cancelText={asking?.cancelText ?? 'Cancel'}
        okDanger={asking?.danger} onOk={() => answer(true)} onCancel={() => answer(false)}>
        {asking?.content && <div className="text-sm text-gray-500 dark:text-gray-400">{asking.content}</div>}
      </Modal>
    </ConfirmContext.Provider>
  </ToastContext.Provider>;
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw Error('useToast must be used inside <UIProvider>');
  return ctx;
}

/** Returns an async confirm(options | title) that resolves true when the user confirms. */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw Error('useConfirm must be used inside <UIProvider>');
  return ctx;
}

/** Mirrors a component's local error/message state into toasts. */
export function useToastFeed(error?: string, message?: string) {
  const toast = useToast();
  useEffect(() => { if (error) toast.error(error); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (message) toast.success(message); }, [message]); // eslint-disable-line react-hooks/exhaustive-deps
}
