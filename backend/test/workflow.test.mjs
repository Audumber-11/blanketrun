/**
 * End-to-end API workflow tests against MemoryStore.
 *
 * MemoryStore mirrors the DynamoStore conditions and transactions in memory,
 * so these tests check the route logic, the status flow and the duplicate-claim
 * guard. DynamoStore command construction is covered in dynamoStore.test.mjs;
 * the real DynamoDB service is tested after deployment.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.mjs';
import { MemoryStore } from '../src/store/memoryStore.mjs';

const silentLogger = { error() {}, warn() {}, log() {} };
const ADMIN_KEY = 'test-admin-key-1234';

function makeHarness(options = {}) {
  const store = new MemoryStore();
  let tick = 0;
  let idCounter = 0;
  const start = Date.parse('2026-12-17T09:00:00.000Z');
  const now = () => new Date(start + (tick += 1000)).toISOString();
  const newId = () => `00000000-0000-4000-8000-${String((idCounter += 1)).padStart(12, '0')}`;
  const app = createApp({
    store,
    corsOrigin: 'https://app.example',
    adminKey: ADMIN_KEY,
    now,
    newId,
    logger: silentLogger,
    ...options,
  });

  // Every call sends the admin key by default so existing admin steps keep
  // working. Security tests pass an override (for example undefined) to drop it.
  async function call(method, path, body, extraHeaders = {}) {
    const raw = body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body));
    const response = await app.handle({
      method,
      path,
      body: raw,
      headers: { 'x-admin-key': ADMIN_KEY, ...extraHeaders },
      requestId: 'test-request',
    });
    return {
      status: response.statusCode,
      headers: response.headers,
      body: response.body ? JSON.parse(response.body) : undefined,
    };
  }

  return { app, store, call };
}

const donationBody = (overrides = {}) => ({
  itemType: 'blanket',
  quantity: 10,
  condition: 'new',
  collectionPoint: 'Maple Street Library',
  donorName: 'Northside Knitters',
  notes: '',
  ...overrides,
});

const requestBody = (overrides = {}) => ({
  shelterName: 'Riverside Warm Shelter',
  location: 'Riverside, north side',
  contactName: 'Dana Whitfield',
  contactEmail: 'dana@riversidewarm.example',
  priority: 'high',
  items: [{ itemType: 'blanket', quantity: 6 }],
  ...overrides,
});

/** Create a donation, a request and an approved request ready for delivery. */
async function seedApprovedRequest(h, { donationQuantity = 10, requestQuantity = 6 } = {}) {
  const donation = await h.call('POST', '/donations', donationBody({ quantity: donationQuantity }));
  const request = await h.call('POST', '/requests', requestBody({ items: [{ itemType: 'blanket', quantity: requestQuantity }] }));
  const approved = await h.call('PATCH', `/requests/${request.body.request.id}`, { status: 'approved' });
  return { donation: donation.body.donation, request: approved.body.request };
}

describe('full donation -> request -> delivery workflow', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('reserves stock, ships it, delivers it and updates every total', async () => {
    const donation = (await h.call('POST', '/donations', donationBody({ quantity: 10 }))).body.donation;

    // 1. Shelter request
    const createdRequest = await h.call('POST', '/requests', requestBody());
    expect(createdRequest.status).toBe(201);
    const request = createdRequest.body.request;
    expect(request).toMatchObject({
      shelterName: 'Riverside Warm Shelter',
      priority: 'high',
      status: 'pending',
      items: [{ itemType: 'blanket', quantity: 6, reserved: 0, assigned: 0, fulfilled: 0 }],
    });
    expect(request).not.toHaveProperty('contactName');
    expect(request).not.toHaveProperty('contactEmail');
    expect(request).not.toHaveProperty('allocations');

    // 2. Approval reserves 6 blankets
    const approved = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.request.status).toBe('approved');
    expect(approved.body.request.items[0]).toMatchObject({ reserved: 6, assigned: 0, fulfilled: 0 });
    expect(approved.body.request).not.toHaveProperty('allocations');

    const afterApproval = (await h.call('GET', '/donations')).body.donations[0];
    expect(afterApproval).toMatchObject({ id: donation.id, available: 4, reserved: 6, delivered: 0 });

    // 3. Delivery is created from the reservation
    const createdDelivery = await h.call('POST', '/deliveries', { requestId: request.id, notes: 'Call on arrival' });
    expect(createdDelivery.status).toBe(201);
    const delivery = createdDelivery.body.delivery;
    expect(delivery).toMatchObject({
      requestId: request.id,
      shelterName: 'Riverside Warm Shelter',
      destination: 'Riverside, north side',
      pickupPoint: 'Maple Street Library',
      status: 'available',
      claimedBy: null,
      claimedAt: null,
      deliveredAt: null,
      notes: 'Call on arrival',
    });
    expect(delivery.items).toEqual([
      { itemType: 'blanket', quantity: 6, allocations: [{ donationId: donation.id, quantity: 6 }] },
    ]);
    expect(delivery).not.toHaveProperty('statusHistory');

    // 4. First volunteer claims
    const claimed = await h.call('POST', `/deliveries/${delivery.id}/claim`, {
      volunteerName: 'Maya Chen',
      volunteerContact: 'maya@example.org',
    });
    expect(claimed.status).toBe(200);
    expect(claimed.body.delivery).toMatchObject({
      status: 'claimed',
      claimedBy: { name: 'Maya Chen' },
    });
    expect(claimed.body.delivery.claimedBy).not.toHaveProperty('contact');
    expect(claimed.body.delivery).not.toHaveProperty('statusHistory');
    // The claim token is returned once to the claimer and never in the delivery shape.
    const claimToken = claimed.body.claimToken;
    expect(typeof claimToken).toBe('string');
    expect(claimToken.length).toBeGreaterThanOrEqual(8);
    expect(claimed.body.delivery).not.toHaveProperty('claimToken');

    // 5. Second volunteer is blocked, and the error does not leak Maya's contact
    const duplicate = await h.call('POST', `/deliveries/${delivery.id}/claim`, { volunteerName: 'Sam Patel' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DELIVERY_ALREADY_CLAIMED');
    expect(duplicate.body.error.details.delivery.claimedBy).toEqual({ name: 'Maya Chen' });
    expect(JSON.stringify(duplicate.body)).not.toContain('maya@example.org');

    // 6. Status steps cannot be skipped and only the claimer can move them
    const skipped = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'in_transit',
      volunteerName: 'Maya Chen',
      claimToken,
    });
    expect(skipped.status).toBe(409);
    expect(skipped.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // Name alone is not proof of identity: missing or wrong token is refused.
    const noToken = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Maya Chen',
    });
    expect(noToken.status).toBe(422);
    expect(noToken.body.error.details).toHaveProperty('claimToken');

    const wrongToken = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Maya Chen',
      claimToken: 'wrong-token-0000',
    });
    expect(wrongToken.status).toBe(403);
    expect(wrongToken.body.error.code).toBe('NOT_YOUR_DELIVERY');

    const wrongVolunteer = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Sam Patel',
      claimToken,
    });
    expect(wrongVolunteer.status).toBe(403);
    expect(wrongVolunteer.body.error.code).toBe('NOT_YOUR_DELIVERY');

    for (const status of ['picked_up', 'in_transit', 'delivered']) {
      const step = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
        status,
        volunteerName: 'Maya Chen',
        claimToken,
      });
      expect(step.status).toBe(200);
      expect(step.body.delivery.status).toBe(status);
    }

    const finalDelivery = (await h.call('GET', '/deliveries')).body.deliveries[0];
    expect(finalDelivery.status).toBe('delivered');
    expect(finalDelivery.deliveredAt).toBeTruthy();

    // 7. Stock and request reflect the completed delivery
    const finalDonation = (await h.call('GET', '/donations')).body.donations[0];
    expect(finalDonation).toMatchObject({ available: 4, reserved: 0, delivered: 6 });

    const finalRequest = (await h.call('GET', '/requests')).body.requests[0];
    expect(finalRequest.status).toBe('fulfilled');
    expect(finalRequest.items[0]).toMatchObject({ quantity: 6, reserved: 6, assigned: 0, fulfilled: 6 });

    // 8. Dashboard totals and activity feed
    const stats = (await h.call('GET', '/dashboard/stats')).body;
    expect(stats.totals).toMatchObject({
      donations: 1,
      itemsTotal: 10,
      itemsAvailable: 4,
      itemsReserved: 0,
      itemsDelivered: 6,
      requests: 1,
      requestsPending: 0,
      requestsApproved: 0,
      requestsPartiallyFulfilled: 0,
      requestsFulfilled: 1,
      deliveries: 1,
      deliveriesAvailable: 0,
      deliveriesInProgress: 0,
      deliveriesCompleted: 1,
      sheltersServed: 1,
    });
    expect(stats.volunteers).toEqual({ active: 0 });
    expect(stats.byItemType.find((row) => row.itemType === 'blanket')).toEqual({
      itemType: 'blanket',
      collected: 10,
      available: 4,
      reserved: 0,
      delivered: 6,
      requested: 6,
    });
    expect(stats.recentActivity[0]).toMatchObject({ type: 'delivery.delivered', actor: 'Maya Chen' });
    expect(stats.recentActivity.map((entry) => entry.type)).toEqual(
      expect.arrayContaining(['donation.created', 'request.created', 'request.approved', 'delivery.created', 'delivery.claimed', 'delivery.delivered']),
    );
    expect(stats.containsSampleData).toBe(false);
  });

  it('lets exactly one of two racing volunteers claim the same delivery', async () => {
    const h2 = makeHarness();
    const { request } = await seedApprovedRequest(h2);
    const delivery = (await h2.call('POST', '/deliveries', { requestId: request.id })).body.delivery;

    const [first, second] = await Promise.all([
      h2.call('POST', `/deliveries/${delivery.id}/claim`, { volunteerName: 'Maya Chen' }),
      h2.call('POST', `/deliveries/${delivery.id}/claim`, { volunteerName: 'Sam Patel' }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const loser = first.status === 409 ? first : second;
    expect(loser.body.error.code).toBe('DELIVERY_ALREADY_CLAIMED');

    const winnerName = first.status === 200 ? 'Maya Chen' : 'Sam Patel';
    const stored = await h2.store.getDelivery(delivery.id);
    expect(stored.claimedBy.name).toBe(winnerName);
    expect(stored.status).toBe('claimed');
    expect(stored.statusHistory.map((entry) => entry.status)).toEqual(['available', 'claimed']);
  });
});

describe('request approval rules', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('reserves stock oldest first across several donations', async () => {
    const older = (await h.call('POST', '/donations', donationBody({ quantity: 4, donorName: 'First Donor' }))).body.donation;
    const newer = (await h.call('POST', '/donations', donationBody({ quantity: 10, donorName: 'Second Donor' }))).body.donation;
    const request = (await h.call('POST', '/requests', requestBody())).body.request;

    const approved = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(approved.status).toBe(200);

    const donations = (await h.call('GET', '/donations')).body.donations;
    const first = donations.find((d) => d.id === older.id);
    const second = donations.find((d) => d.id === newer.id);
    expect(first).toMatchObject({ available: 0, reserved: 4 });
    expect(second).toMatchObject({ available: 8, reserved: 2 });

    const stored = await h.store.getRequest(request.id);
    expect(stored.allocations).toEqual([
      { donationId: older.id, itemType: 'blanket', quantity: 4, assigned: 0, fulfilled: 0 },
      { donationId: newer.id, itemType: 'blanket', quantity: 2, assigned: 0, fulfilled: 0 },
    ]);
  });

  it('refuses approval when stock is short and reserves nothing', async () => {
    await h.call('POST', '/donations', donationBody({ quantity: 10 }));
    const request = (await h.call('POST', '/requests', requestBody({ items: [{ itemType: 'blanket', quantity: 12 }] }))).body.request;

    const res = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(res.body.error.details.shortfall).toEqual([{ itemType: 'blanket', needed: 12, available: 10 }]);

    const donation = (await h.call('GET', '/donations')).body.donations[0];
    expect(donation).toMatchObject({ available: 10, reserved: 0 });
    expect((await h.call('GET', '/requests')).body.requests[0].status).toBe('pending');
  });

  it('ignores paused and archived donations when reserving', async () => {
    const paused = (await h.call('POST', '/donations', donationBody({ quantity: 20 }))).body.donation;
    await h.call('PATCH', `/donations/${paused.id}`, { status: 'paused' });
    const request = (await h.call('POST', '/requests', requestBody())).body.request;

    const res = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('rejects a second approval and hand-set delivery statuses', async () => {
    const { request } = await seedApprovedRequest(h);

    const again = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const manual = await h.call('PATCH', `/requests/${request.id}`, { status: 'fulfilled' });
    expect(manual.status).toBe(409);
    expect(manual.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('edits priority and notes, validates input, filters by status and returns 404 for unknown ids', async () => {
    const request = (await h.call('POST', '/requests', requestBody())).body.request;

    const edited = await h.call('PATCH', `/requests/${request.id}`, { priority: 'urgent', notes: '  Night intake  ' });
    expect(edited.status).toBe(200);
    expect(edited.body.request).toMatchObject({ priority: 'urgent', notes: 'Night intake' });

    const bad = await h.call('PATCH', `/requests/${request.id}`, { priority: 'whenever' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.details).toHaveProperty('priority');

    const missing = await h.call('PATCH', '/requests/does-not-exist', { priority: 'low' });
    expect(missing.status).toBe(404);

    const badFilter = await h.call('GET', '/requests?status=lost');
    expect(badFilter.status).toBe(400);

    const pending = await h.call('GET', '/requests?status=pending');
    expect(pending.body.count).toBe(1);
    const fulfilled = await h.call('GET', '/requests?status=fulfilled');
    expect(fulfilled.body).toEqual({ requests: [], count: 0 });
  });
});

describe('delivery creation and partial deliveries', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('rejects deliveries for pending requests, unknown requests and bad bodies', async () => {
    const request = (await h.call('POST', '/requests', requestBody())).body.request;

    const pending = await h.call('POST', '/deliveries', { requestId: request.id });
    expect(pending.status).toBe(409);
    expect(pending.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const unknown = await h.call('POST', '/deliveries', { requestId: 'nope' });
    expect(unknown.status).toBe(404);

    const badBody = await h.call('POST', '/deliveries', {});
    expect(badBody.status).toBe(422);
    expect(badBody.body.error.details).toHaveProperty('requestId');
  });

  it('rejects a second delivery when everything is already assigned', async () => {
    const { request } = await seedApprovedRequest(h);
    const first = await h.call('POST', '/deliveries', { requestId: request.id });
    expect(first.status).toBe(201);

    const second = await h.call('POST', '/deliveries', { requestId: request.id });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('NOTHING_TO_DELIVER');
  });

  it('supports partial deliveries and marks the request partially_fulfilled, then fulfilled', async () => {
    const donation = (await h.call('POST', '/donations', donationBody({ quantity: 10 }))).body.donation;
    const request = (await h.call('POST', '/requests', requestBody({ items: [{ itemType: 'blanket', quantity: 10 }] }))).body.request;
    await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });

    const tooMany = await h.call('POST', '/deliveries', {
      requestId: request.id,
      items: [{ itemType: 'blanket', quantity: 11 }],
    });
    expect(tooMany.status).toBe(422);

    const first = await h.call('POST', '/deliveries', {
      requestId: request.id,
      items: [{ itemType: 'blanket', quantity: 4 }],
    });
    expect(first.status).toBe(201);
    expect(first.body.delivery.items[0].quantity).toBe(4);

    const second = await h.call('POST', '/deliveries', { requestId: request.id });
    expect(second.status).toBe(201);
    expect(second.body.delivery.items[0].quantity).toBe(6);

    async function deliver(deliveryId, name) {
      const claimed = await h.call('POST', `/deliveries/${deliveryId}/claim`, { volunteerName: name });
      const claimToken = claimed.body.claimToken;
      for (const status of ['picked_up', 'in_transit', 'delivered']) {
        const step = await h.call('PATCH', `/deliveries/${deliveryId}/status`, {
          status,
          volunteerName: name,
          claimToken,
        });
        expect(step.status).toBe(200);
      }
    }

    await deliver(first.body.delivery.id, 'Maya Chen');
    let storedRequest = (await h.call('GET', '/requests')).body.requests[0];
    expect(storedRequest.status).toBe('partially_fulfilled');
    expect(storedRequest.items[0]).toMatchObject({ reserved: 10, assigned: 6, fulfilled: 4 });

    let storedDonation = (await h.call('GET', '/donations')).body.donations[0];
    expect(storedDonation).toMatchObject({ id: donation.id, available: 0, reserved: 6, delivered: 4 });

    await deliver(second.body.delivery.id, 'Sam Patel');
    storedRequest = (await h.call('GET', '/requests')).body.requests[0];
    expect(storedRequest.status).toBe('fulfilled');
    expect(storedRequest.items[0]).toMatchObject({ reserved: 10, assigned: 0, fulfilled: 10 });

    storedDonation = (await h.call('GET', '/donations')).body.donations[0];
    expect(storedDonation).toMatchObject({ available: 0, reserved: 0, delivered: 10 });

    const stats = (await h.call('GET', '/dashboard/stats')).body;
    expect(stats.totals).toMatchObject({ deliveries: 2, deliveriesCompleted: 2, requestsFulfilled: 1, sheltersServed: 1 });
  });

  it('validates claim and status bodies and handles unknown deliveries', async () => {
    const { request } = await seedApprovedRequest(h);
    const delivery = (await h.call('POST', '/deliveries', { requestId: request.id })).body.delivery;

    expect((await h.call('POST', '/deliveries/nope/claim', { volunteerName: 'Maya Chen' })).status).toBe(404);
    expect((await h.call('POST', `/deliveries/${delivery.id}/claim`, {})).status).toBe(422);
    expect((await h.call('POST', `/deliveries/${delivery.id}/claim`, { volunteerName: 'Maya Chen' })).status).toBe(200);

    const claimedViaPatch = await h.call('PATCH', `/deliveries/${delivery.id}/status`, { status: 'claimed' });
    expect(claimedViaPatch.status).toBe(422);
    expect(claimedViaPatch.body.error.details).toHaveProperty('status');

    const unclaimed = await h.call('PATCH', '/deliveries/nope/status', { status: 'picked_up' });
    expect(unclaimed.status).toBe(404);

    const badFilter = await h.call('GET', '/deliveries?status=lost');
    expect(badFilter.status).toBe(400);

    const available = await h.call('GET', '/deliveries?status=available');
    expect(available.body).toEqual({ deliveries: [], count: 0 });
    const claimed = await h.call('GET', '/deliveries?status=claimed');
    expect(claimed.body.count).toBe(1);
  });

  it('refuses status updates on an unclaimed delivery and after delivery', async () => {
    const { request } = await seedApprovedRequest(h);
    const delivery = (await h.call('POST', '/deliveries', { requestId: request.id })).body.delivery;

    const beforeClaim = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Maya Chen',
      claimToken: 'not-a-real-token',
    });
    expect(beforeClaim.status).toBe(409);
    expect(beforeClaim.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const claimed = await h.call('POST', `/deliveries/${delivery.id}/claim`, { volunteerName: 'Maya Chen' });
    const claimToken = claimed.body.claimToken;
    for (const status of ['picked_up', 'in_transit', 'delivered']) {
      await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
        status,
        volunteerName: 'Maya Chen',
        claimToken,
      });
    }

    const afterDelivery = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'delivered',
      volunteerName: 'Maya Chen',
      claimToken,
    });
    expect(afterDelivery.status).toBe(409);
    expect(afterDelivery.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });
});

describe('request rejection', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('rejects a pending request without touching stock and records activity', async () => {
    const donation = (await h.call('POST', '/donations', donationBody({ quantity: 10 }))).body.donation;
    const request = (await h.call('POST', '/requests', requestBody())).body.request;

    const rejected = await h.call('PATCH', `/requests/${request.id}`, {
      status: 'rejected',
      notes: 'Wait for the next stock drop.',
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.request).toMatchObject({ status: 'rejected', notes: 'Wait for the next stock drop.' });
    expect(rejected.body.request).not.toHaveProperty('allocations');

    const stored = await h.store.getRequest(request.id);
    expect(stored.allocations).toEqual([]);
    const afterDonation = (await h.call('GET', '/donations')).body.donations.find((d) => d.id === donation.id);
    expect(afterDonation).toMatchObject({ available: 10, reserved: 0, delivered: 0 });

    const stats = (await h.call('GET', '/dashboard/stats')).body;
    expect(stats.totals).toMatchObject({ requestsRejected: 1, requestsPending: 0, requestsApproved: 0 });
    expect(stats.recentActivity.map((entry) => entry.type)).toContain('request.rejected');
  });

  it('blocks approval, delivery creation and a second rejection for a rejected request', async () => {
    await h.call('POST', '/donations', donationBody({ quantity: 10 }));
    const request = (await h.call('POST', '/requests', requestBody())).body.request;
    await h.call('PATCH', `/requests/${request.id}`, { status: 'rejected' });

    const again = await h.call('PATCH', `/requests/${request.id}`, { status: 'rejected' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const approve = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(approve.status).toBe(409);
    expect(approve.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const delivery = await h.call('POST', '/deliveries', { requestId: request.id });
    expect(delivery.status).toBe(409);
    expect(delivery.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });
});

describe('admin and volunteer access control', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('refuses admin actions without the admin key or with a wrong key', async () => {
    const request = (await h.call('POST', '/requests', requestBody())).body.request;
    const noKey = { 'x-admin-key': undefined };

    const approveNoKey = await h.call('PATCH', `/requests/${request.id}`, { status: 'approved' }, noKey);
    expect(approveNoKey.status).toBe(403);
    expect(approveNoKey.body.error.code).toBe('ADMIN_REQUIRED');

    const approveWrongKey = await h.call(
      'PATCH',
      `/requests/${request.id}`,
      { status: 'approved' },
      { 'x-admin-key': 'not-the-admin-key' },
    );
    expect(approveWrongKey.status).toBe(403);

    const rejectNoKey = await h.call('PATCH', `/requests/${request.id}`, { status: 'rejected' }, noKey);
    expect(rejectNoKey.status).toBe(403);

    const editNoKey = await h.call('PATCH', `/requests/${request.id}`, { priority: 'urgent' }, noKey);
    expect(editNoKey.status).toBe(403);

    const stillPending = (await h.call('GET', '/requests')).body.requests[0];
    expect(stillPending).toMatchObject({ status: 'pending', priority: 'high' });
  });

  it('refuses delivery creation without the admin key', async () => {
    const { request } = await seedApprovedRequest(h);
    const res = await h.call('POST', '/deliveries', { requestId: request.id }, { 'x-admin-key': undefined });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ADMIN_REQUIRED');
    expect((await h.call('GET', '/deliveries')).body.count).toBe(0);
  });

  it('fails closed when the server has no admin key configured', async () => {
    const closed = makeHarness({ adminKey: '' });
    const request = (await closed.call('POST', '/requests', requestBody())).body.request;
    const res = await closed.call('PATCH', `/requests/${request.id}`, { status: 'approved' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ADMIN_NOT_CONFIGURED');
  });

  it('requires the volunteer name and claim token and rejects another claimer', async () => {
    const { request } = await seedApprovedRequest(h);
    const delivery = (await h.call('POST', '/deliveries', { requestId: request.id })).body.delivery;
    const claimed = await h.call('POST', `/deliveries/${delivery.id}/claim`, {
      volunteerName: 'Maya Chen',
      volunteerContact: 'maya@example.org',
    });
    const claimToken = claimed.body.claimToken;

    // Omitting the name (the old bypass) is now rejected.
    const noName = await h.call('PATCH', `/deliveries/${delivery.id}/status`, { status: 'picked_up', claimToken });
    expect(noName.status).toBe(422);
    expect(noName.body.error.details).toHaveProperty('volunteerName');

    const noToken = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Maya Chen',
    });
    expect(noToken.status).toBe(422);
    expect(noToken.body.error.details).toHaveProperty('claimToken');

    // Another volunteer cannot move Maya's delivery, even with the right name format.
    const otherName = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Sam Patel',
      claimToken,
    });
    expect(otherName.status).toBe(403);
    expect(otherName.body.error.code).toBe('NOT_YOUR_DELIVERY');

    const otherToken = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'Maya Chen',
      claimToken: 'stolen-or-made-up-token',
    });
    expect(otherToken.status).toBe(403);

    // The real claimer can still move it forward.
    const ok = await h.call('PATCH', `/deliveries/${delivery.id}/status`, {
      status: 'picked_up',
      volunteerName: 'maya chen',
      claimToken,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.delivery.status).toBe('picked_up');
  });
});

describe('route groups for separate Lambda functions', () => {
  it('mounts only the selected route groups and always keeps /health', async () => {
    const donationsOnly = makeHarness({ routes: ['donations'] });
    expect((await donationsOnly.call('GET', '/donations')).status).toBe(200);
    expect((await donationsOnly.call('GET', '/health')).status).toBe(200);
    expect((await donationsOnly.call('GET', '/requests')).status).toBe(404);
    expect((await donationsOnly.call('GET', '/deliveries')).status).toBe(404);
    expect((await donationsOnly.call('GET', '/dashboard/stats')).status).toBe(404);

    const dashboardOnly = makeHarness({ routes: ['dashboard'] });
    expect((await dashboardOnly.call('GET', '/dashboard/stats')).status).toBe(200);
    expect((await dashboardOnly.call('GET', '/health')).status).toBe(200);
    expect((await dashboardOnly.call('GET', '/donations')).status).toBe(404);

    const requestsOnly = makeHarness({ routes: ['requests'] });
    expect((await requestsOnly.call('GET', '/requests')).status).toBe(200);
    expect((await requestsOnly.call('GET', '/deliveries')).status).toBe(404);

    const deliveriesOnly = makeHarness({ routes: ['deliveries'] });
    expect((await deliveriesOnly.call('GET', '/deliveries')).status).toBe(200);
    expect((await deliveriesOnly.call('GET', '/requests')).status).toBe(404);
  });

  it('rejects an unknown route group', () => {
    expect(() => createApp({ store: new MemoryStore(), routes: ['nope'], logger: silentLogger })).toThrow(
      /Unknown route group/,
    );
  });
});
