/**
 * In-memory store for local development and unit tests ONLY.
 * Production uses DynamoStore (real DynamoDB through AWS SDK v3).
 *
 * Each method does its check-and-write without an internal `await`, so two
 * concurrent callers cannot interleave inside one operation. That mirrors the
 * atomic conditional writes and transactions in DynamoStore, but it is not a
 * database and it loses all data when the process stops.
 */
import { conflict, notFound } from '../lib/errors.mjs';
import { newestFirst } from './keys.mjs';

const clone = (value) => (value === undefined ? undefined : structuredClone(value));

export class MemoryStore {
  #donations = new Map();
  #requests = new Map();
  #deliveries = new Map();
  #activities = [];

  // ---------------------------------------------------------------- donations

  async listDonations() {
    return [...this.#donations.values()].sort(newestFirst).map(clone);
  }

  async getDonation(id) {
    const record = this.#donations.get(id);
    return record ? clone(record) : null;
  }

  async createDonation(record) {
    if (this.#donations.has(record.id)) {
      throw conflict('ALREADY_EXISTS', 'A donation with this id already exists.');
    }
    this.#donations.set(record.id, clone(record));
    return clone(record);
  }

  /** Optimistic lock: write only if updatedAt still equals what the caller read. */
  async updateDonation(record, { expectedUpdatedAt } = {}) {
    const current = this.#donations.get(record.id);
    if (!current) throw notFound('Donation');
    if (expectedUpdatedAt !== undefined && current.updatedAt !== expectedUpdatedAt) {
      throw conflict(
        'STALE_UPDATE',
        'This donation changed since you opened it. Reload it and try again.',
        { current: clone(current) },
      );
    }
    this.#donations.set(record.id, clone(record));
    return clone(record);
  }

  // ----------------------------------------------------------------- requests

  async listRequests() {
    return [...this.#requests.values()].sort(newestFirst).map(clone);
  }

  async getRequest(id) {
    const record = this.#requests.get(id);
    return record ? clone(record) : null;
  }

  async createRequest(record) {
    if (this.#requests.has(record.id)) {
      throw conflict('ALREADY_EXISTS', 'A request with this id already exists.');
    }
    this.#requests.set(record.id, clone(record));
    return clone(record);
  }

  async updateRequest(record, { expectedUpdatedAt } = {}) {
    const current = this.#requests.get(record.id);
    if (!current) throw notFound('Request');
    if (expectedUpdatedAt !== undefined && current.updatedAt !== expectedUpdatedAt) {
      throw conflict(
        'STALE_UPDATE',
        'This request changed since you opened it. Reload it and try again.',
        { current: clone(current) },
      );
    }
    this.#requests.set(record.id, clone(record));
    return clone(record);
  }

  /**
   * Approve a pending request and reserve stock in one atomic step.
   * Mirrors the DynamoStore transaction: all checks pass, then all writes apply.
   */
  async approveRequest({ request, donationUpdates, expectedUpdatedAt }) {
    const current = this.#requests.get(request.id);
    if (!current) throw notFound('Request');
    if (current.status !== 'pending') {
      throw conflict(
        'INVALID_STATUS_TRANSITION',
        `Only pending requests can be approved. This request is ${current.status}.`,
        { current: clone(current) },
      );
    }
    if (expectedUpdatedAt !== undefined && current.updatedAt !== expectedUpdatedAt) {
      throw conflict('STALE_UPDATE', 'This request changed while approving. Please try again.', {
        current: clone(current),
      });
    }
    for (const update of donationUpdates) {
      const donation = this.#donations.get(update.record.id);
      if (!donation) throw notFound('Donation');
      if (update.expectedUpdatedAt !== undefined && donation.updatedAt !== update.expectedUpdatedAt) {
        throw conflict('STALE_UPDATE', 'Stock changed while approving. Please try again.');
      }
    }

    for (const update of donationUpdates) {
      this.#donations.set(update.record.id, clone(update.record));
    }
    this.#requests.set(request.id, clone(request));
    return clone(request);
  }

  // --------------------------------------------------------------- deliveries

  async listDeliveries() {
    return [...this.#deliveries.values()].sort(newestFirst).map(clone);
  }

  async getDelivery(id) {
    const record = this.#deliveries.get(id);
    return record ? clone(record) : null;
  }

  /** Create a delivery and mark its units as assigned on the request, atomically. */
  async createDelivery({ delivery, request, expectedRequestUpdatedAt }) {
    if (this.#deliveries.has(delivery.id)) {
      throw conflict('ALREADY_EXISTS', 'A delivery with this id already exists.');
    }
    const current = this.#requests.get(request.id);
    if (!current) throw notFound('Request');
    if (current.status !== 'approved' && current.status !== 'partially_fulfilled') {
      throw conflict(
        'INVALID_STATUS_TRANSITION',
        `Only approved or partially fulfilled requests can be shipped. This request is ${current.status}.`,
        { current: clone(current) },
      );
    }
    if (expectedRequestUpdatedAt !== undefined && current.updatedAt !== expectedRequestUpdatedAt) {
      throw conflict('STALE_UPDATE', 'This request changed while creating the delivery. Please try again.', {
        current: clone(current),
      });
    }

    this.#deliveries.set(delivery.id, clone(delivery));
    this.#requests.set(request.id, clone(request));
    return clone(delivery);
  }

  /**
   * Atomic claim. Only one caller can win: the check and the write happen
   * together, like the DynamoDB condition expression in DynamoStore.
   */
  async claimDelivery(id, { claimedBy, claimedAt, claimToken }) {
    const current = this.#deliveries.get(id);
    if (!current) throw notFound('Delivery');
    if (current.claimedBy) {
      throw conflict('DELIVERY_ALREADY_CLAIMED', 'Another volunteer already claimed this delivery.');
    }
    if (current.status !== 'available') {
      throw conflict('INVALID_STATUS_TRANSITION', `This delivery is already ${current.status} and cannot be claimed.`);
    }

    const next = {
      ...clone(current),
      status: 'claimed',
      claimedBy: clone(claimedBy),
      claimToken,
      claimedAt,
      updatedAt: claimedAt,
      statusHistory: [...current.statusHistory, { status: 'claimed', at: claimedAt }],
    };
    this.#deliveries.set(id, next);
    return clone(next);
  }

  /**
   * Advance a delivery. For `delivered`, also update the request and the
   * donations in the same atomic step. `expected` holds the values the caller
   * read: { status, updatedAt, requestUpdatedAt? }.
   */
  async advanceDelivery({ delivery, request = null, donationUpdates = [], expected }) {
    const current = this.#deliveries.get(delivery.id);
    if (!current) throw notFound('Delivery');
    if (expected?.status !== undefined && current.status !== expected.status) {
      throw conflict('INVALID_STATUS_TRANSITION', `This delivery is already ${current.status}.`, {
        delivery: clone(current),
      });
    }
    if (expected?.updatedAt !== undefined && current.updatedAt !== expected.updatedAt) {
      throw conflict('STALE_UPDATE', 'This delivery changed since you opened it. Reload it and try again.', {
        delivery: clone(current),
      });
    }

    if (request) {
      const currentRequest = this.#requests.get(request.id);
      if (!currentRequest) throw notFound('Request');
      if (expected?.requestUpdatedAt !== undefined && currentRequest.updatedAt !== expected.requestUpdatedAt) {
        throw conflict('STALE_UPDATE', 'This request changed while updating the delivery. Please try again.');
      }
      for (const update of donationUpdates) {
        const donation = this.#donations.get(update.record.id);
        if (!donation) throw notFound('Donation');
        if (update.expectedUpdatedAt !== undefined && donation.updatedAt !== update.expectedUpdatedAt) {
          throw conflict('STALE_UPDATE', 'Stock changed while updating the delivery. Please try again.');
        }
      }
    }

    this.#deliveries.set(delivery.id, clone(delivery));
    if (request) this.#requests.set(request.id, clone(request));
    for (const update of donationUpdates) {
      this.#donations.set(update.record.id, clone(update.record));
    }
    return clone(delivery);
  }

  // --------------------------------------------------------------- activities

  async addActivity(activity) {
    this.#activities.push(clone(activity));
  }

  async listActivities(limit = 20) {
    return [...this.#activities].sort(newestFirst).slice(0, limit).map(clone);
  }

  /** Test/dev helper: drop every record. */
  async reset() {
    this.#donations.clear();
    this.#requests.clear();
    this.#deliveries.clear();
    this.#activities = [];
  }
}
