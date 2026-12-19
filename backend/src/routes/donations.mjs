import {
  DONATION_STATUSES,
  ITEM_TYPES,
  applyDonationUpdate,
  buildDonation,
  itemCountLabel,
  summarizeDonations,
} from '../domain/inventory.mjs';
import { recordActivity } from '../lib/activity.mjs';
import { badRequest, conflict, notFound } from '../lib/errors.mjs';
import { isPlainObject } from '../lib/validate.mjs';

const STALE_MESSAGE = 'This donation changed since you opened it. Reload it and try again.';

export function registerDonationRoutes(router) {
  router.add('GET', '/donations', listDonations);
  router.add('POST', '/donations', createDonation);
  router.add('PATCH', '/donations/:id', updateDonation);
}

async function listDonations(ctx, { query }) {
  const status = normalizeFilter(query?.status);
  const itemType = normalizeFilter(query?.itemType);

  if (status !== undefined && !DONATION_STATUSES.includes(status)) {
    throw badRequest(`Unknown status filter. Use one of: ${DONATION_STATUSES.join(', ')}.`);
  }
  if (itemType !== undefined && !ITEM_TYPES.includes(itemType)) {
    throw badRequest(`Unknown itemType filter. Use one of: ${ITEM_TYPES.join(', ')}.`);
  }

  const all = await ctx.store.listDonations();
  const donations = all.filter(
    (donation) =>
      (status === undefined || donation.status === status) &&
      (itemType === undefined || donation.itemType === itemType),
  );

  return {
    status: 200,
    body: {
      donations,
      count: donations.length,
      summary: summarizeDonations(all),
    },
  };
}

async function createDonation(ctx, { body }) {
  const now = ctx.now();
  const donation = buildDonation(body, { id: ctx.newId(), now });
  const saved = await ctx.store.createDonation(donation);
  const label = itemCountLabel(saved.itemType, saved.quantity);

  await recordActivity(ctx, {
    type: 'donation.created',
    message: `${saved.donorName} listed ${label} at ${saved.collectionPoint}.`,
    actor: saved.donorName,
    meta: { donationId: saved.id, itemType: saved.itemType, quantity: saved.quantity },
    now,
  });

  return { status: 201, body: { donation: saved } };
}

async function updateDonation(ctx, { params, body }) {
  const existing = await ctx.store.getDonation(params.id);
  if (!existing) throw notFound('Donation');

  // Optimistic lock: the editor may send the updatedAt it loaded. If the record
  // moved on since then, stop before applying anything.
  if (isPlainObject(body) && body.updatedAt !== undefined && body.updatedAt !== existing.updatedAt) {
    throw conflict('STALE_UPDATE', STALE_MESSAGE, { current: existing });
  }

  const now = ctx.now();
  const next = applyDonationUpdate(existing, body, { now });

  // Nothing changed: return the record as-is without touching DynamoDB.
  if (next === existing) {
    return { status: 200, body: { donation: existing } };
  }

  // The store re-checks updatedAt atomically, so a race between the read above
  // and this write still ends in 409 STALE_UPDATE instead of a lost update.
  const saved = await ctx.store.updateDonation(next, { expectedUpdatedAt: existing.updatedAt });
  const label = itemCountLabel(saved.itemType, saved.quantity);

  const message = saved.status !== existing.status
    ? `${saved.donorName} changed ${label} at ${saved.collectionPoint} to ${saved.status}.`
    : `${saved.donorName} updated ${label} at ${saved.collectionPoint}.`;

  await recordActivity(ctx, {
    type: 'donation.updated',
    message,
    actor: saved.donorName,
    meta: { donationId: saved.id, status: saved.status, quantity: saved.quantity },
    now,
  });

  return { status: 200, body: { donation: saved } };
}

function normalizeFilter(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw badRequest('Filter values must be text.');
  return value.trim();
}
