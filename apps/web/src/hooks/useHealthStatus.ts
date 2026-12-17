import { useCallback, useEffect, useState } from 'react';
import type { HealthStatus } from '@pharmacy-erp/shared';
import { fetchHealthStatus } from '@/services/healthService';

export function useHealthStatus() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchHealthStatus();
      setHealth(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach API');
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { health, loading, error, refresh };
}
