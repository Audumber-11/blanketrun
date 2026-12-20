import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { Logo } from './Logo';

const NAV = [
  { to: '/app', label: 'Roles', end: true },
  { to: '/app/donations', label: 'Donations', end: false },
  { to: '/app/requests', label: 'Requests', end: false },
  { to: '/app/deliveries', label: 'Deliveries', end: false },
  { to: '/app/admin', label: 'Admin', end: false },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-ivory-100">
      <a href="#app-main" className="skip-link">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-line/80 bg-ivory-100/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Logo />
            <span className="hidden rounded-full border border-forest-800/15 bg-forest-50 px-2.5 py-1 text-[10px] font-semibold tracking-[0.14em] text-forest-800 uppercase md:inline-flex">
              Demo workspace
            </span>
          </div>

          <nav aria-label="Workspace" className="flex max-w-full items-center gap-1 overflow-x-auto sm:gap-1.5">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition sm:px-3.5',
                    isActive
                      ? 'bg-forest-800 text-ivory-50'
                      : 'text-ink-soft hover:bg-ivory-200/80 hover:text-forest-900',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
            <Link
              to="/"
              className="hidden rounded-full px-3 py-1.5 text-sm font-medium text-ink-soft transition hover:bg-ivory-200/80 hover:text-forest-900 md:inline-flex"
            >
              Back to site
            </Link>
          </nav>
        </div>
      </header>

      <main id="app-main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
        {children}
      </main>

      <footer className="border-t border-line/70 bg-ivory-50">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-5 text-xs text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>BlanketRun demo workspace · Sample data is labelled “Sample”.</p>
          <p>Donations and requests are stored by the BlanketRun API.</p>
        </div>
      </footer>
    </div>
  );
}
