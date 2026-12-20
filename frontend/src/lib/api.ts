import type {
  ClaimInput,
  DashboardStats,
  DeliveriesResponse,
  Delivery,
  DeliveryStatus,
  Donation,
  DonationInput,
  DonationPatch,
  DonationsResponse,
  DonationStatus,
  ItemType,
  ManualDeliveryStatus,
  RequestInput,
  RequestsResponse,
  RequestStatus,
  ShelterRequest,
} from './types';

// Vite writes every VITE_* value into the public bundle. Keep secrets out of it.
const RAW_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '/api';
const BASE = RAW_BASE.replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

/** True when the app talks to the Vite dev proxy (local API server). */
export const IS_LOCAL_API = RAW_BASE === '/api';

const ADMIN_KEY_STORAGE = 'blanketrun.adminKey';

/** The admin key is kept in sessionStorage only, never in the bundle or localStorage. */
export function readStoredAdminKey(): string {
  try {
    return window.sessionStorage.getItem(ADMIN_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function writeStoredAdminKey(key: string): void {
  try {
    if (key) window.sessionStorage.setItem(ADMIN_KEY_STORAGE, key);
    else window.sessionStorage.removeItem(ADMIN_KEY_STORAGE);
  } catch {
    // Storage can be blocked in some browsers. The key still works for this page.
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: Record<string, unknown> };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    throw new ApiError(
      0,
      aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
      aborted
        ? 'The server took too long to answer. Please try again.'
        : 'Cannot reach the BlanketRun API. Check your connection, or start the API server with "npm run dev:api".',
    );
  } finally {
    window.clearTimeout(timer);
  }

  const text = await response.text();
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = undefined;
    }
  }

  if (!response.ok) {
    const envelope = (payload as ErrorEnvelope | undefined)?.error;
    throw new ApiError(
      response.status,
      envelope?.code ?? 'HTTP_ERROR',
      envelope?.message ?? `The request failed with status ${response.status}.`,
      envelope?.details,
    );
  }

  if (payload === undefined) {
    throw new ApiError(response.status, 'BAD_RESPONSE', 'The server sent a response that is not valid JSON.');
  }
  return payload as T;
}

export interface DonationFilters {
  status?: DonationStatus | 'all';
  itemType?: ItemType | 'all';
}

export interface RequestFilters {
  status?: RequestStatus | 'all';
}

export interface DeliveryFilters {
  status?: DeliveryStatus | 'all';
}

export interface RequestAdminPatch {
  status?: 'approved' | 'rejected';
  priority?: import('./types').RequestPriority;
  notes?: string;
}

export interface CreateDeliveryInput {
  requestId: string;
  items?: Array<{ itemType: ItemType; quantity: number }>;
  notes?: string;
}

export interface StatusUpdateInput {
  status: ManualDeliveryStatus;
  volunteerName: string;
  claimToken: string;
}

function adminHeaders(adminKey: string): Record<string, string> {
  return { 'x-admin-key': adminKey };
}

export const api = {
  health: () => request<{ status: string }>('/health'),

  getStats() {
    return request<DashboardStats>('/dashboard/stats');
  },

  listDonations(filters: DonationFilters = {}) {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    if (filters.itemType && filters.itemType !== 'all') params.set('itemType', filters.itemType);
    const query = params.toString();
    return request<DonationsResponse>(`/donations${query ? `?${query}` : ''}`);
  },

  createDonation(input: DonationInput) {
    return request<{ donation: Donation }>('/donations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateDonation(id: string, patch: DonationPatch) {
    return request<{ donation: Donation }>(`/donations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  listRequests(filters: RequestFilters = {}) {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    const query = params.toString();
    return request<RequestsResponse>(`/requests${query ? `?${query}` : ''}`);
  },

  createRequest(input: RequestInput) {
    return request<{ request: ShelterRequest }>('/requests', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listDeliveries(filters: DeliveryFilters = {}) {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    const query = params.toString();
    return request<DeliveriesResponse>(`/deliveries${query ? `?${query}` : ''}`);
  },

  updateRequest(id: string, patch: RequestAdminPatch, adminKey: string) {
    return request<{ request: ShelterRequest }>(`/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(patch),
    });
  },

  createDelivery(input: CreateDeliveryInput, adminKey: string) {
    return request<{ delivery: Delivery }>('/deliveries', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(input),
    });
  },

  claimDelivery(id: string, input: ClaimInput) {
    return request<{ delivery: Delivery; claimToken: string }>(`/deliveries/${encodeURIComponent(id)}/claim`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateDeliveryStatus(id: string, input: StatusUpdateInput) {
    return request<{ delivery: Delivery }>(`/deliveries/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
};
