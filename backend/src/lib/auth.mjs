/**
 * Authentication boundary for BlanketRun.
 *
 * The application runs in a labelled demo mode without Amazon Cognito sign-in.
 * Two server-enforced checks protect privileged actions so the browser is
 * never trusted on its own:
 *
 *   - Admin actions (approve/reject a request, edit a request, create a
 *     delivery) need the `x-admin-key` header. The key lives in the Lambda
 *     environment variable ADMIN_KEY and is never written into the frontend
 *     bundle. If no key is configured, admin actions fail closed.
 *   - Volunteer actions use a random claim token issued when a delivery is
 *     claimed. Only the claimer receives the token, and the server compares it
 *     with the stored token on every status update.
 *
 * When Cognito is added, replace `requireAdmin` and the claim-token check with
 * JWT claim checks from an API Gateway JWT authorizer. The route handlers call
 * these helpers in one place, so the integration boundary is small.
 */
import { timingSafeEqual } from 'node:crypto';
import { forbidden } from './errors.mjs';

export const ADMIN_KEY_HEADER = 'x-admin-key';

/** Lower-case header names and collapse array values to one string. */
export function normalizeHeaders(raw = {}) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === null) continue;
    out[String(key).toLowerCase()] = Array.isArray(value) ? String(value[0]) : String(value);
  }
  return out;
}

/** Constant-time string comparison that is safe for different lengths. */
export function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

/** Throw 403 unless the request carries the configured admin key. */
export function requireAdmin({ headers, adminKey }) {
  if (typeof adminKey !== 'string' || adminKey.length === 0) {
    throw forbidden(
      'ADMIN_NOT_CONFIGURED',
      'Admin actions are disabled because no admin key is configured on the server.',
    );
  }
  const supplied = headers?.[ADMIN_KEY_HEADER];
  if (!safeEqual(supplied, adminKey)) {
    throw forbidden('ADMIN_REQUIRED', 'A valid admin access key is required for this action.');
  }
}
