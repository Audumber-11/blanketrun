import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ClockIcon, MapPinIcon, PencilIcon } from '../../components/ui/Icons';
import { Spinner } from '../../components/ui/States';
import { cn } from '../../lib/cn';
import {
  CONDITION_LABELS,
  DONATION_STATUS_LABELS,
  formatDateTime,
  itemCount,
} from '../../lib/labels';
import type { Donation, DonationStatus } from '../../lib/types';
import { ItemIcon } from './ItemIcon';

interface DonationCardProps {
  donation: Donation;
  busy: boolean;
  onEdit: (donation: Donation) => void;
  onQuickStatus: (donation: Donation, status: DonationStatus) => void;
}

const STATUS_TONES = {
  active: 'forest',
  paused: 'wheat',
  archived: 'neutral',
} as const;

export function DonationCard({ donation, busy, onEdit, onQuickStatus }: DonationCardProps) {
  const total = Math.max(donation.quantity, 1);
  const title = itemCount(donation.itemType, donation.quantity);
  const nextStatus: DonationStatus = donation.status === 'active' ? 'paused' : 'active';
  const pauseBlocked = donation.status === 'active' && donation.reserved > 0;

  const stockLabel = `${donation.available} available, ${donation.reserved} reserved, ${donation.delivered} delivered of ${donation.quantity}`;

  return (
    <article
      className={cn(
        'rounded-[26px] border border-line bg-ivory-50 p-5 shadow-card transition sm:p-6',
        donation.status !== 'active' && 'bg-ivory-50/70',
      )}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-1 gap-4">
          <span
            className={cn(
              'grid h-12 w-12 shrink-0 place-items-center rounded-2xl',
              donation.status === 'active'
                ? 'bg-forest-800 text-ivory-50'
                : 'bg-forest-50 text-forest-700',
            )}
          >
            <ItemIcon type={donation.itemType} className="h-6 w-6" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-[1.35rem] leading-tight font-semibold tracking-tight text-forest-950">
                {title}
              </h3>
              <Badge tone={STATUS_TONES[donation.status]}>
                {DONATION_STATUS_LABELS[donation.status]}
              </Badge>
              <Badge tone="neutral">{CONDITION_LABELS[donation.condition]}</Badge>
              {donation.isSample && <Badge tone="wheat">Sample</Badge>}
            </div>

            <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <MapPinIcon className="h-4 w-4 shrink-0" />
                {donation.collectionPoint}
              </span>
              <span>
                from <span className="font-medium text-charcoal">{donation.donorName}</span>
              </span>
            </p>

            {donation.notes && (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed whitespace-pre-line text-ink-soft">
                {donation.notes}
              </p>
            )}

            <div className="mt-4 max-w-xl">
              <div
                className="flex h-2.5 w-full overflow-hidden rounded-full bg-ivory-200"
                role="img"
                aria-label={`Stock: ${stockLabel}`}
              >
                {donation.available > 0 && (
                  <span className="bg-forest-700" style={{ width: `${(donation.available / total) * 100}%` }} />
                )}
                {donation.reserved > 0 && (
                  <span className="bg-ember-500" style={{ width: `${(donation.reserved / total) * 100}%` }} />
                )}
                {donation.delivered > 0 && (
                  <span className="bg-wheat-500" style={{ width: `${(donation.delivered / total) * 100}%` }} />
                )}
              </div>

              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft" aria-hidden="true">
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-forest-700" />
                  <strong className="font-semibold text-charcoal">{donation.available}</strong> available
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-ember-500" />
                  <strong className="font-semibold text-charcoal">{donation.reserved}</strong> reserved
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-wheat-500" />
                  <strong className="font-semibold text-charcoal">{donation.delivered}</strong> delivered
                </li>
                <li className="ml-auto">of {donation.quantity}</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-end lg:justify-start">
          <p className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
            <ClockIcon className="h-3.5 w-3.5" />
            Updated {formatDateTime(donation.updatedAt)}
          </p>
          <div className="flex flex-wrap gap-2">
            {donation.status !== 'archived' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onQuickStatus(donation, nextStatus)}
                disabled={busy || pauseBlocked}
                title={
                  pauseBlocked
                    ? 'This donation has reserved items. Keep it active until they are delivered.'
                    : undefined
                }
              >
                {busy && <Spinner className="h-3.5 w-3.5" />}
                {donation.status === 'active' ? 'Pause' : 'Reactivate'}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onEdit(donation)}
              disabled={busy}
              aria-label={`Edit ${title} at ${donation.collectionPoint}`}
            >
              <PencilIcon className="h-3.5 w-3.5" /> Edit
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
