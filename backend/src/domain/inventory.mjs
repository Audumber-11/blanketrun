/**
 * Donation inventory rules.
 *
 * Invariant kept by every function here:
 *   available + reserved + delivered === quantity, and each count is >= 0.
 *
 * Nothing in this file knows about HTTP or DynamoDB.
 */
import { conflict, validationError } from '../lib/errors.mjs';
import { isPlainObject, multiLine, singleLine } from '../lib/validate.mjs';

export const ITEM_TYPES = Object.freeze(['blanket', 'jacket', 'sweater', 'winter_kit']);
export const CONDITIONS = Object.freeze(['new', 'gently_used', 'used']);
export const DONATION_STATUSES = Object.freeze(['active', 'paused', 'archived']);
export const MAX_QUANTITY = 10000;

const ITEM_TYPE_UNITS = Object.freeze({
  blanket: ['blanket', 'blankets'],
  jacket: ['jacket', 'jackets'],
  sweater: ['sweater', 'sweaters'],
  winter_kit: ['winter kit', 'winter kits'],
});

/** "blanket" or "blankets" for a count. */
export function itemUnitLabel(itemType, quantity) {
  const [one, many] = ITEM_TYPE_UNITS[itemType] ?? ['item', 'items'];
  return quantity === 1 ? one : many;
}

/** "1 blanket", "18 blankets" */
export function itemCountLabel(itemType, quantity) {
  return `${quantity} ${itemUnitLabel(itemType, quantity)}`;
}

function readAllowed(value, allowed, label, field, errors) {
  if (value === undefined || value === null) {
    errors[field] = `${label} is required.`;
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value)) {
    errors[field] = `${label} must be one of: ${allowed.join(', ')}.`;
    return undefined;
  }
  return value;
}

function readQuantity(input, errors) {
  const value = input.quantity;
  if (value === undefined || value === null) {
    errors.quantity = 'Quantity is required.';
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    errors.quantity = `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`;
    return undefined;
  }
  if (value < 1 || value > MAX_QUANTITY) {
    errors.quantity = `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`;
    return undefined;
  }
  return value;
}

function throwIfErrors(errors) {
  if (Object.keys(errors).length > 0) {
    throw validationError(errors);
  }
}

function readField(input, field, errors) {
  switch (field) {
    case 'quantity':
      return readQuantity(input, errors);
    case 'condition':
      return readAllowed(input.condition, CONDITIONS, 'Condition', 'condition', errors);
    case 'collectionPoint': {
      if (typeof input.collectionPoint !== 'string') {
        errors.collectionPoint = input.collectionPoint === undefined ? 'Collection point is required.' : 'Collection point must be text.';
        return undefined;
      }
      const cleaned = singleLine(input.collectionPoint);
      if (cleaned.length === 0) {
        errors.collectionPoint = 'Collection point is required.';
        return undefined;
      }
      if (cleaned.length < 2) {
        errors.collectionPoint = 'Collection point must be at least 2 characters.';
        return undefined;
      }
      if (cleaned.length > 120) {
        errors.collectionPoint = 'Collection point must be 120 characters or fewer.';
        return undefined;
      }
      return cleaned;
    }
    case 'donorName': {
      if (typeof input.donorName !== 'string') {
        errors.donorName = input.donorName === undefined ? 'Donor name is required.' : 'Donor name must be text.';
        return undefined;
      }
      const cleaned = singleLine(input.donorName);
      if (cleaned.length === 0) {
        errors.donorName = 'Donor name is required.';
        return undefined;
      }
      if (cleaned.length < 2) {
        errors.donorName = 'Donor name must be at least 2 characters.';
        return undefined;
      }
      if (cleaned.length > 80) {
        errors.donorName = 'Donor name must be 80 characters or fewer.';
        return undefined;
      }
      return cleaned;
    }
    case 'notes': {
      if (input.notes === undefined || input.notes === null) return '';
      if (typeof input.notes !== 'string') {
        errors.notes = 'Notes must be text.';
        return undefined;
      }
      const cleaned = multiLine(input.notes);
      if (cleaned.length > 500) {
        errors.notes = 'Notes must be 500 characters or fewer.';
        return undefined;
      }
      return cleaned;
    }
    default:
      return undefined;
  }
}

/**
 * Validate input for a new donation and return a fresh record.
 * New donations start fully available: available = quantity, reserved = 0, delivered = 0.
 */
export function buildDonation(input, { id, now, isSample = false }) {
  if (!isPlainObject(input)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }

  const errors = {};
  const itemType = readAllowed(input.itemType, ITEM_TYPES, 'Item type', 'itemType', errors);
  const quantity = readQuantity(input, errors);
  const condition = readAllowed(input.condition, CONDITIONS, 'Condition', 'condition', errors);
  const collectionPoint = readField(input, 'collectionPoint', errors);
  const donorName = readField(input, 'donorName', errors);
  const notes = readField(input, 'notes', errors) ?? '';
  const status = input.status === undefined
    ? 'active'
    : readAllowed(input.status, DONATION_STATUSES, 'Status', 'status', errors);

  throwIfErrors(errors);

  return {
    id,
    itemType,
    quantity,
    available: quantity,
    reserved: 0,
    delivered: 0,
    condition,
    collectionPoint,
    donorName,
    notes,
    status,
    isSample: Boolean(isSample),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Apply a partial update to an existing donation and return the next record.
 *
 * Rules:
 * - itemType is fixed after creation.
 * - quantity may not drop below reserved + delivered (no negative stock).
 * - a listing with reserved stock cannot be paused or archived.
 * - if nothing changes, the same object is returned and updatedAt is not bumped.
 */
export function applyDonationUpdate(existing, patch, { now }) {
  if (!isPlainObject(patch)) {
    throw validationError({ body: 'Send a JSON object.' }, 'Request body must be a JSON object.');
  }

  const errors = {};
  const next = { ...existing };

  if (patch.itemType !== undefined && patch.itemType !== existing.itemType) {
    errors.itemType = 'Item type cannot be changed after a donation is listed.';
  }

  if (patch.quantity !== undefined) {
    const quantity = readQuantity(patch, errors);
    if (quantity !== undefined) next.quantity = quantity;
  }
  if (patch.condition !== undefined) {
    const condition = readField({ condition: patch.condition }, 'condition', errors);
    if (condition !== undefined) next.condition = condition;
  }
  for (const field of ['collectionPoint', 'donorName', 'notes']) {
    if (patch[field] !== undefined) {
      const value = readField({ [field]: patch[field] }, field, errors);
      if (value !== undefined) next[field] = value;
    }
  }
  if (patch.status !== undefined) {
    const status = readAllowed(patch.status, DONATION_STATUSES, 'Status', 'status', errors);
    if (status !== undefined) next.status = status;
  }

  // Never allow negative stock. Runs after field checks so bad numbers report as field errors.
  if (errors.quantity === undefined) {
    const committed = existing.reserved + existing.delivered;
    if (next.quantity < committed) {
      errors.quantity = `Quantity cannot be lower than ${committed}: ${itemCountLabel(existing.itemType, existing.reserved)} reserved and ${itemCountLabel(existing.itemType, existing.delivered)} delivered. Lowering it would make available stock negative.`;
    }
  }

  throwIfErrors(errors);

  if (next.status !== 'active' && existing.reserved > 0) {
    throw conflict(
      'DONATION_HAS_RESERVATIONS',
      `This donation has ${itemCountLabel(existing.itemType, existing.reserved)} reserved for open requests. Keep it active until those items are delivered.`,
      { reserved: existing.reserved },
    );
  }

  next.available = next.quantity - next.reserved - next.delivered;

  const changedFields = ['quantity', 'condition', 'collectionPoint', 'donorName', 'notes', 'status'];
  const changed = changedFields.some((field) => next[field] !== existing[field]);
  if (!changed) return existing;

  next.updatedAt = now;
  return next;
}

/**
 * Totals for the inventory summary cards. Covers every donation passed in.
 * itemsAvailable counts only active listings, because paused and archived
 * listings cannot give stock to requests.
 */
export function summarizeDonations(donations) {
  const summary = {
    totalListings: donations.length,
    activeListings: 0,
    itemsTotal: 0,
    itemsAvailable: 0,
    itemsReserved: 0,
    itemsDelivered: 0,
  };
  for (const donation of donations) {
    if (donation.status === 'active') {
      summary.activeListings += 1;
      summary.itemsAvailable += donation.available;
    }
    summary.itemsTotal += donation.quantity;
    summary.itemsReserved += donation.reserved;
    summary.itemsDelivered += donation.delivered;
  }
  return summary;
}
