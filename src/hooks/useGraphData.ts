import { useState, useEffect, useCallback, useRef } from 'react';
import { taqwinDataService } from '../services/data/TaqwinDataService';
import { mcpDocumentBridge } from '../services/data/McpDocumentBridge';
import { logger } from '../services/utils/LogService';

const CACHE_TTL_MS = 60000;

interface GraphCacheEntry {
  at: number;
  projects: any[];
  sessions: any[];
  documents: any[];
}

const graphCache = new Map<number, GraphCacheEntry>();

interface UseGraphDataOptions {
  enabled?: boolean;
  sessionLimit?: number;
  refreshSignal?: number;
}

interface UseGraphDataReturn {
  projects: any[];
  sessions: any[];
  documents: any[];
  loading: boolean;
  error: string | null;
  retry: () => void;
}

export const useGraphData = (options: UseGraphDataOptions = {}): UseGraphDataReturn => {
  const { enabled = true, sessionLimit = 10000, refreshSignal = 0 } = options;

  const [projects, setProjects] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const forceRef = useRef(false);

  const load = useCallback(async () => {
    const cached = graphCache.get(sessionLimit);
    const fresh = cached && Date.now() - cached.at < CACHE_TTL_MS;
    if (cached && (fresh || !forceRef.current)) {
      setProjects(cached.projects);
      setSessions(cached.sessions);
      setDocuments(cached.documents);
      if (fresh && !forceRef.current) return;
    }
    forceRef.current = false;
    setLoading(true);
    setError(null);
    try {
      const [hierarchy, sessionList, docs] = await Promise.all([
        taqwinDataService.getProjectHierarchy(),
        taqwinDataService.listSessions(sessionLimit),
        mcpDocumentBridge.listAllDocuments().catch(() => [] as any[]),
      ]);
      setProjects(hierarchy);
      setSessions(sessionList);
      setDocuments(docs);
      graphCache.set(sessionLimit, { at: Date.now(), projects: hierarchy, sessions: sessionList, documents: docs });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load graph data';
      if (!cached) {
        setError(message);
      } else {
        logger.warn('graph', 'Graph refresh failed, showing cached data', { error: String(err) });
      }
      logger.error('graph', 'Failed to load graph data', { error: String(err) });
    } finally {
      setLoading(false);
    }
  }, [sessionLimit]);

  useEffect(() => {
    if (enabled) {
      if (refreshSignal > 0) forceRef.current = true;
      load();
    }
  }, [enabled, attempt, refreshSignal, load]);

  const retry = useCallback(() => {
    forceRef.current = true;
    setAttempt((a) => a + 1);
  }, []);

  return { projects, sessions, documents, loading, error, retry };
};
