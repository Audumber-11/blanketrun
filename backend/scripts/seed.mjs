/**
 * Seed DEMO data into DynamoDB (or a DynamoDB-compatible endpoint).
 *
 * Usage:
 *   AWS_REGION=us-east-1 TABLE_NAME=BlanketRun node scripts/seed.mjs
 *   DYNAMODB_ENDPOINT=http://127.0.0.1:8000 node scripts/seed.mjs
 *
 * Every seeded record has isSample: true. Safe to run more than once.
 * Phase 1 seeds donations and their activity entries. Phase 3 adds requests
 * and deliveries.
 */
import { existsSync, readFileSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { seedDemoDonations } from '../src/data/seedDonations.mjs';
import { DynamoStore } from '../src/store/dynamoStore.mjs';

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const tableName = process.env.TABLE_NAME || 'BlanketRun';
const region = process.env.AWS_REGION || 'us-east-1';
const endpoint = process.env.DYNAMODB_ENDPOINT;

const base = new DynamoDBClient({
  region,
  ...(endpoint ? { endpoint } : {}),
  ...(endpoint && !process.env.AWS_ACCESS_KEY_ID
    ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }
    : {}),
});
const client = DynamoDBDocumentClient.from(base, {
  marshallOptions: { removeUndefinedValues: true },
});
const store = new DynamoStore({ client, tableName });

const created = await seedDemoDonations(store);
console.log(`[seed] ${created} sample donations written to ${tableName} (skipped existing ids). All rows are demo data: isSample = true.`);
