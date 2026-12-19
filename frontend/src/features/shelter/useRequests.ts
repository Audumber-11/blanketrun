import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { ShelterRequest } from '../../lib/types';

/** Loads every shelter request. Status filters are applied in the page so summary counts stay global. */
export function useRequests() {
  const [requests, setRequests] = useState<ShelterRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = (requestSeq.current += 1);
    setLoading(true);
    setError(null);
    try {
      const response = await api.listRequests();
      if (seq !== requestSeq.current) return;
      setRequests(response.requests);
      setLoading(false);
      setError(null);
    } catch (caught) {
      if (seq !== requestSeq.current) return;
      setLoading(false);
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not load shelter requests. Please try again.',
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { requests, loading, error, reload: load };
}
