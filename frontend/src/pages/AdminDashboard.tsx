import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Field, controlClass } from '../components/ui/Field';
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  LayersIcon,
  MapPinIcon,
  PackageIcon,
  SearchIcon,
  ShieldIcon,
  TruckIcon,
  UsersIcon,
} from '../components/ui/Icons';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorState, Skeleton, Spinner } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import {
  ApiError,
  api,
  IS_LOCAL_API,
  readStoredAdminKey,
  writeStoredAdminKey,
} from '../lib/api';
import { cn } from '../lib/cn';
import {
  DELIVERY_STATUS_LABELS,
  DONATION_STATUSES,
  DONATION_STATUS_LABELS,
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  REQUEST_PRIORITIES,
  REQUEST_PRIORITY_LABELS,
  REQUEST_STATUSES,
  REQUEST_STATUS_LABELS,
  formatDateTime,
  itemCount,
  itemLinesLabel,
} from '../lib/labels';
import type {
  DashboardStats,
  Delivery,
  DeliveryStatus,
  Donation,
  DonationStatus,
  DonationSummary,
  ItemType,
  RequestStatus,
  ShelterRequest,
} from '../lib/types';
import { ItemIcon } from '../features/donations/ItemIcon';

interface AdminData {
  stats: DashboardStats;
  donations: Donation[];
  summary: DonationSummary;
  requests: ShelterRequest[];
  deliveries: Delivery[];
}

type ConfirmAction = { kind: 'approve' | 'reject' | 'deliver'; request: ShelterRequest };

const REQUEST_TONES = {
  pending: 'wheat',
  approved: 'forest',
  rejected: 'danger',
  partially_fulfilled: 'ember',
  fulfilled: 'forest',
} as const satisfies Record<RequestStatus, string>;

const DELIVERY_TONES = {
  available: 'wheat',
  claimed: 'ember',
  picked_up: 'ember',
  in_transit: 'ember',
  delivered: 'forest',
} as const satisfies Record<DeliveryStatus, string>;

const PRIORITY_TONES = {
  low: 'neutral',
  medium: 'wheat',
  high: 'ember',
  urgent: 'danger',
} as const satisfies Record<(typeof REQUEST_PRIORITIES)[number], string>;

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function remainingToShip(request: ShelterRequest): number {
  return request.items.reduce(
    (total, line) => total + Math.max(line.reserved - line.assigned - line.fulfilled, 0),
    0,
  );
}

function canCreateDelivery(request: ShelterRequest): boolean {
  return (
    (request.status === 'approved' || request.status === 'partially_fulfilled') &&
    remainingToShip(request) > 0
  );
}

export default function AdminDashboard() {
  const toast = useToast();
  const initialKey = readStoredAdminKey();

  const [adminKey, setAdminKey] = useState(initialKey);
  const [keyInput, setKeyInput] = useState(initialKey);
  const [unlocked, setUnlocked] = useState(false);
  const [loading, setLoading] = useState(Boolean(initialKey));
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AdminData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);

  const [requestFilter, setRequestFilter] = useState<RequestStatus | 'all'>('pending');
  const [donationSearch, setDonationSearch] = useState('');
  const [donationType, setDonationType] = useState<ItemType | 'all'>('all');
  const [donationStatus, setDonationStatus] = useState<DonationStatus | 'all'>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryStatus | 'all'>('all');

  const load = useCallback(async (key: string, showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const [stats, donationsRes, requestsRes, deliveriesRes] = await Promise.all([
        api.getStats(),
        api.listDonations(),
        api.listRequests(),
        api.listDeliveries(),
      ]);
      setData({
        stats,
        donations: donationsRes.donations,
        summary: donationsRes.summary,
        requests: requestsRes.requests,
        deliveries: deliveriesRes.deliveries,
      });
      setUnlocked(true);
      setAdminKey(key);
      writeStoredAdminKey(key);
    } catch (caught) {
      setData(null);
      if (
        caught instanceof ApiError &&
        (caught.code === 'ADMIN_REQUIRED' || caught.code === 'ADMIN_NOT_CONFIGURED')
      ) {
        setUnlocked(false);
        writeStoredAdminKey('');
      }
      setError(caught instanceof ApiError ? caught.message : 'Could not load admin data. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialKey) void load(initialKey);
    // The stored key is read once on mount. Later reloads call load(adminKey) directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = keyInput.trim();
    if (key.length < 8) {
      setError('Enter the admin access key. It is at least 8 characters long.');
      return;
    }
    void load(key);
  }

  function handleSignOut() {
    writeStoredAdminKey('');
    setAdminKey('');
    setKeyInput('');
    setData(null);
    setUnlocked(false);
    setError(null);
    setConfirm(null);
  }

  async function runConfirm(action: ConfirmAction) {
    const requestId = action.request.id;
    const busyKey = `${action.kind}:${requestId}`;
    setBusy(busyKey);
    try {
      if (action.kind === 'approve') {
        const response = await api.updateRequest(requestId, { status: 'approved' }, adminKey);
        toast.success(`Approved ${response.request.shelterName}. Stock is now reserved for this request.`);
      } else if (action.kind === 'reject') {
        const response = await api.updateRequest(requestId, { status: 'rejected' }, adminKey);
        toast.success(`Rejected ${response.request.shelterName}'s request. No stock was reserved.`);
      } else {
        const response = await api.createDelivery({ requestId }, adminKey);
        toast.success(`Delivery created for ${response.delivery.shelterName}. Volunteers can claim it now.`);
      }
      setConfirm(null);
      await load(adminKey, false);
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'The action failed. Please try again.');
      if (caught instanceof ApiError && caught.code === 'INSUFFICIENT_STOCK') setConfirm(null);
      await load(adminKey, false);
    } finally {
      setBusy(null);
    }
  }

  const visibleRequests = useMemo(() => {
    const list = data?.requests ?? [];
    const filtered =
      requestFilter === 'all' ? list : list.filter((request) => request.status === requestFilter);
    return [...filtered].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      const priorityDiff =
        REQUEST_PRIORITIES.indexOf(b.priority) - REQUEST_PRIORITIES.indexOf(a.priority);
      if (priorityDiff !== 0) return priorityDiff;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
  }, [data, requestFilter]);

  const visibleDonations = useMemo(() => {
    const query = donationSearch.trim().toLowerCase();
    return (data?.donations ?? []).filter(
      (donation) =>
        (donationType === 'all' || donation.itemType === donationType) &&
        (donationStatus === 'all' || donation.status === donationStatus) &&
        (query === '' ||
          [
            donation.collectionPoint,
            donation.donorName,
            donation.notes,
            ITEM_TYPE_LABELS[donation.itemType].many,
          ].some((text) => text.toLowerCase().includes(query))),
    );
  }, [data, donationSearch, donationType, donationStatus]);

  const visibleDeliveries = useMemo(() => {
    const list = data?.deliveries ?? [];
    return deliveryFilter === 'all'
      ? list
      : list.filter((delivery) => delivery.status === deliveryFilter);
  }, [data, deliveryFilter]);

  // ------------------------------------------------------------------ key gate

  if (!unlocked) {
    return (
      <AppShell>
        <div className="mx-auto max-w-lg">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ember">Admin workspace</Badge>
            <Badge tone="neutral">Protected actions</Badge>
          </div>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.75rem]">
            Admin dashboard
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-ink-soft">
            Approving requests, rejecting requests and creating deliveries need an admin access
            key. The server checks the key on every admin action, so a browser cannot grant
            itself admin rights.
          </p>

          <form
            noValidate
            onSubmit={handleUnlock}
            className="mt-7 rounded-[28px] border border-line bg-ivory-50 p-6 shadow-card sm:p-7"
          >
            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800"
              >
                <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            <Field
              id="admin-key"
              label="Admin access key"
              hint={
                IS_LOCAL_API
                  ? 'Local demo key: local-admin-key'
                  : 'Ask the project team for the admin access key. It is not stored in the public site.'
              }
            >
              <input
                id="admin-key"
                name="admin-key"
                type="password"
                autoComplete="off"
                placeholder="Enter the admin access key"
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                className={controlClass(Boolean(error))}
              />
            </Field>

            <Button type="submit" size="lg" disabled={loading} className="mt-5 w-full">
              {loading && <Spinner className="h-4 w-4" />}
              {loading ? 'Checking key…' : 'Unlock dashboard'}
            </Button>
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              The key is kept in this browser tab only (session storage). It is sent only in the
              x-admin-key header on admin actions.
            </p>
          </form>
        </div>
      </AppShell>
    );
  }

  const stats = data?.stats;
  const totals = stats?.totals;

  const overviewCards = totals
    ? [
        {
          label: 'Pending requests',
          value: totals.requestsPending,
          hint: 'Waiting for a decision',
          icon: <ClockIcon className="h-5 w-5" />,
          tile: 'bg-wheat-500 text-forest-950',
        },
        {
          label: 'Approved requests',
          value: totals.requestsApproved + totals.requestsPartiallyFulfilled,
          hint: `${totals.requestsPartiallyFulfilled} partly delivered`,
          icon: <CheckIcon className="h-5 w-5" />,
          tile: 'bg-forest-800 text-ivory-50',
        },
        {
          label: 'Active deliveries',
          value: totals.deliveriesAvailable + totals.deliveriesInProgress,
          hint: `${totals.deliveriesAvailable} open · ${totals.deliveriesInProgress} on the road`,
          icon: <TruckIcon className="h-5 w-5" />,
          tile: 'bg-ember-500 text-ivory-50',
        },
        {
          label: 'Completed deliveries',
          value: totals.deliveriesCompleted,
          hint: 'Delivered to shelters',
          icon: <CheckIcon className="h-5 w-5" />,
          tile: 'bg-forest-800 text-ivory-50',
        },
        {
          label: 'Total donations',
          value: totals.donations,
          hint: `${formatNumber(totals.itemsTotal)} items listed`,
          icon: <LayersIcon className="h-5 w-5" />,
          tile: 'border border-forest-800/10 bg-forest-50 text-forest-800',
        },
        {
          label: 'Available inventory',
          value: totals.itemsAvailable,
          hint: 'Active listings only',
          icon: <PackageIcon className="h-5 w-5" />,
          tile: 'bg-forest-800 text-ivory-50',
        },
        {
          label: 'Reserved inventory',
          value: totals.itemsReserved,
          hint: 'Held for approved requests',
          icon: <ClockIcon className="h-5 w-5" />,
          tile: 'bg-ember-500 text-ivory-50',
        },
        {
          label: 'Items delivered',
          value: totals.itemsDelivered,
          hint: 'Winter essentials distributed',
          icon: <TruckIcon className="h-5 w-5" />,
          tile: 'bg-wheat-500 text-forest-950',
        },
      ]
    : [];

  const impact = totals
    ? [
        { label: 'Donations', value: totals.donations },
        { label: 'Shelters served', value: totals.sheltersServed },
        { label: 'Active volunteers', value: stats?.volunteers.active ?? 0 },
        { label: 'Items delivered', value: totals.itemsDelivered },
        { label: 'Completed deliveries', value: totals.deliveriesCompleted },
      ]
    : [];

  const requestCounts = {
    all: data?.requests.length ?? 0,
    ...Object.fromEntries(
      REQUEST_STATUSES.map((status) => [
        status,
        (data?.requests ?? []).filter((request) => request.status === status).length,
      ]),
    ),
  } as Record<RequestStatus | 'all', number>;

  return (
    <AppShell>
      {/* Page header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ember">Admin workspace</Badge>
            <Badge tone="neutral">
              {stats?.containsSampleData ? 'Demo data included' : 'Live data'}
            </Badge>
          </div>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.75rem]">
            Admin dashboard
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-ink-soft">
            Overview of donations, shelter requests and deliveries. Approve or reject requests,
            create deliveries, and watch the real numbers move.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" onClick={() => void load(adminKey)} disabled={loading}>
            {loading ? <Spinner className="h-4 w-4" /> : null}
            Refresh
          </Button>
          <Button variant="ghost" onClick={handleSignOut}>
            Lock dashboard
          </Button>
        </div>
      </div>

      {error && (
        <div className="mt-6">
          <ErrorState message={error} onRetry={() => void load(adminKey)} />
        </div>
      )}

      {loading && !data && (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => (
            <div key={item} className="rounded-[24px] border border-line bg-ivory-50 p-5 shadow-card">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-9 w-20" />
              <Skeleton className="mt-3 h-3 w-28" />
            </div>
          ))}
          <p className="sr-only" role="status">Loading admin data…</p>
        </div>
      )}

      {data && totals && stats && (
        <>
          {/* Overview */}
          <section aria-label="Overview" className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {overviewCards.map((card) => (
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
                <p className="mt-2 font-display text-4xl leading-none font-semibold tracking-tight text-forest-950">
                  {formatNumber(card.value)}
                </p>
                <p className="mt-2 text-xs leading-snug text-ink-soft">{card.hint}</p>
              </div>
            ))}
          </section>

          {/* Impact */}
          <section
            aria-labelledby="impact-title"
            className="mt-6 rounded-[28px] bg-forest-950 px-6 py-7 text-ivory-50 sm:px-8"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-300 uppercase">
                  Impact
                </p>
                <h2 id="impact-title" className="mt-1.5 font-display text-2xl tracking-tight text-ivory-50">
                  Measured from real records.
                </h2>
              </div>
              {stats.containsSampleData && (
                <p className="text-xs text-ivory-100/70">
                  Includes records marked “Sample”. No figures here are invented.
                </p>
              )}
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-5">
              {impact.map((item) => (
                <div key={item.label} className="flex flex-col border-l-2 border-ivory-100/20 pl-4">
                  <dt className="order-2 mt-1.5 text-sm leading-snug text-ivory-100/70">{item.label}</dt>
                  <dd className="order-1 font-display text-4xl leading-none font-semibold tracking-tight text-ivory-50">
                    {formatNumber(item.value)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Request management */}
          <section aria-labelledby="requests-title" className="mt-10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                  Request management
                </p>
                <h2 id="requests-title" className="mt-1.5 font-display text-2xl tracking-tight text-forest-950 sm:text-[1.7rem]">
                  Approve, reject and ship shelter requests.
                </h2>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-ink-soft">
                {formatNumber(totals.itemsAvailable)} items are available right now. Approval
                reserves stock oldest first; a shortage is refused and nothing is reserved.
              </p>
            </div>

            <div
              role="group"
              aria-label="Filter requests by status"
              className="mt-5 inline-flex w-fit max-w-full flex-wrap gap-1 rounded-full border border-line bg-ivory-50 p-1"
            >
              {(['all', ...REQUEST_STATUSES] as Array<RequestStatus | 'all'>).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={requestFilter === status}
                  onClick={() => setRequestFilter(status)}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-sm font-medium transition',
                    requestFilter === status
                      ? 'bg-forest-800 text-ivory-50'
                      : 'text-ink-soft hover:bg-ivory-200 hover:text-forest-900',
                  )}
                >
                  {status === 'all' ? 'All' : REQUEST_STATUS_LABELS[status]} ({requestCounts[status] ?? 0})
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4">
              {visibleRequests.length === 0 ? (
                <EmptyState
                  icon={<ShieldIcon className="h-6 w-6" />}
                  title={
                    requestFilter === 'pending'
                      ? 'No requests waiting for a decision'
                      : 'No requests with this status'
                  }
                  description="Choose another status filter to see more requests, or wait for a shelter to send a new one."
                  action={
                    requestFilter !== 'all' ? (
                      <Button variant="secondary" onClick={() => setRequestFilter('all')}>
                        Show all requests
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                visibleRequests.map((request) => {
                  const shippable = remainingToShip(request);
                  return (
                    <article
                      key={request.id}
                      className="rounded-[26px] border border-line bg-ivory-50 p-5 shadow-card sm:p-6"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-[1.35rem] leading-tight font-semibold tracking-tight text-forest-950">
                              {request.shelterName}
                            </h3>
                            <Badge tone={REQUEST_TONES[request.status]}>
                              {REQUEST_STATUS_LABELS[request.status]}
                            </Badge>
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
                          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Requested items">
                            {request.items.map((line) => (
                              <li
                                key={line.itemType}
                                className="inline-flex items-center gap-1.5 text-sm text-charcoal"
                              >
                                <ItemIcon type={line.itemType} className="h-4 w-4 text-forest-700" />
                                {itemCount(line.itemType, line.quantity)}
                                {line.reserved > 0 && (
                                  <span className="text-xs text-ink-soft">
                                    · {line.fulfilled}/{line.quantity} delivered
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col lg:items-stretch">
                          {request.status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => setConfirm({ kind: 'approve', request })}
                                disabled={Boolean(busy)}
                              >
                                <CheckIcon className="h-4 w-4" /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => setConfirm({ kind: 'reject', request })}
                                disabled={Boolean(busy)}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                          {canCreateDelivery(request) && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setConfirm({ kind: 'deliver', request })}
                              disabled={Boolean(busy)}
                            >
                              <TruckIcon className="h-4 w-4" />
                              Create delivery ({shippable} ready)
                            </Button>
                          )}
                          {request.status === 'rejected' && (
                            <span className="text-xs text-ink-soft">No stock reserved</span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>

          {/* Donation management */}
          <section aria-labelledby="donations-title" className="mt-12">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                  Donation management
                </p>
                <h2 id="donations-title" className="mt-1.5 font-display text-2xl tracking-tight text-forest-950 sm:text-[1.7rem]">
                  Every listing and its stock counts.
                </h2>
              </div>
              <p className="text-xs text-ink-soft">
                {data.summary.activeListings} active · {data.summary.itemsAvailable} available ·{' '}
                {data.summary.itemsReserved} reserved · {data.summary.itemsDelivered} delivered
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative lg:w-72">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-soft" />
                <label htmlFor="admin-donation-search" className="sr-only">
                  Search donations by place, donor or notes
                </label>
                <input
                  id="admin-donation-search"
                  type="search"
                  value={donationSearch}
                  onChange={(event) => setDonationSearch(event.target.value)}
                  placeholder="Search place, donor or notes"
                  className={cn(controlClass(false), 'w-full py-2 pl-10 text-sm')}
                />
              </div>
              <div>
                <label htmlFor="admin-type-filter" className="sr-only">
                  Filter donations by item category
                </label>
                <select
                  id="admin-type-filter"
                  value={donationType}
                  onChange={(event) => setDonationType(event.target.value as ItemType | 'all')}
                  className={cn(controlClass(false), 'w-full py-2 text-sm sm:w-48')}
                >
                  <option value="all">All categories</option>
                  {ITEM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {ITEM_TYPE_LABELS[type].many}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="admin-status-filter" className="sr-only">
                  Filter donations by availability
                </label>
                <select
                  id="admin-status-filter"
                  value={donationStatus}
                  onChange={(event) => setDonationStatus(event.target.value as DonationStatus | 'all')}
                  className={cn(controlClass(false), 'w-full py-2 text-sm sm:w-44')}
                >
                  <option value="all">All availability</option>
                  {DONATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {DONATION_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5 overflow-hidden rounded-[26px] border border-line bg-ivory-50 shadow-card">
              {visibleDonations.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<PackageIcon className="h-6 w-6" />}
                    title="No donations match these filters"
                    description="Change the search word, category or availability filter to see more donations."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="bg-ivory-200/60 text-xs tracking-wide text-ink-soft uppercase">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Item</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Total</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Available</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Reserved</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Delivered</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Condition</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Collection point / donor</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Availability</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {visibleDonations.map((donation) => (
                        <tr key={donation.id} className="align-top">
                          <td className="px-4 py-3 font-medium text-charcoal">
                            <span className="inline-flex items-center gap-2">
                              <ItemIcon type={donation.itemType} className="h-4 w-4 text-forest-700" />
                              {ITEM_TYPE_LABELS[donation.itemType].many}
                            </span>
                            {donation.isSample && (
                              <Badge tone="wheat" className="ml-2">Sample</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-charcoal">{formatNumber(donation.quantity)}</td>
                          <td className="px-4 py-3 font-semibold text-forest-800">{formatNumber(donation.available)}</td>
                          <td className="px-4 py-3 text-charcoal">{formatNumber(donation.reserved)}</td>
                          <td className="px-4 py-3 text-charcoal">{formatNumber(donation.delivered)}</td>
                          <td className="px-4 py-3 text-ink-soft">
                            {donation.condition === 'gently_used'
                              ? 'Gently used'
                              : donation.condition === 'new'
                                ? 'New'
                                : 'Used'}
                          </td>
                          <td className="px-4 py-3 text-ink-soft">
                            <span className="block text-charcoal">{donation.collectionPoint}</span>
                            {donation.donorName}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={donation.status === 'active' ? 'forest' : 'neutral'}>
                              {DONATION_STATUS_LABELS[donation.status]}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* Delivery management */}
          <section aria-labelledby="deliveries-title" className="mt-12">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                  Delivery management
                </p>
                <h2 id="deliveries-title" className="mt-1.5 font-display text-2xl tracking-tight text-forest-950 sm:text-[1.7rem]">
                  Open routes, volunteers and completed drops.
                </h2>
              </div>
              <p className="text-xs text-ink-soft">
                {totals.deliveriesAvailable} available · {totals.deliveriesInProgress} in progress ·{' '}
                {totals.deliveriesCompleted} delivered
              </p>
            </div>

            <div
              role="group"
              aria-label="Filter deliveries by status"
              className="mt-5 inline-flex w-fit max-w-full flex-wrap gap-1 rounded-full border border-line bg-ivory-50 p-1"
            >
              {(['all', 'available', 'claimed', 'picked_up', 'in_transit', 'delivered'] as Array<
                DeliveryStatus | 'all'
              >).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={deliveryFilter === status}
                  onClick={() => setDeliveryFilter(status)}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-sm font-medium transition',
                    deliveryFilter === status
                      ? 'bg-forest-800 text-ivory-50'
                      : 'text-ink-soft hover:bg-ivory-200 hover:text-forest-900',
                  )}
                >
                  {status === 'all' ? 'All' : DELIVERY_STATUS_LABELS[status]}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4">
              {visibleDeliveries.length === 0 ? (
                <EmptyState
                  icon={<TruckIcon className="h-6 w-6" />}
                  title="No deliveries with this status"
                  description="Create a delivery from an approved request above, or choose another status filter."
                />
              ) : (
                visibleDeliveries.map((delivery) => (
                  <article
                    key={delivery.id}
                    className="rounded-[26px] border border-line bg-ivory-50 p-5 shadow-card sm:p-6"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-[1.25rem] leading-tight font-semibold tracking-tight text-forest-950">
                            {itemLinesLabel(delivery.items)}
                          </h3>
                          <Badge tone={DELIVERY_TONES[delivery.status]}>
                            {DELIVERY_STATUS_LABELS[delivery.status]}
                          </Badge>
                          {delivery.isSample && <Badge tone="wheat">Sample</Badge>}
                        </div>
                        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPinIcon className="h-4 w-4 shrink-0 text-forest-700" />
                            <span className="text-charcoal">{delivery.pickupPoint || 'Unknown pickup point'}</span>
                          </span>
                          <span aria-hidden="true">→</span>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPinIcon className="h-4 w-4 shrink-0 text-ember-600" />
                            <span className="text-charcoal">
                              {delivery.shelterName} · {delivery.destination}
                            </span>
                          </span>
                        </p>
                        {delivery.notes && (
                          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{delivery.notes}</p>
                        )}
                      </div>
                      <div className="shrink-0 text-sm text-ink-soft sm:text-right">
                        <p className="font-medium text-charcoal">
                          {delivery.claimedBy ? (
                            <span className="inline-flex items-center gap-1.5">
                              <UsersIcon className="h-4 w-4" />
                              {delivery.claimedBy.name}
                            </span>
                          ) : (
                            'Waiting for a volunteer'
                          )}
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs">
                          <ClockIcon className="h-3.5 w-3.5" />
                          {delivery.status === 'delivered' && delivery.deliveredAt
                            ? `Delivered ${formatDateTime(delivery.deliveredAt)}`
                            : `Updated ${formatDateTime(delivery.updatedAt)}`}
                        </p>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>

          {/* Recent activity */}
          <section aria-labelledby="activity-title" className="mt-12">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
              Recent activity
            </p>
            <h2 id="activity-title" className="mt-1.5 font-display text-2xl tracking-tight text-forest-950 sm:text-[1.7rem]">
              What moved last.
            </h2>
            {stats.recentActivity.length === 0 ? (
              <p className="mt-4 text-sm text-ink-soft">No activity recorded yet.</p>
            ) : (
              <ol className="mt-5 divide-y divide-line overflow-hidden rounded-[26px] border border-line bg-ivory-50 shadow-card">
                {stats.recentActivity.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-col gap-1 px-5 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <span className="text-charcoal">
                      {entry.message}
                      {entry.isSample && <Badge tone="wheat" className="ml-2">Sample</Badge>}
                    </span>
                    <span className="shrink-0 text-xs text-ink-soft">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      {/* Confirmation dialog for important actions */}
      {confirm && (
        <Modal
          title={
            confirm.kind === 'approve'
              ? 'Approve this request?'
              : confirm.kind === 'reject'
                ? 'Reject this request?'
                : 'Create a delivery?'
          }
          description={
            confirm.kind === 'approve'
              ? 'Stock is reserved from active donations, oldest first, in one transaction.'
              : confirm.kind === 'reject'
                ? 'No stock is reserved. The shelter will see the request as rejected.'
                : 'All reserved, unassigned units on this request become available for volunteers to claim.'
          }
          onClose={() => setConfirm(null)}
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-ivory-100/60 px-4 py-3 text-sm leading-relaxed text-charcoal">
              <p className="font-semibold">{confirm.request.shelterName}</p>
              <p className="mt-1 text-ink-soft">
                {itemLinesLabel(confirm.request.items)} · {confirm.request.location}
              </p>
              {confirm.kind === 'approve' && (
                <p className="mt-2 text-xs text-ink-soft">
                  If available stock is too low, the server refuses the approval and reserves
                  nothing.
                </p>
              )}
              {confirm.kind === 'deliver' && (
                <p className="mt-2 text-xs text-ink-soft">
                  {remainingToShip(confirm.request)} reserved{' '}
                  {remainingToShip(confirm.request) === 1 ? 'unit is' : 'units are'} ready to ship.
                </p>
              )}
            </div>
            <div className="flex flex-col-reverse gap-3 border-t border-line/80 pt-5 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setConfirm(null)} disabled={Boolean(busy)}>
                Cancel
              </Button>
              <Button
                variant={confirm.kind === 'reject' ? 'danger' : 'primary'}
                onClick={() => void runConfirm(confirm)}
                disabled={Boolean(busy)}
              >
                {busy && <Spinner className="h-4 w-4" />}
                {confirm.kind === 'approve'
                  ? 'Approve request'
                  : confirm.kind === 'reject'
                    ? 'Reject request'
                    : 'Create delivery'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </AppShell>
  );
}
