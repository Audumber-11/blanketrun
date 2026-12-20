import {
  REQUEST_STATUSES,
  applyRequestFields,
  buildRequest,
  planApproval,
  requestItemsLabel,
  toPublicRequest,
} from '../domain/requests.mjs';
import { recordActivity } from '../lib/activity.mjs';
import { requireAdmin } from '../lib/auth.mjs';
import { badRequest, conflict, notFound, validationError } from '../lib/errors.mjs';
import { isPlainObject } from '../lib/validate.mjs';

export function registerRequestRoutes(router) {
  router.add('GET', '/requests', listRequests);
  router.add('POST', '/requests', createRequest);
  router.add('PATCH', '/requests/:id', updateRequest);
}

async function listRequests(ctx, { query }) {
  const status = normalizeFilter(query?.status);
  if (status !== undefined && !REQUEST_STATUSES.includes(status)) {
    throw badRequest(`Unknown status filter. Use one of: ${REQUEST_STATUSES.join(', ')}.`);
  }

  const all = await ctx.store.listRequests();
  const requests = all.filter((request) => status === undefined || request.status === status).map(toPublicRequest);

  return { status: 200, body: { requests, count: requests.length } };
}

async function createRequest(ctx, { body }) {
  const now = ctx.now();
  const request = buildRequest(body, { id: ctx.newId(), now });
  const saved = await ctx.store.createRequest(request);

  await recordActivity(ctx, {
    type: 'request.created',
    message: `${saved.shelterName} requested ${requestItemsLabel(saved.items)} for ${saved.location}.`,
    actor: saved.shelterName,
    meta: { requestId: saved.id, priority: saved.priority, items: saved.items.length },
    now,
  });

  return { status: 201, body: { request: toPublicRequest(saved) } };
}

async function updateRequest(ctx, { params, body, headers }) {
  requireAdmin({ headers, adminKey: ctx.adminKey });
  const existing = await ctx.store.getRequest(params.id);
  if (!existing) throw notFound('Request');
  if (!isPlainObject(body)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }

  const now = ctx.now();

  if (body.status !== undefined) {
    if (body.status !== 'approved' && body.status !== 'rejected') {
      throw conflict(
        'INVALID_STATUS_TRANSITION',
        'Only "approved" or "rejected" can be set by hand. "partially_fulfilled" and "fulfilled" follow deliveries.',
      );
    }
    if (body.status === 'rejected') {
      if (existing.status !== 'pending') {
        throw conflict(
          'INVALID_STATUS_TRANSITION',
          `Only pending requests can be rejected. This request is ${existing.status}.`,
        );
      }
      const edited = applyRequestFields(existing, body, { now });
      const rejected = { ...edited, status: 'rejected', updatedAt: now };
      const saved = await ctx.store.updateRequest(rejected, { expectedUpdatedAt: existing.updatedAt });

      await recordActivity(ctx, {
        type: 'request.rejected',
        message: `Admin rejected ${saved.shelterName}'s request for ${requestItemsLabel(saved.items)}.`,
        actor: 'Admin',
        meta: { requestId: saved.id },
        now,
      });

      return { status: 200, body: { request: toPublicRequest(saved) } };
    }
    if (existing.status !== 'pending') {
      throw conflict(
        'INVALID_STATUS_TRANSITION',
        `Only pending requests can be approved. This request is ${existing.status}.`,
      );
    }

    // Priority/notes may be edited in the same call as the approval.
    const edited = applyRequestFields(existing, body, { now });
    const donations = await ctx.store.listDonations();
    const plan = planApproval(edited, donations, { now });
    const saved = await ctx.store.approveRequest({
      request: plan.request,
      donationUpdates: plan.donationUpdates,
      expectedUpdatedAt: existing.updatedAt,
    });

    await recordActivity(ctx, {
      type: 'request.approved',
      message: `Admin approved ${saved.shelterName}'s request: ${requestItemsLabel(saved.items)} reserved.`,
      actor: 'Admin',
      meta: { requestId: saved.id, donations: plan.donationUpdates.length },
      now,
    });

    return { status: 200, body: { request: toPublicRequest(saved) } };
  }

  const edited = applyRequestFields(existing, body, { now });
  if (edited === existing) {
    return { status: 200, body: { request: toPublicRequest(existing) } };
  }

  const saved = await ctx.store.updateRequest(edited, { expectedUpdatedAt: existing.updatedAt });

  await recordActivity(ctx, {
    type: 'request.updated',
    message: `${saved.shelterName}'s request was updated.`,
    actor: 'Admin',
    meta: { requestId: saved.id },
    now,
  });

  return { status: 200, body: { request: toPublicRequest(saved) } };
}

function normalizeFilter(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw badRequest('Filter values must be text.');
  return value.trim();
}
