/**
 * DynamoStore: the production storage adapter.
 *
 * Uses AWS SDK for JavaScript v3 (DocumentClient) against the BlanketRun
 * single table. Writes that must not race use DynamoDB condition expressions
 * and transactions:
 *
 *   - Donation edits: optimistic lock on updatedAt.
 *   - Request approval: TransactWriteItems (request + each donation).
 *   - Delivery creation: TransactWriteItems (delivery + request).
 *   - Volunteer claim: UpdateItem with
 *       attribute_exists(PK) AND #status = :availableStatus AND attribute_not_exists(claimedBy)
 *     so exactly one of two racing volunteers can win.
 *   - Delivery completion: TransactWriteItems (delivery + request + each donation).
 *
 * Requires an IAM role with dynamodb:GetItem, PutItem, UpdateItem, Query and
 * TransactWriteItems on the table, and Query on the GSI1 index.
 */
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { conflict, notFound } from '../lib/errors.mjs';
import {
  TABLE_INDEX_NAME,
  activityKeys,
  deliveryKey,
  deliveryKeys,
  donationKey,
  donationKeys,
  newestFirst,
  requestKey,
  requestKeys,
  stripKeys,
} from './keys.mjs';

const STALE_DONATION_MESSAGE = 'This donation changed since you opened it. Reload it and try again.';

function isConditionalFailure(error) {
  return error?.name === 'ConditionalCheckFailedException';
}

function isTransactionCanceled(error) {
  return error?.name === 'TransactionCanceledException';
}

/** DynamoDB rejects undefined values, and null values break attribute_not_exists checks. */
function withoutNulls(record) {
  const clean = {};
  for (const [field, value] of Object.entries(record)) {
    if (value !== null && value !== undefined) clean[field] = value;
  }
  return clean;
}

/** Build SET #field = :field pairs for a partial update. */
function setExpression(fields) {
  const names = {};
  const values = {};
  const assignments = [];
  for (const [field, value] of Object.entries(fields)) {
    names[`#${field}`] = field;
    values[`:${field}`] = value;
    assignments.push(`#${field} = :${field}`);
  }
  return { names, values, assignments };
}

export class DynamoStore {
  constructor({ client, tableName }) {
    if (!client) throw new Error('DynamoStore needs a DynamoDB DocumentClient.');
    if (!tableName) throw new Error('DynamoStore needs a table name.');
    this.client = client;
    this.tableName = tableName;
  }

  /** Query every page of a GSI1 partition, newest first. */
  async #queryAllByType(type) {
    const items = [];
    let exclusiveStartKey;
    do {
      const page = await this.client.send(new QueryCommand({
        TableName: this.tableName,
        IndexName: TABLE_INDEX_NAME,
        KeyConditionExpression: 'GSI1PK = :type',
        ExpressionAttributeValues: { ':type': type },
        ScanIndexForward: false,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      }));
      items.push(...(page.Items ?? []));
      exclusiveStartKey = page.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return items.map(stripKeys).sort(newestFirst);
  }

  // ---------------------------------------------------------------- donations

  async listDonations() {
    return this.#queryAllByType('DONATION');
  }

  async getDonation(id) {
    const result = await this.client.send(new GetCommand({
      TableName: this.tableName,
      Key: donationKey(id),
    }));
    return stripKeys(result.Item ?? null);
  }

  /** Create-only write: fails if the key already exists. */
  async createDonation(record) {
    const item = { ...record, entityType: 'DONATION', ...donationKeys(record) };
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }));
    } catch (error) {
      if (isConditionalFailure(error)) {
        throw conflict('ALREADY_EXISTS', 'A donation with this id already exists.');
      }
      throw error;
    }
    return { ...record };
  }

  /**
   * Update only if the item still has the same identity and updatedAt.
   * The condition is checked and the write is applied atomically by DynamoDB.
   */
  async updateDonation(record, { expectedUpdatedAt } = {}) {
    const keys = donationKeys(record);
    const mutable = { ...record };
    delete mutable.id;
    delete mutable.entityType;
    delete mutable.createdAt;

    const { names, values, assignments } = setExpression(mutable);
    values[':gsi1sk'] = keys.GSI1SK;
    values[':createdAt'] = record.createdAt;

    let condition = 'attribute_exists(PK) AND GSI1SK = :gsi1sk AND createdAt = :createdAt';
    if (expectedUpdatedAt !== undefined) {
      condition += ' AND updatedAt = :expected';
      values[':expected'] = expectedUpdatedAt;
    }

    try {
      const result = await this.client.send(new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: keys.PK, SK: keys.SK },
        ConditionExpression: condition,
        UpdateExpression: `SET ${assignments.join(', ')}`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: 'ALL_NEW',
      }));
      return stripKeys(result.Attributes);
    } catch (error) {
      if (!isConditionalFailure(error)) throw error;
      const current = await this.getDonation(record.id);
      if (!current) throw notFound('Donation');
      throw conflict('STALE_UPDATE', STALE_DONATION_MESSAGE, { current });
    }
  }

  // ----------------------------------------------------------------- requests

  async listRequests() {
    return this.#queryAllByType('REQUEST');
  }

  async getRequest(id) {
    const result = await this.client.send(new GetCommand({
      TableName: this.tableName,
      Key: requestKey(id),
    }));
    return stripKeys(result.Item ?? null);
  }

  async createRequest(record) {
    const item = { ...record, entityType: 'REQUEST', ...requestKeys(record) };
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }));
    } catch (error) {
      if (isConditionalFailure(error)) {
        throw conflict('ALREADY_EXISTS', 'A request with this id already exists.');
      }
      throw error;
    }
    return { ...record };
  }

  async updateRequest(record, { expectedUpdatedAt } = {}) {
    const keys = requestKeys(record);
    const mutable = { ...record };
    delete mutable.id;
    delete mutable.entityType;
    delete mutable.createdAt;

    const { names, values, assignments } = setExpression(mutable);
    values[':gsi1sk'] = keys.GSI1SK;
    values[':createdAt'] = record.createdAt;

    let condition = 'attribute_exists(PK) AND GSI1SK = :gsi1sk AND createdAt = :createdAt';
    if (expectedUpdatedAt !== undefined) {
      condition += ' AND updatedAt = :expected';
      values[':expected'] = expectedUpdatedAt;
    }

    try {
      const result = await this.client.send(new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: keys.PK, SK: keys.SK },
        ConditionExpression: condition,
        UpdateExpression: `SET ${assignments.join(', ')}`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: 'ALL_NEW',
      }));
      return stripKeys(result.Attributes);
    } catch (error) {
      if (!isConditionalFailure(error)) throw error;
      const current = await this.getRequest(record.id);
      if (!current) throw notFound('Request');
      throw conflict('STALE_UPDATE', 'This request changed since you opened it. Reload it and try again.', {
        current,
      });
    }
  }

  /**
   * Approve a request and reserve stock in one transaction.
   * Every item has a condition, so a stock change or a second approval makes
   * the whole transaction fail and nothing is written.
   */
  async approveRequest({ request, donationUpdates, expectedUpdatedAt }) {
    if (expectedUpdatedAt === undefined) {
      throw new Error('approveRequest needs expectedUpdatedAt.');
    }
    const keys = requestKeys(request);
    const requestSet = setExpression({
      status: request.status,
      items: request.items,
      allocations: request.allocations,
      priority: request.priority,
      notes: request.notes,
      updatedAt: request.updatedAt,
    });
    requestSet.values[':expected'] = expectedUpdatedAt;
    requestSet.values[':pendingStatus'] = 'pending';

    const transactItems = [
      {
        Update: {
          TableName: this.tableName,
          Key: { PK: keys.PK, SK: keys.SK },
          ConditionExpression: 'attribute_exists(PK) AND updatedAt = :expected AND #status = :pendingStatus',
          UpdateExpression: `SET ${requestSet.assignments.join(', ')}`,
          ExpressionAttributeNames: requestSet.names,
          ExpressionAttributeValues: requestSet.values,
        },
      },
      ...donationUpdates.map(({ record, expectedUpdatedAt: donationExpected }) => {
        const donation = donationKeys(record);
        const set = setExpression({
          available: record.available,
          reserved: record.reserved,
          updatedAt: record.updatedAt,
        });
        set.values[':expected'] = donationExpected;
        return {
          Update: {
            TableName: this.tableName,
            Key: { PK: donation.PK, SK: donation.SK },
            ConditionExpression: 'attribute_exists(PK) AND updatedAt = :expected',
            UpdateExpression: `SET ${set.assignments.join(', ')}`,
            ExpressionAttributeNames: set.names,
            ExpressionAttributeValues: set.values,
          },
        };
      }),
    ];

    try {
      await this.client.send(new TransactWriteCommand({ TransactItems: transactItems }));
      return { ...request };
    } catch (error) {
      if (!isTransactionCanceled(error)) throw error;
      const current = await this.getRequest(request.id);
      if (!current) throw notFound('Request');
      if (current.status !== 'pending') {
        throw conflict(
          'INVALID_STATUS_TRANSITION',
          `Only pending requests can be approved. This request is ${current.status}.`,
          { current },
        );
      }
      throw conflict('STALE_UPDATE', 'Stock or the request changed while approving. Please try again.', {
        current,
      });
    }
  }

  // --------------------------------------------------------------- deliveries

  async listDeliveries() {
    return this.#queryAllByType('DELIVERY');
  }

  async getDelivery(id) {
    const result = await this.client.send(new GetCommand({
      TableName: this.tableName,
      Key: deliveryKey(id),
    }));
    return stripKeys(result.Item ?? null);
  }

  /** Create the delivery and mark its units as assigned on the request, atomically. */
  async createDelivery({ delivery, request, expectedRequestUpdatedAt }) {
    if (expectedRequestUpdatedAt === undefined) {
      throw new Error('createDelivery needs expectedRequestUpdatedAt.');
    }
    const deliveryItem = withoutNulls({ ...delivery, entityType: 'DELIVERY', ...deliveryKeys(delivery) });
    const keys = requestKeys(request);

    try {
      await this.client.send(new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: deliveryItem,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: keys.PK, SK: keys.SK },
              ConditionExpression:
                'attribute_exists(PK) AND updatedAt = :expected AND (#status = :approvedStatus OR #status = :partiallyStatus)',
              UpdateExpression: 'SET #items = :items, #allocations = :allocations, #updatedAt = :updatedAt',
              ExpressionAttributeNames: {
                '#items': 'items',
                '#allocations': 'allocations',
                '#updatedAt': 'updatedAt',
                '#status': 'status',
              },
              ExpressionAttributeValues: {
                ':items': request.items,
                ':allocations': request.allocations,
                ':updatedAt': request.updatedAt,
                ':expected': expectedRequestUpdatedAt,
                ':approvedStatus': 'approved',
                ':partiallyStatus': 'partially_fulfilled',
              },
            },
          },
        ],
      }));
      return { ...delivery };
    } catch (error) {
      if (!isTransactionCanceled(error)) throw error;
      const current = await this.getRequest(request.id);
      if (!current) throw notFound('Request');
      if (current.status !== 'approved' && current.status !== 'partially_fulfilled') {
        throw conflict(
          'INVALID_STATUS_TRANSITION',
          `Only approved or partially fulfilled requests can be shipped. This request is ${current.status}.`,
          { current },
        );
      }
      throw conflict('STALE_UPDATE', 'This request changed while creating the delivery. Please try again.', {
        current,
      });
    }
  }

  /**
   * Atomic claim. DynamoDB checks the condition and writes in one step, so if
   * two volunteers claim at the same time, exactly one update succeeds and the
   * other gets ConditionalCheckFailedException.
   */
  async claimDelivery(id, { claimedBy, claimedAt, claimToken }) {
    const keys = deliveryKey(id);
    try {
      const result = await this.client.send(new UpdateCommand({
        TableName: this.tableName,
        Key: keys,
        ConditionExpression:
          'attribute_exists(PK) AND #status = :availableStatus AND attribute_not_exists(claimedBy)',
        UpdateExpression:
          'SET #status = :claimedStatus, claimedBy = :claimedBy, claimToken = :claimToken, claimedAt = :claimedAt, updatedAt = :updatedAt, #statusHistory = list_append(if_not_exists(#statusHistory, :emptyList), :history)',
        ExpressionAttributeNames: { '#status': 'status', '#statusHistory': 'statusHistory' },
        ExpressionAttributeValues: {
          ':availableStatus': 'available',
          ':claimedStatus': 'claimed',
          ':claimedBy': claimedBy,
          ':claimToken': claimToken,
          ':claimedAt': claimedAt,
          ':updatedAt': claimedAt,
          ':emptyList': [],
          ':history': [{ status: 'claimed', at: claimedAt }],
        },
        ReturnValues: 'ALL_NEW',
      }));
      return stripKeys(result.Attributes);
    } catch (error) {
      if (!isConditionalFailure(error)) throw error;
      const current = await this.getDelivery(id);
      if (!current) throw notFound('Delivery');
      if (current.claimedBy) {
        throw conflict('DELIVERY_ALREADY_CLAIMED', 'Another volunteer already claimed this delivery.');
      }
      throw conflict('INVALID_STATUS_TRANSITION', `This delivery is already ${current.status} and cannot be claimed.`);
    }
  }

  /**
   * Advance a delivery. Without a request this is one conditional UpdateItem.
   * With a request (the `delivered` step) it is one transaction that also
   * updates the request and every donation whose reserved stock is delivered.
   * `expected` holds what the caller read: { status, updatedAt, requestUpdatedAt? }.
   */
  async advanceDelivery({ delivery, request = null, donationUpdates = [], expected }) {
    const keys = deliveryKeys(delivery);
    const deliverySet = setExpression({
      status: delivery.status,
      updatedAt: delivery.updatedAt,
      statusHistory: delivery.statusHistory,
      ...(delivery.deliveredAt ? { deliveredAt: delivery.deliveredAt } : {}),
    });
    deliverySet.values[':expectedStatus'] = expected.status;
    deliverySet.values[':expectedUpdatedAt'] = expected.updatedAt;

    const deliveryUpdate = {
      TableName: this.tableName,
      Key: { PK: keys.PK, SK: keys.SK },
      ConditionExpression: 'attribute_exists(PK) AND #status = :expectedStatus AND updatedAt = :expectedUpdatedAt',
      UpdateExpression: `SET ${deliverySet.assignments.join(', ')}`,
      ExpressionAttributeNames: deliverySet.names,
      ExpressionAttributeValues: deliverySet.values,
    };

    if (!request) {
      try {
        const result = await this.client.send(new UpdateCommand({ ...deliveryUpdate, ReturnValues: 'ALL_NEW' }));
        return stripKeys(result.Attributes);
      } catch (error) {
        if (!isConditionalFailure(error)) throw error;
        const current = await this.getDelivery(delivery.id);
        if (!current) throw notFound('Delivery');
        if (current.status !== expected.status) {
          throw conflict('INVALID_STATUS_TRANSITION', `This delivery is already ${current.status}.`, {
            delivery: current,
          });
        }
        throw conflict('STALE_UPDATE', 'This delivery changed since you opened it. Reload it and try again.', {
          delivery: current,
        });
      }
    }

    if (expected.requestUpdatedAt === undefined) {
      throw new Error('advanceDelivery needs expected.requestUpdatedAt when a request is updated.');
    }

    const requestKeysForRecord = requestKeys(request);
    const requestSet = setExpression({
      status: request.status,
      items: request.items,
      allocations: request.allocations,
      updatedAt: request.updatedAt,
    });
    requestSet.values[':expectedRequestUpdatedAt'] = expected.requestUpdatedAt;

    const transactItems = [
      { Update: deliveryUpdate },
      {
        Update: {
          TableName: this.tableName,
          Key: { PK: requestKeysForRecord.PK, SK: requestKeysForRecord.SK },
          ConditionExpression: 'attribute_exists(PK) AND updatedAt = :expectedRequestUpdatedAt',
          UpdateExpression: `SET ${requestSet.assignments.join(', ')}`,
          ExpressionAttributeNames: requestSet.names,
          ExpressionAttributeValues: requestSet.values,
        },
      },
      ...donationUpdates.map(({ record, expectedUpdatedAt }) => {
        const donation = donationKeys(record);
        const set = setExpression({
          reserved: record.reserved,
          delivered: record.delivered,
          updatedAt: record.updatedAt,
        });
        set.values[':expected'] = expectedUpdatedAt;
        return {
          Update: {
            TableName: this.tableName,
            Key: { PK: donation.PK, SK: donation.SK },
            ConditionExpression: 'attribute_exists(PK) AND updatedAt = :expected',
            UpdateExpression: `SET ${set.assignments.join(', ')}`,
            ExpressionAttributeNames: set.names,
            ExpressionAttributeValues: set.values,
          },
        };
      }),
    ];

    try {
      await this.client.send(new TransactWriteCommand({ TransactItems: transactItems }));
      return { ...delivery };
    } catch (error) {
      if (!isTransactionCanceled(error)) throw error;
      const current = await this.getDelivery(delivery.id);
      if (!current) throw notFound('Delivery');
      if (current.status !== expected.status) {
        throw conflict('INVALID_STATUS_TRANSITION', `This delivery is already ${current.status}.`, {
          delivery: current,
        });
      }
      throw conflict('STALE_UPDATE', 'This delivery or its stock changed while updating. Please try again.', {
        delivery: current,
      });
    }
  }

  // --------------------------------------------------------------- activities

  async addActivity(activity) {
    const item = { ...activity, entityType: 'ACTIVITY', ...activityKeys(activity) };
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: item }));
  }

  async listActivities(limit = 20) {
    const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(1, limit), 100) : 20;
    const page = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': 'ACTIVITY' },
      ScanIndexForward: false,
      Limit: safeLimit,
    }));
    return (page.Items ?? []).map(stripKeys);
  }
}
