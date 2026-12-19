import { useMemo, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { controlClass } from '../components/ui/Field';
import {
  ClockIcon,
  LayersIcon,
  PackageIcon,
  PlusIcon,
  SearchIcon,
  TruckIcon,
} from '../components/ui/Icons';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { DonationCard } from '../features/donations/DonationCard';
import { DonationFormModal } from '../features/donations/DonationFormModal';
import { useDonations } from '../features/donations/useDonations';
import { ApiError, api } from '../lib/api';
import { cn } from '../lib/cn';
import {
  DONATION_STATUSES,
  DONATION_STATUS_LABELS,
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  itemCount,
} from '../lib/labels';
import type { Donation, DonationStatus, ItemType } from '../lib/types';

type StatusFilter = DonationStatus | 'all';
type TypeFilter = ItemType | 'all';

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  ...DONATION_STATUSES.map((status) => ({ value: status, label: DONATION_STATUS_LABELS[status] })),
];

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export default function DonorInventory() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ donation: Donation | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { donations, summary, loading, error, reload } = useDonations({
    status: statusFilter,
    itemType: typeFilter,
  });

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return donations;
    return donations.filter((donation) =>
      [donation.collectionPoint, donation.donorName, donation.notes, ITEM_TYPE_LABELS[donation.itemType].many].some(
        (text) => text.toLowerCase().includes(query),
      ),
    );
  }, [donations, search]);

  const hasActiveFilters = statusFilter !== 'all' || typeFilter !== 'all' || search.trim() !== '';

  function clearFilters() {
    setStatusFilter('all');
    setTypeFilter('all');
    setSearch('');
  }

  async function handleQuickStatus(donation: Donation, status: DonationStatus) {
    setBusyId(donation.id);
    try {
      const response = await api.updateDonation(donation.id, {
        status,
        updatedAt: donation.updatedAt,
      });
      const label = itemCount(response.donation.itemType, response.donation.quantity);
      toast.success(
        status === 'active'
          ? `${label} at ${response.donation.collectionPoint} are active again.`
          : `${label} at ${response.donation.collectionPoint} paused.`,
      );
      await reload();
    } catch (caught) {
      if (caught instanceof ApiError) {
        toast.error(caught.message);
        if (caught.code === 'STALE_UPDATE' || caught.status === 404) await reload();
      } else {
        toast.error('Could not update the donation. Please try again.');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaved(saved: Donation, mode: 'created' | 'updated') {
    setForm(null);
    const label = itemCount(saved.itemType, saved.quantity);
    toast.success(
      mode === 'created'
        ? `${label} listed at ${saved.collectionPoint}.`
        : `${label} at ${saved.collectionPoint} updated.`,
    );
    await reload();
  }

  const summaryCards = [
    {
      label: 'Items ready to give',
      value: summary?.itemsAvailable,
      hint: `${summary?.activeListings ?? 0} active ${summary?.activeListings === 1 ? 'listing' : 'listings'}`,
      icon: <PackageIcon className="h-5 w-5" />,
      tile: 'bg-forest-800 text-ivory-50',
    },
    {
      label: 'Reserved for requests',
      value: summary?.itemsReserved,
      hint: 'Held for approved shelter requests',
      icon: <ClockIcon className="h-5 w-5" />,
      tile: 'bg-ember-500 text-ivory-50',
    },
    {
      label: 'Delivered to shelters',
      value: summary?.itemsDelivered,
      hint: 'Counted when a delivery completes',
      icon: <TruckIcon className="h-5 w-5" />,
      tile: 'bg-wheat-500 text-forest-950',
    },
    {
      label: 'Total listings',
      value: summary?.totalListings,
      hint: `${formatNumber(summary?.itemsTotal ?? 0)} items listed in total`,
      icon: <LayersIcon className="h-5 w-5" />,
      tile: 'border border-forest-800/10 bg-forest-50 text-forest-800',
    },
  ];

  return (
    <AppShell>
      {/* Page header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ember">Donor workspace</Badge>
            <Badge tone="neutral">Demo mode · no sign-in</Badge>
          </div>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.75rem]">
            Donation inventory
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-ink-soft">
            List what you have collected and keep the counts honest. Quantities can never drop
            below what is reserved or delivered.
          </p>
        </div>
        <Button size="lg" onClick={() => setForm({ donation: null })} className="shrink-0">
          <PlusIcon className="h-4.5 w-4.5" /> Add donation
        </Button>
      </div>

      {/* Summary cards */}
      <section aria-label="Inventory summary" className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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
            {card.value === undefined ? (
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

      {/* Filters */}
      <div className="mt-8 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <label htmlFor="donation-search" className="sr-only">
              Search donations by place, donor or notes
            </label>
            <input
              id="donation-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search place, donor or notes"
              className={cn(controlClass(false), 'w-full py-2 pl-10 text-sm sm:w-72')}
            />
          </div>
          <div>
            <label htmlFor="type-filter" className="sr-only">
              Filter by item type
            </label>
            <select
              id="type-filter"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
              className={cn(controlClass(false), 'w-full py-2 text-sm sm:w-44')}
            >
              <option value="all">All item types</option>
              {ITEM_TYPES.map((type) => (
                <option key={type} value={type}>
                  {capitalized(ITEM_TYPE_LABELS[type].many)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Donation list */}
      <section aria-label="Donations" className="mt-6">
        {error && <ErrorState message={error} onRetry={() => void reload()} />}

        {loading && donations.length === 0 && !error && (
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
            <p className="sr-only" role="status">Loading donations…</p>
          </div>
        )}

        {!error && !loading && visible.length === 0 && (
          hasActiveFilters ? (
            <EmptyState
              icon={<SearchIcon className="h-6 w-6" />}
              title="No donations match these filters"
              description="Try a different status, item type or search word."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<PackageIcon className="h-6 w-6" />}
              title="No donations yet"
              description="List your first blankets, jackets, sweaters or winter kits. They will show up here as available stock."
              action={
                <Button onClick={() => setForm({ donation: null })}>
                  <PlusIcon className="h-4 w-4" /> Add your first donation
                </Button>
              }
            />
          )
        )}

        {visible.length > 0 && (
          <div
            className={cn('grid gap-4 transition-opacity', loading && 'opacity-60')}
            aria-busy={loading}
          >
            {visible.map((donation) => (
              <DonationCard
                key={donation.id}
                donation={donation}
                busy={busyId === donation.id}
                onEdit={(selected) => setForm({ donation: selected })}
                onQuickStatus={handleQuickStatus}
              />
            ))}
          </div>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {loading ? 'Loading donations' : `${visible.length} ${visible.length === 1 ? 'donation' : 'donations'} shown`}
        </p>
      </section>

      {form && (
        <DonationFormModal
          donation={form.donation}
          onClose={() => setForm(null)}
          onSaved={handleSaved}
        />
      )}
    </AppShell>
  );
}
