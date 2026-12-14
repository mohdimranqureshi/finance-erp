import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, LogOut, NotebookText, Menu, Moon, PanelLeftClose, PanelLeftOpen, RefreshCw, Sun, X } from 'lucide-react';
import { Dropdown, cn } from './ui';

export type Mode = 'light' | 'dark';
export interface NavGroup<T extends string> { label: string; items: { id: T; label: string; icon: ReactNode }[] }

function NavList<T extends string>({ groups, view, collapsed, onNavigate }: {
  groups: NavGroup<T>[]; view: T; collapsed: boolean; onNavigate: (v: T) => void;
}) {
  return <nav aria-label="Main navigation" className="space-y-6">
    {groups.map(g => <div key={g.label}>
      <h2 className={cn('mb-3 flex text-xs uppercase leading-5 tracking-[0.2em] text-gray-400', collapsed ? 'justify-center' : 'px-3')}>
        {collapsed ? '···' : g.label}
      </h2>
      <ul className="space-y-1">
        {g.items.map(i => {
          const active = i.id === view;
          return <li key={i.id}>
            <button type="button" onClick={() => onNavigate(i.id)} aria-current={active ? 'page' : undefined} title={collapsed ? i.label : undefined}
              className={cn('group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-theme-sm font-medium transition',
                collapsed && 'justify-center',
                active ? 'bg-brand-50 text-brand-500 dark:bg-brand-500/[0.12] dark:text-brand-400'
                  : 'text-gray-700 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-300 dark:hover:bg-white/5 dark:hover:text-gray-300')}>
              <span className={cn('shrink-0 [&_svg]:size-5', active ? 'text-brand-500 dark:text-brand-400' : 'text-gray-500 group-hover:text-gray-700 dark:text-gray-400')}>{i.icon}</span>
              {!collapsed && <span className="truncate">{i.label}</span>}
            </button>
          </li>;
        })}
      </ul>
    </div>)}
  </nav>;
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-white"><NotebookText className="size-5" /></span>
    {!collapsed && <span className="text-xl font-semibold text-gray-800 dark:text-white/90">FinoraAI</span>}
  </div>;
}

export default function AppLayout<T extends string>({
  groups, view, onNavigate, title, subtitle, email, isAdmin, mode, onToggleMode, busy, onRefresh, onSignOut, banner, children,
}: {
  groups: NavGroup<T>[]; view: T; onNavigate: (v: T) => void; title: string; subtitle: string;
  email: string; isAdmin: boolean; mode: Mode; onToggleMode: () => void; busy: boolean;
  onRefresh: () => void; onSignOut: () => void; banner?: ReactNode; children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => setMobileOpen(false), [view]);
  const initial = (email || '?').charAt(0).toUpperCase();

  return <div className="min-h-screen lg:flex">
    <aside className={cn('fixed inset-y-0 left-0 z-99999 flex flex-col border-r border-gray-200 bg-white px-5 transition-all duration-300 dark:border-gray-800 dark:bg-gray-900 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
      collapsed ? 'lg:w-[90px]' : 'lg:w-[290px]', 'w-[290px]', mobileOpen ? 'translate-x-0' : '-translate-x-full')}>
      <div className="flex items-center justify-between py-8"><Brand collapsed={collapsed} />
        <button type="button" aria-label="Close menu" className="text-gray-500 lg:hidden" onClick={() => setMobileOpen(false)}><X className="size-5" /></button>
      </div>
      <div className="custom-scrollbar -mr-3 flex-1 overflow-y-auto pb-8 pr-3">
        <NavList groups={groups} view={view} collapsed={collapsed} onNavigate={onNavigate} />
      </div>
    </aside>
    {mobileOpen && <div className="fixed inset-0 z-9999 bg-gray-900/50 lg:hidden" onClick={() => setMobileOpen(false)} />}

    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-9999 flex items-center gap-3 border-b border-gray-200 bg-white px-4 py-4 dark:border-gray-800 dark:bg-gray-900 lg:px-6">
        <button type="button" aria-label="Open menu" onClick={() => setMobileOpen(true)}
          className="flex size-10 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-white/5 lg:hidden"><Menu className="size-5" /></button>
        <button type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}
          className="hidden size-10 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-white/5 lg:flex">
          {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
        </button>
        <div className="ml-auto flex items-center gap-3">
          <button type="button" aria-label="Refresh data" title="Refresh data" disabled={busy} onClick={onRefresh}
            className="flex size-11 items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-60 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-white/5">
            <RefreshCw className={cn('size-5', busy && 'animate-spin')} />
          </button>
          <button type="button" aria-label="Toggle light or dark theme" title={mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={onToggleMode}
            className="flex size-11 items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-white/5">
            {mode === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </button>
          <Dropdown items={[
            { key: 'role', label: isAdmin ? 'Administrator' : 'Signed in', disabled: true },
            { key: 'signout', label: 'Sign out', icon: <LogOut className="size-4" />, onClick: onSignOut },
          ]}>
            <button type="button" aria-label="Account menu" className="flex items-center gap-3 rounded-full py-1 pl-1 pr-2 text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5">
              <span className="flex size-11 items-center justify-center rounded-full bg-brand-500 font-semibold text-white">{initial}</span>
              <span className="hidden max-w-44 truncate text-theme-sm font-medium sm:block">{email}</span>
              <ChevronDown className="size-4" />
            </button>
          </Dropdown>
        </div>
      </header>

      <main className="mx-auto w-full max-w-(--breakpoint-2xl) flex-1 p-4 md:p-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">{title}</h1>
            <p className="mt-1 text-theme-sm text-gray-500 dark:text-gray-400">{subtitle}</p>
          </div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 pt-1.5 text-theme-sm text-gray-500 dark:text-gray-400">
            <span>Home</span><span aria-hidden>/</span><span className="text-gray-800 dark:text-white/90">{title}</span>
          </nav>
        </div>
        {banner && <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-5">{banner}</div>}
        {children}
      </main>
      <footer className="px-6 py-4 text-center text-theme-xs text-gray-500 dark:text-gray-400">FinoraAI · Approval workflow enabled · AI proposes, people approve</footer>
    </div>
  </div>;
}
