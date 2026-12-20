/**
 * DynamoStore tests with a stub DocumentClient.
 *
 * These tests do NOT call AWS. They verify the exact DynamoDB commands the
 * production adapter builds: keys, condition expressions, GSI usage, pagination
 * and error mapping. The real service is tested on deploy (Phase 4).
 */
import { describe, expect, it } from 'vitest';
import { DynamoStore } from '../src/store/dynamoStore.mjs';

const TABLE = 'BlanketRun';
const CREATED = '2026-12-17T09:00:00.000Z';
const UPDATED = '2026-12-17T09:05:00.000Z';

function conditionalFailure() {
  return Object.assign(new Error('The conditional request failed'), {
    name: 'ConditionalCheckFailedException',
  });
}

class StubClient {
  constructor(responder) {
    this.responder = responder;
    this.calls = [];
  }

  async send(command) {
    this.calls.push(command);
    return this.responder(command, this.calls.length);
  }
}

function donationRecord(overrides = {}) {
  return {
    id: 'd1',
    itemType: 'blanket',
    quantity: 10,
    available: 10,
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

function storedItem(record, extra = {}) {
  return {
    PK: `DONATION#${record.id}`,
    SK: 'META',
    GSI1PK: 'DONATION',
    GSI1SK: `${record.createdAt}#${record.id}`,
    entityType: 'DONATION',
    ...record,
    ...extra,
  };
}

function makeStore(responder) {
  const client = new StubClient(responder);
  return { client, store: new DynamoStore({ client, tableName: TABLE }) };
}

describe('DynamoStore constructor', () => {
  it('requires a client and a table name', () => {
    expect(() => new DynamoStore({ tableName: TABLE })).toThrow(/DocumentClient/);
    expect(() => new DynamoStore({ client: new StubClient(() => ({})) })).toThrow(/table name/);
  });
});

describe('createDonation', () => {
  it('writes the record with single-table keys and a create-only condition', async () => {
    const record = donationRecord();
    const { client, store } = makeStore(() => ({}));

    const result = await store.createDonation(record);

    expect(result).toEqual(record);
    expect(client.calls).toHaveLength(1);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('PutCommand');
    expect(command.input.TableName).toBe(TABLE);
    expect(command.input.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(command.input.Item).toMatchObject({
      PK: 'DONATION#d1',
      SK: 'META',
      GSI1PK: 'DONATION',
      GSI1SK: `${CREATED}#d1`,
      entityType: 'DONATION',
      id: 'd1',
      quantity: 10,
    });
  });

  it('maps ConditionalCheckFailedException to 409 ALREADY_EXISTS', async () => {
    const { store } = makeStore(() => {
      throw conditionalFailure();
    });
    await expect(store.createDonation(donationRecord())).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_EXISTS',
    });
  });

  it('rethrows other DynamoDB errors unchanged', async () => {
    const { store } = makeStore(() => {
      throw Object.assign(new Error('Throughput exceeded'), { name: 'ProvisionedThroughputExceededException' });
    });
    await expect(store.createDonation(donationRecord())).rejects.toThrow('Throughput exceeded');
  });
});

describe('getDonation', () => {
  it('reads by full primary key and strips DynamoDB-only attributes', async () => {
    const record = donationRecord();
    const { client, store } = makeStore(() => ({ Item: storedItem(record) }));

    const result = await store.getDonation('d1');

    expect(client.calls[0].constructor.name).toBe('GetCommand');
    expect(client.calls[0].input).toEqual({
      TableName: TABLE,
      Key: { PK: 'DONATION#d1', SK: 'META' },
    });
    expect(result).toEqual(record);
    expect(result).not.toHaveProperty('PK');
    expect(result).not.toHaveProperty('GSI1PK');
    expect(result).not.toHaveProperty('entityType');
  });

  it('returns null when the item does not exist', async () => {
    const { store } = makeStore(() => ({}));
    await expect(store.getDonation('missing')).resolves.toBeNull();
  });
});

describe('updateDonation', () => {
  const next = donationRecord({ quantity: 14, available: 14, updatedAt: UPDATED });

  it('builds an update with an optimistic-lock condition and placeholder names', async () => {
    const { client, store } = makeStore(() => ({
      Attributes: storedItem(next),
    }));

    const result = await store.updateDonation(next, { expectedUpdatedAt: CREATED });

    const [command] = client.calls;
    expect(command.constructor.name).toBe('UpdateCommand');
    expect(command.input.TableName).toBe(TABLE);
    expect(command.input.Key).toEqual({ PK: 'DONATION#d1', SK: 'META' });
    expect(command.input.ReturnValues).toBe('ALL_NEW');

    const condition = command.input.ConditionExpression;
    expect(condition).toContain('attribute_exists(PK)');
    expect(condition).toContain('GSI1SK = :gsi1sk');
    expect(condition).toContain('createdAt = :createdAt');
    expect(condition).toContain('updatedAt = :expected');
    expect(command.input.ExpressionAttributeValues[':expected']).toBe(CREATED);
    expect(command.input.ExpressionAttributeValues[':gsi1sk']).toBe(`2026-12-17T09:00:00.000Z#d1`);
    expect(command.input.ExpressionAttributeValues[':quantity']).toBe(14);
    expect(command.input.ExpressionAttributeValues[':updatedAt']).toBe(UPDATED);

    // Reserved-word attributes are always addressed through name placeholders.
    expect(command.input.ExpressionAttributeNames).toMatchObject({
      '#quantity': 'quantity',
      '#status': 'status',
      '#condition': 'condition',
      '#notes': 'notes',
      '#updatedAt': 'updatedAt',
    });

    const update = command.input.UpdateExpression;
    expect(update.startsWith('SET ')).toBe(true);
    for (const field of ['quantity', 'available', 'reserved', 'delivered', 'condition', 'collectionPoint', 'donorName', 'notes', 'status', 'updatedAt']) {
      expect(update).toContain(`#${field} = :${field}`);
    }
    // Identity, keys and createdAt are never rewritten.
    for (const field of ['PK', 'SK', 'GSI1PK', 'GSI1SK', 'id', 'createdAt', 'entityType']) {
      expect(update).not.toContain(`#${field} =`);
    }

    expect(result).toEqual(next);
    expect(result).not.toHaveProperty('PK');
  });

  it('omits the updatedAt condition when no expected value is given', async () => {
    const { client, store } = makeStore(() => ({ Attributes: storedItem(next) }));
    await store.updateDonation(next, {});
    expect(client.calls[0].input.ConditionExpression).not.toContain('updatedAt = :expected');
  });

  it('maps a failed condition to 409 STALE_UPDATE with the current record', async () => {
    const current = donationRecord({ quantity: 12, available: 12, updatedAt: UPDATED });
    const { client, store } = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return { Item: storedItem(current) };
    });

    let caught;
    try {
      await store.updateDonation(next, { expectedUpdatedAt: CREATED });
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({ status: 409, code: 'STALE_UPDATE' });
    expect(caught.details.current).toEqual(current);
    expect(client.calls.map((c) => c.constructor.name)).toEqual(['UpdateCommand', 'GetCommand']);
  });

  it('maps a failed condition on a missing item to 404 NOT_FOUND', async () => {
    const { store } = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return {};
    });
    await expect(store.updateDonation(next, { expectedUpdatedAt: CREATED })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('rethrows non-conditional DynamoDB errors', async () => {
    const { store } = makeStore(() => {
      throw Object.assign(new Error('Access denied'), { name: 'AccessDeniedException' });
    });
    await expect(store.updateDonation(next, {})).rejects.toThrow('Access denied');
  });
});

describe('listDonations', () => {
  it('queries GSI1 newest first, follows pagination and strips keys', async () => {
    const older = donationRecord({ id: 'old', quantity: 5, available: 5, createdAt: '2026-12-17T08:00:00.000Z' });
    const newer = donationRecord({ id: 'new', quantity: 7, available: 7, createdAt: '2026-12-17T10:00:00.000Z' });
    const { client, store } = makeStore((command, callNumber) => {
      if (callNumber === 1) {
        return { Items: [storedItem(older)], LastEvaluatedKey: { PK: 'DONATION#old', SK: 'META' } };
      }
      return { Items: [storedItem(newer)] };
    });

    const result = await store.listDonations();

    expect(client.calls).toHaveLength(2);
    const first = client.calls[0].input;
    expect(client.calls[0].constructor.name).toBe('QueryCommand');
    expect(first.TableName).toBe(TABLE);
    expect(first.IndexName).toBe('GSI1');
    expect(first.KeyConditionExpression).toBe('GSI1PK = :type');
    expect(first.ExpressionAttributeValues).toEqual({ ':type': 'DONATION' });
    expect(first.ScanIndexForward).toBe(false);
    expect(first.ExclusiveStartKey).toBeUndefined();

    const second = client.calls[1].input;
    expect(second.ExclusiveStartKey).toEqual({ PK: 'DONATION#old', SK: 'META' });

    expect(result.map((d) => d.id)).toEqual(['new', 'old']);
    expect(result[0]).not.toHaveProperty('PK');
    expect(result[0]).not.toHaveProperty('GSI1SK');
    expect(result[0]).toEqual(newer);
  });

  it('returns an empty array when the index has no items', async () => {
    const { store } = makeStore(() => ({ Items: undefined }));
    await expect(store.listDonations()).resolves.toEqual([]);
  });
});

describe('activities', () => {
  const activity = {
    id: 'a1',
    type: 'donation.created',
    message: 'Northside Knitters listed 10 blankets at Maple Street Library.',
    actor: 'Northside Knitters',
    meta: { donationId: 'd1' },
    isSample: false,
    createdAt: CREATED,
  };

  it('writes activity items under the ACTIVITY partition with time-ordered sort key', async () => {
    const { client, store } = makeStore(() => ({}));
    await store.addActivity(activity);

    const [command] = client.calls;
    expect(command.constructor.name).toBe('PutCommand');
    expect(command.input.Item).toMatchObject({
      PK: 'ACTIVITY',
      SK: `${CREATED}#a1`,
      entityType: 'ACTIVITY',
      id: 'a1',
      type: 'donation.created',
    });
  });

  it('lists activities newest first with a bounded limit and strips keys', async () => {
    const { client, store } = makeStore(() => ({
      Items: [{ PK: 'ACTIVITY', SK: `${CREATED}#a1`, entityType: 'ACTIVITY', ...activity }],
    }));

    const result = await store.listActivities(8);
    const input = client.calls[0].input;
    expect(client.calls[0].constructor.name).toBe('QueryCommand');
    expect(input.KeyConditionExpression).toBe('PK = :pk');
    expect(input.ExpressionAttributeValues).toEqual({ ':pk': 'ACTIVITY' });
    expect(input.ScanIndexForward).toBe(false);
    expect(input.Limit).toBe(8);
    expect(result).toEqual([activity]);
  });

  it('clamps an invalid activity limit', async () => {
    const { client, store } = makeStore(() => ({ Items: [] }));
    await store.listActivities('lots');
    await store.listActivities(5000);
    expect(client.calls[0].input.Limit).toBe(20);
    expect(client.calls[1].input.Limit).toBe(100);
  });
});

// ------------------------------------------------------------------ requests

function transactionCanceled() {
  return Object.assign(new Error('Transaction cancelled'), {
    name: 'TransactionCanceledException',
    CancellationReasons: [{ Code: 'ConditionalCheckFailed' }],
  });
}

function requestRecord(overrides = {}) {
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

function storedRequest(record) {
  return {
    PK: `REQUEST#${record.id}`,
    SK: 'META',
    GSI1PK: 'REQUEST',
    GSI1SK: `${record.createdAt}#${record.id}`,
    entityType: 'REQUEST',
    ...record,
  };
}

function deliveryRecord(overrides = {}) {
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

function storedDelivery(record) {
  return {
    PK: `DELIVERY#${record.id}`,
    SK: 'META',
    GSI1PK: 'DELIVERY',
    GSI1SK: `${record.createdAt}#${record.id}`,
    entityType: 'DELIVERY',
    ...record,
  };
}

describe('requests in DynamoStore', () => {
  it('creates a request with single-table keys and a create-only condition', async () => {
    const record = requestRecord();
    const { client, store } = makeStore(() => ({}));

    const result = await store.createRequest(record);

    expect(result).toEqual(record);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('PutCommand');
    expect(command.input.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(command.input.Item).toMatchObject({
      PK: 'REQUEST#r1',
      SK: 'META',
      GSI1PK: 'REQUEST',
      GSI1SK: `${CREATED}#r1`,
      entityType: 'REQUEST',
      id: 'r1',
      status: 'pending',
    });
  });

  it('reads one request by key and lists requests through GSI1', async () => {
    const record = requestRecord();
    const { client, store } = makeStore((command) => {
      if (command.constructor.name === 'GetCommand') return { Item: storedRequest(record) };
      return { Items: [storedRequest(record)] };
    });

    const one = await store.getRequest('r1');
    expect(client.calls[0].input).toEqual({ TableName: TABLE, Key: { PK: 'REQUEST#r1', SK: 'META' } });
    expect(one).toEqual(record);
    expect(one).not.toHaveProperty('PK');

    const list = await store.listRequests();
    const query = client.calls[1].input;
    expect(client.calls[1].constructor.name).toBe('QueryCommand');
    expect(query.IndexName).toBe('GSI1');
    expect(query.ExpressionAttributeValues).toEqual({ ':type': 'REQUEST' });
    expect(list).toEqual([record]);
  });

  it('updates a request with an optimistic lock and maps a failed condition to STALE_UPDATE', async () => {
    const next = requestRecord({ priority: 'urgent', updatedAt: UPDATED });
    const current = requestRecord({ priority: 'low', updatedAt: UPDATED });
    const { client, store } = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return { Item: storedRequest(current) };
    });

    let caught;
    try {
      await store.updateRequest(next, { expectedUpdatedAt: CREATED });
    } catch (error) {
      caught = error;
    }

    const update = client.calls[0].input;
    expect(update.Key).toEqual({ PK: 'REQUEST#r1', SK: 'META' });
    expect(update.ConditionExpression).toContain('updatedAt = :expected');
    expect(update.ExpressionAttributeValues[':expected']).toBe(CREATED);
    expect(update.ExpressionAttributeValues[':priority']).toBe('urgent');
    expect(caught).toMatchObject({ status: 409, code: 'STALE_UPDATE' });
    expect(caught.details.current).toEqual(current);
  });

  it('approves a request and reserves stock in one transaction', async () => {
    const approved = requestRecord({
      status: 'approved',
      items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 0, fulfilled: 0 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 0, fulfilled: 0 }],
      updatedAt: UPDATED,
    });
    const donationUpdates = [
      {
        record: donationRecord({ available: 4, reserved: 6, updatedAt: UPDATED }),
        expectedUpdatedAt: CREATED,
      },
    ];
    const { client, store } = makeStore(() => ({}));

    const result = await store.approveRequest({ request: approved, donationUpdates, expectedUpdatedAt: CREATED });

    expect(result).toEqual(approved);
    expect(client.calls).toHaveLength(1);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('TransactWriteCommand');
    const items = command.input.TransactItems;
    expect(items).toHaveLength(2);

    const requestUpdate = items[0].Update;
    expect(requestUpdate.Key).toEqual({ PK: 'REQUEST#r1', SK: 'META' });
    expect(requestUpdate.ConditionExpression).toBe(
      'attribute_exists(PK) AND updatedAt = :expected AND #status = :pendingStatus',
    );
    expect(requestUpdate.ExpressionAttributeValues).toMatchObject({
      ':expected': CREATED,
      ':pendingStatus': 'pending',
      ':status': 'approved',
      ':updatedAt': UPDATED,
    });
    expect(requestUpdate.ExpressionAttributeNames).toMatchObject({
      '#status': 'status',
      '#items': 'items',
      '#allocations': 'allocations',
    });

    const donationUpdate = items[1].Update;
    expect(donationUpdate.Key).toEqual({ PK: 'DONATION#d1', SK: 'META' });
    expect(donationUpdate.ConditionExpression).toBe('attribute_exists(PK) AND updatedAt = :expected');
    expect(donationUpdate.UpdateExpression).toBe('SET #available = :available, #reserved = :reserved, #updatedAt = :updatedAt');
    expect(donationUpdate.ExpressionAttributeValues).toEqual({
      ':available': 4,
      ':reserved': 6,
      ':updatedAt': UPDATED,
      ':expected': CREATED,
    });
  });

  it('maps a cancelled approval transaction to STALE_UPDATE or INVALID_STATUS_TRANSITION', async () => {
    const approved = requestRecord({ status: 'approved', updatedAt: UPDATED });
    const donationUpdates = [
      { record: donationRecord({ available: 4, reserved: 6, updatedAt: UPDATED }), expectedUpdatedAt: CREATED },
    ];

    const stale = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return { Item: storedRequest(requestRecord({ updatedAt: UPDATED })) };
    });
    await expect(
      stale.store.approveRequest({ request: approved, donationUpdates, expectedUpdatedAt: CREATED }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_UPDATE' });

    const alreadyApproved = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return { Item: storedRequest(requestRecord({ status: 'approved', updatedAt: UPDATED })) };
    });
    await expect(
      alreadyApproved.store.approveRequest({ request: approved, donationUpdates, expectedUpdatedAt: CREATED }),
    ).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });

    const missing = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return {};
    });
    await expect(
      missing.store.approveRequest({ request: approved, donationUpdates, expectedUpdatedAt: CREATED }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('deliveries in DynamoStore', () => {
  it('creates a delivery and assigns the request units in one transaction, without null attributes', async () => {
    const delivery = deliveryRecord();
    const request = requestRecord({
      status: 'approved',
      items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 6, fulfilled: 0 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 6, fulfilled: 0 }],
      updatedAt: UPDATED,
    });
    const { client, store } = makeStore(() => ({}));

    const result = await store.createDelivery({ delivery, request, expectedRequestUpdatedAt: CREATED });

    expect(result).toEqual(delivery);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('TransactWriteCommand');
    const [put, update] = command.input.TransactItems;

    expect(put.Put.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(put.Put.Item).toMatchObject({
      PK: 'DELIVERY#dl1',
      SK: 'META',
      GSI1PK: 'DELIVERY',
      GSI1SK: `${CREATED}#dl1`,
      entityType: 'DELIVERY',
      status: 'available',
    });
    // Null attributes are dropped so attribute_not_exists(claimedBy) works on claim.
    expect(put.Put.Item).not.toHaveProperty('claimedBy');
    expect(put.Put.Item).not.toHaveProperty('claimedAt');
    expect(put.Put.Item).not.toHaveProperty('deliveredAt');

    expect(update.Update.Key).toEqual({ PK: 'REQUEST#r1', SK: 'META' });
    expect(update.Update.ConditionExpression).toBe(
      'attribute_exists(PK) AND updatedAt = :expected AND (#status = :approvedStatus OR #status = :partiallyStatus)',
    );
    expect(update.Update.UpdateExpression).toBe(
      'SET #items = :items, #allocations = :allocations, #updatedAt = :updatedAt',
    );
    expect(update.Update.ExpressionAttributeValues).toMatchObject({
      ':expected': CREATED,
      ':approvedStatus': 'approved',
      ':partiallyStatus': 'partially_fulfilled',
      ':updatedAt': UPDATED,
      ':items': request.items,
      ':allocations': request.allocations,
    });
  });

  it('maps a cancelled delivery transaction to the current request state', async () => {
    const delivery = deliveryRecord();
    const request = requestRecord({ status: 'approved', updatedAt: UPDATED });

    const fulfilled = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return { Item: storedRequest(requestRecord({ status: 'fulfilled', updatedAt: UPDATED })) };
    });
    await expect(
      fulfilled.store.createDelivery({ delivery, request, expectedRequestUpdatedAt: CREATED }),
    ).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });

    const stale = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return { Item: storedRequest(requestRecord({ status: 'approved', updatedAt: UPDATED })) };
    });
    await expect(
      stale.store.createDelivery({ delivery, request, expectedRequestUpdatedAt: CREATED }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_UPDATE' });
  });

  it('claims with a conditional update that requires available status and no claimedBy', async () => {
    const claimed = deliveryRecord({
      status: 'claimed',
      claimedBy: { name: 'Maya Chen', contact: 'maya@example.org' },
      claimedAt: UPDATED,
      updatedAt: UPDATED,
      statusHistory: [
        { status: 'available', at: CREATED },
        { status: 'claimed', at: UPDATED },
      ],
    });
    const { client, store } = makeStore(() => ({ Attributes: storedDelivery(claimed) }));

    const result = await store.claimDelivery('dl1', {
      claimedBy: { name: 'Maya Chen', contact: 'maya@example.org' },
      claimedAt: UPDATED,
      claimToken: 'claim-token-maya',
    });

    expect(client.calls).toHaveLength(1);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('UpdateCommand');
    expect(command.input.Key).toEqual({ PK: 'DELIVERY#dl1', SK: 'META' });
    expect(command.input.ConditionExpression).toBe(
      'attribute_exists(PK) AND #status = :availableStatus AND attribute_not_exists(claimedBy)',
    );
    expect(command.input.UpdateExpression).toContain('SET #status = :claimedStatus');
    expect(command.input.UpdateExpression).toContain('claimedBy = :claimedBy');
    expect(command.input.UpdateExpression).toContain('claimToken = :claimToken');
    expect(command.input.UpdateExpression).toContain('list_append');
    expect(command.input.ExpressionAttributeNames).toEqual({ '#status': 'status', '#statusHistory': 'statusHistory' });
    expect(command.input.ExpressionAttributeValues).toMatchObject({
      ':availableStatus': 'available',
      ':claimedStatus': 'claimed',
      ':claimedBy': { name: 'Maya Chen', contact: 'maya@example.org' },
      ':claimToken': 'claim-token-maya',
      ':claimedAt': UPDATED,
      ':updatedAt': UPDATED,
      ':emptyList': [],
      ':history': [{ status: 'claimed', at: UPDATED }],
    });
    expect(command.input.ReturnValues).toBe('ALL_NEW');

    expect(result).toEqual(claimed);
    expect(result).not.toHaveProperty('PK');
    expect(result).not.toHaveProperty('GSI1PK');
    expect(result).not.toHaveProperty('entityType');
  });

  it('maps a failed claim condition to DELIVERY_ALREADY_CLAIMED, INVALID_STATUS_TRANSITION or 404', async () => {
    const claimed = deliveryRecord({
      status: 'claimed',
      claimedBy: { name: 'Maya Chen', contact: 'maya@example.org' },
      claimedAt: UPDATED,
      updatedAt: UPDATED,
    });
    const claim = { claimedBy: { name: 'Sam Patel', contact: '' }, claimedAt: UPDATED };

    const alreadyClaimed = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return { Item: storedDelivery(claimed) };
    });
    let caught;
    try {
      await alreadyClaimed.store.claimDelivery('dl1', claim);
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ status: 409, code: 'DELIVERY_ALREADY_CLAIMED' });
    // The error carries no private contact details.
    expect(caught.details).toBeUndefined();

    const notAvailable = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return { Item: storedDelivery(deliveryRecord({ status: 'picked_up', updatedAt: UPDATED })) };
    });
    await expect(notAvailable.store.claimDelivery('dl1', claim)).rejects.toMatchObject({
      status: 409,
      code: 'INVALID_STATUS_TRANSITION',
    });

    const missing = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return {};
    });
    await expect(missing.store.claimDelivery('dl1', claim)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('advances a delivery step with one conditional update and no transaction', async () => {
    const pickedUp = deliveryRecord({
      status: 'picked_up',
      claimedBy: { name: 'Maya Chen', contact: '' },
      claimedAt: CREATED,
      updatedAt: UPDATED,
      statusHistory: [
        { status: 'available', at: CREATED },
        { status: 'claimed', at: CREATED },
        { status: 'picked_up', at: UPDATED },
      ],
    });
    const { client, store } = makeStore(() => ({ Attributes: storedDelivery(pickedUp) }));

    const result = await store.advanceDelivery({
      delivery: pickedUp,
      expected: { status: 'claimed', updatedAt: CREATED },
    });

    expect(client.calls).toHaveLength(1);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('UpdateCommand');
    expect(command.input.Key).toEqual({ PK: 'DELIVERY#dl1', SK: 'META' });
    expect(command.input.ConditionExpression).toBe(
      'attribute_exists(PK) AND #status = :expectedStatus AND updatedAt = :expectedUpdatedAt',
    );
    expect(command.input.ExpressionAttributeValues).toMatchObject({
      ':status': 'picked_up',
      ':expectedStatus': 'claimed',
      ':expectedUpdatedAt': CREATED,
      ':updatedAt': UPDATED,
    });
    expect(command.input.UpdateExpression).not.toContain('deliveredAt');
    expect(result).toEqual(pickedUp);
    expect(result).not.toHaveProperty('PK');
  });

  it('maps a failed status update to INVALID_STATUS_TRANSITION or STALE_UPDATE', async () => {
    const next = deliveryRecord({ status: 'in_transit', updatedAt: UPDATED });

    const moved = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return { Item: storedDelivery(deliveryRecord({ status: 'delivered', updatedAt: UPDATED })) };
    });
    await expect(
      moved.store.advanceDelivery({ delivery: next, expected: { status: 'picked_up', updatedAt: CREATED } }),
    ).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });

    const stale = makeStore((command) => {
      if (command.constructor.name === 'UpdateCommand') throw conditionalFailure();
      return { Item: storedDelivery(deliveryRecord({ status: 'picked_up', updatedAt: UPDATED })) };
    });
    await expect(
      stale.store.advanceDelivery({ delivery: next, expected: { status: 'picked_up', updatedAt: CREATED } }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_UPDATE' });
  });

  it('completes a delivery in one transaction with the request and every donation', async () => {
    const delivered = deliveryRecord({
      status: 'delivered',
      claimedBy: { name: 'Maya Chen', contact: '' },
      claimedAt: CREATED,
      deliveredAt: UPDATED,
      updatedAt: UPDATED,
      statusHistory: [
        { status: 'available', at: CREATED },
        { status: 'claimed', at: CREATED },
        { status: 'picked_up', at: CREATED },
        { status: 'in_transit', at: CREATED },
        { status: 'delivered', at: UPDATED },
      ],
    });
    const request = requestRecord({
      status: 'fulfilled',
      items: [{ itemType: 'blanket', quantity: 6, reserved: 6, assigned: 0, fulfilled: 6 }],
      allocations: [{ donationId: 'd1', itemType: 'blanket', quantity: 6, assigned: 0, fulfilled: 6 }],
      updatedAt: UPDATED,
    });
    const donationUpdates = [
      {
        record: donationRecord({ available: 4, reserved: 0, delivered: 6, updatedAt: UPDATED }),
        expectedUpdatedAt: CREATED,
      },
    ];
    const { client, store } = makeStore(() => ({}));

    const result = await store.advanceDelivery({
      delivery: delivered,
      request,
      donationUpdates,
      expected: { status: 'in_transit', updatedAt: CREATED, requestUpdatedAt: CREATED },
    });

    expect(result).toEqual(delivered);
    const [command] = client.calls;
    expect(command.constructor.name).toBe('TransactWriteCommand');
    const items = command.input.TransactItems;
    expect(items).toHaveLength(3);

    const deliveryUpdate = items[0].Update;
    expect(deliveryUpdate.Key).toEqual({ PK: 'DELIVERY#dl1', SK: 'META' });
    expect(deliveryUpdate.ConditionExpression).toBe(
      'attribute_exists(PK) AND #status = :expectedStatus AND updatedAt = :expectedUpdatedAt',
    );
    expect(deliveryUpdate.ExpressionAttributeValues).toMatchObject({
      ':status': 'delivered',
      ':expectedStatus': 'in_transit',
      ':expectedUpdatedAt': CREATED,
      ':deliveredAt': UPDATED,
    });

    const requestUpdate = items[1].Update;
    expect(requestUpdate.Key).toEqual({ PK: 'REQUEST#r1', SK: 'META' });
    expect(requestUpdate.ConditionExpression).toBe('attribute_exists(PK) AND updatedAt = :expectedRequestUpdatedAt');
    expect(requestUpdate.ExpressionAttributeValues).toMatchObject({
      ':expectedRequestUpdatedAt': CREATED,
      ':status': 'fulfilled',
      ':updatedAt': UPDATED,
    });

    const donationUpdate = items[2].Update;
    expect(donationUpdate.Key).toEqual({ PK: 'DONATION#d1', SK: 'META' });
    expect(donationUpdate.ConditionExpression).toBe('attribute_exists(PK) AND updatedAt = :expected');
    expect(donationUpdate.UpdateExpression).toBe('SET #reserved = :reserved, #delivered = :delivered, #updatedAt = :updatedAt');
    expect(donationUpdate.ExpressionAttributeValues).toEqual({
      ':reserved': 0,
      ':delivered': 6,
      ':updatedAt': UPDATED,
      ':expected': CREATED,
    });
  });

  it('maps a cancelled completion transaction to INVALID_STATUS_TRANSITION or STALE_UPDATE', async () => {
    const delivered = deliveryRecord({ status: 'delivered', deliveredAt: UPDATED, updatedAt: UPDATED });
    const request = requestRecord({ status: 'fulfilled', updatedAt: UPDATED });
    const donationUpdates = [
      { record: donationRecord({ available: 4, reserved: 0, delivered: 6, updatedAt: UPDATED }), expectedUpdatedAt: CREATED },
    ];
    const expected = { status: 'in_transit', updatedAt: CREATED, requestUpdatedAt: CREATED };

    const moved = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return { Item: storedDelivery(deliveryRecord({ status: 'delivered', updatedAt: UPDATED })) };
    });
    await expect(
      moved.store.advanceDelivery({ delivery: delivered, request, donationUpdates, expected }),
    ).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });

    const stale = makeStore((command) => {
      if (command.constructor.name === 'TransactWriteCommand') throw transactionCanceled();
      return { Item: storedDelivery(deliveryRecord({ status: 'in_transit', updatedAt: UPDATED })) };
    });
    await expect(
      stale.store.advanceDelivery({ delivery: delivered, request, donationUpdates, expected }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_UPDATE' });
  });

  it('reads one delivery by key and lists deliveries through GSI1', async () => {
    const record = deliveryRecord();
    const { client, store } = makeStore((command) => {
      if (command.constructor.name === 'GetCommand') return { Item: storedDelivery(record) };
      return { Items: [storedDelivery(record)] };
    });

    const one = await store.getDelivery('dl1');
    expect(client.calls[0].input).toEqual({ TableName: TABLE, Key: { PK: 'DELIVERY#dl1', SK: 'META' } });
    expect(one).toEqual(record);
    expect(one).not.toHaveProperty('PK');

    const list = await store.listDeliveries();
    expect(client.calls[1].input.IndexName).toBe('GSI1');
    expect(client.calls[1].input.ExpressionAttributeValues).toEqual({ ':type': 'DELIVERY' });
    expect(list).toEqual([record]);
  });
});
