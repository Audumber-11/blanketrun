/**
 * Shelter request rules.
 *
 * A request starts as `pending`. Approving it reserves stock from active
 * donations (oldest first) and stores the allocation. Deliveries then move
 * reserved units to fulfilled.
 *
 * Per line invariant: 0 <= fulfilled + assigned <= reserved <= quantity.
 * Per allocation invariant: 0 <= fulfilled + assigned <= quantity.
 *
 * Nothing in this file knows about HTTP or DynamoDB.
 */
import { conflict, validationError } from '../lib/errors.mjs';
import { isPlainObject, readEnum, readText } from '../lib/validate.mjs';
import { ITEM_TYPES, MAX_QUANTITY, itemCountLabel } from './inventory.mjs';

export const REQUEST_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);
export const REQUEST_STATUSES = Object.freeze(['pending', 'approved', 'rejected', 'partially_fulfilled', 'fulfilled']);
export const MAX_REQUEST_LINES = 10;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readEmail(input, field, label, errors) {
  const value = input[field];
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    errors[field] = `${label} must be text.`;
    return undefined;
  }
  const cleaned = value.trim();
  if (cleaned === '') return '';
  if (cleaned.length > 120) {
    errors[field] = `${label} must be 120 characters or fewer.`;
    return undefined;
  }
  if (!EMAIL_PATTERN.test(cleaned)) {
    errors[field] = `${label} must be a valid email address.`;
    return undefined;
  }
  return cleaned;
}

function readItems(input, errors) {
  const raw = input.items;
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.items = 'Add at least one item type with a quantity.';
    return undefined;
  }
  if (raw.length > MAX_REQUEST_LINES) {
    errors.items = `A request can have at most ${MAX_REQUEST_LINES} item lines.`;
    return undefined;
  }

  const merged = new Map();
  for (const [index, line] of raw.entries()) {
    if (!isPlainObject(line)) {
      errors.items = `Item line ${index + 1} must be an object with itemType and quantity.`;
      return undefined;
    }
    if (typeof line.itemType !== 'string' || !ITEM_TYPES.includes(line.itemType)) {
      errors.items = `Item line ${index + 1}: item type must be one of: ${ITEM_TYPES.join(', ')}.`;
      return undefined;
    }
    if (
      typeof line.quantity !== 'number' ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > MAX_QUANTITY
    ) {
      errors.items = `Item line ${index + 1}: quantity must be a whole number from 1 to ${MAX_QUANTITY}.`;
      return undefined;
    }
    merged.set(line.itemType, (merged.get(line.itemType) ?? 0) + line.quantity);
  }

  for (const [itemType, quantity] of merged) {
    if (quantity > MAX_QUANTITY) {
      errors.items = `Total quantity for ${itemType} must be ${MAX_QUANTITY} or fewer.`;
      return undefined;
    }
  }

  return [...merged.entries()].map(([itemType, quantity]) => ({
    itemType,
    quantity,
    reserved: 0,
    assigned: 0,
    fulfilled: 0,
  }));
}

/** Validate input for a new shelter request. It always starts as `pending`. */
export function buildRequest(input, { id, now, isSample = false }) {
  if (!isPlainObject(input)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }

  const errors = {};
  const shelterName = readText(input, 'shelterName', 'Shelter name', { errors, min: 2, max: 100 });
  const location = readText(input, 'location', 'Location', { errors, min: 2, max: 120 });
  const contactName = readText(input, 'contactName', 'Contact name', { errors, min: 2, max: 80 });
  const contactEmail = readEmail(input, 'contactEmail', 'Contact email', errors);
  const priority = readEnum(input, 'priority', 'Priority', REQUEST_PRIORITIES, errors);
  const items = readItems(input, errors);
  const notes = readText(input, 'notes', 'Notes', { errors, min: 0, max: 500, required: false, multiline: true }) ?? '';

  if (Object.keys(errors).length > 0) throw validationError(errors);

  return {
    id,
    shelterName,
    location,
    contactName,
    contactEmail: contactEmail ?? '',
    priority,
    items,
    status: 'pending',
    allocations: [],
    notes,
    isSample: Boolean(isSample),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Apply hand-editable fields (priority, notes) to a request.
 * Returns the same object when nothing changes.
 */
export function applyRequestFields(existing, patch, { now }) {
  if (!isPlainObject(patch)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }

  const errors = {};
  const next = { ...existing };

  if (patch.priority !== undefined) {
    const priority = readEnum(patch, 'priority', 'Priority', REQUEST_PRIORITIES, errors);
    if (priority !== undefined) next.priority = priority;
  }
  if (patch.notes !== undefined) {
    const notes = readText(patch, 'notes', 'Notes', { errors, min: 0, max: 500, required: false, multiline: true });
    if (notes !== undefined) next.notes = notes;
  }

  if (Object.keys(errors).length > 0) throw validationError(errors);

  if (next.priority === existing.priority && next.notes === existing.notes) return existing;
  next.updatedAt = now;
  return next;
}

/**
 * Plan the approval of a pending request.
 *
 * Reserves every requested unit from active donations, oldest first.
 * If any item type is short, throws 409 INSUFFICIENT_STOCK and nothing is reserved.
 * Returns the next request plus the donation updates to write in one transaction.
 */
export function planApproval(request, donations, { now }) {
  const active = donations
    .filter((donation) => donation.status === 'active' && donation.available > 0)
    .sort((a, b) => {
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const remaining = new Map(active.map((donation) => [donation.id, donation.available]));
  const taken = new Map();
  const allocations = [];
  const shortfall = [];

  for (const line of request.items) {
    let need = line.quantity - line.reserved;
    let got = 0;

    if (need > 0) {
      for (const donation of active) {
        if (donation.itemType !== line.itemType) continue;
        const left = remaining.get(donation.id);
        if (left <= 0) continue;
        const take = Math.min(need, left);
        remaining.set(donation.id, left - take);
        taken.set(donation.id, (taken.get(donation.id) ?? 0) + take);
        allocations.push({
          donationId: donation.id,
          itemType: line.itemType,
          quantity: take,
          assigned: 0,
          fulfilled: 0,
        });
        need -= take;
        got += take;
        if (need === 0) break;
      }
    }

    if (need > 0) {
      shortfall.push({ itemType: line.itemType, needed: line.quantity, available: got + line.reserved });
    }
  }

  if (shortfall.length > 0) {
    const text = shortfall
      .map((item) => `${item.needed} ${itemCountLabel(item.itemType, item.needed)} needed, ${item.available} available`)
      .join('; ');
    throw conflict(
      'INSUFFICIENT_STOCK',
      `Not enough active stock to approve this request. Nothing was reserved. ${text}.`,
      { shortfall },
    );
  }

  const next = {
    ...request,
    status: 'approved',
    items: request.items.map((line) => ({
      ...line,
      reserved: line.quantity,
      assigned: 0,
      fulfilled: 0,
    })),
    allocations,
    updatedAt: now,
  };

  const donationUpdates = active
    .filter((donation) => taken.has(donation.id))
    .map((donation) => {
      const quantity = taken.get(donation.id);
      return {
        record: {
          ...donation,
          available: donation.available - quantity,
          reserved: donation.reserved + quantity,
          updatedAt: now,
        },
        expectedUpdatedAt: donation.updatedAt,
      };
    });

  return { request: next, donationUpdates };
}

/** "12 blankets, 4 winter kits" */
export function requestItemsLabel(items) {
  return items.map((line) => itemCountLabel(line.itemType, line.quantity)).join(', ');
}

/** Public shape: contact details and stock allocations stay private. */
export function toPublicRequest(request) {
  const { allocations, contactName, contactEmail, ...rest } = request;
  return rest;
}
