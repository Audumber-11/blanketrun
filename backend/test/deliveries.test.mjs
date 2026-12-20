import { describe, expect, it } from 'vitest';
import {
  buildClaim,
  buildStatusUpdate,
  deliveryItemsLabel,
  planClaim,
  planDelivery,
  planDeliveryCompletion,
  planStatusChange,
  toPublicDelivery,
} from '../src/domain/deliveries.mjs';

const CREATED = '2026-12-17T09:00:00.000Z';
const NOW = '2026-12-17T10:00:00.000Z';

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

function approvedRequest(overrides = {}) {
  return {
    id: 'r1',
    shelterName: 'Riverside Warm Shelter',
    location: 'Riverside, north side',
    contactName: 'Dana Whitfield',
    contactEmail: 'dana@riversidewarm.example',
    priority: 'high',
    items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 0, fulfilled: 0 }],
    status: 'approved',
    allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 0, fulfilled: 0 }],
    notes: '',
    isSample: false,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

function delivery(overrides = {}) {
  return {
    id: 'dl1',
    requestId: 'r1',
    shelterName: 'Riverside Warm Shelter',
    destination: 'Riverside, north side',
    pickupPoint: 'Maple Street Library',
    items: [{ itemType: 'blanket', quantity: 6, allocations: [{ donationId: 'd1', quantity: 6 }] }],
    status: 'available',
    claimedBy: null,
    claimedAt: null,
    deliveredAt: null,
    statusHistory: [{ status: 'available', at: CREATED }],
    notes: '',
    isSample: false,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

function claimedDelivery(overrides = {}) {
  return delivery({
    status: 'claimed',
    claimedBy: { name: 'Maya Chen', contact: 'maya@example.org' },
    claimToken: 'claim-token-maya',
    claimedAt: NOW,
    updatedAt: NOW,
    statusHistory: [
      { status: 'available', at: CREATED },
      { status: 'claimed', at: NOW },
    ],
    ...overrides,
  });
}

function catchError(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the function to throw.');
}

describe('planDelivery', () => {
  it('ships every reserved unit when items is omitted', () => {
    const request = approvedRequest();
    const donations = [donation({ id: 'd1', quantity: 10, available: 4, reserved: 6 })];

    const plan = planDelivery(request, donations, { id: 'dl1', now: NOW, notes: ' Ring the bell ' });

    expect(plan.delivery).toMatchObject({
      id: 'dl1',
      requestId: 'r1',
      shelterName: 'Riverside Warm Shelter',
      destination: 'Riverside, north side',
      pickupPoint: 'Maple Street Library',
      status: 'available',
      claimedBy: null,
      claimedAt: null,
      deliveredAt: null,
      notes: ' Ring the bell ',
      isSample: false,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(plan.delivery.items).toEqual([
      { itemType: 'blanket', quantity: 6, allocations: [{ donationId: 'd1', quantity: 6 }] },
    ]);
    expect(plan.delivery.statusHistory).toEqual([{ status: 'available', at: NOW }]);

    expect(plan.request.items).toEqual([
      { itemType: 'blanket', quantity: 6, reserved: 6, assigned: 6, fulfilled: 0 },
    ]);
    expect(plan.request.allocations).toEqual([
      { donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 6, fulfilled: 0 },
    ]);
    expect(plan.request.updatedAt).toBe(NOW);
    // Inputs are untouched.
    expect(request.items[0].assigned).toBe(0);
  });

  it('joins unique collection points from the allocated donations', () => {
    const request = approvedRequest({
      items: [{ itemType: 'blanket', quantity: 8, reserved: 8, assigned: 0, fulfilled: 0 }],
      allocations: [
        { donationId: 'd1', itemType: 'blanket', quantity: 5, assigned: 0, fulfilled: 0 },
        { donationId: 'd2', itemType: 'blanket', quantity: 3, assigned: 0, fulfilled: 0 },
      ],
    });
    const donations = [
      donation({ id: 'd1', quantity: 5, available: 0, reserved: 5, collectionPoint: 'Maple Street Library' }),
      donation({ id: 'd2', quantity: 3, available: 0, reserved: 3, collectionPoint: 'Harbor Community Hall' }),
    ];

    const plan = planDelivery(request, donations, { id: 'dl1', now: NOW });

    expect(plan.delivery.pickupPoint).toBe('Maple Street Library · Harbor Community Hall');
    expect(plan.delivery.items[0].allocations).toEqual([
      { donationId: 'd1', quantity: 5 },
      { donationId: 'd2', quantity: 3 },
    ]);
  });

  it('ships a subset when items is given, leaving the rest for a later delivery', () => {
    const request = approvedRequest({
      items: [{ itemType: 'blanket', quantity: 10, reserved: 10, assigned: 0, fulfilled: 0 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 10, assigned: 0, fulfilled: 0 }],
    });
    const donations = [donation({ id: 'd1', quantity: 10, available: 0, reserved: 10 })];

    const first = planDelivery(request, donations, {
      id: 'dl1',
      now: NOW,
      items: [{ itemType: 'blanket', quantity: 4 }],
    });
    expect(first.delivery.items).toEqual([
      { itemType: 'blanket', quantity: 4, allocations: [{ donationId: 'd1', quantity: 4 }] },
    ]);
    expect(first.request.items[0]).toMatchObject({ reserved: 10, assigned: 4, fulfilled: 0 });
    expect(first.request.allocations[0]).toMatchObject({ assigned: 4, fulfilled: 0 });

    const second = planDelivery(first.request, donations, { id: 'dl2', now: NOW });
    expect(second.delivery.items).toEqual([
      { itemType: 'blanket', quantity: 6, allocations: [{ donationId: 'd1', quantity: 6 }] },
    ]);
    expect(second.request.items[0]).toMatchObject({ assigned: 10, fulfilled: 0 });

    // Nothing is left for a third delivery.
    expect(() => planDelivery(second.request, donations, { id: 'dl3', now: NOW })).toThrow(/no reserved items/i);
  });

  it('rejects requests that are not approved or partially fulfilled', () => {
    for (const status of ['pending', 'fulfilled']) {
      expect(() =>
        planDelivery(approvedRequest({ status }), [donation()], { id: 'dl1', now: NOW }),
      ).toThrow(/Only approved or partially fulfilled requests/);
    }
  });

  it('throws NOTHING_TO_DELIVER when there is no reserved stock waiting', () => {
    const request = approvedRequest({
      items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 6, fulfilled: 0 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 6, fulfilled: 0 }],
    });
    expect(catchError(() => planDelivery(request, [donation()], { id: 'dl1', now: NOW }))).toMatchObject({
      status: 409,
      code: 'NOTHING_TO_DELIVER',
    });
  });

  it('rejects a requested quantity above what is deliverable, and empty item lists', () => {
    const request = approvedRequest();
    const donations = [donation({ id: 'd1', quantity: 10, available: 4, reserved: 6 })];

    expect(catchError(() =>
      planDelivery(request, donations, { id: 'dl1', now: NOW, items: [{ itemType: 'blanket', quantity: 7 }] }),
    )).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });

    expect(catchError(() =>
      planDelivery(request, donations, { id: 'dl1', now: NOW, items: [] }),
    )).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });

    expect(catchError(() =>
      planDelivery(request, donations, { id: 'dl1', now: NOW, items: [{ itemType: 'jacket', quantity: 1 }] }),
    )).toMatchObject({ status: 409, code: 'NOTHING_TO_DELIVER' });
  });
});

describe('buildClaim and planClaim', () => {
  it('validates the volunteer name and optional contact', () => {
    expect(buildClaim({ volunteerName: '  Maya Chen  ', volunteerContact: ' maya@example.org ' }, { now: NOW })).toEqual({
      claimedBy: { name: 'Maya Chen', contact: 'maya@example.org' },
      claimedAt: NOW,
    });
    expect(buildClaim({ volunteerName: 'Maya Chen' }, { now: NOW }).claimedBy.contact).toBe('');
    expect(catchError(() => buildClaim({}, { now: NOW }))).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    expect(catchError(() => buildClaim({ volunteerName: 'M' }, { now: NOW }))).toMatchObject({ status: 422 });
    expect(catchError(() => buildClaim('Maya', { now: NOW }))).toMatchObject({ status: 422 });
  });

  it('moves an available delivery to claimed and appends history', () => {
    const claim = buildClaim({ volunteerName: 'Maya Chen', volunteerContact: 'maya@example.org' }, { now: NOW });
    const next = planClaim(delivery(), { ...claim, claimToken: 'claim-token-maya' }, { now: NOW });

    expect(next).toMatchObject({
      status: 'claimed',
      claimedBy: { name: 'Maya Chen', contact: 'maya@example.org' },
      claimToken: 'claim-token-maya',
      claimedAt: NOW,
      updatedAt: NOW,
    });
    // The public shape must never expose the claim token.
    expect(toPublicDelivery(next)).not.toHaveProperty('claimToken');
    expect(next.statusHistory).toEqual([
      { status: 'available', at: CREATED },
      { status: 'claimed', at: NOW },
    ]);
  });

  it('rejects a second claim with 409 DELIVERY_ALREADY_CLAIMED and hides the first volunteer contact', () => {
    const claim = buildClaim({ volunteerName: 'Sam Patel' }, { now: NOW });
    let caught;
    try {
      planClaim(claimedDelivery(), claim, { now: NOW });
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ status: 409, code: 'DELIVERY_ALREADY_CLAIMED' });
    expect(caught.details.delivery.claimedBy).toEqual({ name: 'Maya Chen' });
    expect(caught.details.delivery).not.toHaveProperty('statusHistory');
  });

  it('rejects claiming a delivery that is not available', () => {
    const claim = buildClaim({ volunteerName: 'Sam Patel' }, { now: NOW });
    expect(catchError(() => planClaim(delivery({ status: 'picked_up' }), claim, { now: NOW }))).toMatchObject({
      status: 409,
      code: 'INVALID_STATUS_TRANSITION',
    });
  });
});

describe('buildStatusUpdate and planStatusChange', () => {
  const identity = { volunteerName: 'Maya Chen', claimToken: 'claim-token-maya' };

  it('accepts only picked_up, in_transit or delivered and requires name plus claim token', () => {
    expect(
      buildStatusUpdate({ status: 'picked_up', volunteerName: ' Maya Chen ', claimToken: ' claim-token-maya ' }),
    ).toEqual({ status: 'picked_up', volunteerName: 'Maya Chen', claimToken: 'claim-token-maya' });
    for (const status of ['claimed', 'available', 'lost', undefined]) {
      expect(catchError(() => buildStatusUpdate({ status, ...identity }))).toMatchObject({
        status: 422,
        code: 'VALIDATION_ERROR',
      });
    }
    // Missing name or missing/short token must fail validation.
    expect(catchError(() => buildStatusUpdate({ status: 'picked_up', claimToken: 'claim-token-maya' }))).toMatchObject({
      status: 422,
    });
    expect(catchError(() => buildStatusUpdate({ status: 'picked_up', volunteerName: 'Maya Chen' }))).toMatchObject({
      status: 422,
    });
    expect(
      catchError(() => buildStatusUpdate({ status: 'picked_up', volunteerName: 'Maya Chen', claimToken: 'short' })),
    ).toMatchObject({ status: 422 });
    expect(catchError(() => buildStatusUpdate(null))).toMatchObject({ status: 422 });
  });

  it('moves claimed -> picked_up -> in_transit -> delivered in order', () => {
    const pickedUp = planStatusChange(claimedDelivery(), { status: 'picked_up', ...identity }, { now: NOW });
    expect(pickedUp.status).toBe('picked_up');
    expect(pickedUp.deliveredAt).toBeNull();

    const inTransit = planStatusChange(pickedUp, { status: 'in_transit', ...identity }, { now: NOW });
    expect(inTransit.status).toBe('in_transit');

    const delivered = planStatusChange(inTransit, { status: 'delivered', ...identity }, { now: NOW });
    expect(delivered.status).toBe('delivered');
    expect(delivered.deliveredAt).toBe(NOW);
    expect(delivered.statusHistory.map((entry) => entry.status)).toEqual([
      'available',
      'claimed',
      'picked_up',
      'in_transit',
      'delivered',
    ]);
  });

  it('rejects skipped steps, unclaimed deliveries and changes after delivery', () => {
    expect(
      catchError(() => planStatusChange(claimedDelivery(), { status: 'in_transit', ...identity }, { now: NOW })),
    ).toMatchObject({
      status: 409,
      code: 'INVALID_STATUS_TRANSITION',
    });
    expect(
      catchError(() => planStatusChange(delivery(), { status: 'picked_up', ...identity }, { now: NOW })),
    ).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
    expect(catchError(() =>
      planStatusChange(
        claimedDelivery({ status: 'delivered', deliveredAt: NOW }),
        { status: 'delivered', ...identity },
        { now: NOW },
      ),
    )).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
  });

  it('returns 403 when a different volunteer tries to update the delivery', () => {
    expect(catchError(() =>
      planStatusChange(claimedDelivery(), { status: 'picked_up', volunteerName: 'Sam Patel', claimToken: 'claim-token-maya' }, { now: NOW }),
    )).toMatchObject({ status: 403, code: 'NOT_YOUR_DELIVERY' });

    // Matching is case-insensitive and ignores surrounding spaces.
    expect(
      planStatusChange(
        claimedDelivery(),
        { status: 'picked_up', volunteerName: '  maya chen ', claimToken: 'claim-token-maya' },
        { now: NOW },
      ).status,
    ).toBe('picked_up');
  });

  it('rejects missing name, missing token, wrong token and deliveries claimed without a token', () => {
    // Omitting the name is the old bypass: it must now be refused.
    expect(catchError(() =>
      planStatusChange(claimedDelivery(), { status: 'picked_up', claimToken: 'claim-token-maya' }, { now: NOW }),
    )).toMatchObject({ status: 403, code: 'NOT_YOUR_DELIVERY' });

    expect(catchError(() =>
      planStatusChange(claimedDelivery(), { status: 'picked_up', volunteerName: 'Maya Chen' }, { now: NOW }),
    )).toMatchObject({ status: 403, code: 'NOT_YOUR_DELIVERY' });

    expect(catchError(() =>
      planStatusChange(claimedDelivery(), { status: 'picked_up', volunteerName: 'Maya Chen', claimToken: 'another-token-9999' }, { now: NOW }),
    )).toMatchObject({ status: 403, code: 'NOT_YOUR_DELIVERY' });

    // A legacy claimed delivery with no stored token cannot be advanced.
    expect(catchError(() =>
      planStatusChange(claimedDelivery({ claimToken: undefined }), { status: 'picked_up', ...identity }, { now: NOW }),
    )).toMatchObject({ status: 403, code: 'NOT_YOUR_DELIVERY' });
  });
});

describe('planDeliveryCompletion', () => {
  it('marks a fully delivered request fulfilled and moves stock from reserved to delivered', () => {
    const request = approvedRequest({
      items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 6, fulfilled: 0 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 6, fulfilled: 0 }],
    });
    const donations = [donation({ id: 'd1', quantity: 10, available: 4, reserved: 6, delivered: 0 })];
    const delivered = delivery({ status: 'delivered', deliveredAt: NOW });

    const result = planDeliveryCompletion(delivered, request, donations, { now: NOW });

    expect(result.request.status).toBe('fulfilled');
    expect(result.request.items).toEqual([
      { itemType: 'blanket', quantity: 6, reserved: 6, assigned: 0, fulfilled: 6 },
    ]);
    expect(result.request.allocations).toEqual([
      { donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 0, fulfilled: 6 },
    ]);
    expect(result.donationUpdates).toHaveLength(1);
    expect(result.donationUpdates[0].record).toMatchObject({
      available: 4,
      reserved: 0,
      delivered: 6,
      updatedAt: NOW,
    });
    expect(result.donationUpdates[0].expectedUpdatedAt).toBe(CREATED);
    // Inputs are untouched.
    expect(donations[0]).toMatchObject({ reserved: 6, delivered: 0 });
    expect(request.status).toBe('approved');
  });

  it('marks a partly delivered request partially_fulfilled', () => {
    const request = approvedRequest({
      items: [
        { itemType: 'blanket', quantity: 6, reserved: 6, assigned: 4, fulfilled: 0 },
        { itemType: 'winter_kit', quantity: 2, reserved: 2, assigned: 2, fulfilled: 0 },
      ],
      allocations: [
        { donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 4, fulfilled: 0 },
        { donationId: 'd2', itemType: 'winter_kit', quantity: 2, assigned: 2, fulfilled: 0 },
      ],
    });
    const donations = [
      donation({ id: 'd1', quantity: 10, available: 4, reserved: 6 }),
      donation({ id: 'd2', itemType: 'winter_kit', quantity: 2, available: 0, reserved: 2 }),
    ];
    const delivered = delivery({
      status: 'delivered',
      deliveredAt: NOW,
      items: [{ itemType: 'blanket', quantity: 4, allocations: [{ donationId: 'd1', quantity: 4 }] }],
    });

    const result = planDeliveryCompletion(delivered, request, donations, { now: NOW });

    expect(result.request.status).toBe('partially_fulfilled');
    expect(result.request.items[0]).toMatchObject({ assigned: 0, fulfilled: 4 });
    expect(result.request.items[1]).toMatchObject({ assigned: 2, fulfilled: 0 });
    expect(result.donationUpdates.map((update) => update.record.id)).toEqual(['d1']);
    expect(result.donationUpdates[0].record).toMatchObject({ reserved: 2, delivered: 4 });
  });

  it('throws INVENTORY_MISMATCH when reserved stock is lower than the delivery needs', () => {
    const request = approvedRequest({
      items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 6, fulfilled: 0 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 6, fulfilled: 0 }],
    });
    const donations = [donation({ id: 'd1', quantity: 10, available: 4, reserved: 2 })];
    const delivered = delivery({ status: 'delivered', deliveredAt: NOW });

    expect(catchError(() => planDeliveryCompletion(delivered, request, donations, { now: NOW }))).toMatchObject({
      status: 409,
      code: 'INVENTORY_MISMATCH',
    });
  });
});

describe('delivery helpers', () => {
  it('labels items and hides private fields in the public shape', () => {
    expect(
      deliveryItemsLabel([
        { itemType: 'blanket', quantity: 4 },
        { itemType: 'winter_kit', quantity: 2 },
      ]),
    ).toBe('4 blankets, 2 winter kits');

    const publicView = toPublicDelivery(claimedDelivery());
    expect(publicView.claimedBy).toEqual({ name: 'Maya Chen' });
    expect(publicView).not.toHaveProperty('statusHistory');

    const available = toPublicDelivery(delivery());
    expect(available.claimedBy).toBeNull();
    expect(available.claimedAt).toBeNull();
    expect(available.deliveredAt).toBeNull();
  });
});
