import { Badge } from '../../components/ui/Badge';
import { ClockIcon, MapPinIcon } from '../../components/ui/Icons';
import { cn } from '../../lib/cn';
import {
  REQUEST_PRIORITY_LABELS,
  REQUEST_STATUS_LABELS,
  formatDateTime,
  itemCount,
  itemLinesLabel,
} from '../../lib/labels';
import type { RequestItem, RequestPriority, RequestStatus, ShelterRequest } from '../../lib/types';
import { ItemIcon } from '../donations/ItemIcon';

const STATUS_TONES = {
  pending: 'wheat',
  approved: 'forest',
  rejected: 'danger',
  partially_fulfilled: 'ember',
  fulfilled: 'forest',
} as const satisfies Record<RequestStatus, string>;

const PRIORITY_TONES = {
  low: 'neutral',
  medium: 'wheat',
  high: 'ember',
  urgent: 'danger',
} as const satisfies Record<RequestPriority, string>;

function lineProgress(line: RequestItem): string {
  const waiting = Math.max(line.reserved - line.assigned - line.fulfilled, 0);
  const parts = [`${line.fulfilled} of ${line.quantity} fulfilled`];
  if (line.assigned > 0) parts.push(`${line.assigned} on the way`);
  if (waiting > 0) parts.push(`${waiting} reserved`);
  return parts.join(' · ');
}

export function RequestCard({ request }: { request: ShelterRequest }) {
  const pending = request.status === 'pending';

  return (
    <article className="rounded-[26px] border border-line bg-ivory-50 p-5 shadow-card sm:p-6">
      <div className="flex items-start gap-4">
        <span
          className={cn(
            'grid h-12 w-12 shrink-0 place-items-center rounded-2xl',
            request.status === 'fulfilled'
              ? 'bg-wheat-500 text-forest-950'
              : request.status === 'pending'
                ? 'bg-ivory-200 text-forest-800'
                : 'bg-ember-100 text-ember-700',
          )}
        >
          <ItemIcon type={request.items[0]?.itemType ?? 'blanket'} className="h-6 w-6" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-[1.35rem] leading-tight font-semibold tracking-tight text-forest-950">
              {request.shelterName}
            </h3>
            <Badge tone={STATUS_TONES[request.status]}>{REQUEST_STATUS_LABELS[request.status]}</Badge>
            <Badge tone={PRIORITY_TONES[request.priority]}>
              {REQUEST_PRIORITY_LABELS[request.priority]} priority
            </Badge>
            {request.isSample && <Badge tone="wheat">Sample</Badge>}
          </div>

          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon className="h-4 w-4 shrink-0" />
              {request.location}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs">
              <ClockIcon className="h-3.5 w-3.5" />
              Requested {formatDateTime(request.createdAt)}
            </span>
          </p>

          {request.notes && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed whitespace-pre-line text-ink-soft">
              {request.notes}
            </p>
          )}

          <ul className="mt-4 grid gap-3" aria-label="Requested items">
            {request.items.map((line) => {
              const total = Math.max(line.quantity, 1);
              const fulfilledPct = (line.fulfilled / total) * 100;
              const assignedPct = (line.assigned / total) * 100;
              const progressLabel = `${itemCount(line.itemType, line.quantity)}: ${lineProgress(line)}`;
              return (
                <li key={line.itemType}>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                    <span className="inline-flex items-center gap-2 font-medium text-charcoal">
                      <ItemIcon type={line.itemType} className="h-4 w-4 text-forest-700" />
                      {itemCount(line.itemType, line.quantity)}
                    </span>
                    <span className="text-xs text-ink-soft">
                      {pending ? 'Waiting for approval' : lineProgress(line)}
                    </span>
                  </div>
                  {!pending && (
                    <div
                      className="mt-1.5 flex h-2.5 w-full max-w-xl overflow-hidden rounded-full bg-ivory-200"
                      role="img"
                      aria-label={progressLabel}
                    >
                      {line.fulfilled > 0 && (
                        <span className="h-full bg-forest-700" style={{ width: `${fulfilledPct}%` }} />
                      )}
                      {line.assigned > 0 && (
                        <span className="h-full bg-ember-500" style={{ width: `${assignedPct}%` }} />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="sr-only">{itemLinesLabel(request.items)}</p>
        </div>
      </div>
    </article>
  );
}
