import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ClockIcon, MapPinIcon, TruckIcon } from '../../components/ui/Icons';
import { Spinner } from '../../components/ui/States';
import { cn } from '../../lib/cn';
import {
  DELIVERY_STATUS_LABELS,
  NEXT_DELIVERY_ACTION,
  NEXT_DELIVERY_STATUS,
  formatDateTime,
  itemCount,
  itemLinesLabel,
} from '../../lib/labels';
import type { Delivery, DeliveryStatus } from '../../lib/types';
import { ItemIcon } from '../donations/ItemIcon';

const STATUS_TONES = {
  available: 'wheat',
  claimed: 'ember',
  picked_up: 'ember',
  in_transit: 'ember',
  delivered: 'forest',
} as const satisfies Record<DeliveryStatus, string>;

interface DeliveryCardProps {
  delivery: Delivery;
  /** True when the saved volunteer name matches the volunteer who claimed this delivery. */
  mine: boolean;
  busy: boolean;
  onClaim: (delivery: Delivery) => void;
  onAdvance: (delivery: Delivery) => void;
}

export function DeliveryCard({ delivery, mine, busy, onClaim, onAdvance }: DeliveryCardProps) {
  const nextStatus = NEXT_DELIVERY_STATUS[delivery.status];
  const title = itemLinesLabel(delivery.items);
  const active = delivery.status !== 'available' && delivery.status !== 'delivered';

  return (
    <article className="rounded-[26px] border border-line bg-ivory-50 p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-1 gap-4">
          <span
            className={cn(
              'grid h-12 w-12 shrink-0 place-items-center rounded-2xl',
              delivery.status === 'available'
                ? 'bg-ember-500 text-ivory-50'
                : delivery.status === 'delivered'
                  ? 'bg-forest-800 text-ivory-50'
                  : 'bg-ember-100 text-ember-700',
            )}
          >
            <TruckIcon className="h-6 w-6" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-[1.35rem] leading-tight font-semibold tracking-tight text-forest-950">
                {title}
              </h3>
              <Badge tone={STATUS_TONES[delivery.status]}>
                {DELIVERY_STATUS_LABELS[delivery.status]}
              </Badge>
              {delivery.isSample && <Badge tone="wheat">Sample</Badge>}
            </div>

            <div className="mt-2 grid gap-1.5 text-sm text-ink-soft">
              <p className="flex items-start gap-2">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
                <span>
                  <span className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                    Pickup
                  </span>{' '}
                  <span className="text-charcoal">{delivery.pickupPoint || 'Unknown pickup point'}</span>
                </span>
              </p>
              <p className="flex items-start gap-2">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-ember-600" />
                <span>
                  <span className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                    Deliver to
                  </span>{' '}
                  <span className="text-charcoal">
                    {delivery.shelterName} · {delivery.destination}
                  </span>
                </span>
              </p>
            </div>

            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Delivery items">
              {delivery.items.map((item) => (
                <li key={item.itemType} className="inline-flex items-center gap-1.5 text-sm text-charcoal">
                  <ItemIcon type={item.itemType} className="h-4 w-4 text-forest-700" />
                  {itemCount(item.itemType, item.quantity)}
                </li>
              ))}
            </ul>

            {delivery.notes && (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed whitespace-pre-line text-ink-soft">
                {delivery.notes}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-end lg:justify-start">
          <div className="text-right text-xs text-ink-soft lg:text-right">
            {delivery.claimedBy && (
              <p className="font-medium text-charcoal">
                {mine ? 'Claimed by you' : `Claimed by ${delivery.claimedBy.name}`}
              </p>
            )}
            <p className="mt-0.5 inline-flex items-center gap-1.5">
              <ClockIcon className="h-3.5 w-3.5" />
              {delivery.status === 'delivered' && delivery.deliveredAt
                ? `Delivered ${formatDateTime(delivery.deliveredAt)}`
                : `Updated ${formatDateTime(delivery.updatedAt)}`}
            </p>
          </div>

          {delivery.status === 'available' && (
            <Button size="sm" onClick={() => onClaim(delivery)} disabled={busy} className="shrink-0">
              {busy && <Spinner className="h-3.5 w-3.5" />}
              Claim delivery
            </Button>
          )}

          {active && mine && nextStatus && (
            <Button
              size="sm"
              onClick={() => onAdvance(delivery)}
              disabled={busy}
              className="shrink-0"
              aria-label={`${NEXT_DELIVERY_ACTION[nextStatus]} for ${title} to ${delivery.shelterName}`}
            >
              {busy && <Spinner className="h-3.5 w-3.5" />}
              {NEXT_DELIVERY_ACTION[nextStatus]}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
