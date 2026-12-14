import type { ReactNode } from 'react';
import { cn } from './cn';

export function Card({ title, description, extra, id, className, bodyClassName, children }: {
  title?: ReactNode; description?: ReactNode; extra?: ReactNode; id?: string; className?: string; bodyClassName?: string; children?: ReactNode;
}) {
  return <section id={id} className={cn('rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]', className)}>
    {(title || extra) && <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
      <div className="min-w-0">
        {title && <h3 className="flex items-center gap-2 text-base font-medium text-gray-800 dark:text-white/90">{title}</h3>}
        {description && <p className="mt-1 text-theme-sm text-gray-500 dark:text-gray-400">{description}</p>}
      </div>
      {extra && <div className="flex shrink-0 flex-wrap items-center gap-2">{extra}</div>}
    </header>}
    <div className={cn('p-5 sm:p-6', bodyClassName)}>{children}</div>
  </section>;
}

/** Page section card with a title, optional description and a right-aligned `aside`. */
export function Panel({ id, title, description, aside, children, className }: {
  id?: string; title: ReactNode; description?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string;
}) {
  return <Card id={id} title={title} description={description} extra={aside} className={cn('mt-6', className)}>{children}</Card>;
}

/** Metric card in the TailAdmin style: icon box, label, big value, note. */
export function Stat({ label, value, note, icon }: { label: string; value: ReactNode; note?: ReactNode; icon?: ReactNode }) {
  return <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] md:p-6">
    {icon && <div className="flex size-12 items-center justify-center rounded-xl bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-white/90 [&_svg]:size-6">{icon}</div>}
    <div className={cn('flex items-end justify-between', icon && 'mt-5')}>
      <div>
        <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
        <h4 className="mt-2 text-title-sm font-bold text-gray-800 dark:text-white/90">{value}</h4>
        {note && <span className="mt-1 block text-theme-xs text-gray-500 dark:text-gray-400">{note}</span>}
      </div>
    </div>
  </div>;
}
