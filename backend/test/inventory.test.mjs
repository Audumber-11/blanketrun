import { describe, expect, it } from 'vitest';
import {
  CONDITIONS,
  DONATION_STATUSES,
  ITEM_TYPES,
  MAX_QUANTITY,
  applyDonationUpdate,
  buildDonation,
  itemCountLabel,
  summarizeDonations,
} from '../src/domain/inventory.mjs';

const NOW = '2026-12-17T10:00:00.000Z';
const LATER = '2026-12-17T10:05:00.000Z';
const ID = '11111111-1111-4111-8111-111111111111';

function validInput(overrides = {}) {
  return {
    itemType: 'blanket',
    quantity: 12,
    condition: 'new',
    collectionPoint: 'Maple Street Library',
    donorName: 'Northside Knitters',
    notes: 'Wool blend.',
    ...overrides,
  };
}

function make(overrides = {}) {
  return buildDonation(validInput(overrides), { id: ID, now: NOW });
}

function expectValidationError(action, field) {
  let caught;
  try {
    action();
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected a validation error on "${field}"`).toBeDefined();
  expect(caught.name).toBe('AppError');
  expect(caught.status).toBe(422);
  expect(caught.code).toBe('VALIDATION_ERROR');
  expect(caught.details).toHaveProperty(field);
  return caught;
}

describe('constants', () => {
  it('exposes the item types, conditions and statuses used by the API', () => {
    expect(ITEM_TYPES).toEqual(['blanket', 'jacket', 'sweater', 'winter_kit']);
    expect(CONDITIONS).toEqual(['new', 'gently_used', 'used']);
    expect(DONATION_STATUSES).toEqual(['active', 'paused', 'archived']);
  });
});

describe('buildDonation: valid input', () => {
  it('creates a donation that is fully available', () => {
    const donation = make();
    expect(donation).toEqual({
      id: ID,
      itemType: 'blanket',
      quantity: 12,
      available: 12,
      reserved: 0,
      delivered: 0,
      condition: 'new',
      collectionPoint: 'Maple Street Library',
      donorName: 'Northside Knitters',
      notes: 'Wool blend.',
      status: 'active',
      isSample: false,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(donation.available + donation.reserved + donation.delivered).toBe(donation.quantity);
  });

  it('defaults notes to an empty string and marks sample data when asked', () => {
    const input = validInput();
    delete input.notes;
    const donation = buildDonation(input, { id: ID, now: NOW, isSample: true });
    expect(donation.notes).toBe('');
    expect(donation.isSample).toBe(true);
  });

  it('accepts the smallest and the largest quantity', () => {
    expect(make({ quantity: 1 }).available).toBe(1);
    expect(make({ quantity: MAX_QUANTITY }).available).toBe(MAX_QUANTITY);
  });

  it('accepts every item type, condition and status', () => {
    for (const itemType of ITEM_TYPES) {
      expect(make({ itemType }).itemType).toBe(itemType);
    }
    for (const condition of CONDITIONS) {
      expect(make({ condition }).condition).toBe(condition);
    }
    for (const status of DONATION_STATUSES) {
      expect(make({ status }).status).toBe(status);
    }
  });

  it('trims and cleans text instead of storing raw input', () => {
    const donation = make({
      collectionPoint: '  Maple   Street\nLibrary  ',
      donorName: '  Northside\u0000 Knitters ',
      notes: '  Line one  \r\n\r\n\r\n\r\nLine two\u0007  ',
    });
    expect(donation.collectionPoint).toBe('Maple Street Library');
    expect(donation.donorName).toBe('Northside Knitters');
    expect(donation.notes).toBe('Line one\n\nLine two');
  });
});

describe('buildDonation: validation', () => {
  it('rejects a body that is not a JSON object', () => {
    for (const bad of [undefined, null, [], 'text', 42]) {
      expectValidationError(() => buildDonation(bad, { id: ID, now: NOW }), 'body');
    }
  });

  it('reports every missing required field at once', () => {
    const caught = expectValidationError(() => buildDonation({}, { id: ID, now: NOW }), 'quantity');
    expect(Object.keys(caught.details).sort()).toEqual(
      ['collectionPoint', 'condition', 'donorName', 'itemType', 'quantity'].sort(),
    );
  });

  it('rejects an unknown item type', () => {
    expectValidationError(() => make({ itemType: 'scarf' }), 'itemType');
  });

  it('rejects an unknown condition', () => {
    expectValidationError(() => make({ condition: 'like_new' }), 'condition');
  });

  it('rejects an unknown status', () => {
    expectValidationError(() => make({ status: 'deleted' }), 'status');
  });

  it.each([0, -1, 1.5, '5', null, MAX_QUANTITY + 1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid quantity %s',
    (quantity) => {
      expectValidationError(() => make({ quantity }), 'quantity');
    },
  );

  it('rejects a collection point that is too short or too long', () => {
    expectValidationError(() => make({ collectionPoint: 'A' }), 'collectionPoint');
    expectValidationError(() => make({ collectionPoint: '   ' }), 'collectionPoint');
    expectValidationError(() => make({ collectionPoint: 'x'.repeat(121) }), 'collectionPoint');
  });

  it('rejects a donor name that is too short or too long', () => {
    expectValidationError(() => make({ donorName: 'A' }), 'donorName');
    expectValidationError(() => make({ donorName: 'x'.repeat(81) }), 'donorName');
  });

  it('rejects notes longer than 500 characters and non-text notes', () => {
    expectValidationError(() => make({ notes: 'x'.repeat(501) }), 'notes');
    expectValidationError(() => make({ notes: 123 }), 'notes');
  });
});

describe('applyDonationUpdate', () => {
  it('updates fields, recomputes available stock and bumps updatedAt', () => {
    const existing = make();
    const next = applyDonationUpdate(existing, { quantity: 20, condition: 'gently_used', notes: '  New note ' }, { now: LATER });
    expect(next.quantity).toBe(20);
    expect(next.available).toBe(20);
    expect(next.condition).toBe('gently_used');
    expect(next.notes).toBe('New note');
    expect(next.updatedAt).toBe(LATER);
    expect(existing.quantity).toBe(12); // input is not mutated
  });

  it('returns the same record and keeps updatedAt when nothing changes', () => {
    const existing = { ...make(), reserved: 4, available: 8 };
    const next = applyDonationUpdate(existing, { quantity: 12, donorName: 'Northside Knitters' }, { now: LATER });
    expect(next).toBe(existing);
  });

  it('recomputes available from reserved and delivered stock', () => {
    const existing = { ...make(), reserved: 4, delivered: 2, available: 6 };
    const next = applyDonationUpdate(existing, { quantity: 15 }, { now: LATER });
    expect(next.available).toBe(9);
    expect(next.available + next.reserved + next.delivered).toBe(next.quantity);
  });

  it('prevents lowering quantity below reserved + delivered (no negative stock)', () => {
    const existing = { ...make(), reserved: 4, delivered: 2, available: 6 };
    const caught = expectValidationError(
      () => applyDonationUpdate(existing, { quantity: 5 }, { now: LATER }),
      'quantity',
    );
    expect(caught.details.quantity).toMatch(/cannot be lower than 6/i);
    expect(caught.details.quantity).toMatch(/4 blankets reserved/);
  });

  it('allows lowering quantity to exactly reserved + delivered (available becomes zero)', () => {
    const existing = { ...make(), reserved: 4, delivered: 2, available: 6 };
    const next = applyDonationUpdate(existing, { quantity: 6 }, { now: LATER });
    expect(next.available).toBe(0);
    expect(next.quantity).toBe(6);
    expect(next.reserved).toBe(4);
    expect(next.delivered).toBe(2);
  });

  it('never produces negative stock for any quantity the caller can send', () => {
    const existing = { ...make({ quantity: 10 }), reserved: 3, delivered: 2, available: 5 };
    for (let quantity = -3; quantity <= 25; quantity += 1) {
      let next;
      try {
        next = applyDonationUpdate(existing, { quantity }, { now: LATER });
      } catch (error) {
        expect(error.code).toBe('VALIDATION_ERROR');
        expect(error.details).toHaveProperty('quantity');
        continue;
      }
      expect(next.available).toBeGreaterThanOrEqual(0);
      expect(next.available + next.reserved + next.delivered).toBe(next.quantity);
      expect(next.quantity).toBeGreaterThanOrEqual(5);
    }
  });

  it('rejects changing the item type', () => {
    const existing = make();
    expectValidationError(() => applyDonationUpdate(existing, { itemType: 'jacket' }, { now: LATER }), 'itemType');
  });

  it('allows sending the same item type without an error', () => {
    const existing = make();
    const next = applyDonationUpdate(existing, { itemType: 'blanket', quantity: 13 }, { now: LATER });
    expect(next.itemType).toBe('blanket');
    expect(next.quantity).toBe(13);
  });

  it('rejects invalid enum values in a patch', () => {
    const existing = make();
    expectValidationError(() => applyDonationUpdate(existing, { status: 'lost' }, { now: LATER }), 'status');
    expectValidationError(() => applyDonationUpdate(existing, { condition: 'perfect' }, { now: LATER }), 'condition');
  });

  it('pauses and archives a listing that has no reserved stock', () => {
    const existing = make();
    const paused = applyDonationUpdate(existing, { status: 'paused' }, { now: LATER });
    expect(paused.status).toBe('paused');
    expect(paused.available).toBe(12);
    const archived = applyDonationUpdate(paused, { status: 'archived' }, { now: LATER });
    expect(archived.status).toBe('archived');
  });

  it('refuses to pause or archive a listing with reserved stock', () => {
    const existing = { ...make(), reserved: 5, available: 7 };
    for (const status of ['paused', 'archived']) {
      let caught;
      try {
        applyDonationUpdate(existing, { status }, { now: LATER });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeDefined();
      expect(caught.status).toBe(409);
      expect(caught.code).toBe('DONATION_HAS_RESERVATIONS');
    }
  });

  it('allows keeping an active listing active while it has reserved stock', () => {
    const existing = { ...make(), reserved: 5, available: 7 };
    const next = applyDonationUpdate(existing, { status: 'active', notes: 'Still open' }, { now: LATER });
    expect(next.status).toBe('active');
  });

  it('rejects a patch that is not a JSON object', () => {
    const existing = make();
    expectValidationError(() => applyDonationUpdate(existing, null, { now: LATER }), 'body');
  });
});

describe('summarizeDonations', () => {
  it('totals listings and stock, counting available stock from active listings only', () => {
    const donations = [
      make({ quantity: 10 }),
      { ...make({ quantity: 8, status: 'paused' }), reserved: 2, available: 6 },
      { ...make({ quantity: 5, status: 'archived' }), delivered: 5, available: 0 },
    ];
    expect(summarizeDonations(donations)).toEqual({
      totalListings: 3,
      activeListings: 1,
      itemsTotal: 23,
      itemsAvailable: 10,
      itemsReserved: 2,
      itemsDelivered: 5,
    });
  });

  it('drops a paused listing from available stock and restores it when active again', () => {
    const active = make({ quantity: 10 });
    const paused = applyDonationUpdate(active, { status: 'paused' }, { now: LATER });
    expect(summarizeDonations([paused]).itemsAvailable).toBe(0);
    const reactivated = applyDonationUpdate(paused, { status: 'active' }, { now: LATER });
    expect(summarizeDonations([reactivated]).itemsAvailable).toBe(10);
  });

  it('returns zeros for an empty list', () => {
    expect(summarizeDonations([])).toEqual({
      totalListings: 0,
      activeListings: 0,
      itemsTotal: 0,
      itemsAvailable: 0,
      itemsReserved: 0,
      itemsDelivered: 0,
    });
  });
});

describe('itemCountLabel', () => {
  it('uses singular and plural units', () => {
    expect(itemCountLabel('blanket', 1)).toBe('1 blanket');
    expect(itemCountLabel('blanket', 3)).toBe('3 blankets');
    expect(itemCountLabel('winter_kit', 2)).toBe('2 winter kits');
  });
});
