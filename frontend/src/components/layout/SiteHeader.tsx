import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { buttonStyles } from '../ui/Button';
import { ArrowRightIcon, MenuIcon, XIcon } from '../ui/Icons';
import { Logo } from './Logo';

const LINKS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#donors', label: 'For donors' },
  { href: '#shelters', label: 'For shelters' },
  { href: '#volunteers', label: 'For volunteers' },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-ivory-100/85 backdrop-blur-md">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo />

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-ink-soft transition hover:bg-ivory-200/70 hover:text-forest-900"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link to="/app" className={buttonStyles({ size: 'md', className: 'hidden sm:inline-flex' })}>
            Open demo <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-full border border-line bg-ivory-50 text-forest-900 lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <XIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-menu" className="border-t border-line/70 bg-ivory-50 lg:hidden">
          <nav aria-label="Mobile" className="mx-auto flex max-w-7xl flex-col gap-1 px-5 py-4 sm:px-8">
            {LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-[15px] font-medium text-forest-900 transition hover:bg-ivory-200"
              >
                {link.label}
              </a>
            ))}
            <Link
              to="/app"
              onClick={() => setOpen(false)}
              className={buttonStyles({ className: 'mt-2 w-full sm:hidden' })}
            >
              Open demo <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
