import type { SVGProps } from 'react';
import type { ItemType } from '../../lib/types';

/** Simple line icons for the four winter item types. */
export function ItemIcon({ type, ...props }: { type: ItemType } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {type === 'blanket' && (
        <>
          <rect x="3.5" y="6" width="17" height="12" rx="3" />
          <path d="M3.5 10h17M3.5 14h17M9 6v12" />
        </>
      )}
      {type === 'jacket' && (
        <>
          <path d="M9 4.5l3 2 3-2 4.5 3.5-2 3.5-1.5-1V20h-8v-9.5l-1.5 1-2-3.5L9 4.5z" />
          <path d="M12 6.5V20" />
        </>
      )}
      {type === 'sweater' && (
        <>
          <path d="M8.5 5L12 7l3.5-2 4.5 3-1.8 3.6-1.7-1V19.5h-9V10.6l-1.7 1L4 8l4.5-3z" />
          <path d="M9.5 5.2c.4 1.6 1.3 2.4 2.5 2.4s2.1-.8 2.5-2.4" />
        </>
      )}
      {type === 'winter_kit' && (
        <>
          <rect x="3.5" y="8" width="17" height="11" rx="2.5" />
          <path d="M3.5 12.5h17M12 8v11" />
          <path d="M9 8c-1.8 0-2.8-.8-2.8-2.2C6.2 4.4 7.6 4 8.6 4c1.8 0 3.4 2 3.4 4M15 8c1.8 0 2.8-.8 2.8-2.2 0-1.4-1.4-1.8-2.4-1.8-1.8 0-3.4 2-3.4 4" />
        </>
      )}
    </svg>
  );
}
