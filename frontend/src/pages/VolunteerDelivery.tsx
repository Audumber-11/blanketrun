import { useMemo, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { controlClass } from '../components/ui/Field';
import { TruckIcon } from '../components/ui/Icons';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { ClaimModal } from '../features/volunteer/ClaimModal';
import { DeliveryCard } from '../features/volunteer/DeliveryCard';
import { useDeliveries } from '../features/volunteer/useDeliveries';
import { ApiError, api } from '../lib/api';
import { cn } from '../lib/cn';
import {
  DELIVERY_STATUSES,
  DELIVERY_STATUS_LABELS,
  NEXT_DELIVERY_STATUS,
  itemLinesLabel,
} from '../lib/labels';
import type { Delivery, DeliveryStatus } from '../lib/types';

type StatusFilter = DeliveryStatus | 'all';

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  ...DELIVERY_STATUSES.map((status) => ({ value: status, label: DELIVERY_STATUS_LABELS[status] })),
];

const VOLUNTEER_KEY = 'blanketrun.volunteerName';
const CLAIM_TOKENS_KEY = 'blanketrun.claimTokens';

/** Claim tokens prove identity for status updates. They stay in this browser only. */
function readClaimTokens(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(CLAIM_TOKENS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function saveClaimToken(deliveryId: string, token: string) {
  try {
    const tokens = readClaimTokens();
    tokens[deliveryId] = token;
    window.localStorage.setItem(CLAIM_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // Storage can be blocked in some browsers. The delivery still works until the page reloads.
  }
}

function readVolunteerName(): string {
  try {
    return window.localStorage.getItem(VOLUNTEER_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveVolunteerName(name: string) {
  try {
    window.localStorage.setItem(VOLUNTEER_KEY, name);
  } catch {
    // Storage can be blocked in some browsers. The name still works for this session.
  }
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export default function VolunteerDelivery() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [volunteerName, setVolunteerName] = useState(readVolunteerName);
  const [claimTarget, setClaimTarget] = useState<Delivery | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [claimTokens, setClaimTokens] = useState<Record<string, string>>(readClaimTokens);

  const { deliveries, loading, error, reload } = useDeliveries();

  const visible = useMemo(
    () =>
      statusFilter === 'all'
        ? deliveries
        : deliveries.filter((delivery) => delivery.status === statusFilter),
    [deliveries, statusFilter],
  );

  const hasData = deliveries.length > 0;

  function handleNameChange(value: string) {
    setVolunteerName(value);
    saveVolunteerName(value);
  }

  function isMine(delivery: Delivery): boolean {
    return Boolean(
      delivery.claimedBy &&
        volunteerName.trim() !== '' &&
        sameName(volunteerName, delivery.claimedBy.name) &&
        Boolean(claimTokens[delivery.id]),
    );
  }

  function handleClaimed(saved: Delivery, name: string, claimToken: string) {
    setClaimTarget(null);
    handleNameChange(name);
    saveClaimToken(saved.id, claimToken);
    setClaimTokens((previous) => ({ ...previous, [saved.id]: claimToken }));
    toast.success(
      `You claimed ${itemLinesLabel(saved.items)} to ${saved.shelterName}. Pick up the items next.`,
    );
    void reload();
  }

  async function handleAdvance(delivery: Delivery) {
    const next = NEXT_DELIVERY_STATUS[delivery.status];
    if (!next) return;
    const claimToken = claimTokens[delivery.id];
    if (!claimToken || !delivery.claimedBy) {
      toast.error('This browser does not hold the claim token for this delivery. Ask the volunteer who claimed it to update it.');
      return;
    }
    setBusyId(delivery.id);
    try {
      const response = await api.updateDeliveryStatus(delivery.id, {
        status: next,
        volunteerName: delivery.claimedBy.name,
        claimToken,
      });
      if (next === 'delivered') {
        toast.success(`Delivery to ${response.delivery.shelterName} completed.`);
      } else {
        toast.success(
          `${itemLinesLabel(response.delivery.items)} to ${response.delivery.shelterName} is now ${DELIVERY_STATUS_LABELS[next].toLowerCase()}.`,
        );
      }
      await reload();
    } catch (caught) {
      if (caught instanceof ApiError) {
        toast.error(caught.message);
        if (
          caught.code === 'DELIVERY_ALREADY_CLAIMED' ||
          caught.code === 'INVALID_STATUS_TRANSITION' ||
          caught.code === 'NOT_YOUR_DELIVERY' ||
          caught.code === 'STALE_UPDATE' ||
          caught.status === 404
        ) {
          await reload();
        }
      } else {
        toast.error('Could not update the delivery. Please try again.');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell>
      {/* Page header */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ember">Volunteer workspace</Badge>
            <Badge tone="neutral">Demo mode · no sign-in</Badge>
          </div>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.75rem]">
            Volunteer deliveries
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-ink-soft">
            Claim an open route, then move it forward one step at a time: picked up, in transit,
            delivered. Only one volunteer can claim a route.
          </p>
        </div>

        <div className="w-full max-w-sm shrink-0 rounded-[24px] border border-line bg-ivory-50 p-4 shadow-card">
          <label htmlFor="volunteer-name" className="text-sm font-medium text-charcoal">
            Volunteering as
          </label>
          <input
            id="volunteer-name"
            type="text"
            autoComplete="name"
            placeholder="Your name, e.g. Maya Khan"
            value={volunteerName}
            onChange={(event) => handleNameChange(event.target.value)}
            className={cn(controlClass(false), 'mt-1.5 py-2 text-sm')}
          />
          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
            Saved in this browser. Your claimed deliveries show their next step here.
          </p>
        </div>
      </div>

      {/* Status filter */}
      <div className="mt-8">
        <div
          role="group"
          aria-label="Filter by status"
          className="inline-flex w-fit max-w-full flex-wrap gap-1 rounded-full border border-line bg-ivory-50 p-1"
        >
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={statusFilter === tab.value}
              onClick={() => setStatusFilter(tab.value)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-sm font-medium transition',
                statusFilter === tab.value
                  ? 'bg-forest-800 text-ivory-50'
                  : 'text-ink-soft hover:bg-ivory-200 hover:text-forest-900',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Delivery list */}
      <section aria-label="Deliveries" className="mt-6">
        {error && <ErrorState message={error} onRetry={() => void reload()} />}

        {loading && !hasData && !error && (
          <div className="space-y-4" aria-hidden="true">
            {[0, 1, 2].map((item) => (
              <div key={item} className="rounded-[26px] border border-line bg-ivory-50 p-6">
                <div className="flex gap-4">
                  <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />
                  <div className="flex-1 space-y-3">
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-4 w-72 max-w-full" />
                    <Skeleton className="h-4 w-56" />
                  </div>
                </div>
              </div>
            ))}
            <p className="sr-only" role="status">Loading deliveries…</p>
          </div>
        )}

        {!error && !loading && deliveries.length === 0 && (
          <EmptyState
            icon={<TruckIcon className="h-6 w-6" />}
            title="No deliveries yet"
            description="Deliveries appear here when an admin approves a shelter request and creates a delivery for it. Check back soon."
          />
        )}

        {!error && deliveries.length > 0 && visible.length === 0 && (
          <EmptyState
            icon={<TruckIcon className="h-6 w-6" />}
            title="No deliveries with this status"
            description="Try another status, or choose All to see every delivery."
            action={
              <Button variant="secondary" onClick={() => setStatusFilter('all')}>
                Show all deliveries
              </Button>
            }
          />
        )}

        {visible.length > 0 && (
          <div
            className={cn('grid gap-4 transition-opacity', loading && 'opacity-60')}
            aria-busy={loading}
          >
            {visible.map((delivery) => (
              <DeliveryCard
                key={delivery.id}
                delivery={delivery}
                mine={isMine(delivery)}
                busy={busyId === delivery.id}
                onClaim={(selected) => setClaimTarget(selected)}
                onAdvance={handleAdvance}
              />
            ))}
          </div>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {loading
            ? 'Loading deliveries'
            : `${visible.length} ${visible.length === 1 ? 'delivery' : 'deliveries'} shown${
                volunteerName.trim() === ''
                  ? ''
                  : ` as ${volunteerName.trim()}`
              }`}
        </p>
      </section>

      {claimTarget && (
        <ClaimModal
          delivery={claimTarget}
          defaultName={volunteerName}
          onClose={() => setClaimTarget(null)}
          onClaimed={handleClaimed}
        />
      )}
    </AppShell>
  );
}
