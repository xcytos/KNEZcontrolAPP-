import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Activity, GitBranch, Loader, RefreshCw, Bell, BellOff, FileText, Bookmark, Database, Eye, EyeOff, Link2, Search, FolderOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { taqwinDataService, SessionListItem } from '../../services/data/TaqwinDataService';
import { TAQWIN_DB_PATH } from '../../config/taqwinConfig';
import { ViewManager } from '../viewer/ViewManager';
import { getSessionStatusIcon, getSessionStatusColor } from '../../utils/status';
import { getTimeAgo } from '../../utils/datetime';
import { logger } from '../../services/utils/LogService';
import { colors } from '../../design/tokens';
import { useNodeDetail } from '../fullviewer/NodeDetailContext';

interface ActiveSessionsPanelProps {
  currentSessionId?: string;
  currentProjectId?: string;
  onSessionClick?: (sessionId: string, projectId?: string) => void;
  /** When set, each row gets a one-click "assign to playground View" action. */
  onAssignSession?: (sessionId: string, projectId?: string, sessionName?: string) => void;
  /** P-044: extra controls in the panel header (e.g. the split-pane
   *  collapse arrow — the wrapper's duplicate Sessions header was removed). */
  headerActions?: React.ReactNode;
}

interface ActivityEvent {
  id: string;
  sessionId: string;
  sessionName: string;
  type: 'checkpoint' | 'event' | 'document';
  title: string;
  description?: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

export const ActiveSessionsPanel: React.FC<ActiveSessionsPanelProps> = ({
  currentSessionId,
  onSessionClick,
  onAssignSession,
  headerActions,
}) => {
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'paused'>('active');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterProject, setFilterProject] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(50);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  // P-066: dashboard session rows feed the SAME detail sidebar as the graph
  // and hierarchy list — one selection context for every surface.
  const { toggleDetail } = useNodeDetail();

  // Sessions already referenced by a saved playground View (canonical UUID or display id)
  const assignedSessionIds = useRef<Set<string>>(new Set());
  const refreshAssigned = () => {
    assignedSessionIds.current = new Set(
      ViewManager.getAll().flatMap(v => [v.sessionId?.toLowerCase(), v.sessionDisplayId?.toLowerCase()].filter(Boolean) as string[]),
    );
  };
  useEffect(() => {
    refreshAssigned();
  }, []);
  
  // Monitoring state
  const [monitoredSessions, setMonitoredSessions] = useState<Set<string>>(new Set());
  const [activityFeed, setActivityFeed] = useState<ActivityEvent[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const monitoredRef = useRef(monitoredSessions);
  monitoredRef.current = monitoredSessions;
  const [clickedId, setClickedId] = useState<string | null>(null);
  const [activityScope, setActivityScope] = useState<'all' | 'selected'>('all');
  // P-049: collapsed state persists — a panel remount can't silently
  // re-expand the feed ("doesn't stay collapsed").
  const [activityCollapsed, setActivityCollapsed] = useState(() => {
    try {
      return localStorage.getItem('knez.activityFeed.collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleActivityFeed = () => {
    const next = !activityCollapsed;
    try {
      localStorage.setItem('knez.activityFeed.collapsed', next ? '1' : '0');
    } catch {
      // storage unavailable — state still applies for this mount
    }
    setActivityCollapsed(next);
  };
  // Refs mirror latest values so the 10s interval never reads stale closures
  const activityScopeRef = useRef(activityScope);
  activityScopeRef.current = activityScope;
  const currentSessionIdRef = useRef(currentSessionId);
  currentSessionIdRef.current = currentSessionId;
  // Mirror the latest loadActivityFeed so the mount-time interval never
  // calls a closure over the initial empty `sessions` array (T-DASH-01)
  const loadActivityFeedRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    loadSessions();
    const interval = setInterval(() => {
      loadSessions();
      if (monitoredRef.current.size > 0 || (activityScopeRef.current === 'selected' && currentSessionIdRef.current)) {
        loadActivityFeedRef.current?.();
      }
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const loadSessions = async () => {
    try {
      setError(null);
      taqwinDataService.setDatabasePath(TAQWIN_DB_PATH);

      const allSessions = await taqwinDataService.listSessions(1000);
      setSessions(allSessions);

      // Auto-monitor active sessions ONLY until the user's first manual
      // selection lands — reading the ref (not stale state) prevents the
      // poll cycle from re-monitoring sessions the user un-monitored.
      if (monitoredRef.current.size === 0) {
        const activeSessions = allSessions
          .filter(s => (s as any).status === 'active')
          .slice(0, 3)
          .map(s => s.session_id || s.id);
        setMonitoredSessions(new Set(activeSessions));
      }
    } catch (err) {
      logger.error('activity_panel', 'Error loading sessions', { error: String(err) });
      setError(err instanceof Error ? err.message : 'Failed to load sessions');
    }
  };

  const loadActivityFeed = async () => {
    const scope = activityScopeRef.current;
    const currentId = currentSessionIdRef.current;
    const sessionIds = scope === 'selected' && currentId
      ? [currentId]
      : Array.from(monitoredRef.current);
    if (sessionIds.length === 0) return;
    
    try {
      setLoadingActivity(true);
      const allEvents: ActivityEvent[] = [];
      
      for (const sessionId of sessionIds) {
        const session = sessions.find(s => (s.session_id || s.id) === sessionId);
        if (!session) continue;
        
        try {
          const hierarchy = await taqwinDataService.getSessionHierarchy(sessionId);
          
          // Add checkpoint events
          if (hierarchy.checkpoints) {
            hierarchy.checkpoints.forEach((cp: any) => {
              allEvents.push({
                id: `cp-${cp.checkpoint_id}`,
                sessionId,
                sessionName: session.name || session.display_id,
                type: 'checkpoint',
                title: cp.title || 'Checkpoint',
                description: cp.summary || cp.context?.summary,
                timestamp: cp.created_at,
                metadata: {
                  checkpoint_id: cp.checkpoint_id,
                  learned_memories: cp.learned_memories?.length || 0,
                  decisions: cp.decisions?.length || 0,
                },
              });
            });
          }
          
          // Add dev events
          if (hierarchy.events) {
            hierarchy.events.forEach((evt: any) => {
              const rawData = typeof evt.event_data === 'string'
                ? (() => { try { return JSON.parse(evt.event_data); } catch { return null; } })()
                : evt.event_data;
              const eventData = rawData || {};
              
              allEvents.push({
                id: `evt-${evt.event_id}`,
                sessionId,
                sessionName: session.name || session.display_id,
                type: 'event',
                title: eventData.trigger || 'Dev Event',
                description: `${eventData.files?.length || 0} files modified`,
                timestamp: evt.created_at,
                metadata: {
                  event_id: evt.event_id,
                  files: eventData.files?.map((f: any) => f.file) || [],
                },
              });
            });
          }
          
          // Add document events
          if (hierarchy.documents) {
            hierarchy.documents.forEach((doc: any) => {
              allEvents.push({
                id: `doc-${doc.document_id}`,
                sessionId,
                sessionName: session.name || session.display_id,
                type: 'document',
                title: doc.title,
                description: doc.doc_type,
                timestamp: doc.created_at,
                metadata: {
                  document_id: doc.document_id,
                  doc_type: doc.doc_type,
                },
              });
            });
          }
        } catch (err) {
          logger.error('activity_panel', 'Error loading activity for session', { sessionId, error: String(err) });
        }
      }
      
      // Sort by timestamp descending (newest first)
      allEvents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      setActivityFeed(allEvents.slice(0, 50)); // Keep last 50 events
    } catch (err) {
      logger.error('activity_panel', 'Error loading activity feed', { error: String(err) });
    } finally {
      setLoadingActivity(false);
    }
  };
  loadActivityFeedRef.current = loadActivityFeed;

  const toggleMonitor = (sessionId: string) => {
    setMonitoredSessions(prev => {
      const newSet = new Set(prev);
      if (newSet.has(sessionId)) {
        newSet.delete(sessionId);
      } else {
        newSet.add(sessionId);
      }
      return newSet;
    });
  };

  // Most-recently-active first: TAQWIN bumps sessions.updated_at on every tool/MCP call,
  // so this surfaces sessions with fresh activity (e.g. one that just ran an MCP command).
  const uniqueProjects = useMemo(() => {
    const projectMap = new Map<string, number>();
    sessions.forEach(s => {
      if (s.project_id) {
        projectMap.set(s.project_id, (projectMap.get(s.project_id) || 0) + 1);
      }
    });
    return Array.from(projectMap.entries()).sort((a, b) => b[1] - a[1]);
  }, [sessions]);

  const filteredSessions = sessions.filter(session => {
    const status = (session as any).status || 'active';
    if (filterStatus !== 'all' && status !== filterStatus) return false;
    if (filterProject !== 'all' && session.project_id !== filterProject) return false;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const name = (session.name || '').toLowerCase();
      const displayId = (session.display_id || '').toLowerCase();
      const sessionId = (session.session_id || session.id || '').toLowerCase();
      if (!name.includes(term) && !displayId.includes(term) && !sessionId.includes(term)) return false;
    }
    return true;
  }).sort((a, b) => {
    const ta = new Date((a as any).updated_at || a.created_at || 0).getTime() || 0;
    const tb = new Date((b as any).updated_at || b.created_at || 0).getTime() || 0;
    return tb - ta;
  });

  useEffect(() => {
    setVisibleCount(50);
  }, [filterStatus, filterProject, searchTerm, sessions.length]);

  useEffect(() => {
    const el = listEndRef.current;
    if (!el) return;
    if (visibleCount >= filteredSessions.length) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setVisibleCount((c) => Math.min(c + 50, filteredSessions.length));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, filteredSessions.length]);

  const visibleSessions = filteredSessions.slice(0, visibleCount);

  /** Live-activity tier from updated_at recency (drives the pulsing dot). */
  const getActivityTier = (session: SessionListItem): 'live' | 'recent' | 'quiet' => {
    const ts = new Date((session as any).updated_at || session.created_at || 0).getTime();
    if (!ts) return 'quiet';
    const mins = (Date.now() - ts) / 60000;
    if (mins < 5) return 'live';
    if (mins < 60) return 'recent';
    return 'quiet';
  };

  const getActivityIcon = (type: ActivityEvent['type']) => {
    switch (type) {
      case 'checkpoint':
        return <Bookmark className="w-4 h-4 text-blue-400" />;
      case 'event':
        return <Activity className="w-4 h-4 text-purple-400" />;
      case 'document':
        return <FileText className="w-4 h-4 text-cyan-400" />;
    }
  };

  const getActivityColor = (type: ActivityEvent['type']) => {
    switch (type) {
      case 'checkpoint':
        return 'border-blue-700 bg-blue-900/10';
      case 'event':
        return 'border-purple-700 bg-purple-900/10';
      case 'document':
        return 'border-cyan-700 bg-cyan-900/10';
    }
  };

  return (
    <div className={`flex flex-col h-full ${colors.bg.primary}`}>
      {/* Top: Sessions List - Takes all available space */}
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        {/* Header */}
        <div className={`flex items-center justify-between px-2 py-1.5 border-b ${colors.border.default}`}>
          <h3 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
            <Activity className="w-3 h-3 text-green-400" />
            Sessions
            <span className="text-[9px] font-normal text-zinc-500">({filteredSessions.length})</span>
          </h3>
          <div className="flex items-center gap-1">
            {headerActions}
            <button
              onClick={loadSessions}
              className="p-1 bg-zinc-800 hover:bg-zinc-700 rounded text-zinc-300 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Filters Section */}
        <div className="px-2 py-1.5 space-y-1.5 border-b border-zinc-800">
          {/* Status Filter */}
          <div className="flex gap-1">
            {(['all', 'active', 'paused'] as const).map((status) => (
              <button
                key={status}
                onClick={() => setFilterStatus(status)}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-all ${
                  filterStatus === status
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                }`}
              >
                {status.charAt(0).toUpperCase() + status.slice(1)}
                <span className="ml-1 px-1 py-0.5 rounded bg-zinc-900/50 text-[8px]">
                  {status === 'all'
                    ? sessions.length
                    : sessions.filter(s => (s as any).status === status).length}
                </span>
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-zinc-500" />
            <input
              type="text"
              placeholder="Search sessions..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-5 pr-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-[10px] text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Project Filter */}
          {uniqueProjects.length > 0 && (
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              <button
                onClick={() => setFilterProject('all')}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-all flex-shrink-0 ${
                  filterProject === 'all'
                    ? 'bg-purple-600 text-white'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                }`}
              >
                <FolderOpen className="w-2 h-2 inline mr-0.5" />
                All
              </button>
              {uniqueProjects.map(([projectId, count]) => (
                <button
                  key={projectId}
                  onClick={() => setFilterProject(filterProject === projectId ? 'all' : projectId)}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-all flex-shrink-0 max-w-[100px] truncate ${
                    filterProject === projectId
                      ? 'bg-purple-600 text-white'
                      : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                  }`}
                  title={projectId}
                >
                  <GitBranch className="w-2 h-2 inline mr-0.5" />
                  {projectId}
                  <span className="ml-0.5 text-[8px] opacity-70">{count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Error State */}
        {error && (
          <div className="mx-2 mt-1.5 p-2 bg-red-900/20 border border-red-800 rounded text-red-300 text-[10px]">
            {error}
          </div>
        )}

        {/* Sessions List - Scrollable */}
        {!error && (
          <div className="flex-1 overflow-y-auto px-2 py-1 space-y-1">
            {filteredSessions.length === 0 ? (
              <div className="text-center py-6 text-zinc-500 text-[10px]">
                {searchTerm || filterProject !== 'all'
                  ? 'No matching sessions'
                  : `No ${filterStatus !== 'all' && filterStatus} sessions`}
              </div>
            ) : (
              visibleSessions.map((session) => {
                const sessionId = session.session_id || session.id;
                const status = (session as any).status || 'active';
                const isCurrent = sessionId === currentSessionId;
                const isMonitored = monitoredSessions.has(sessionId);
                const isAssigned =
                  assignedSessionIds.current.has(sessionId.toLowerCase()) ||
                  assignedSessionIds.current.has(session.display_id?.toLowerCase());
                const activityTier = getActivityTier(session);
                const showDetail = () =>
                  toggleDetail({
                    kind: 'session',
                    id: `session:${sessionId}`,
                    source: 'dashboard',
                    title: session.display_id || session.name || sessionId,
                    data: { session },
                  });

                return (
                  <div
                    key={sessionId}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open session ${session.name || 'Unnamed Session'}`}
                    onClick={() => {
                      logger.info('activity_panel', 'Session clicked', { sessionId, projectId: session.project_id });
                      setClickedId(sessionId);
                      // P-074: single click SELECTS only (ring + session
                      // context) — the detail panel opens on DOUBLE click,
                      // the same rule as the relationship graph (checklist B).
                      onSessionClick?.(sessionId, session.project_id);
                    }}
                    onDoubleClick={(e) => {
                      // Nested action buttons (monitor toggle …) keep their
                      // own single-click handlers — never open the panel.
                      if ((e.target as HTMLElement).closest('button')) return;
                      showDetail();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        // Keyboard activation opens directly (there is no
                        // double-Enter) — full activation on one press.
                        e.preventDefault();
                        logger.info('activity_panel', 'Session clicked', { sessionId, projectId: session.project_id });
                        setClickedId(sessionId);
                        showDetail();
                        onSessionClick?.(sessionId, session.project_id);
                      }
                    }}
                    className={`p-1.5 rounded border transition-all cursor-pointer ${
                      // P-078/P-079: SELECTED = the WHOLE block is blue.
                      // The status classes (border-* bg-*-900/10) used to
                      // compete with — and visually drown — the selection
                      // blue at 10% opacity, so the selected state REPLACES
                      // them entirely with a solid blue block. The amber
                      // "Selected" label is gone.
                      isCurrent
                        ? 'border-blue-400/70 bg-blue-600/80 ring-2 ring-blue-300/60 shadow-md'
                        : `${getSessionStatusColor(status)}${
                            clickedId === sessionId ? ' ring-2 ring-blue-500 bg-blue-950/20' : ''
                          }`
                    } ${isMonitored ? 'ring-1 ring-green-500' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        {getSessionStatusIcon(status)}
                        <div className="flex-1 min-w-0">
                          {/* P-080: contrast-aware text — white/light-blue on
                              the selected blue block, original zinc elsewhere */}
                          <div className={`text-[11px] font-medium truncate leading-tight flex items-center gap-1 ${isCurrent ? 'text-white' : 'text-zinc-100'}`}>
                            <span className="truncate">{session.name || 'Unnamed Session'}</span>
                            {activityTier === 'live' && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse flex-shrink-0"
                                title="Activity in the last 5 minutes"
                              />
                            )}
                            {activityTier === 'recent' && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-yellow-500/70 flex-shrink-0"
                                title="Activity in the last hour"
                              />
                            )}
                          </div>
                          <div className={`text-[9px] font-mono leading-tight ${isCurrent ? 'text-blue-100' : 'text-zinc-500'}`}>
                            {session.display_id}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        {isAssigned && (
                          <span className="px-1 py-0.5 bg-cyan-900/40 text-cyan-300 text-[8px] rounded-full">
                            In View
                          </span>
                        )}
                        {onAssignSession && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onAssignSession(sessionId, session.project_id, session.name);
                            }}
                            className="p-0.5 rounded bg-zinc-800 text-zinc-400 hover:bg-blue-900/50 hover:text-blue-300 transition-all"
                            title="Assign to View"
                          >
                            <Link2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleMonitor(sessionId); }}
                          className={`p-0.5 rounded transition-all ${
                            isMonitored
                              ? 'bg-green-900/40 text-green-400 hover:bg-green-900/60'
                              : 'bg-zinc-800 text-zinc-500 hover:bg-zinc-700 hover:text-zinc-300'
                          }`}
                          title={isMonitored ? 'Stop monitoring' : 'Start monitoring'}
                        >
                          {isMonitored ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-0.5">
                      {session.project_id && (
                        <div className={`flex items-center gap-1 text-[9px] truncate ${isCurrent ? 'text-blue-100' : 'text-zinc-500'}`}>
                          <GitBranch className="w-2 h-2 flex-shrink-0" />
                          <span className="truncate">{session.project_id}</span>
                        </div>
                      )}
                      <span className={`text-[8px] ml-auto ${isCurrent ? 'text-blue-200/90' : 'text-zinc-600'}`}>
                        {getTimeAgo((session as any).updated_at || (session as any).created_at || '')}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
            {filteredSessions.length > visibleSessions.length && (
              <div ref={listEndRef} className="py-2 text-center text-[9px] text-zinc-600">
                Showing {visibleSessions.length} of {filteredSessions.length} sessions — scroll for more
              </div>
            )}
            {filteredSessions.length <= visibleSessions.length && filteredSessions.length > 50 && (
              <div className="py-2 text-center text-[9px] text-zinc-600">
                Showing all {filteredSessions.length} sessions
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom: Activity Feed - Fixed at bottom, collapsible.
          P-049 root cause of the dead arrow: the chevron lived inside the
          stopPropagation cluster of the OUTER toggle button, so clicking it
          never reached the handler. Header + chevron are now sibling
          buttons, and the collapsed state persists to localStorage so any
          panel remount can't silently re-expand the feed. */}
      <div className={`flex-shrink-0 border-t border-zinc-800 ${activityCollapsed ? '' : 'max-h-[45%] flex flex-col'}`}>
        <div className="flex items-center justify-between w-full px-2 py-1.5 hover:bg-zinc-900/30 transition-colors">
          <button
            onClick={toggleActivityFeed}
            aria-expanded={!activityCollapsed}
            className="flex items-center gap-1.5 min-w-0 text-left"
            title={activityCollapsed ? 'Expand activity feed' : 'Collapse activity feed'}
          >
            <h3 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
              <Bell className="w-3 h-3 text-purple-400" />
              Activity
              {monitoredSessions.size > 0 && (
                <span className="px-1 py-0.5 bg-purple-900/30 text-purple-300 text-[8px] rounded-full">
                  {monitoredSessions.size} watched
                </span>
              )}
            </h3>
          </button>
          <div className="flex items-center gap-1">
            {!activityCollapsed && currentSessionId && (
              <div className="flex gap-0.5 bg-zinc-800 rounded p-0.5">
                <button
                  onClick={() => { setActivityScope('all'); loadActivityFeed(); }}
                  className={`px-1.5 py-0.5 text-[9px] rounded transition-all ${
                    activityScope === 'all' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => { setActivityScope('selected'); loadActivityFeed(); }}
                  className={`px-1.5 py-0.5 text-[9px] rounded transition-all ${
                    activityScope === 'selected' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Selected
                </button>
              </div>
            )}
            {!activityCollapsed && (
              <button
                onClick={loadActivityFeed}
                disabled={loadingActivity || (activityScope === 'selected' ? !currentSessionId : monitoredSessions.size === 0)}
                className="p-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 rounded text-zinc-300 transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${loadingActivity ? 'animate-spin' : ''}`} />
              </button>
            )}
            {activityCollapsed ? (
              <button
                onClick={toggleActivityFeed}
                className="p-1 rounded hover:bg-zinc-800 transition-colors"
                title="Expand activity feed"
                aria-label="Expand activity feed"
                aria-expanded={false}
              >
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </button>
            ) : (
              <button
                onClick={toggleActivityFeed}
                className="p-1 rounded hover:bg-zinc-800 transition-colors"
                title="Collapse activity feed"
                aria-label="Collapse activity feed"
                aria-expanded={true}
              >
                <ChevronUp className="w-3 h-3 text-zinc-400" />
              </button>
            )}
          </div>
        </div>

        {/* Activity Content - Only when expanded */}
        {!activityCollapsed && (
          <>
            {monitoredSessions.size === 0 && !(activityScope === 'selected' && currentSessionId) ? (
              <div className="flex-1 flex items-center justify-center px-2 py-4">
                <div className="text-center text-zinc-500">
                  <BellOff className="w-5 h-5 mx-auto mb-1 opacity-50" />
                  <p className="text-[10px]">{currentSessionId ? 'No activity' : 'No sessions monitored'}</p>
                  <p className="text-[9px] mt-0.5 text-zinc-600">Click eye icon to monitor</p>
                </div>
              </div>
            ) : loadingActivity ? (
              <div className="flex items-center justify-center py-4 text-zinc-400 text-[10px]">
                <Loader className="w-3 h-3 animate-spin mr-1" />
                Loading...
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto px-2 py-1 space-y-1">
                {activityFeed.length === 0 ? (
                  <div className="text-center py-4 text-zinc-500 text-[10px]">
                    No activity yet
                  </div>
                ) : (
                  activityFeed.map((event) => (
                    <div
                      key={event.id}
                      className={`p-1.5 rounded border ${getActivityColor(event.type)} hover:bg-zinc-900/30 transition-all cursor-pointer`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex items-start gap-1.5 flex-1 min-w-0">
                          {getActivityIcon(event.type)}
                          <div className="flex-1 min-w-0">
                            <div className="text-[11px] font-medium text-zinc-100 truncate leading-tight">
                              {event.title}
                            </div>
                            <div className="text-[9px] text-zinc-500 truncate leading-tight">
                              {event.sessionName}
                            </div>
                          </div>
                        </div>
                        <span className={`px-1 py-0.5 text-[8px] rounded-full flex-shrink-0 ${
                          event.type === 'checkpoint' ? 'bg-blue-900/40 text-blue-300' :
                          event.type === 'event' ? 'bg-purple-900/40 text-purple-300' :
                          'bg-cyan-900/40 text-cyan-300'
                        }`}>
                          {event.type}
                        </span>
                      </div>

                      {event.description && (
                        <p className="text-[10px] text-zinc-400 mt-1 truncate">{event.description}</p>
                      )}

                      <div className="flex items-center justify-between mt-0.5">
                        <div className="flex items-center gap-2 text-[9px] text-zinc-600">
                          {event.type === 'checkpoint' && event.metadata && (
                            <>
                              {event.metadata.learned_memories > 0 && (
                                <span className="flex items-center gap-0.5">
                                  <Database className="w-2 h-2" />
                                  {event.metadata.learned_memories}
                                </span>
                              )}
                              {event.metadata.decisions > 0 && (
                                <span>{event.metadata.decisions} dec</span>
                              )}
                            </>
                          )}
                          {event.type === 'event' && event.metadata?.files && (
                            <span>{event.metadata.files.length} files</span>
                          )}
                        </div>
                        <span className="text-[9px] text-zinc-600">{getTimeAgo(event.timestamp)}</span>
                      </div>

                      {event.type === 'event' && event.metadata?.files && event.metadata.files.length > 0 && (
                        <div className="mt-1 pt-1 border-t border-zinc-800">
                          <div className="text-[9px] text-zinc-500 space-y-0.5">
                            {event.metadata.files.slice(0, 2).map((file: string, idx: number) => (
                              <div key={idx} className="font-mono truncate">{file}</div>
                            ))}
                            {event.metadata.files.length > 2 && (
                              <div className="text-zinc-600">+{event.metadata.files.length - 2} more</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Activity Stats Footer */}
            {monitoredSessions.size > 0 && activityFeed.length > 0 && (
              <div className="px-2 py-1.5 border-t border-zinc-800">
                <div className="flex gap-1">
                  <div className="flex-1 p-1 bg-blue-900/20 rounded text-center">
                    <div className="text-[8px] text-blue-400">Checks</div>
                    <div className="text-[10px] font-bold text-blue-300">
                      {activityFeed.filter(e => e.type === 'checkpoint').length}
                    </div>
                  </div>
                  <div className="flex-1 p-1 bg-purple-900/20 rounded text-center">
                    <div className="text-[8px] text-purple-400">Events</div>
                    <div className="text-[10px] font-bold text-purple-300">
                      {activityFeed.filter(e => e.type === 'event').length}
                    </div>
                  </div>
                  <div className="flex-1 p-1 bg-cyan-900/20 rounded text-center">
                    <div className="text-[8px] text-cyan-400">Docs</div>
                    <div className="text-[10px] font-bold text-cyan-300">
                      {activityFeed.filter(e => e.type === 'document').length}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
