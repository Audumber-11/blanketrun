import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.mjs';
import { MemoryStore } from '../src/store/memoryStore.mjs';

const silentLogger = { error() {}, warn() {}, log() {} };

function makeHarness() {
  const store = new MemoryStore();
  let tick = 0;
  let idCounter = 0;
  const start = Date.parse('2026-12-17T09:00:00.000Z');
  // Each call advances one second so updatedAt values are unique.
  const now = () => new Date(start + (tick += 1000)).toISOString();
  const newId = () => `00000000-0000-4000-8000-${String((idCounter += 1)).padStart(12, '0')}`;
  const app = createApp({
    store,
    corsOrigin: 'https://app.example',
    adminKey: 'test-admin-key-1234',
    now,
    newId,
    logger: silentLogger,
  });

  async function call(method, path, body) {
    const raw = body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body));
    const response = await app.handle({
      method,
      path,
      body: raw,
      headers: { 'x-admin-key': 'test-admin-key-1234' },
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
  notes: 'Wool blend.',
  ...overrides,
});

describe('API basics', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('GET /health returns ok and CORS headers', async () => {
    const res = await h.call('GET', '/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['access-control-allow-origin']).toBe('https://app.example');
  });

  it('returns 404 for an unknown route and 405 for a wrong method', async () => {
    const missing = await h.call('GET', '/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');

    const wrongMethod = await h.call('DELETE', '/donations');
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.body.error.code).toBe('METHOD_NOT_ALLOWED');
  });

  it('returns 400 for malformed JSON and does not leak a stack trace', async () => {
    const res = await h.call('POST', '/donations', '{"itemType":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'INVALID_REQUEST', message: 'Request body must be valid JSON.' },
    });
  });

  it('returns 400 for a body larger than 64 KB', async () => {
    const res = await h.call('POST', '/donations', JSON.stringify({ notes: 'x'.repeat(70 * 1024) }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_REQUEST');
  });

  it('returns 422 when the body is not a JSON object', async () => {
    const res = await h.call('POST', '/donations', '[1,2,3]');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveProperty('body');
  });

  it('returns 500 with a generic message when the store throws unexpectedly', async () => {
    const failingApp = createApp({
      store: { listDonations: async () => { throw new Error('boom: secret internal detail'); } },
      logger: silentLogger,
    });
    const res = await failingApp.handle({ method: 'GET', path: '/donations' });
    expect(res.statusCode).toBe(500);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).not.toMatch(/boom/);
  });
});

describe('donations collection', () => {
  let h;
  beforeEach(() => {
    h = makeHarness();
  });

  it('GET /donations starts empty with a zero summary', async () => {
    const res = await h.call('GET', '/donations');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      donations: [],
      count: 0,
      summary: {
        totalListings: 0,
        activeListings: 0,
        itemsTotal: 0,
        itemsAvailable: 0,
        itemsReserved: 0,
        itemsDelivered: 0,
      },
    });
  });

  it('POST /donations creates a donation, returns 201 and records activity', async () => {
    const res = await h.call('POST', '/donations', donationBody({ quantity: 18, notes: '  Wool blend  ' }));
    expect(res.status).toBe(201);
    expect(res.body.donation).toMatchObject({
      id: '00000000-0000-4000-8000-000000000001',
      itemType: 'blanket',
      quantity: 18,
      available: 18,
      reserved: 0,
      delivered: 0,
      condition: 'new',
      collectionPoint: 'Maple Street Library',
      donorName: 'Northside Knitters',
      notes: 'Wool blend',
      status: 'active',
      isSample: false,
    });
    expect(res.body.donation.createdAt).toBe('2026-12-17T09:00:01.000Z');
    expect(res.body.donation.updatedAt).toBe('2026-12-17T09:00:01.000Z');

    const activities = await h.store.listActivities();
    expect(activities).toHaveLength(1);
    expect(activities[0]).toMatchObject({
      type: 'donation.created',
      actor: 'Northside Knitters',
      message: 'Northside Knitters listed 18 blankets at Maple Street Library.',
      isSample: false,
    });
  });

  it('POST /donations rejects invalid fields with 422 and field messages', async () => {
    const res = await h.call('POST', '/donations', donationBody({ itemType: 'scarf', quantity: -5 }));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveProperty('itemType');
    expect(res.body.error.details).toHaveProperty('quantity');
    expect(await h.store.listDonations()).toHaveLength(0);
  });

  it('GET /donations lists newest first and summarises all donations', async () => {
    const first = await h.call('POST', '/donations', donationBody({ itemType: 'blanket', quantity: 10 }));
    const second = await h.call('POST', '/donations', donationBody({ itemType: 'jacket', quantity: 4, donorName: 'Harbor Rowing Club' }));
    await h.call('PATCH', `/donations/${first.body.donation.id}`, { status: 'paused' });

    const res = await h.call('GET', '/donations');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.donations.map((d) => d.id)).toEqual([second.body.donation.id, first.body.donation.id]);
    // The paused 10 blankets are no longer "ready to give", so only the 4 active jackets count.
    expect(res.body.summary).toEqual({
      totalListings: 2,
      activeListings: 1,
      itemsTotal: 14,
      itemsAvailable: 4,
      itemsReserved: 0,
      itemsDelivered: 0,
    });
  });

  it('GET /donations filters by status and itemType, and keeps the summary global', async () => {
    const blankets = await h.call('POST', '/donations', donationBody({ itemType: 'blanket', quantity: 10 }));
    await h.call('POST', '/donations', donationBody({ itemType: 'jacket', quantity: 4 }));
    const kits = await h.call('POST', '/donations', donationBody({ itemType: 'winter_kit', quantity: 6 }));
    await h.call('PATCH', `/donations/${blankets.body.donation.id}`, { status: 'paused' });

    const paused = await h.call('GET', '/donations?status=paused');
    expect(paused.body.donations.map((d) => d.id)).toEqual([blankets.body.donation.id]);
    expect(paused.body.summary.totalListings).toBe(3);

    const typeFiltered = await h.call('GET', '/donations?itemType=winter_kit');
    expect(typeFiltered.body.donations.map((d) => d.id)).toEqual([kits.body.donation.id]);

    const both = await h.call('GET', '/donations?itemType=winter_kit&status=paused');
    expect(both.body.donations).toEqual([]);
    expect(both.body.count).toBe(0);
  });

  it('GET /donations rejects unknown filter values with 400', async () => {
    const badStatus = await h.call('GET', '/donations?status=lost');
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.error.code).toBe('INVALID_REQUEST');
    const badType = await h.call('GET', '/donations?itemType=scarf');
    expect(badType.status).toBe(400);
  });
});

describe('PATCH /donations/:id', () => {
  let h;
  let donation;
  beforeEach(async () => {
    h = makeHarness();
    const created = await h.call('POST', '/donations', donationBody({ quantity: 10 }));
    donation = created.body.donation;
  });

  it('updates quantity and notes and returns the saved record', async () => {
    const res = await h.call('PATCH', `/donations/${donation.id}`, {
      quantity: 14,
      notes: 'Two more bags arrived.',
      updatedAt: donation.updatedAt,
    });
    expect(res.status).toBe(200);
    expect(res.body.donation.quantity).toBe(14);
    expect(res.body.donation.available).toBe(14);
    expect(res.body.donation.notes).toBe('Two more bags arrived.');
    expect(res.body.donation.updatedAt).not.toBe(donation.updatedAt);

    const activities = await h.store.listActivities();
    expect(activities[0].type).toBe('donation.updated');
    expect(activities[0].message).toContain('updated 14 blankets');
  });

  it('returns 404 for an unknown donation id', async () => {
    const res = await h.call('PATCH', '/donations/does-not-exist', { quantity: 5 });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 409 STALE_UPDATE with the current record when updatedAt is out of date', async () => {
    const first = await h.call('PATCH', `/donations/${donation.id}`, { quantity: 12, updatedAt: donation.updatedAt });
    expect(first.status).toBe(200);

    const stale = await h.call('PATCH', `/donations/${donation.id}`, { quantity: 20, updatedAt: donation.updatedAt });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('STALE_UPDATE');
    expect(stale.body.error.details.current.quantity).toBe(12);

    const after = await h.store.getDonation(donation.id);
    expect(after.quantity).toBe(12);
  });

  it('returns 409 STALE_UPDATE when the record changes between read and write', async () => {
    // Simulate a race: another writer bumps updatedAt after the route read the record.
    const originalUpdate = h.store.updateDonation.bind(h.store);
    h.store.updateDonation = async (record, options) => {
      const current = await h.store.getDonation(record.id);
      await originalUpdate({ ...current, updatedAt: '2026-12-17T12:00:00.000Z' }, {});
      return originalUpdate(record, options);
    };
    const res = await h.call('PATCH', `/donations/${donation.id}`, { quantity: 11 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('STALE_UPDATE');
    expect((await h.store.getDonation(donation.id)).quantity).toBe(10);
  });

  it('rejects lowering quantity below reserved + delivered with 422', async () => {
    const current = await h.store.getDonation(donation.id);
    await h.store.updateDonation({ ...current, reserved: 4, delivered: 2, available: 4 }, {});
    const res = await h.call('PATCH', `/donations/${donation.id}`, { quantity: 5 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.quantity).toMatch(/cannot be lower than 6/i);
    expect((await h.store.getDonation(donation.id)).quantity).toBe(10);
  });

  it('updates status, and refuses to pause a donation with reserved stock', async () => {
    const paused = await h.call('PATCH', `/donations/${donation.id}`, { status: 'paused' });
    expect(paused.status).toBe(200);
    expect(paused.body.donation.status).toBe('paused');
    expect((await h.store.listActivities())[0].message).toContain('to paused');

    const active = await h.call('PATCH', `/donations/${donation.id}`, { status: 'active' });
    expect(active.status).toBe(200);

    const current = await h.store.getDonation(donation.id);
    await h.store.updateDonation({ ...current, reserved: 3, available: current.available - 3 }, {});
    const blocked = await h.call('PATCH', `/donations/${donation.id}`, { status: 'archived' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('DONATION_HAS_RESERVATIONS');
    expect((await h.store.getDonation(donation.id)).status).toBe('active');
  });

  it('returns the same record without a new activity entry when nothing changes', async () => {
    const before = await h.store.listActivities();
    const res = await h.call('PATCH', `/donations/${donation.id}`, { quantity: 10 });
    expect(res.status).toBe(200);
    expect(res.body.donation.updatedAt).toBe(donation.updatedAt);
    expect(await h.store.listActivities()).toHaveLength(before.length);
  });
});

describe('GET /dashboard/stats (donation numbers)', () => {
  it('reports donation totals, category breakdown, recent activity and sample flag', async () => {
    const h = makeHarness();
    await h.call('POST', '/donations', donationBody({ itemType: 'blanket', quantity: 10 }));
    await h.call('POST', '/donations', donationBody({ itemType: 'blanket', quantity: 6, donorName: 'Lena Ortiz' }));
    await h.call('POST', '/donations', donationBody({ itemType: 'jacket', quantity: 4 }));

    const res = await h.call('GET', '/dashboard/stats');
    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      donations: 3,
      itemsTotal: 20,
      itemsAvailable: 20,
      itemsReserved: 0,
      itemsDelivered: 0,
      requests: 0,
      requestsPending: 0,
      requestsApproved: 0,
      requestsRejected: 0,
      requestsPartiallyFulfilled: 0,
      requestsFulfilled: 0,
      deliveries: 0,
      deliveriesAvailable: 0,
      deliveriesInProgress: 0,
      deliveriesCompleted: 0,
      sheltersServed: 0,
    });
    expect(res.body.volunteers).toEqual({ active: 0 });
    expect(res.body.containsSampleData).toBe(false);
    expect(res.body.recentActivity).toHaveLength(3);
    expect(res.body.recentActivity[0]).toMatchObject({ type: 'donation.created', actor: 'Northside Knitters' });

    const blankets = res.body.byItemType.find((row) => row.itemType === 'blanket');
    expect(blankets).toEqual({
      itemType: 'blanket',
      collected: 16,
      available: 16,
      reserved: 0,
      delivered: 0,
      requested: 0,
    });
    const kits = res.body.byItemType.find((row) => row.itemType === 'winter_kit');
    expect(kits.collected).toBe(0);
  });
});
