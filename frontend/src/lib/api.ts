import type {
  ClaimInput,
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

export const api = {
  health: () => request<{ status: string }>('/health'),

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

  claimDelivery(id: string, input: ClaimInput) {
    return request<{ delivery: Delivery }>(`/deliveries/${encodeURIComponent(id)}/claim`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateDeliveryStatus(id: string, status: ManualDeliveryStatus, volunteerName?: string) {
    return request<{ delivery: Delivery }>(`/deliveries/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(volunteerName ? { status, volunteerName } : { status }),
    });
  },
};
