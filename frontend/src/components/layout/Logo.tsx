import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-9 w-9 shrink-0', className)} aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="#173F35" />
      <rect x="12" y="17" width="40" height="8" rx="4" fill="#FAF5EC" />
      <rect x="12" y="28" width="28" height="8" rx="4" fill="#D06B35" />
      <rect x="12" y="39" width="36" height="8" rx="4" fill="#E6CFA6" />
    </svg>
  );
}

export function Logo({
  tone = 'dark',
  className,
}: {
  tone?: 'dark' | 'light';
  className?: string;
}) {
  return (
    <Link
      to="/"
      aria-label="BlanketRun home"
      className={cn('group inline-flex items-center gap-2.5 rounded-xl', className)}
    >
      <LogoMark className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-3" />
      <span
        className={cn(
          'font-display text-[1.35rem] leading-none font-semibold tracking-[-0.02em]',
          tone === 'dark' ? 'text-forest-950' : 'text-ivory-50',
        )}
      >
        Blanket<span className={tone === 'dark' ? 'text-ember-600' : 'text-ember-300'}>Run</span>
      </span>
    </Link>
  );
}
