import { useState, useEffect, useCallback } from 'react';
import { taqwinDataService } from '../services/data/TaqwinDataService';
import { mcpDocumentBridge } from '../services/data/McpDocumentBridge';
import { logger } from '../services/utils/LogService';

interface UseGraphDataOptions {
  enabled?: boolean;
  sessionLimit?: number;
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
  const { enabled = true, sessionLimit = 10000 } = options;

  const [projects, setProjects] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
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
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load graph data';
      setError(message);
      logger.error('graph', 'Failed to load graph data', { error: String(err) });
    } finally {
      setLoading(false);
    }
  }, [sessionLimit]);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, attempt, load]);

  const retry = useCallback(() => {
    setAttempt((a) => a + 1);
  }, []);

  return { projects, sessions, documents, loading, error, retry };
};
