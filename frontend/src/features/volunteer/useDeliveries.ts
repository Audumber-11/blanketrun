import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Delivery } from '../../lib/types';

/** Loads every delivery. Status filters are applied in the page so summary counts stay global. */
export function useDeliveries() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = (requestSeq.current += 1);
    setLoading(true);
    setError(null);
    try {
      const response = await api.listDeliveries();
      if (seq !== requestSeq.current) return;
      setDeliveries(response.deliveries);
      setLoading(false);
      setError(null);
    } catch (caught) {
      if (seq !== requestSeq.current) return;
      setLoading(false);
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not load deliveries. Please try again.',
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { deliveries, loading, error, reload: load };
}
