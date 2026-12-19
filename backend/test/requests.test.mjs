import { describe, expect, it } from 'vitest';
import {
  applyRequestFields,
  buildRequest,
  planApproval,
  requestItemsLabel,
  toPublicRequest,
} from '../src/domain/requests.mjs';

const CREATED = '2026-12-17T09:00:00.000Z';
const NOW = '2026-12-17T10:00:00.000Z';

const requestBody = (overrides = {}) => ({
  shelterName: 'Riverside Warm Shelter',
  location: 'Riverside, north side',
  contactName: 'Dana Whitfield',
  contactEmail: 'dana@riversidewarm.example',
  priority: 'high',
  items: [{ itemType: 'blanket', quantity: 6 }],
  notes: 'Family wing needs them before Friday.',
  ...overrides,
});

function donation(overrides = {}) {
  const quantity = overrides.quantity ?? 10;
  return {
    id: 'd1',
    itemType: 'blanket',
    quantity,
    available: quantity,
    reserved: 0,
    delivered: 0,
    condition: 'new',
    collectionPoint: 'Maple Street Library',
    donorName: 'Northside Knitters',
    notes: '',
    status: 'active',
    isSample: false,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

function pendingRequest(overrides = {}) {
  return {
    id: 'r1',
    shelterName: 'Riverside Warm Shelter',
    location: 'Riverside, north side',
    contactName: 'Dana Whitfield',
    contactEmail: 'dana@riversidewarm.example',
    priority: 'high',
    items: [{ itemType: 'blanket', quantity: 6, reserved: 0, assigned: 0, fulfilled: 0 }],
    status: 'pending',
    allocations: [],
    notes: '',
    isSample: false,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

function catchError(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the function to throw.');
}

describe('buildRequest', () => {
  it('builds a pending request with clean fields and zeroed progress', () => {
    const request = buildRequest(requestBody({ notes: '  Family wing  ' }), { id: 'r1', now: CREATED });
    expect(request).toEqual({
      id: 'r1',
      shelterName: 'Riverside Warm Shelter',
      location: 'Riverside, north side',
      contactName: 'Dana Whitfield',
      contactEmail: 'dana@riversidewarm.example',
      priority: 'high',
      items: [{ itemType: 'blanket', quantity: 6, reserved: 0, assigned: 0, fulfilled: 0 }],
      status: 'pending',
      allocations: [],
      notes: 'Family wing',
      isSample: false,
      createdAt: CREATED,
      updatedAt: CREATED,
    });
  });

  it('treats contactEmail and notes as optional', () => {
    const body = requestBody();
    delete body.contactEmail;
    delete body.notes;
    const request = buildRequest(body, { id: 'r1', now: CREATED });
    expect(request.contactEmail).toBe('');
    expect(request.notes).toBe('');
  });

  it('merges duplicate item lines into one line per item type', () => {
    const request = buildRequest(
      requestBody({
        items: [
          { itemType: 'blanket', quantity: 4 },
          { itemType: 'winter_kit', quantity: 2 },
          { itemType: 'blanket', quantity: 3 },
        ],
      }),
      { id: 'r1', now: CREATED },
    );
    expect(request.items).toEqual([
      { itemType: 'blanket', quantity: 7, reserved: 0, assigned: 0, fulfilled: 0 },
      { itemType: 'winter_kit', quantity: 2, reserved: 0, assigned: 0, fulfilled: 0 },
    ]);
  });

  it('rejects missing required fields with one message per field', () => {
    let caught;
    try {
      buildRequest({}, { id: 'r1', now: CREATED });
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    expect(Object.keys(caught.details).sort()).toEqual(['contactName', 'items', 'location', 'priority', 'shelterName']);
  });

  it('rejects a bad priority, bad email, bad item type and bad quantities', () => {
    const badPriority = catchError(() => buildRequest(requestBody({ priority: 'whenever' }), { id: 'r1', now: CREATED }));
    expect(badPriority).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    expect(badPriority.details.priority).toMatch(/Priority must be one of/);

    const badEmail = catchError(() => buildRequest(requestBody({ contactEmail: 'not-an-email' }), { id: 'r1', now: CREATED }));
    expect(badEmail.details.contactEmail).toMatch(/valid email/);

    for (const quantity of [0, -3, 2.5, '6', 10001]) {
      const badQuantity = catchError(() =>
        buildRequest(requestBody({ items: [{ itemType: 'blanket', quantity }] }), { id: 'r1', now: CREATED }),
      );
      expect(badQuantity.details.items).toMatch(/quantity must be a whole number/);
    }

    const badType = catchError(() =>
      buildRequest(requestBody({ items: [{ itemType: 'scarf', quantity: 2 }] }), { id: 'r1', now: CREATED }),
    );
    expect(badType.details.items).toMatch(/item type must be one of/);
  });

  it('rejects an empty item list, too many lines and merged totals above the limit', () => {
    const empty = catchError(() => buildRequest(requestBody({ items: [] }), { id: 'r1', now: CREATED }));
    expect(empty.details.items).toMatch(/at least one item/);

    const eleven = Array.from({ length: 11 }, (_, index) => ({
      itemType: ['blanket', 'jacket', 'winter_kit', 'sweater'][index % 4],
      quantity: 1,
    }));
    const tooManyLines = catchError(() => buildRequest(requestBody({ items: eleven }), { id: 'r1', now: CREATED }));
    expect(tooManyLines.details.items).toMatch(/at most 10/);

    const tooMany = [
      { itemType: 'blanket', quantity: 6000 },
      { itemType: 'blanket', quantity: 6000 },
    ];
    const overLimit = catchError(() => buildRequest(requestBody({ items: tooMany }), { id: 'r1', now: CREATED }));
    expect(overLimit.details.items).toMatch(/10000 or fewer/);
  });

  it('rejects a non-object body and over-long notes', () => {
    expect(catchError(() => buildRequest(null, { id: 'r1', now: CREATED }))).toMatchObject({ status: 422 });
    const longNotes = catchError(() => buildRequest(requestBody({ notes: 'x'.repeat(501) }), { id: 'r1', now: CREATED }));
    expect(longNotes.details.notes).toMatch(/500 characters or fewer/);
  });
});

describe('applyRequestFields', () => {
  it('updates priority and notes and bumps updatedAt', () => {
    const existing = pendingRequest();
    const next = applyRequestFields(existing, { priority: 'urgent', notes: '  Please hurry  ' }, { now: NOW });
    expect(next.priority).toBe('urgent');
    expect(next.notes).toBe('Please hurry');
    expect(next.updatedAt).toBe(NOW);
    expect(existing.priority).toBe('high');
  });

  it('returns the same object when nothing changes or only unknown fields are sent', () => {
    const existing = pendingRequest();
    expect(applyRequestFields(existing, { priority: 'high' }, { now: NOW })).toBe(existing);
    expect(applyRequestFields(existing, { status: 'approved' }, { now: NOW })).toBe(existing);
  });

  it('rejects an invalid priority with 422', () => {
    expect(catchError(() => applyRequestFields(pendingRequest(), { priority: 'asap' }, { now: NOW }))).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
    });
  });
});

describe('planApproval', () => {
  it('reserves stock from the oldest active donation first', () => {
    const older = donation({ id: 'old', quantity: 4, createdAt: '2026-12-16T08:00:00.000Z' });
    const newer = donation({ id: 'new', quantity: 10, createdAt: '2026-12-17T08:00:00.000Z' });
    const request = pendingRequest({ items: [{ itemType: 'blanket', quantity: 6, reserved: 0, assigned: 0, fulfilled: 0 }] });

    const plan = planApproval(request, [newer, older], { now: NOW });

    expect(plan.request.status).toBe('approved');
    expect(plan.request.updatedAt).toBe(NOW);
    expect(plan.request.items).toEqual([
      { itemType: 'blanket', quantity: 6, reserved: 6, assigned: 0, fulfilled: 0 },
    ]);
    expect(plan.request.allocations).toEqual([
      { donationId: 'old', itemType: 'blanket', quantity: 4, assigned: 0, fulfilled: 0 },
      { donationId: 'new', itemType: 'blanket', quantity: 2, assigned: 0, fulfilled: 0 },
    ]);

    expect(plan.donationUpdates).toHaveLength(2);
    const oldUpdate = plan.donationUpdates.find((update) => update.record.id === 'old');
    expect(oldUpdate.record).toMatchObject({ available: 0, reserved: 4, updatedAt: NOW });
    expect(oldUpdate.expectedUpdatedAt).toBe(CREATED);
    const newUpdate = plan.donationUpdates.find((update) => update.record.id === 'new');
    expect(newUpdate.record).toMatchObject({ available: 8, reserved: 2, updatedAt: NOW });
  });

  it('skips paused and archived donations and other item types', () => {
    const paused = donation({ id: 'paused', quantity: 20, status: 'paused' });
    const archived = donation({ id: 'archived', quantity: 20, status: 'archived' });
    const jacket = donation({ id: 'jacket', itemType: 'jacket', quantity: 20 });
    const active = donation({ id: 'active', quantity: 8 });

    const plan = planApproval(pendingRequest(), [paused, archived, jacket, active], { now: NOW });

    expect(plan.request.allocations).toEqual([
      { donationId: 'active', itemType: 'blanket', quantity: 6, assigned: 0, fulfilled: 0 },
    ]);
    expect(plan.donationUpdates.map((update) => update.record.id)).toEqual(['active']);
  });

  it('throws 409 INSUFFICIENT_STOCK with a shortfall list and changes nothing when stock is short', () => {
    const donations = [
      donation({ id: 'd1', quantity: 4 }),
      donation({ id: 'd2', itemType: 'winter_kit', quantity: 1 }),
    ];
    const request = pendingRequest({
      items: [
        { itemType: 'blanket', quantity: 6, reserved: 0, assigned: 0, fulfilled: 0 },
        { itemType: 'winter_kit', quantity: 2, reserved: 0, assigned: 0, fulfilled: 0 },
      ],
    });

    let caught;
    try {
      planApproval(request, donations, { now: NOW });
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });
    expect(caught.details.shortfall).toEqual([
      { itemType: 'blanket', needed: 6, available: 4 },
      { itemType: 'winter_kit', needed: 2, available: 1 },
    ]);
    expect(caught.message).toContain('Nothing was reserved');
    // Inputs are untouched.
    expect(donations[0]).toMatchObject({ available: 4, reserved: 0 });
    expect(request.status).toBe('pending');
  });

  it('does not mutate the input request or donations', () => {
    const donations = [donation({ id: 'd1', quantity: 10 })];
    const request = pendingRequest();
    const snapshotRequest = structuredClone(request);
    const snapshotDonations = structuredClone(donations);

    planApproval(request, donations, { now: NOW });

    expect(request).toEqual(snapshotRequest);
    expect(donations).toEqual(snapshotDonations);
  });

  it('handles a multi-type request across several donations', () => {
    const donations = [
      donation({ id: 'b1', quantity: 5, createdAt: '2026-12-15T08:00:00.000Z' }),
      donation({ id: 'b2', quantity: 5, createdAt: '2026-12-16T08:00:00.000Z' }),
      donation({ id: 'k1', itemType: 'winter_kit', quantity: 3, createdAt: '2026-12-15T09:00:00.000Z' }),
    ];
    const request = pendingRequest({
      items: [
        { itemType: 'blanket', quantity: 8, reserved: 0, assigned: 0, fulfilled: 0 },
        { itemType: 'winter_kit', quantity: 2, reserved: 0, assigned: 0, fulfilled: 0 },
      ],
    });

    const plan = planApproval(request, donations, { now: NOW });

    expect(plan.request.allocations).toEqual([
      { donationId: 'b1', itemType: 'blanket', quantity: 5, assigned: 0, fulfilled: 0 },
      { donationId: 'b2', itemType: 'blanket', quantity: 3, assigned: 0, fulfilled: 0 },
      { donationId: 'k1', itemType: 'winter_kit', quantity: 2, assigned: 0, fulfilled: 0 },
    ]);
    // Updates follow the reservation order: oldest donation first.
    expect(plan.donationUpdates.map((update) => [update.record.id, update.record.available, update.record.reserved])).toEqual([
      ['b1', 0, 5],
      ['k1', 1, 2],
      ['b2', 2, 3],
    ]);
  });
});

describe('request helpers', () => {
  it('labels items and hides private fields in the public shape', () => {
    expect(
      requestItemsLabel([
        { itemType: 'blanket', quantity: 12 },
        { itemType: 'winter_kit', quantity: 1 },
      ]),
    ).toBe('12 blankets, 1 winter kit');

    const publicView = toPublicRequest(
      pendingRequest({ allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 0, fulfilled: 0 }] }),
    );
    expect(publicView).not.toHaveProperty('contactName');
    expect(publicView).not.toHaveProperty('contactEmail');
    expect(publicView).not.toHaveProperty('allocations');
    expect(publicView.shelterName).toBe('Riverside Warm Shelter');
  });
});
