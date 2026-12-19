import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition duration-150 disabled:cursor-not-allowed disabled:opacity-55';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-forest-800 text-ivory-50 shadow-[0_10px_24px_-12px_rgba(23,63,53,0.7)] hover:bg-forest-700 active:bg-forest-900',
  secondary:
    'border border-forest-800/20 bg-ivory-50 text-forest-900 hover:border-forest-800/40 hover:bg-white active:bg-ivory-200',
  ghost: 'text-forest-800 hover:bg-forest-50 active:bg-forest-100',
  danger: 'border border-red-300 bg-red-50 text-red-800 hover:bg-red-100 active:bg-red-200',
};

const SIZES: Record<Size, string> = {
  sm: 'px-3.5 py-1.5 text-[13px]',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3 text-[15px] sm:px-7 sm:py-3.5 sm:text-base',
};

/** Style helper so <Link> and <a> can look like buttons without extra wrappers. */
export function buttonStyles({
  variant = 'primary',
  size = 'md',
  className,
}: { variant?: Variant; size?: Size; className?: string } = {}): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', className, type = 'button', children, ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonStyles({ variant, size, className })} {...rest}>
      {children}
    </button>
  );
}
