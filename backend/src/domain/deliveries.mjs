/**
 * Volunteer delivery rules.
 *
 * Status flow: available -> claimed -> picked_up -> in_transit -> delivered.
 * Steps cannot be skipped and delivered is final.
 *
 * Claiming is protected by a DynamoDB conditional write in DynamoStore:
 *   status = available AND claimedBy does not exist.
 * planClaim() gives the same answer in memory for local development and tests.
 */
import { conflict, forbidden, validationError } from '../lib/errors.mjs';
import { isPlainObject, readEnum, readText } from '../lib/validate.mjs';
import { ITEM_TYPES, MAX_QUANTITY, itemCountLabel, itemUnitLabel } from './inventory.mjs';

export const DELIVERY_STATUSES = Object.freeze(['available', 'claimed', 'picked_up', 'in_transit', 'delivered']);
export const MANUAL_DELIVERY_STATUSES = Object.freeze(['picked_up', 'in_transit', 'delivered']);
export const NEXT_DELIVERY_STATUS = Object.freeze({
  claimed: 'picked_up',
  picked_up: 'in_transit',
  in_transit: 'delivered',
});
const MAX_DELIVERY_LINES = 10;

/**
 * Plan a delivery for an approved or partially fulfilled request.
 *
 * `items` is optional. Without it, every reserved unit that is not already in
 * an open delivery is shipped. With it, only the listed quantities ship, which
 * is how a request becomes partially fulfilled.
 */
export function planDelivery(request, donations, { id, now, notes = '', items }) {
  if (request.status !== 'approved' && request.status !== 'partially_fulfilled') {
    throw conflict(
      'INVALID_STATUS_TRANSITION',
      `Only approved or partially fulfilled requests can be shipped. This request is ${request.status}.`,
    );
  }

  const deliverableByType = new Map();
  for (const line of request.items) {
    const deliverable = line.reserved - line.assigned - line.fulfilled;
    if (deliverable > 0) {
      deliverableByType.set(line.itemType, (deliverableByType.get(line.itemType) ?? 0) + deliverable);
    }
  }

  let wanted;
  if (items === undefined || items === null) {
    wanted = new Map(deliverableByType);
  } else {
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_DELIVERY_LINES) {
      throw validationError({
        items: `Send 1 to ${MAX_DELIVERY_LINES} item lines, or leave items out to ship everything that is ready.`,
      });
    }
    wanted = new Map();
    for (const [index, line] of items.entries()) {
      if (!isPlainObject(line)) {
        throw validationError({ items: `Item line ${index + 1} must be an object with itemType and quantity.` });
      }
      if (typeof line.itemType !== 'string' || !ITEM_TYPES.includes(line.itemType)) {
        throw validationError({ items: `Item line ${index + 1}: item type must be one of: ${ITEM_TYPES.join(', ')}.` });
      }
      if (
        typeof line.quantity !== 'number' ||
        !Number.isInteger(line.quantity) ||
        line.quantity < 1 ||
        line.quantity > MAX_QUANTITY
      ) {
        throw validationError({
          items: `Item line ${index + 1}: quantity must be a whole number from 1 to ${MAX_QUANTITY}.`,
        });
      }
      wanted.set(line.itemType, (wanted.get(line.itemType) ?? 0) + line.quantity);
    }
  }

  let total = 0;
  for (const [itemType, quantity] of wanted) {
    const deliverable = deliverableByType.get(itemType) ?? 0;
    if (deliverable === 0) {
      throw conflict(
        'NOTHING_TO_DELIVER',
        `No reserved ${itemUnitLabel(itemType, 2)} are waiting for a delivery on this request.`,
        { itemType, requested: quantity, deliverable: 0 },
      );
    }
    if (quantity > deliverable) {
      throw validationError({
        items: `Only ${itemCountLabel(itemType, deliverable)} can be shipped for this request right now.`,
      });
    }
    total += quantity;
  }

  if (total === 0) {
    throw conflict(
      'NOTHING_TO_DELIVER',
      'This request has no reserved items waiting for a delivery. It may already be fulfilled or have an open delivery.',
    );
  }

  const donationById = new Map(donations.map((donation) => [donation.id, donation]));
  const lines = request.items.map((line) => ({ ...line }));
  const allocations = request.allocations.map((allocation) => ({ ...allocation }));
  const deliveryItems = [];
  const pickupPoints = [];

  for (const line of lines) {
    const want = wanted.get(line.itemType) ?? 0;
    if (want === 0) continue;

    let need = want;
    const itemAllocations = [];
    for (const allocation of allocations) {
      if (allocation.itemType !== line.itemType) continue;
      const left = allocation.quantity - allocation.assigned - allocation.fulfilled;
      if (left <= 0) continue;

      const take = Math.min(need, left);
      allocation.assigned += take;
      line.assigned += take;
      itemAllocations.push({ donationId: allocation.donationId, quantity: take });

      const donation = donationById.get(allocation.donationId);
      if (!donation) throw new Error(`Donation ${allocation.donationId} for request ${request.id} is missing.`);
      if (!pickupPoints.includes(donation.collectionPoint)) pickupPoints.push(donation.collectionPoint);

      need -= take;
      if (need === 0) break;
    }

    if (need > 0) throw new Error(`Allocation mismatch while planning a delivery for request ${request.id}.`);
    deliveryItems.push({ itemType: line.itemType, quantity: want, allocations: itemAllocations });
  }

  const delivery = {
    id,
    requestId: request.id,
    shelterName: request.shelterName,
    destination: request.location,
    pickupPoint: pickupPoints.join(' · '),
    items: deliveryItems,
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    deliveredAt: null,
    statusHistory: [{ status: 'available', at: now }],
    notes,
    isSample: Boolean(request.isSample),
    createdAt: now,
    updatedAt: now,
  };

  const nextRequest = { ...request, items: lines, allocations, updatedAt: now };
  return { delivery, request: nextRequest };
}

/** Validate the claim body. */
export function buildClaim(input, { now }) {
  if (!isPlainObject(input)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }
  const errors = {};
  const name = readText(input, 'volunteerName', 'Volunteer name', { errors, min: 2, max: 80 });
  const contact = readText(input, 'volunteerContact', 'Volunteer contact', { errors, min: 0, max: 120, required: false }) ?? '';
  if (Object.keys(errors).length > 0) throw validationError(errors);
  return { claimedBy: { name, contact }, claimedAt: now };
}

/** Friendly pre-check for a claim. The store repeats this check atomically. */
export function planClaim(existing, claim, { now }) {
  if (existing.claimedBy) {
    throw conflict('DELIVERY_ALREADY_CLAIMED', 'Another volunteer already claimed this delivery.', {
      delivery: toPublicDelivery(existing),
    });
  }
  if (existing.status !== 'available') {
    throw conflict('INVALID_STATUS_TRANSITION', `This delivery is already ${existing.status} and cannot be claimed.`, {
      delivery: toPublicDelivery(existing),
    });
  }
  return {
    ...existing,
    status: 'claimed',
    claimedBy: claim.claimedBy,
    claimToken: claim.claimToken,
    claimedAt: now,
    updatedAt: now,
    statusHistory: [...existing.statusHistory, { status: 'claimed', at: now }],
  };
}

/**
 * Validate the status update body.
 * The volunteer name and the claim token are both required. The name alone is
 * not proof of identity; the token is issued by the server on claim.
 */
export function buildStatusUpdate(input) {
  if (!isPlainObject(input)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }
  const errors = {};
  const status = readEnum(input, 'status', 'Status', MANUAL_DELIVERY_STATUSES, errors);
  const volunteerName = readText(input, 'volunteerName', 'Volunteer name', { errors, min: 2, max: 80 });
  const claimToken = readText(input, 'claimToken', 'Claim token', { errors, min: 8, max: 128 });
  if (Object.keys(errors).length > 0) throw validationError(errors);
  return { status, volunteerName, claimToken };
}

/**
 * Check one step of the delivery status flow and return the next delivery.
 * Throws 409 for skipped or repeated steps, 403 when another volunteer tries
 * to update someone else's claimed delivery.
 */
export function planStatusChange(existing, { status, volunteerName, claimToken }, { now }) {
  if (existing.status === 'delivered') {
    throw conflict('INVALID_STATUS_TRANSITION', 'This delivery is already delivered.');
  }
  if (existing.status === 'available') {
    throw conflict('INVALID_STATUS_TRANSITION', 'Claim this delivery before you update its status.');
  }

  // Identity is checked before the transition rules: another volunteer must
  // never learn which steps are allowed on someone else's delivery.
  const claimer = (existing.claimedBy?.name ?? '').trim().toLowerCase();
  if (
    !existing.claimedBy ||
    typeof volunteerName !== 'string' ||
    claimer !== volunteerName.trim().toLowerCase() ||
    !tokensMatch(existing.claimToken, claimToken)
  ) {
    throw forbidden('NOT_YOUR_DELIVERY', 'Only the volunteer who claimed this delivery can update it.');
  }

  const expected = NEXT_DELIVERY_STATUS[existing.status];
  if (status !== expected) {
    throw conflict(
      'INVALID_STATUS_TRANSITION',
      `A delivery that is ${existing.status.replace('_', ' ')} can only move to ${expected.replace('_', ' ')}.`,
    );
  }

  const next = {
    ...existing,
    status,
    updatedAt: now,
    statusHistory: [...existing.statusHistory, { status, at: now }],
  };
  if (status === 'delivered') next.deliveredAt = now;
  return next;
}

/**
 * Plan the inventory and request changes for a completed delivery.
 * Reserved stock becomes delivered stock; request lines become fulfilled.
 * Returns the next request and the donation updates for one transaction.
 */
export function planDeliveryCompletion(delivery, request, donations, { now }) {
  if (!request) throw new Error(`Request ${delivery.requestId} for delivery ${delivery.id} is missing.`);

  const donationById = new Map(donations.map((donation) => [donation.id, donation]));
  const lines = request.items.map((line) => ({ ...line }));
  const allocations = request.allocations.map((allocation) => ({ ...allocation }));
  const touched = new Map();

  for (const item of delivery.items) {
    const line = lines.find((candidate) => candidate.itemType === item.itemType);
    if (!line) throw new Error(`Request ${request.id} has no line for ${item.itemType}.`);

    line.assigned -= item.quantity;
    line.fulfilled += item.quantity;
    if (line.assigned < 0 || line.fulfilled > line.quantity) {
      throw conflict('INVENTORY_MISMATCH', 'Request totals do not match this delivery. Nothing was changed.');
    }

    for (const part of item.allocations) {
      const allocation = allocations.find(
        (candidate) => candidate.donationId === part.donationId && candidate.itemType === item.itemType,
      );
      if (!allocation) throw new Error(`Request ${request.id} has no allocation for donation ${part.donationId}.`);

      allocation.assigned -= part.quantity;
      allocation.fulfilled += part.quantity;
      if (allocation.assigned < 0 || allocation.fulfilled > allocation.quantity) {
        throw conflict('INVENTORY_MISMATCH', 'Request allocations do not match this delivery. Nothing was changed.');
      }

      const donation = donationById.get(part.donationId);
      if (!donation) throw new Error(`Donation ${part.donationId} is missing.`);
      if (donation.reserved < part.quantity) {
        throw conflict('INVENTORY_MISMATCH', 'Reserved stock does not match this delivery. Nothing was changed.');
      }

      const entry = touched.get(donation.id) ?? {
        record: { ...donation },
        expectedUpdatedAt: donation.updatedAt,
      };
      entry.record.reserved -= part.quantity;
      entry.record.delivered += part.quantity;
      entry.record.updatedAt = now;
      touched.set(donation.id, entry);
    }
  }

  const allFulfilled = lines.every((line) => line.fulfilled === line.quantity);
  const anyFulfilled = lines.some((line) => line.fulfilled > 0);
  const status = allFulfilled ? 'fulfilled' : anyFulfilled ? 'partially_fulfilled' : 'approved';

  return {
    request: { ...request, items: lines, allocations, status, updatedAt: now },
    donationUpdates: [...touched.values()],
  };
}

/** Constant-time comparison for claim tokens. */
function tokensMatch(expected, supplied) {
  if (typeof expected !== 'string' || typeof supplied !== 'string') return false;
  if (expected.length === 0 || expected.length !== supplied.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) {
    diff |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
  }
  return diff === 0;
}

/** "4 blankets, 2 winter kits" */
export function deliveryItemsLabel(items) {
  return items.map((item) => itemCountLabel(item.itemType, item.quantity)).join(', ');
}

/**
 * Public shape: status history and the volunteer's contact stay private.
 * Missing optional fields are normalised to null so every store returns the same shape.
 */
export function toPublicDelivery(delivery) {
  const { statusHistory, claimToken, ...rest } = delivery;
  return {
    ...rest,
    claimedBy: delivery.claimedBy ? { name: delivery.claimedBy.name } : null,
    claimedAt: delivery.claimedAt ?? null,
    deliveredAt: delivery.deliveredAt ?? null,
  };
}
