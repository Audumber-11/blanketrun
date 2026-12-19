import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type DonationFilters } from '../../lib/api';
import type { Donation, DonationSummary } from '../../lib/types';

interface DonationsState {
  donations: Donation[];
  summary: DonationSummary | null;
  loading: boolean;
  error: string | null;
}

/**
 * Loads the donation list and summary for the current filters.
 * A request counter ignores outdated responses when filters change quickly.
 */
export function useDonations(filters: DonationFilters) {
  const [state, setState] = useState<DonationsState>({
    donations: [],
    summary: null,
    loading: true,
    error: null,
  });
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = (requestSeq.current += 1);
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const response = await api.listDonations(filters);
      if (seq !== requestSeq.current) return;
      setState({
        donations: response.donations,
        summary: response.summary,
        loading: false,
        error: null,
      });
    } catch (error) {
      if (seq !== requestSeq.current) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error:
          error instanceof ApiError
            ? error.message
            : 'Could not load donations. Please try again.',
      }));
    }
  }, [filters.status, filters.itemType]);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, reload: load };
}
