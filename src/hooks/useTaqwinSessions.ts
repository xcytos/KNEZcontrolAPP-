import { useState, useEffect, useCallback, useRef } from 'react';
import { taqwinDataService, SessionListItem } from '../services/data/TaqwinDataService';
import { TAQWIN_DB_PATH } from '../config/taqwinConfig';
import { logger } from '../services/utils/LogService';

interface UseTaqwinSessionsOptions {
  limit?: number;
  autoLoad?: boolean;
  pollInterval?: number;
  filterStatus?: 'all' | 'active' | 'paused';
}

interface UseTaqwinSessionsReturn {
  sessions: SessionListItem[];
  filteredSessions: SessionListItem[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  lastSync: Date | null;
}

export const useTaqwinSessions = (options: UseTaqwinSessionsOptions = {}): UseTaqwinSessionsReturn => {
  const {
    limit = 1000,
    autoLoad = true,
    pollInterval,
    filterStatus = 'all',
  } = options;

  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const initializedRef = useRef(false);

  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      taqwinDataService.setDatabasePath(TAQWIN_DB_PATH);
      const allSessions = await taqwinDataService.listSessions(limit);
      setSessions(allSessions);
      setLastSync(new Date());
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load sessions';
      setError(errorMsg);
      logger.error('hierarchy', 'Error loading sessions', { error: String(err) });
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    if (autoLoad && !initializedRef.current) {
      initializedRef.current = true;
      loadSessions();
    }
  }, [autoLoad, loadSessions]);

  useEffect(() => {
    if (pollInterval && pollInterval > 0) {
      const interval = setInterval(loadSessions, pollInterval);
      return () => clearInterval(interval);
    }
  }, [pollInterval, loadSessions]);

  const filteredSessions = sessions.filter(session => {
    if (filterStatus === 'all') return true;
    const status = (session as any).status || 'active';
    return status === filterStatus;
  });

  return {
    sessions,
    filteredSessions,
    loading,
    error,
    refresh: loadSessions,
    lastSync,
  };
};
