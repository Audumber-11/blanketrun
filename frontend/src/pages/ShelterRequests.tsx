import { useMemo, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  CheckIcon,
  ClockIcon,
  LayersIcon,
  PlusIcon,
  ShieldIcon,
  TruckIcon,
} from '../components/ui/Icons';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { RequestCard } from '../features/shelter/RequestCard';
import { RequestFormModal } from '../features/shelter/RequestFormModal';
import { useRequests } from '../features/shelter/useRequests';
import { cn } from '../lib/cn';
import { REQUEST_STATUSES, REQUEST_STATUS_LABELS, itemLinesLabel } from '../lib/labels';
import type { RequestStatus, ShelterRequest } from '../lib/types';

type StatusFilter = RequestStatus | 'all';

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  ...REQUEST_STATUSES.map((status) => ({ value: status, label: REQUEST_STATUS_LABELS[status] })),
];

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export default function ShelterRequests() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formOpen, setFormOpen] = useState(false);

  const { requests, loading, error, reload } = useRequests();

  const counts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((request) => request.status === 'pending').length,
      inProgress: requests.filter(
        (request) => request.status === 'approved' || request.status === 'partially_fulfilled',
      ).length,
      fulfilled: requests.filter((request) => request.status === 'fulfilled').length,
    }),
    [requests],
  );

  const visible = useMemo(
    () =>
      statusFilter === 'all'
        ? requests
        : requests.filter((request) => request.status === statusFilter),
    [requests, statusFilter],
  );

  const hasData = requests.length > 0;

  function handleSaved(saved: ShelterRequest) {
    setFormOpen(false);
    setStatusFilter('all');
    toast.success(`Request for ${itemLinesLabel(saved.items)} sent to ${saved.shelterName}.`);
    void reload();
  }

  const summaryCards = [
    {
      label: 'Total requests',
      value: counts.all,
      hint: 'Every request from your shelter',
      icon: <LayersIcon className="h-5 w-5" />,
      tile: 'border border-forest-800/10 bg-forest-50 text-forest-800',
    },
    {
      label: 'Pending approval',
      value: counts.pending,
      hint: 'Waiting for an admin to approve',
      icon: <ClockIcon className="h-5 w-5" />,
      tile: 'bg-wheat-500 text-forest-950',
    },
    {
      label: 'Being fulfilled',
      value: counts.inProgress,
      hint: 'Approved or partly delivered',
      icon: <TruckIcon className="h-5 w-5" />,
      tile: 'bg-ember-500 text-ivory-50',
    },
    {
      label: 'Fulfilled',
      value: counts.fulfilled,
      hint: 'All requested items delivered',
      icon: <CheckIcon className="h-5 w-5" />,
      tile: 'bg-forest-800 text-ivory-50',
    },
  ];

  return (
    <AppShell>
      {/* Page header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ember">Shelter workspace</Badge>
            <Badge tone="neutral">Demo mode · no sign-in</Badge>
          </div>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.75rem]">
            Shelter requests
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-ink-soft">
            Ask for the winter items your shelter needs and follow each request from pending to
            fulfilled. A request moves forward when an admin approves it and a volunteer delivers.
          </p>
        </div>
        <Button size="lg" onClick={() => setFormOpen(true)} className="shrink-0">
          <PlusIcon className="h-4.5 w-4.5" /> New request
        </Button>
      </div>

      {/* Summary cards */}
      <section aria-label="Request summary" className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-[24px] border border-line bg-ivory-50 p-4 shadow-card sm:p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] leading-snug font-medium text-ink-soft">{card.label}</p>
              <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', card.tile)}>
                {card.icon}
              </span>
            </div>
            {loading && !hasData ? (
              <Skeleton className="mt-3 h-9 w-20" />
            ) : (
              <p className="mt-2 font-display text-4xl leading-none font-semibold tracking-tight text-forest-950">
                {formatNumber(card.value)}
              </p>
            )}
            <p className="mt-2 text-xs leading-snug text-ink-soft">{card.hint}</p>
          </div>
        ))}
      </section>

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

      {/* Request list */}
      <section aria-label="Shelter requests" className="mt-6">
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
                    <Skeleton className="h-2.5 w-full max-w-xl" />
                  </div>
                </div>
              </div>
            ))}
            <p className="sr-only" role="status">Loading shelter requests…</p>
          </div>
        )}

        {!error && !loading && requests.length === 0 && (
          <EmptyState
            icon={<ShieldIcon className="h-6 w-6" />}
            title="No shelter requests yet"
            description="Send your first request for blankets, jackets, sweaters or winter kits. You can follow its progress here."
            action={
              <Button onClick={() => setFormOpen(true)}>
                <PlusIcon className="h-4 w-4" /> Send your first request
              </Button>
            }
          />
        )}

        {!error && requests.length > 0 && visible.length === 0 && (
          <EmptyState
            icon={<ShieldIcon className="h-6 w-6" />}
            title="No requests with this status"
            description="Try another status, or choose All to see every request."
            action={
              <Button variant="secondary" onClick={() => setStatusFilter('all')}>
                Show all requests
              </Button>
            }
          />
        )}

        {visible.length > 0 && (
          <div
            className={cn('grid gap-4 transition-opacity', loading && 'opacity-60')}
            aria-busy={loading}
          >
            {visible.map((request) => (
              <RequestCard key={request.id} request={request} />
            ))}
          </div>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {loading
            ? 'Loading shelter requests'
            : `${visible.length} ${visible.length === 1 ? 'request' : 'requests'} shown`}
        </p>
      </section>

      {formOpen && (
        <RequestFormModal onClose={() => setFormOpen(false)} onSaved={handleSaved} />
      )}
    </AppShell>
  );
}
