/**
 * Local development API server for BlanketRun.
 *
 * Runs the exact same app.mjs router as the Lambda function.
 * Storage: MemoryStore by default (seeded with DEMO data), or DynamoStore when
 * DYNAMODB_ENDPOINT is set (for a local DynamoDB-compatible endpoint).
 * This server is for development only. It binds to 127.0.0.1 and is not deployed.
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createApp } from '../src/app.mjs';
import { seedDemoDonations } from '../src/data/seedDonations.mjs';
import { DynamoStore } from '../src/store/dynamoStore.mjs';
import { MemoryStore } from '../src/store/memoryStore.mjs';

// Load backend/.env when present (Node 20 compatible; Bun does this itself too).
const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

const HOST = '127.0.0.1';
const PORT = Number(process.env.LOCAL_PORT || 8787);
const MAX_LOCAL_BODY = 1024 * 1024;

function buildStore() {
  if (process.env.DYNAMODB_ENDPOINT) {
    const base = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
      endpoint: process.env.DYNAMODB_ENDPOINT,
      ...(process.env.AWS_ACCESS_KEY_ID
        ? {}
        : { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }),
    });
    const client = DynamoDBDocumentClient.from(base, {
      marshallOptions: { removeUndefinedValues: true },
    });
    return {
      store: new DynamoStore({ client, tableName: process.env.TABLE_NAME || 'BlanketRun' }),
      mode: `DynamoStore -> ${process.env.DYNAMODB_ENDPOINT}`,
      isMemory: false,
    };
  }
  return { store: new MemoryStore(), mode: 'MemoryStore (local dev only)', isMemory: true };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_LOCAL_BODY) {
        settled = true;
        reject(Object.assign(new Error('Payload too large'), { code: 'PAYLOAD_TOO_LARGE' }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks).toString('utf8'));
      }
    });
    req.on('error', (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

const { store, mode, isMemory } = buildStore();
// Local demo admin key. Production sets ADMIN_KEY from the SAM parameter.
const adminKey = process.env.ADMIN_KEY || 'local-admin-key';
const app = createApp({ store, corsOrigin: process.env.CORS_ORIGIN || '*', adminKey });

if (isMemory && process.env.SEED_DEMO_DATA !== 'false') {
  const created = await seedDemoDonations(store);
  console.log(`[api] seeded ${created} sample donations (demo data, isSample: true)`);
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const requestId = randomUUID();
  let url;
  try {
    url = new URL(req.url, `http://${HOST}:${PORT}`);
  } catch {
    sendJson(res, 400, { error: { code: 'INVALID_REQUEST', message: 'Bad request URL.' } });
    return;
  }

  try {
    let raw = '';
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      raw = await readBody(req).catch((error) => {
        if (error.code === 'PAYLOAD_TOO_LARGE') return null;
        throw error;
      });
      if (raw === null) {
        sendJson(res, 413, {
          error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' },
        });
        return;
      }
    }

    const response = await app.handle({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: raw === '' ? undefined : raw,
      headers: req.headers,
      requestId,
    });

    res.writeHead(response.statusCode, {
      ...response.headers,
      'content-length': Buffer.byteLength(response.body ?? ''),
    });
    res.end(req.method === 'HEAD' ? undefined : response.body);
    console.log(`[api] ${req.method} ${url.pathname} -> ${response.statusCode} (${Date.now() - started} ms)`);
  } catch (error) {
    console.error('[api] request failed', error);
    sendJson(res, 500, {
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.', requestId },
    });
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[api] port ${PORT} is already in use. Set LOCAL_PORT to a free port.`);
  } else {
    console.error('[api] server error', error);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[api] BlanketRun API listening on http://${HOST}:${PORT}`);
  console.log(`[api] storage: ${mode}`);
  console.log('[api] routes: /health, /donations, /requests, /deliveries, /dashboard/stats');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
