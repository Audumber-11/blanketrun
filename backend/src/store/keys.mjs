/**
 * Single-table DynamoDB key design for BlanketRun.
 *
 * Table keys: PK (hash), SK (range). Index GSI1: GSI1PK (hash), GSI1SK (range).
 * Infrastructure attributes are added on write and removed on read, so the rest
 * of the code only sees clean domain records.
 */
export const TABLE_INDEX_NAME = 'GSI1';

const INFRA_KEYS = ['PK', 'SK', 'GSI1PK', 'GSI1SK', 'entityType'];

export const META_SK = 'META';

export function donationKeys(record) {
  return {
    PK: `DONATION#${record.id}`,
    SK: META_SK,
    GSI1PK: 'DONATION',
    GSI1SK: `${record.createdAt}#${record.id}`,
  };
}

export function donationKey(id) {
  return { PK: `DONATION#${id}`, SK: META_SK };
}

export function requestKeys(record) {
  return {
    PK: `REQUEST#${record.id}`,
    SK: META_SK,
    GSI1PK: 'REQUEST',
    GSI1SK: `${record.createdAt}#${record.id}`,
  };
}

export function requestKey(id) {
  return { PK: `REQUEST#${id}`, SK: META_SK };
}

export function deliveryKeys(record) {
  return {
    PK: `DELIVERY#${record.id}`,
    SK: META_SK,
    GSI1PK: 'DELIVERY',
    GSI1SK: `${record.createdAt}#${record.id}`,
  };
}

export function deliveryKey(id) {
  return { PK: `DELIVERY#${id}`, SK: META_SK };
}

export function activityKeys(record) {
  return { PK: 'ACTIVITY', SK: `${record.createdAt}#${record.id}` };
}

/** Remove DynamoDB-only attributes before returning an item to callers. */
export function stripKeys(item) {
  if (!item) return null;
  const clean = { ...item };
  for (const key of INFRA_KEYS) delete clean[key];
  return clean;
}

/** Sort newest first, with id as a stable tie-breaker. */
export function newestFirst(a, b) {
  if (a.createdAt === b.createdAt) return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  return a.createdAt < b.createdAt ? 1 : -1;
}
