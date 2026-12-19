import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type Tone = 'forest' | 'ember' | 'neutral' | 'wheat' | 'danger';

const TONES: Record<Tone, string> = {
  forest: 'border-forest-800/15 bg-forest-50 text-forest-800',
  ember: 'border-ember-600/20 bg-ember-50 text-ember-700',
  neutral: 'border-line bg-ivory-200/70 text-ink-soft',
  wheat: 'border-wheat-700/20 bg-wheat-100 text-wheat-700',
  danger: 'border-red-300/60 bg-red-50 text-red-800',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
