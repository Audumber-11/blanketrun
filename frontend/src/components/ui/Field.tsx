import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { AlertIcon } from './Icons';

export function controlClass(invalid = false): string {
  return cn(
    'w-full rounded-xl border bg-white px-3.5 py-2.5 text-[15px] text-charcoal shadow-[0_1px_0_rgba(29,36,34,0.03)] transition placeholder:text-ink-soft/55 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-700/20 disabled:cursor-not-allowed disabled:bg-ivory-200/70 disabled:text-ink-soft',
    invalid ? 'border-red-400 bg-red-50/40' : 'border-line hover:border-ivory-300',
  );
}

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ id, label, error, hint, optional, className, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="flex items-baseline gap-1.5 text-sm font-medium text-charcoal">
        {label}
        {optional && <span className="text-xs font-normal text-ink-soft">(optional)</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-red-700">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

/** aria props shared by form controls so errors and hints are announced. */
export function describedBy(id: string, error?: string, hint?: string): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}
