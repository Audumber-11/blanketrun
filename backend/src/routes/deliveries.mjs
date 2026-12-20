import {
  DELIVERY_STATUSES,
  buildClaim,
  buildStatusUpdate,
  deliveryItemsLabel,
  planClaim,
  planDelivery,
  planDeliveryCompletion,
  planStatusChange,
  toPublicDelivery,
} from '../domain/deliveries.mjs';
import { recordActivity } from '../lib/activity.mjs';
import { requireAdmin } from '../lib/auth.mjs';
import { badRequest, notFound, validationError } from '../lib/errors.mjs';
import { isPlainObject, multiLine } from '../lib/validate.mjs';

export function registerDeliveryRoutes(router) {
  router.add('GET', '/deliveries', listDeliveries);
  router.add('POST', '/deliveries', createDelivery);
  router.add('POST', '/deliveries/:id/claim', claimDelivery);
  router.add('PATCH', '/deliveries/:id/status', updateDeliveryStatus);
}

async function listDeliveries(ctx, { query }) {
  const status = normalizeFilter(query?.status);
  if (status !== undefined && !DELIVERY_STATUSES.includes(status)) {
    throw badRequest(`Unknown status filter. Use one of: ${DELIVERY_STATUSES.join(', ')}.`);
  }

  const all = await ctx.store.listDeliveries();
  const deliveries = all
    .filter((delivery) => status === undefined || delivery.status === status)
    .map(toPublicDelivery);

  return { status: 200, body: { deliveries, count: deliveries.length } };
}

async function createDelivery(ctx, { body, headers }) {
  requireAdmin({ headers, adminKey: ctx.adminKey });
  if (!isPlainObject(body)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }

  const errors = {};
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
  if (!requestId) errors.requestId = 'requestId is required.';

  let notes = '';
  if (body.notes !== undefined && body.notes !== null) {
    if (typeof body.notes !== 'string') {
      errors.notes = 'Notes must be text.';
    } else {
      notes = multiLine(body.notes);
      if (notes.length > 500) errors.notes = 'Notes must be 500 characters or fewer.';
    }
  }
  if (Object.keys(errors).length > 0) throw validationError(errors);

  const request = await ctx.store.getRequest(requestId);
  if (!request) throw notFound('Request');

  const donations = await ctx.store.listDonations();
  const now = ctx.now();
  // `items` is optional: omit it to ship every reserved unit that is ready.
  const plan = planDelivery(request, donations, { id: ctx.newId(), now, notes, items: body.items });

  const saved = await ctx.store.createDelivery({
    delivery: plan.delivery,
    request: plan.request,
    expectedRequestUpdatedAt: request.updatedAt,
  });

  await recordActivity(ctx, {
    type: 'delivery.created',
    message: `Delivery created: ${deliveryItemsLabel(saved.items)} from ${saved.pickupPoint} to ${saved.shelterName}.`,
    actor: 'Admin',
    meta: { deliveryId: saved.id, requestId: saved.requestId },
    now,
  });

  return { status: 201, body: { delivery: toPublicDelivery(saved) } };
}

async function claimDelivery(ctx, { params, body }) {
  const existing = await ctx.store.getDelivery(params.id);
  if (!existing) throw notFound('Delivery');

  const now = ctx.now();
  const claim = buildClaim(body, { now });
  // The claim token is the volunteer's proof of identity for later status
  // updates. It is generated on the server and only returned to the claimer.
  const claimToken = ctx.newId();

  // Friendly pre-check with a public error. The store repeats the check
  // atomically with a condition expression, which is what stops two racing
  // volunteers from both claiming the same delivery.
  planClaim(existing, { ...claim, claimToken }, { now });

  const saved = await ctx.store.claimDelivery(params.id, { claimedBy: claim.claimedBy, claimedAt: now, claimToken });

  await recordActivity(ctx, {
    type: 'delivery.claimed',
    message: `${claim.claimedBy.name} claimed a delivery to ${saved.shelterName}.`,
    actor: claim.claimedBy.name,
    meta: { deliveryId: saved.id },
    now,
  });

  return { status: 200, body: { delivery: toPublicDelivery(saved), claimToken } };
}

async function updateDeliveryStatus(ctx, { params, body }) {
  const existing = await ctx.store.getDelivery(params.id);
  if (!existing) throw notFound('Delivery');

  const input = buildStatusUpdate(body);
  const now = ctx.now();
  const next = planStatusChange(existing, input, { now });

  let request = null;
  let donationUpdates = [];
  let expected = { status: existing.status, updatedAt: existing.updatedAt };

  if (next.status === 'delivered') {
    const currentRequest = await ctx.store.getRequest(existing.requestId);
    if (!currentRequest) throw notFound('Request');
    const donations = await ctx.store.listDonations();
    const completion = planDeliveryCompletion(next, currentRequest, donations, { now });
    request = completion.request;
    donationUpdates = completion.donationUpdates;
    expected = { ...expected, requestUpdatedAt: currentRequest.updatedAt };
  }

  const saved = await ctx.store.advanceDelivery({ delivery: next, request, donationUpdates, expected });

  if (next.status === 'delivered') {
    await recordActivity(ctx, {
      type: 'delivery.delivered',
      message: `Delivery to ${saved.shelterName} completed by ${saved.claimedBy?.name ?? 'a volunteer'}: ${deliveryItemsLabel(saved.items)} delivered.`,
      actor: saved.claimedBy?.name ?? 'Volunteer',
      meta: { deliveryId: saved.id, requestId: saved.requestId },
      now,
    });
  } else {
    await recordActivity(ctx, {
      type: 'delivery.status_changed',
      message: `Delivery to ${saved.shelterName} is now ${saved.status.replace('_', ' ')}.`,
      actor: saved.claimedBy?.name ?? 'Volunteer',
      meta: { deliveryId: saved.id, status: saved.status },
      now,
    });
  }

  return { status: 200, body: { delivery: toPublicDelivery(saved) } };
}

function normalizeFilter(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw badRequest('Filter values must be text.');
  return value.trim();
}
