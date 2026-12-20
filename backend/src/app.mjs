/**
 * BlanketRun API application.
 *
 * This file has no AWS imports. It receives a `store` and returns an HTTP-style
 * handler. The Lambda handlers (handlers/*.mjs) plug in DynamoDB via
 * DynamoStore; local/server.mjs plugs in MemoryStore (local dev only); tests
 * plug in MemoryStore.
 *
 * `routes` selects which route groups to mount, so each Lambda function
 * exposes only its own endpoints.
 */
import { normalizeHeaders } from './lib/auth.mjs';
import { AppError, badRequest } from './lib/errors.mjs';
import { createRouter } from './router.mjs';
import { registerDashboardRoutes } from './routes/dashboard.mjs';
import { registerDeliveryRoutes } from './routes/deliveries.mjs';
import { registerDonationRoutes } from './routes/donations.mjs';
import { registerRequestRoutes } from './routes/requests.mjs';

export const MAX_BODY_BYTES = 64 * 1024;

const ROUTE_GROUPS = {
  donations: registerDonationRoutes,
  requests: registerRequestRoutes,
  deliveries: registerDeliveryRoutes,
  dashboard: registerDashboardRoutes,
};

export const ALL_ROUTE_GROUPS = Object.freeze(Object.keys(ROUTE_GROUPS));

export function createApp({
  store,
  corsOrigin = '*',
  adminKey = '',
  now = () => new Date().toISOString(),
  newId = () => crypto.randomUUID(),
  logger = console,
  routes = ALL_ROUTE_GROUPS,
} = {}) {
  if (!store) throw new Error('createApp needs a store.');

  const context = { store, now, newId, logger, adminKey };
  const router = createRouter();

  router.add('GET', '/health', async () => ({ status: 200, body: { status: 'ok' } }));
  for (const group of routes) {
    const register = ROUTE_GROUPS[group];
    if (!register) throw new Error(`Unknown route group: ${group}. Use one of: ${ALL_ROUTE_GROUPS.join(', ')}.`);
    register(router, context);
  }

  async function handle(request = {}) {
    const method = String(request.method || 'GET').toUpperCase();
    const requestId = request.requestId || 'local';
    const { pathname, query } = splitRequest(request);
    const incomingHeaders = normalizeHeaders(request.headers);
    const headers = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': corsOrigin,
      vary: 'Origin',
    };

    try {
      if (method === 'OPTIONS') {
        return { statusCode: 204, headers, body: '' };
      }

      const matched = router.match(method, pathname);
      if (!matched) throw new AppError(404, 'NOT_FOUND', 'Route not found.');
      if (matched.methodNotAllowed) {
        throw new AppError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed for this route.');
      }

      const body = parseBody(request.body);
      const result = await matched.handler(context, {
        params: matched.params,
        query,
        body,
        headers: incomingHeaders,
        requestId,
      });

      return {
        statusCode: result.status ?? 200,
        headers,
        body: JSON.stringify(result.body ?? null),
      };
    } catch (error) {
      if (error instanceof AppError) {
        const payload = {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details !== undefined ? { details: error.details } : {}),
          },
        };
        return { statusCode: error.status, headers, body: JSON.stringify(payload) };
      }

      logger.error?.('[blanketrun] unhandled error', {
        requestId,
        method,
        path: pathname,
        error: error?.stack || String(error),
      });
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Something went wrong on our side. Please try again.',
            requestId,
          },
        }),
      };
    }
  }

  return { handle };
}

function splitRequest(request) {
  const url = new URL(request.path || '/', 'http://blanketrun.local');
  const query = { ...Object.fromEntries(url.searchParams), ...(request.query || {}) };
  return { pathname: url.pathname, query };
}

function parseBody(raw) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') return raw;
  if (raw.trim() === '') return undefined;
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    throw badRequest('Request body is too large. The limit is 64 KB.');
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw badRequest('Request body must be valid JSON.');
  }
}
