import React, { useEffect, useMemo, useState } from 'react';
import {
  Server,
  FileText,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  XCircle,
  Database as DatabaseIcon,
  Settings,
  Copy,
  LayoutGrid,
  Table2,
} from 'lucide-react';
import { postgresService, OrmDocument, PostgresOperationError } from '../../services/data/DatabaseService';
import { RecordDetailPanel } from './components/RecordDetailPanel';
import { DocumentEditPanel } from './components/DocumentEditPanel';
import { ensurePostgresConnection, DEFAULT_CONFIG } from '../../services/data/PostgresConnectionManager';
import {
  getDocumentSnapshot,
  setDocumentSnapshot,
  invalidateDocumentCache,
  deriveDocTypes,
  mergeDocTypes,
} from '../../services/data/DocumentListCache';
import { usePagination } from '../../hooks/usePagination';
import { usePersistedState } from '../../hooks/usePersistedState';
import { Pagination } from '../../components/ui/core/Pagination';
import { formatDateTime } from '../../utils/datetime';
import { logger } from '../../services/utils/LogService';

interface HealthStatus {
  connected: boolean;
  host: string;
  database: string;
}

type ViewMode = 'grid' | 'table';

const LIST_LIMIT = 500;
const TYPE_COLORS: Record<string, string> = {
  requirement: 'bg-blue-900/30 text-blue-400 border-blue-700',
  design: 'bg-purple-900/30 text-purple-400 border-purple-700',
  note: 'bg-zinc-700/30 text-zinc-400 border-zinc-600',
  form: 'bg-green-900/30 text-green-400 border-green-700',
  specification: 'bg-orange-900/30 text-orange-400 border-orange-700',
  other: 'bg-zinc-700/30 text-zinc-400 border-zinc-600',
};

function extractError(err: unknown): PostgresOperationError | null {
  if (err && typeof err === 'object' && 'phase' in err && 'message' in err) {
    return err as PostgresOperationError;
  }
  return null;
}

function formatErrorForDisplay(err: unknown, fallbackPhase: string): {
  title: string;
  detail: string;
  raw: string;
} {
  const structured = extractError(err);
  if (structured) {
    const target = structured.host
      ? `${structured.host}:${structured.port ?? 6543}/${structured.database ?? '?'}`
      : 'no target recorded';
    return {
      title: `[${structured.phase}] ${structured.message}`,
      detail: `operation=${structured.phase}  target=${target}  user=${structured.user ?? '?'}  at=${structured.at}`,
      raw: JSON.stringify(structured, null, 2),
    };
  }
  const message =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === 'string'
        ? err
        : JSON.stringify(err);
  return {
    title: message,
    detail: `operation=${fallbackPhase}  at=${new Date().toISOString()}`,
    raw: message,
  };
}

function getTypeColor(type: string): string {
  return TYPE_COLORS[type] || TYPE_COLORS.other;
}

export const PostgresDataView: React.FC<{ initialSearch?: string }> = ({ initialSearch }) => {
  const [documents, setDocuments] = useState<OrmDocument[]>([]);
  const [docTypes, setDocTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [error, setError] = useState<{ title: string; detail: string; raw: string } | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<OrmDocument | null>(null);
  const [editingDoc, setEditingDoc] = useState<OrmDocument | null>(null);
  const [searchQuery, setSearchQuery] = useState(initialSearch ?? '');
  const [filterType, setFilterType] = usePersistedState<string>('knez.pg.filterType', 'all');
  const [filterMode, setFilterMode] = usePersistedState<'type' | 'category'>('knez.pg.filterMode', 'type');
  const [connecting, setConnecting] = useState(false);
  const [showConfigDialog, setShowConfigDialog] = useState(false);
  const [viewMode, setViewMode] = usePersistedState<ViewMode>('knez.pg.viewMode', 'grid');
  const [config, setConfig] = useState({ ...DEFAULT_CONFIG });

  const applySnapshot = (docs: OrmDocument[], cached: boolean, at: number | null) => {
    setDocuments(docs);
    setDocTypes(mergeDocTypes(deriveDocTypes(docs), docTypes));
    setFromCache(cached);
    setLastSyncedAt(at);
  };

  const loadDocuments = async (opts: { force?: boolean } = {}) => {
    const snap = getDocumentSnapshot();
    const fresh = snap && Date.now() - snap.at < 60000;

    if (snap && fresh && !opts.force && !initialSearch) {
      applySnapshot(snap.documents, true, snap.at);
      return;
    }

    if (snap && !opts.force && !initialSearch) {
      applySnapshot(snap.documents, true, snap.at);
    }

    setLoading(true);
    setError(null);
    try {
      const docs = await postgresService.listDocuments(LIST_LIMIT);
      setDocumentSnapshot(docs, 'list');
      applySnapshot(docs, false, Date.now());
      setDocTypes((prev) => mergeDocTypes(deriveDocTypes(docs), prev));
    } catch (err: any) {
      logger.error('postgres', 'Failed to load documents', { error: String(err) });
      if (!snap) {
        setError(formatErrorForDisplay(err, 'list'));
      } else {
        applySnapshot(snap.documents, true, snap.at);
        setError(formatErrorForDisplay(err, 'list'));
      }
    } finally {
      setLoading(false);
    }
  };

  const searchWithQuery = async (query: string) => {
    setLoading(true);
    setError(null);
    try {
      const docs = await postgresService.searchDocuments(query, 50);
      setDocumentSnapshot(docs, 'search', query);
      setDocuments(docs);
      setDocTypes((prev) => mergeDocTypes(deriveDocTypes(docs), prev));
      setFromCache(false);
      setLastSyncedAt(Date.now());
    } catch (err: any) {
      logger.error('postgres', 'Search failed', { error: String(err) });
      setError(formatErrorForDisplay(err, 'search'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    initializeConnection();
  }, []);

  const initializeConnection = async () => {
    setConnecting(true);
    setError(null);
    postgresService.clearLastError();
    try {
      const connected = await ensurePostgresConnection(config);
      if (connected) {
        setHealth({
          connected: true,
          host: config.host,
          database: config.database,
        });
        if (initialSearch?.trim()) {
          await searchWithQuery(initialSearch);
        } else {
          await loadDocuments();
        }
      } else {
        const last = postgresService.getLastError();
        const display = last
          ? formatErrorForDisplay(last, 'connect')
          : {
              title: 'Failed to connect to PostgreSQL (no error detail returned)',
              detail: `operation=connect  target=${config.host}:${config.port}/${config.database}  at=${new Date().toISOString()}`,
              raw: JSON.stringify({ config: { ...config, password: '***' } }, null, 2),
            };
        logger.error('postgres', 'Connection failed', { error: display.raw });
        setError(display);
        setHealth({
          connected: false,
          host: config.host,
          database: config.database,
        });
      }
    } catch (err: any) {
      logger.error('postgres', 'Connection error', { error: String(err) });
      setError(formatErrorForDisplay(err, 'connect'));
      setHealth({
        connected: false,
        host: config.host,
        database: config.database,
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleRefresh = async () => {
    invalidateDocumentCache();
    if (searchQuery.trim() && !initialSearch) {
      await searchWithQuery(searchQuery);
    } else {
      await loadDocuments({ force: true });
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      invalidateDocumentCache();
      await loadDocuments({ force: true });
      return;
    }
    await searchWithQuery(searchQuery);
  };

  const copyError = async () => {
    if (!error) return;
    try {
      await navigator.clipboard.writeText(`${error.title}\n${error.detail}\n${error.raw}`);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  const handleViewDocument = async (doc: OrmDocument) => {
    setEditingDoc(null);
    setSelectedDoc(doc);
  };

  const handleEditDocument = (doc: OrmDocument) => {
    setSelectedDoc(null);
    setEditingDoc(doc);
  };

  const handleDocSaved = (updated: OrmDocument) => {
    setDocuments((prev) => prev.map((d) => (d.document_id === updated.document_id ? updated : d)));
    setEditingDoc(updated);
    setDocTypes((prev) => mergeDocTypes(deriveDocTypes([updated]), prev));
    const snap = getDocumentSnapshot();
    if (snap) {
      setDocumentSnapshot(
        snap.documents.map((d) => (d.document_id === updated.document_id ? updated : d)),
        snap.source,
        snap.query
      );
    }
  };

  const filteredDocs = useMemo(() => {
    if (filterType === 'all') return documents;
    if (filterMode === 'category') {
      return documents.filter((d) => (d.category || 'none') === filterType);
    }
    return documents.filter((d) => d.doc_type === filterType);
  }, [documents, filterType, filterMode]);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of documents) {
      if (filterMode === 'category') {
        const t = d.category || 'none';
        counts[t] = (counts[t] || 0) + 1;
      } else {
        const t = d.doc_type || 'other';
        counts[t] = (counts[t] || 0) + 1;
      }
    }
    return counts;
  }, [documents, filterMode]);

  const sidebarTypes = useMemo(() => {
    if (filterMode === 'category') {
      const cats = new Set<string>();
      for (const d of documents) cats.add(d.category || 'none');
      return ['all', ...Array.from(cats).sort()];
    }
    return ['all', ...docTypes];
  }, [filterMode, docTypes, documents]);

  const handleFilterModeChange = (mode: 'type' | 'category') => {
    setFilterMode(mode);
    setFilterType('all');
    pagination.setPage(1);
  };

  const pagination = usePagination({ totalItems: filteredDocs.length, pageSize: 25 });
  const pageDocs = pagination.slice(filteredDocs);

  const getHealthIcon = (connected?: boolean) => {
    if (connected === undefined) return <AlertCircle className="w-4 h-4 text-zinc-500" />;
    if (connected) {
      return <CheckCircle className="w-4 h-4 text-emerald-400" />;
    }
    return <XCircle className="w-4 h-4 text-red-400" />;
  };

  const renderGridCard = (doc: OrmDocument) => (
    <div
      key={doc.document_id}
      onClick={() => handleViewDocument(doc)}
      className="p-4 bg-zinc-800/40 border border-zinc-700/50 rounded-lg hover:bg-zinc-800/60 hover:border-zinc-600 cursor-pointer transition-all duration-200"
    >
      <div className="flex items-start justify-between mb-2">
        <h3 className="font-medium text-zinc-200 flex-1">{doc.title}</h3>
        <div className="flex items-center gap-1.5">
          <span className={`text-xs px-2 py-1 rounded border ${getTypeColor(doc.doc_type)}`}>
            {doc.doc_type}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleEditDocument(doc);
            }}
            className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200"
            title="Edit"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="text-xs text-zinc-400 space-y-1">
        {doc.project_name && <div>Project: {doc.project_name}</div>}
        {doc.purpose && <div>Purpose: {doc.purpose}</div>}
        {doc.session_id && (
          <div className="font-mono">Session: {doc.session_id.slice(0, 8)}...</div>
        )}
        <div>Created: {doc.created_at ? formatDateTime(doc.created_at) : 'N/A'}</div>
      </div>

      {doc.tags && doc.tags.length > 0 && (
        <div className="flex gap-1 flex-wrap mt-2">
          {doc.tags.slice(0, 3).map((tag, idx) => (
            <span key={idx} className="text-xs px-2 py-0.5 bg-zinc-700/50 rounded text-zinc-300">
              #{tag}
            </span>
          ))}
        </div>
      )}

      {doc.is_large && (
        <div className="mt-2 text-xs text-orange-400 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          Large document (stored as file)
        </div>
      )}
    </div>
  );

  const renderTable = () => (
    <div className="border border-zinc-800 rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-zinc-800/50 sticky top-0">
            <tr className="text-left text-xs text-zinc-400">
              <th className="px-3 py-2 font-medium">Title</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Project</th>
              <th className="px-3 py-2 font-medium">Session</th>
              <th className="px-3 py-2 font-medium">Created</th>
              <th className="px-3 py-2 font-medium">Tags</th>
            </tr>
          </thead>
          <tbody>
            {pageDocs.map((doc) => (
              <tr
                key={doc.document_id}
                onClick={() => handleViewDocument(doc)}
                className="border-t border-zinc-800/80 hover:bg-zinc-800/40 cursor-pointer"
              >
                <td className="px-3 py-2 text-zinc-200">
                  <div className="max-w-md truncate" title={doc.title}>
                    {doc.title}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className={`text-xs px-2 py-0.5 rounded border ${getTypeColor(doc.doc_type)}`}>
                      {doc.doc_type}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEditDocument(doc);
                      }}
                      className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200"
                      title="Edit"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                  </div>
                </td>
                <td className="px-3 py-2 text-zinc-400 max-w-[140px] truncate">
                  {doc.project_name || '—'}
                </td>
                <td className="px-3 py-2 text-zinc-500 font-mono text-xs">
                  {doc.session_id ? `${doc.session_id.slice(0, 8)}…` : '—'}
                </td>
                <td className="px-3 py-2 text-zinc-400 whitespace-nowrap">
                  {doc.created_at ? formatDateTime(doc.created_at) : 'N/A'}
                </td>
                <td className="px-3 py-2">
                  <div className="flex gap-1 flex-wrap max-w-[160px]">
                    {(doc.tags || []).slice(0, 2).map((tag, idx) => (
                      <span key={idx} className="text-[10px] px-1.5 py-0.5 bg-zinc-700/50 rounded text-zinc-300">
                        #{tag}
                      </span>
                    ))}
                    {(doc.tags || []).length > 2 && (
                      <span className="text-[10px] text-zinc-500">+{doc.tags!.length - 2}</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={pagination.page}
        totalPages={pagination.totalPages}
        totalItems={pagination.totalItems}
        pageSize={pagination.pageSize}
        onPageChange={pagination.setPage}
        onPageSizeChange={pagination.setPageSize}
      />
    </div>
  );

  return (
    <div className="flex h-full">
      {/* Sidebar - Filters & Health */}
      <div className="w-64 border-r border-zinc-800 bg-zinc-900/30 overflow-y-auto">
        <div className="p-4">
          {/* Health Status */}
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-300 mb-3 flex items-center gap-2">
              <Server className="w-4 h-4" />
              Connection Status
            </h3>
            {health ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-2 bg-zinc-800/30 rounded">
                  <span className="text-zinc-400">Status</span>
                  {getHealthIcon(health.connected)}
                </div>
                <div className="p-2 bg-zinc-800/30 rounded space-y-1">
                  <div className="text-zinc-400">Host:</div>
                  <div className="text-zinc-300 font-mono text-[10px] break-all">
                    {health.host}:{config.port}
                  </div>
                </div>
                <div className="p-2 bg-zinc-800/30 rounded space-y-1">
                  <div className="text-zinc-400">Database:</div>
                  <div className="text-zinc-300 font-mono">{health.database}</div>
                </div>
                {lastSyncedAt !== null && (
                  <div className="p-2 bg-zinc-800/30 rounded space-y-1">
                    <div className="text-zinc-400">Last sync:</div>
                    <div className="text-zinc-300 font-mono text-[10px]">
                      {new Date(lastSyncedAt).toLocaleTimeString()}
                      {fromCache ? ' (cached)' : ''}
                    </div>
                  </div>
                )}
                <div className="mt-2 text-center">
                  <span
                    className={`text-xs px-2 py-1 rounded ${
                      health.connected
                        ? 'bg-emerald-900/30 text-emerald-400'
                        : 'bg-red-900/30 text-red-400'
                    }`}
                  >
                    {health.connected ? 'Connected' : 'Disconnected'}
                  </span>
                </div>
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={() => setShowConfigDialog(true)}
                    className="flex-1 px-2 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded text-xs text-zinc-300 transition-colors flex items-center justify-center gap-1"
                  >
                    <Settings className="w-3 h-3" />
                    Edit
                  </button>
                  {!health.connected && (
                    <button
                      onClick={initializeConnection}
                      className="flex-1 px-2 py-1.5 bg-emerald-900/40 hover:bg-emerald-900/60 border border-emerald-700 rounded text-xs text-emerald-200 transition-colors"
                    >
                      Connect
                    </button>
                  )}
                </div>
              </div>
            ) : connecting ? (
              <div className="text-xs text-zinc-500 text-center py-2">Connecting...</div>
            ) : (
              <div className="text-xs text-zinc-500 text-center py-2">
                <button
                  onClick={() => setShowConfigDialog(true)}
                  className="text-blue-400 hover:text-blue-300"
                >
                  Configure Connection
                </button>
              </div>
            )}
          </div>

          {/* Filter mode switch [type|category] */}
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-zinc-300 mb-2">Filter by</h3>
            <div className="flex bg-zinc-800 rounded-lg p-0.5 border border-zinc-700">
              <button
                onClick={() => handleFilterModeChange('type')}
                className={`flex-1 px-2 py-1.5 rounded text-xs transition-colors ${
                  filterMode === 'type'
                    ? 'bg-zinc-700 text-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Type
              </button>
              <button
                onClick={() => handleFilterModeChange('category')}
                className={`flex-1 px-2 py-1.5 rounded text-xs transition-colors ${
                  filterMode === 'category'
                    ? 'bg-zinc-700 text-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Category
              </button>
            </div>
          </div>

          {/* Type/Category Filters — derived from fetched documents, cached */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-300 mb-3">
              Document {filterMode === 'type' ? 'Type' : 'Category'}
            </h3>
            <div className="space-y-1">
              {sidebarTypes.map((type) => (
                <button
                  key={type}
                  onClick={() => {
                    setFilterType(type);
                    pagination.setPage(1);
                  }}
                  className={`
                    w-full text-left px-3 py-2 rounded text-sm transition-colors
                    ${
                      filterType === type
                        ? 'bg-blue-900/30 text-blue-200 border border-blue-700'
                        : 'text-zinc-400 hover:bg-zinc-800/50 border border-transparent'
                    }
                  `}
                >
                  {type}
                  {type !== 'all' && (
                    <span className="text-xs ml-2 opacity-60">
                      ({typeCounts[type] || 0})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header with Search + View Toggle */}
        <div className="px-6 py-3 border-b border-zinc-800 bg-zinc-900/20">
          <div className="flex items-center gap-3">
            <div className="flex-1 flex gap-2">
              <input
                type="text"
                placeholder="Search documents (semantic search)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="flex-1 px-4 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-zinc-200 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
              <button
                onClick={handleSearch}
                disabled={loading}
                className="px-4 py-2 bg-blue-900 text-blue-100 rounded-lg hover:bg-blue-800 disabled:opacity-50 flex items-center gap-2"
              >
                <Search className="w-4 h-4" />
                Search
              </button>
            </div>

            {/* Grid | Table toggle */}
            <div className="flex bg-zinc-800 rounded-lg p-0.5 border border-zinc-700">
              <button
                onClick={() => setViewMode('grid')}
                className={`px-2.5 py-1.5 rounded text-xs flex items-center gap-1 transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-zinc-700 text-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
                title="Grid view"
              >
                <LayoutGrid className="w-4 h-4" />
                Grid
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1.5 rounded text-xs flex items-center gap-1 transition-colors ${
                  viewMode === 'table'
                    ? 'bg-zinc-700 text-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
                title="Table view"
              >
                <Table2 className="w-4 h-4" />
                Table
              </button>
            </div>

            <button
              onClick={handleRefresh}
              disabled={loading}
              className="p-2 hover:bg-zinc-800 rounded-lg transition-colors"
              title="Refresh (busts cache)"
            >
              <RefreshCw className={`w-5 h-5 text-zinc-400 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Document List */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col">
          {error && (
            <div className="p-4 bg-red-900/20 border border-red-800 rounded-lg mb-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 text-red-300 min-w-0">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-medium break-all">{error.title}</div>
                    <div className="text-xs text-red-400/80 font-mono mt-1 break-all">
                      {error.detail}
                    </div>
                  </div>
                </div>
                <button
                  onClick={copyError}
                  title="Copy debug details"
                  className="p-1.5 shrink-0 bg-red-900/40 hover:bg-red-900/60 border border-red-800 rounded text-red-300"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
              <details className="text-xs">
                <summary className="text-red-400/70 cursor-pointer select-none">Raw error</summary>
                <pre className="mt-2 p-2 bg-black/40 border border-red-900/50 rounded text-red-200/90 overflow-x-auto whitespace-pre-wrap break-all">
                  {error.raw}
                </pre>
              </details>
            </div>
          )}

          {loading && documents.length === 0 ? (
            <div className="flex items-center justify-center h-32">
              <RefreshCw className="w-6 h-6 animate-spin text-zinc-500" />
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="text-center py-12 text-zinc-500">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
              No documents found
            </div>
          ) : viewMode === 'table' ? (
            renderTable()
          ) : (
            <>
              <div className="grid gap-3 content-start">
                {pageDocs.map(renderGridCard)}
              </div>
              <div className="mt-auto pt-3">
                <Pagination
                  page={pagination.page}
                  totalPages={pagination.totalPages}
                  totalItems={pagination.totalItems}
                  pageSize={pagination.pageSize}
                  onPageChange={pagination.setPage}
                  onPageSizeChange={pagination.setPageSize}
                  className="border-t-0 bg-transparent px-0"
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Detail / Edit Panel */}
      {selectedDoc && !editingDoc && (
        <RecordDetailPanel
          record={selectedDoc}
          tableName="documents"
          onClose={() => setSelectedDoc(null)}
          onEdit={() => handleEditDocument(selectedDoc)}
        />
      )}

      {editingDoc && (
        <DocumentEditPanel
          record={editingDoc}
          onClose={() => setEditingDoc(null)}
          onSaved={handleDocSaved}
        />
      )}

      {/* Config Dialog */}
      {showConfigDialog && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-zinc-900 border border-zinc-700 rounded-lg w-full max-w-2xl p-6 mx-4">
            <h3 className="text-lg font-semibold text-zinc-200 mb-4 flex items-center gap-2">
              <DatabaseIcon className="w-5 h-5" />
              PostgreSQL Connection
            </h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Host</label>
                <input
                  type="text"
                  value={config.host}
                  onChange={(e) => setConfig({ ...config, host: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Port</label>
                  <input
                    type="number"
                    value={config.port}
                    onChange={(e) => setConfig({ ...config, port: parseInt(e.target.value) || 6543 })}
                    className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Database</label>
                  <input
                    type="text"
                    value={config.database}
                    onChange={(e) => setConfig({ ...config, database: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1">User</label>
                <input
                  type="text"
                  value={config.user}
                  onChange={(e) => setConfig({ ...config, user: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Password</label>
                <input
                  type="password"
                  value={config.password}
                  onChange={(e) => setConfig({ ...config, password: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setShowConfigDialog(false)}
                className="px-4 py-2 bg-zinc-800 text-zinc-300 rounded hover:bg-zinc-700 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowConfigDialog(false);
                  invalidateDocumentCache();
                  initializeConnection();
                }}
                className="px-4 py-2 bg-emerald-900 text-emerald-100 rounded hover:bg-emerald-800 transition-colors flex items-center gap-2"
              >
                <Server className="w-4 h-4" />
                Connect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
