import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { SessionFullViewProps, EventTypeFilters, SessionFullData } from '../types/SessionFullViewTypes';
import { taqwinDataService } from '../../../services/data/TaqwinDataService';
import { SessionMetadataSidebar } from './SessionMetadataSidebar';
import { FullViewHeader } from './FullViewHeader';
import { SessionEvolutionChart } from './SessionEvolutionChart';
import { RelationshipGraph } from './RelationshipGraph';
import { SessionPromptsView } from './SessionPromptsView';
import { Loader, AlertCircle } from 'lucide-react';
import { useToast } from '../../../components/ui/Toast';
import { useFullViewer } from '../../fullviewer/FullViewerContext';
import { useNodeDetail } from '../../fullviewer/NodeDetailContext';
import { resolveStatTarget } from '../utils/statJump';
import type { ResolvedStatTarget } from '../utils/statJump';
import { formatDateOnly, formatDateTime } from '../../../utils/datetime';
import { logger } from '../../../services/utils/LogService';
import { createLoadCache } from '../utils/loadCache';

// P-053.3: module-level session-load cache — switching back to a session
// (or remounting the view / prompts tab) hydrates INSTANTLY from here:
// fresh entries skip the network entirely, stale entries render immediately
// and refresh silently in the background (no spinner flash, no restart).
// refreshSignal bumps force a real reload and rewrite the entry.
interface CachedSessionLoad {
  data: SessionFullData;
  promptSummary: { total: number; cycle: number; phase?: string } | null;
  allProjectSessions: any[];
  /** P-055: tickets + improvised prompt versions feed the graph's
   *  PROMPT/TICKET boundary layers. */
  extras: { tickets: any[]; improvised: any[] };
}
const sessionLoadCache = createLoadCache<CachedSessionLoad>(60_000);

interface SessionEvolutionFullViewExtraProps {
  /** P-044: which FullViewer lens owns this instance — the header publishes
   *  to the top Toolbar only while that lens is active (evolution lens is
   *  mounted from both FullViewer and CombinedView). */
  toolbarScope?: 'evolution' | 'combined';
}

export const SessionEvolutionFullView: React.FC<SessionFullViewProps & SessionEvolutionFullViewExtraProps> = ({
  sessionId,
  onClose,
  embedded = false,
  onNavigateToSession,
  refreshSignal = 0,
  toolbarScope = 'evolution',
}) => {
  // P-070: the sub-view lives in FullViewerContext — shared by every
  // mounted evolution host (evolution lens / CombinedView / hierarchy
  // embed) and hash-serialized, so Back/Forward restores it. The legacy
  // `initialView` prop is accepted for API compat but ignored (every
  // caller passed the default 'timeline').
  const { setToolbarExtras, activeLens, evolutionView, setEvolutionView } = useFullViewer();
  const activeView = evolutionView;
  const setActiveView = setEvolutionView;
  const [filters, setFilters] = useState<EventTypeFilters>({
    checkpoints: true,
    events: true,
    decisions: true,
    insights: true,
    files: true,
    documents: true,
    prompts: true,
    cycles: true,
  });
  const [sessionData, setSessionData] = useState<SessionFullData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [allProjectSessions, setAllProjectSessions] = useState<any[]>([]);
  // P-031.2.3: session-view left panel starts COLLAPSED — the w-12 rail shows
  // the 6 stats + prompt states; expand via the chevron.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  // P-070: ONE stat-dot jump state — a click resolves the target ONCE and
  // each sub-view derives its own STABLE shape below (was three parallel
  // states: statScroll / statJump / promptJump).
  const [statJump, setStatJump] = useState<{
    type: string;
    index: number;
    nonce: number;
    resolved: ResolvedStatTarget | null;
  } | null>(null);
  // P-068: view-aware stat-dot navigation. The timeline keeps its DOM-
  // ordinal scroll (data-ord-*); every OTHER view opens the resolved k-th
  // item in the GLOBAL detail sidebar and jumps locally where that view
  // can represent it — so the dots work in graph and prompts/state too
  // instead of force-switching to timeline.
  const { openDetail } = useNodeDetail();
  const resolveTarget = useCallback(
    (type: string, index: number) =>
      sessionData
        ? resolveStatTarget(sessionData.timeline, sessionData.documents, type, index, activeView)
        : null,
    [sessionData, activeView],
  );
  const handleStatDotClick = useCallback(
    (type: string, index: number) => {
      // Ensure the target rows exist: timeline view + that stat's filter on.
      const filterKey =
        type === 'memories' ? 'checkpoints'
        : type === 'events' ? 'events'
        : type;
      setFilters(prev => ({ ...prev, [filterKey]: true }));
      const nonce = Date.now();
      const resolved = activeView !== 'timeline' ? resolveTarget(type, index) : null;
      if (resolved) openDetail(resolved.detail);
      setStatJump({ type, index, nonce, resolved });
    },
    [activeView, resolveTarget, openDetail],
  );
  // Stable per-jump derivations — identity changes ONLY when statJump
  // changes, so the graph/prompts child effects don't re-fire on every
  // host render (they key on the prop object itself).
  const timelineJump = useMemo(
    () => statJump && { type: statJump.type, index: statJump.index, nonce: statJump.nonce },
    [statJump],
  );
  const graphJump = useMemo(
    () => statJump && { nodeId: statJump.resolved?.nodeId, nonce: statJump.nonce },
    [statJump],
  );
  const promptJump = useMemo(
    () =>
      statJump && {
        type: statJump.type,
        index: statJump.index,
        promptId: statJump.resolved?.promptId,
        nonce: statJump.nonce,
      },
    [statJump],
  );
  // P-031.2.3: prompt-based states (total prompts, cycle x/5, phase) for the
  // collapsed rail — loaded from sessions.session_state via prompt tracker.
  const [promptSummary, setPromptSummary] = useState<{ total: number; cycle: number; phase?: string } | null>(null);
  // P-055: tickets + improvised prompt versions (v1 = iteration 0) for the
  // graph's PROMPT / TICKET boundary layers.
  const [promptExtras, setPromptExtras] = useState<{ tickets: any[]; improvised: any[] }>({
    tickets: [],
    improvised: [],
  });
  // P-053.4: partial-load failures (documents/prompts/files/sessions) —
  // shown inline inside the Show menus of header + graph.
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const loadRef = useRef(false);
  // P-053.3: which session the in-flight load belongs to + which session is
  // currently ACTIVE — a slow load for a session the user already switched
  // away from must not overwrite the new session's state (stale apply) and
  // must not block the new session's load (stale lock).
  const inFlightSessionRef = useRef<string | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  const { showToast } = useToast();

  // Load session data - wrapped in useCallback to prevent infinite loops
  const loadSessionData = useCallback(async (force = false) => {
    if (!sessionId) return;
    // P-053.3: the cache hydrates BEFORE any lock — a slow in-flight load
    // for a session the user already left can't delay this one.
    activeSessionRef.current = sessionId;
    const cached = sessionLoadCache.get(sessionId);
    if (!force && cached) {
      setSessionData(cached.data.data);
      setPromptSummary(cached.data.promptSummary);
      setAllProjectSessions(cached.data.allProjectSessions);
      setPromptExtras(cached.data.extras || { tickets: [], improvised: [] });
      setLoadErrors(cached.errors || {});
      setError(null);
      setLoading(false);
      if (sessionLoadCache.isFresh(cached)) return; // fresh: zero network
      // stale: fall through to a SILENT background refresh (no spinner)
    }
    if (loadRef.current && inFlightSessionRef.current === sessionId) return;
    loadRef.current = true;
    inFlightSessionRef.current = sessionId;
    const requestTime = Date.now();
    // false once the user switches to another session mid-load
    const stillCurrent = () => activeSessionRef.current === sessionId;
    // partial-load failures collected for the Show menus (P-053.4)
    const errs: Record<string, string> = {};
    // P-053.3: values for the cache entry (the states are set as we go, but
    // a stale load must not write them)
    let loadedSummary: { total: number; cycle: number; phase?: string } | null = null;
    let loadedProjectSessions: any[] = [];
    // P-050: prompt/cycle/state payload feeds the timeline merge below
    let promptPayload: { prompts?: any[]; cycles?: any[]; state?: any } | null = null;
    // P-055: tickets + improvised versions ride along with the prompt payload
    let loadedExtras: { tickets: any[]; improvised: any[] } = { tickets: [], improvised: [] };
    logger.info('session_timeline', 'Loading session', { sessionId, time: new Date().toISOString(), force, cached: !!cached });
    try {
      // spinner ONLY on a cold load — cached visits render instantly
      if (!cached) setLoading(true);
      setError(null);
      
      // Use existing TaqwinDataService to get session hierarchy
      const hierarchy = await taqwinDataService.getSessionHierarchy(sessionId);
      
      // Extract data from hierarchy response - guard against null/undefined hierarchy and session
      if (!hierarchy || !hierarchy.session) {
        throw new Error(`Session not found: ${sessionId}`);
      }
      const session = hierarchy.session;
      const checkpoints = hierarchy.checkpoints || [];
      
      // Fetch documents separately — they come from PostgreSQL via McpDocumentBridge, not SQLite
      let documents: any[] = [];
      try {
        documents = await taqwinDataService.getSessionDocuments(sessionId) || [];
      } catch (err) {
        logger.warn('session_timeline', 'Failed to load documents', { error: String(err) });
        errs.documents = 'Failed to load documents';
      }

      // P-031.2.3: prompt-based states for the collapsed sidebar rail
      // (prompts total, current cycle, phase). Best-effort — rail degrades to
      // stats-only when the prompt tables/session_state are unavailable.
      try {
        const pd = await taqwinDataService.getSessionPromptData(sessionId);
        const pt = pd.state?.prompt_tracker;
        promptPayload = pd;
        // P-055: tickets + improvised prompt versions for the boundary layers
        loadedExtras = { tickets: pd.tickets || [], improvised: pd.improvised || [] };
        if (stillCurrent()) setPromptExtras(loadedExtras);
        loadedSummary = {
          total: pt?.total_prompts ?? pd.prompts?.length ?? 0,
          cycle: pt?.current_cycle ?? 0,
          phase: pd.state?.phase,
        };
        if (stillCurrent()) setPromptSummary(loadedSummary);
      } catch (err) {
        logger.warn('session_timeline', 'Prompt summary load failed', { error: String(err) });
        errs.prompts = 'Prompt summary load failed';
        loadedSummary = null;
        loadedExtras = { tickets: [], improvised: [] };
        if (stillCurrent()) setPromptSummary(null);
        if (stillCurrent()) setPromptExtras(loadedExtras);
      }
      
      // Load all sessions from the same project for the graph
      if (session.project_id) {
        try {
          const allSessions = await taqwinDataService.getProjectSessions(session.project_id);
          loadedProjectSessions = allSessions || [session];
        } catch (err) {
          logger.warn('session_timeline', 'Failed to load project sessions', { error: String(err) });
          errs.sessions = 'Failed to load project sessions';
          loadedProjectSessions = [session];
        }
      } else {
        loadedProjectSessions = [session];
      }
      if (stillCurrent()) setAllProjectSessions(loadedProjectSessions);
      
      // Build timeline from hierarchy data
      const timeline: any[] = [];
      
      // Add checkpoints
      checkpoints.forEach((cp: any) => {
        timeline.push({
          type: 'checkpoint',
          timestamp: cp.created_at,
          data: cp,
        });
        
        // Extract decisions
        const decisions = typeof cp.decisions === 'string' ? JSON.parse(cp.decisions || '[]') : cp.decisions;
        if (Array.isArray(decisions)) {
          decisions.forEach((decision: any) => {
            timeline.push({
              type: 'decision',
              timestamp: cp.created_at,
              data: { ...decision, checkpoint_id: cp.checkpoint_id },
            });
          });
        }
        
        // Extract findings as insights
        const findings = typeof cp.findings === 'string' ? JSON.parse(cp.findings || '[]') : cp.findings;
        if (Array.isArray(findings)) {
          findings.forEach((finding: string) => {
            timeline.push({
              type: 'insight',
              timestamp: cp.created_at,
              data: { insight: finding, checkpoint_id: cp.checkpoint_id },
            });
          });
        }
      });
      
      // Add dev events
      if (hierarchy.events && Array.isArray(hierarchy.events)) {
        hierarchy.events.forEach((event: any) => {
          timeline.push({
            type: event.event_type === 'dev_event' ? 'dev_event' : 'event',
            timestamp: event.created_at,
            data: event,
          });
        });
      }
      
      // Add documents
      documents.forEach((doc: any) => {
        timeline.push({
          type: 'document',
          timestamp: doc.created_at || new Date().toISOString(),
          data: doc,
        });
      });

      // T-UI-02: file change log entries (files table) — the chart already
      // has file colors/icons; these were never generated before (dead filter).
      try {
        const fileChanges = await taqwinDataService.getSessionFileChanges(sessionId);
        fileChanges.forEach((f: any) => {
          timeline.push({
            type: 'file',
            timestamp: f.created_at || new Date().toISOString(),
            data: f,
          });
        });
      } catch (err) {
        logger.warn('session_timeline', 'File changes load failed', { error: String(err) });
        errs.files = 'File changes load failed';
      }
      
      // P-050: full session activity — prompts, cycles and the state snapshot
      // join the feed so the chart shows EVERYTHING (realtime simulator).
      (promptPayload?.prompts || []).forEach((p: any) => {
        const num = p.prompt_number != null ? `P${String(p.prompt_number).padStart(3, '0')}` : 'Prompt';
        const preview = String(p.raw_text || '').replace(/\s+/g, ' ').slice(0, 90);
        timeline.push({
          type: 'prompt',
          timestamp: p.created_at || session.created_at,
          data: { ...p, title: preview ? `${num}: ${preview}` : num },
        });
      });
      (promptPayload?.cycles || []).forEach((c: any) => {
        const label = `Cycle ${c.cycle_number ?? c.cycle_key ?? ''}`.trim();
        timeline.push({
          type: 'cycle',
          timestamp: c.started_at || c.completed_at || session.created_at,
          data: { ...c, title: label },
        });
      });
      if (promptPayload?.state) {
        const st = promptPayload.state;
        const stAt = st.last_action?.at || st.last_action?.timestamp;
        timeline.push({
          type: 'state',
          timestamp: stAt || session.created_at,
          data: { ...st, title: `State · ${st.phase || '—'}` },
        });
      }

      // Sort timeline by timestamp (newest first)
      timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      // Compute stats
      let memoriesCount = 0;
      let decisionsCount = 0;

      checkpoints.forEach((cp: any) => {
        const memories = typeof cp.learned_memories === 'string' ? JSON.parse(cp.learned_memories || '[]') : cp.learned_memories;
        if (Array.isArray(memories)) memoriesCount += memories.length;

        const decisions = typeof cp.decisions === 'string' ? JSON.parse(cp.decisions || '[]') : cp.decisions;
        if (Array.isArray(decisions)) decisionsCount += decisions.length;
      });

      // Files changed: unique file paths across all dev events.
      // Dev-event payloads carry { files: [{ file, change }, ...] } either on
      // the event itself or inside its JSON `content`.
      const changedFiles = new Set<string>();
      (hierarchy.events || []).forEach((event: any) => {
        let files: any = event.files;
        if (!files && typeof event.content === 'string') {
          try {
            files = JSON.parse(event.content)?.files;
          } catch {
            files = undefined;
          }
        }
        if (!files && event.data) {
          files = event.data.files;
        }
        if (Array.isArray(files)) {
          files.forEach((f: any) => {
            const path = typeof f === 'string' ? f : f?.file || f?.path;
            if (path) changedFiles.add(path);
          });
        }
      });

      const stats = {
        checkpoints: checkpoints.length,
        events: hierarchy.events?.length || 0,
        memories: memoriesCount,
        decisions: decisionsCount,
        files: changedFiles.size,
        documents: documents.length,
      };
      
      const fullData: SessionFullData = {
        session: {
          session_id: session.session_id,
          display_id: session.display_id || session.session_id,
          name: session.name,
          status: (session.status as 'active' | 'paused' | 'completed' | 'delegated' | 'archived') || 'active',
          tags: session.tags ? session.tags.split(',').map(t => t.trim()) : [],
          created_at: session.created_at,
          updated_at: session.updated_at || session.created_at,
          project_id: session.project_id,
          project_name: session.project_name || undefined,
          project_path: session.project_path,
          type: session.type || session.session_type,
        },
        checkpoints: checkpoints as any[], // Cast to satisfy type - data from TaqwinDataService
        documents,
        timeline,
        stats,
      };
      // P-053.3: stale apply guard — if the user switched sessions while
      // this load was in flight, drop the result (the active session owns
      // the state) instead of clobbering it.
      if (!stillCurrent()) return;
      setSessionData(fullData);
      setLoadErrors(errs);
      sessionLoadCache.set(
        sessionId,
        {
          data: fullData,
          promptSummary: loadedSummary,
          allProjectSessions: loadedProjectSessions,
          extras: loadedExtras,
        },
        errs,
      );
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load session data';
      logger.error('session_timeline', 'Load error', { error: String(err) });
      if (!stillCurrent()) return;
      if (cached) {
        // background refresh failed — keep the cached view, record the error
        setLoadErrors(prev => ({ ...prev, hierarchy: errorMsg }));
      } else {
        setError(errorMsg);
        setLoadErrors({ hierarchy: errorMsg });
      }
    } finally {
      if (stillCurrent()) {
        loadRef.current = false;
        const elapsed = Date.now() - requestTime;
        const minLoadMs = 300;
        // artificial floor only for COLD loads (the spinner path) — cached
        // background refreshes finish as fast as the IPC allows
        if (!cached && elapsed < minLoadMs) {
          await new Promise(r => setTimeout(r, minLoadMs - elapsed));
        }
        logger.info('session_timeline', 'Finished loading session', { sessionId, elapsed: Math.max(elapsed, minLoadMs), cached: !!cached });
        setLoading(false);
      }
    }
  }, [sessionId]); // Only depend on sessionId

  const prevRefreshRef = useRef(refreshSignal);

  // Load session data on mount, session change, or global refresh
  useEffect(() => {
    const forced = prevRefreshRef.current !== refreshSignal;
    if (forced) {
      prevRefreshRef.current = refreshSignal;
      loadRef.current = false;
      inFlightSessionRef.current = null;
    }
    // P-053.3: normal mounts/session switches hydrate from cache (instant);
    // only an explicit refreshSignal forces the network path.
    loadSessionData(forced);
  }, [sessionId, refreshSignal, loadSessionData]);

  // P-050: realtime session-activity simulator — re-poll every 30s (skipped
  // while the tab is hidden) so new prompts/cycles/events stream into the
  // timeline without a manual refresh. P-053.3: polls are forced (fresh
  // data) but SILENT — no spinner flash over the rendered view.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) loadSessionData(true);
    }, 30000);
    return () => window.clearInterval(id);
  }, [loadSessionData]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // ESC closes the modal and focus trap management (modal mode only —
  // embedded panes share the page tab order and must not steal focus)
  useEffect(() => {
    if (embedded || !modalRef.current) return;

    // Save previously focused element
    previouslyFocusedRef.current = document.activeElement as HTMLElement;

    // Focus the modal (first focusable element or modal itself)
    const firstFocusable = modalRef.current.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') as HTMLElement;
    if (firstFocusable) {
      firstFocusable.focus();
    } else {
      modalRef.current.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();

      // Tab trap
      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') as NodeListOf<HTMLElement>;
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      // Restore focus to previously focused element
      if (previouslyFocusedRef.current) {
        previouslyFocusedRef.current.focus();
      }
    };
  }, [embedded, sessionId]);

  const handleExport = useCallback((format: 'json' | 'markdown') => {
    if (!sessionData) return;

    try {
      let content: string;
      let filename: string;
      let mimeType: string;

      if (format === 'json') {
        content = JSON.stringify(sessionData, null, 2);
        filename = `session-${sessionId}-export.json`;
        mimeType = 'application/json';
      } else {
        // Markdown export
        content = generateMarkdownExport(sessionData);
        filename = `session-${sessionId}-export.md`;
        mimeType = 'text/markdown';
      }

      // Create download link
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      logger.error('session_timeline', 'Export error', { error: String(err) });
      showToast('Failed to export session data', 'error');
    }
  }, [sessionData, sessionId]);

  // Filter timeline based on active filters
  const filteredTimeline = sessionData?.timeline.filter(event => {
    if (event.type === 'checkpoint' && !filters.checkpoints) return false;
    // T-UI-02: dev_event used to bypass every filter (unclickable-off) —
    // both event kinds now follow the single Events toggle.
    if ((event.type === 'event' || event.type === 'dev_event') && !filters.events) return false;
    if (event.type === 'prompt' && !filters.prompts) return false;
    if (event.type === 'cycle' && !filters.cycles) return false;
    if (event.type === 'decision' && !filters.decisions) return false;
    if (event.type === 'insight' && !filters.insights) return false;
    if (event.type === 'file' && !filters.files) return false;
    if (event.type === 'document' && !filters.documents) return false;
    return true;
  }) || [];

  // P-031.2.2: events for the relationship-graph checkpoint blocks — each
  // connects to the checkpoint it happened before.
  const graphEvents = useMemo(() => {
    const tl = sessionData?.timeline || [];
    return tl
      .filter(t => t.type === 'event' || t.type === 'dev_event')
      .map((t, i) => {
        const d: any = t.data || {};
        let content: any = d.content;
        if (typeof content === 'string') {
          try { content = JSON.parse(content); } catch { content = null; }
        }
        const title =
          d.trigger ||
          content?.trigger ||
          content?.data?.trigger ||
          d.title ||
          d.event_type ||
          (t.type === 'dev_event' ? 'dev event' : 'event');
        // P-044: carry the full record so the graph's event detail panel can
        // reuse the timeline's shared detail UI.
        return { id: `ev-${d.event_id ?? i}`, timestamp: t.timestamp, title: String(title), type: t.type, data: d };
      });
  }, [sessionData]);

  // P-051: prompts as first-class relationship-graph nodes — a primary
  // evolution-lens element (actionable/quality signal of session activity).
  // Each becomes a flexible teal rectangle anchored to its checkpoint.
  const graphPrompts = useMemo(() => {
    const tl = sessionData?.timeline || [];
    return tl
      .filter(t => t.type === 'prompt')
      .map((t, i) => {
        const d: any = t.data || {};
        const num =
          d.prompt_number != null ? `P${String(d.prompt_number).padStart(3, '0')}` : 'Prompt';
        return {
          id: `prompt-${d.prompt_id ?? i}`,
          timestamp: t.timestamp,
          title: num,
          data: d,
        };
      });
  }, [sessionData]);

  // P-055.2: IMPROVISED prompt versions — iteration_no 0 is "improvised v1"
  // (i0), 1 is v2 … each keyed back to the raw prompt it derives from.
  const graphImprovised = useMemo(
    () =>
      (promptExtras.improvised || []).map((it: any, i: number) => ({
        id: `imp-${it.iteration_id ?? `${it.prompt_id ?? 'x'}-${it.iteration_no ?? i}-${i}`}`,
        promptId: String(it.prompt_id || ''),
        iterationNo: Number(it.iteration_no ?? i),
        text: String(it.improvised_text ?? it.text ?? ''),
        timestamp: String(it.created_at || ''),
      })),
    [promptExtras],
  );

  // P-055.2: TICKETS produced by each prompt — grouped into the TICKET
  // boundary nested inside that prompt's PROMPT boundary.
  const graphTickets = useMemo(
    () =>
      (promptExtras.tickets || []).map((t: any, i: number) => ({
        id: `ticket-${t.ticket_id ?? i}`,
        promptId: String(t.prompt_id || ''),
        title: String(t.ticket_id || `TKT-${i + 1}`),
        text: String(t.description || t.type || 'Ticket'),
        status: String(t.status || ''),
        priority: String(t.priority || ''),
        timestamp: String(t.created_at || ''),
      })),
    [promptExtras],
  );

  // ── P-044: header → top Toolbar (embedded hosts) ─────────────────────
  // The full-view header (view tabs / Show filters / Export)
  // publishes into FullViewerContext.toolbarExtras while THIS instance's
  // lens is active; ownership-aware updates prevent the graph lens from
  // clobbering it (and vice versa). Modal hosts keep the inline header.
  // (setToolbarExtras / activeLens come from the P-070 useFullViewer call
  // at the top of the component.)

  const headerNode = useMemo(
    () => (
      <FullViewHeader
        variant="toolbar"
        activeView={activeView}
        onViewChange={setActiveView}
        filters={filters}
        onFilterChange={setFilters}
        onExport={handleExport}
        onClose={onClose}
        sessionName={sessionData?.session?.name}
        dataErrors={loadErrors}
      />
    ),
    [activeView, filters, handleExport, onClose, sessionData?.session?.name, loadErrors],
  );

  useEffect(() => {
    if (!embedded) return;
    const owns = activeLens === toolbarScope;
    if (owns && headerNode) {
      setToolbarExtras(headerNode);
    } else {
      setToolbarExtras(prev => (prev === headerNode ? null : prev));
    }
    return () => {
      setToolbarExtras(prev => (prev === headerNode ? null : prev));
    };
  }, [embedded, activeLens, toolbarScope, headerNode, setToolbarExtras]);

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      className={`${
        // P-033.4: embedded root must FILL the host flex column (flex-1
        // min-h-0) — plain `relative` auto-sized to content, leaving empty
        // space under the canvas at the bottom of the pane.
        embedded ? 'relative flex-1 min-h-0' : 'fixed inset-0'
      } z-50 bg-zinc-950 flex overflow-hidden`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-full-view-title"
    >
      {/* Left Sidebar */}
      <SessionMetadataSidebar
        session={sessionData?.session || null}
        stats={sessionData?.stats || { checkpoints: 0, events: 0, memories: 0, decisions: 0, files: 0, documents: 0 }}
        loading={loading}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(prev => !prev)}
        promptSummary={promptSummary}
        onStatDotClick={handleStatDotClick}
        /* P-068: the session switcher was never wired here (the dropdown
           needs a navigation sink) — publish it whenever the host can
           navigate, so the sidebar feature works in every sub-view. */
        allProjectSessions={onNavigateToSession ? allProjectSessions : undefined}
        onSwitchSession={
          onNavigateToSession && sessionData
            ? id => onNavigateToSession(id, sessionData.session.project_id || '')
            : undefined
        }
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header — embedded hosts publish it to the top Toolbar instead (P-044) */}
        {!embedded && (
          <FullViewHeader
            activeView={activeView}
            onViewChange={setActiveView}
            filters={filters}
            onFilterChange={setFilters}
            onExport={handleExport}
            onClose={onClose}
            sessionName={sessionData?.session?.name}
            dataErrors={loadErrors}
          />
        )}

        {/* Content */}
        <div className="flex-1 overflow-hidden relative">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-950">
              <div className="text-center">
                <Loader className="w-8 h-8 animate-spin text-blue-400 mx-auto mb-3" />
                <div className="text-sm text-zinc-400">Loading session data...</div>
              </div>
            </div>
          )}

          {error && !loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-950 p-8">
              <div className="max-w-md text-center">
                <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-3" />
                <div className="text-lg font-semibold text-zinc-200 mb-2">
                  Failed to Load Session
                </div>
                <div className="text-sm text-zinc-400 mb-4">{error}</div>
                <button
                  onClick={() => loadSessionData(true)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm transition-colors"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {!loading && !error && sessionData && (
            <>
              {activeView === 'timeline' && (
                <SessionEvolutionChart
                  timeline={filteredTimeline}
                  sessionStart={sessionData.session.created_at}
                  sessionEnd={sessionData.session.updated_at}
                  scrollTo={timelineJump}
                />
              )}

              {activeView === 'graph' && (
                <RelationshipGraph
                  variant="embedded"
                  hideHeader
                  viewerSessionId={sessionId}
                  statJump={graphJump}
                  checkpoints={sessionData.checkpoints}
                  graphEvents={graphEvents}
                  graphPrompts={graphPrompts}
                  graphImprovised={graphImprovised}
                  graphTickets={graphTickets}
                  cycleStats={promptSummary}
                  dataErrors={loadErrors}
                  projects={sessionData.session.project_id ? [{
                    project_id: sessionData.session.project_id,
                    project_name: sessionData.session.project_name || sessionData.session.project_id,
                    project_path: sessionData.session.project_path || '',
                    children: [],
                    created_at: sessionData.session.created_at,
                    last_accessed: sessionData.session.updated_at,
                  }] : []}
                  allSessions={allProjectSessions.map(s => ({
                    session_id: s.session_id || s.id,
                    id: s.session_id || s.id,
                    display_id: s.display_id || s.session_id || s.id,
                    name: s.name,
                    status: s.status,
                    created_at: s.created_at,
                    updated_at: s.updated_at,
                    project_id: s.project_id || '',
                    session_type: s.session_type || s.type || 'GENERAL',
                  }))}
                  allDocuments={sessionData.documents.map(doc => ({
                    ...doc,
                    content: '',
                    file_path: doc.absolute_path || undefined,
                    doc_type: doc.doc_type as 'form' | 'note' | 'other' | 'requirement' | 'design' | 'specification',
                    session_id: doc.session_id || '',
                  }))}
                  onClose={onClose}
                  onNavigateToSession={(newSessionId, newProjectId) => {
                    onNavigateToSession?.(newSessionId, newProjectId);
                  }}
                />
              )}

              {activeView === 'prompts' && (
                <SessionPromptsView sessionId={sessionId} jumpTo={promptJump} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Generate Markdown export of session data
 */
function generateMarkdownExport(data: SessionFullData): string {
  const { session, stats, timeline } = data;

  let markdown = `# Session Evolution Report: ${session.display_id}\n\n`;
  markdown += `**Session Name**: ${session.name}  \n`;
  markdown += `**Status**: ${session.status.charAt(0).toUpperCase() + session.status.slice(1)}  \n`;
  
  markdown += `**Period**: ${formatDateOnly(session.created_at)} - ${formatDateOnly(session.updated_at)}\n\n`;

  // Session Metrics
  markdown += `## Session Metrics\n\n`;
  markdown += `- **Checkpoints**: ${stats.checkpoints}\n`;
  markdown += `- **Events**: ${stats.events}\n`;
  markdown += `- **Learned Memories**: ${stats.memories}\n`;
  markdown += `- **Decisions Made**: ${stats.decisions}\n`;
  markdown += `- **Files Changed**: ${stats.files}\n`;
  markdown += `- **Documents**: ${stats.documents}\n\n`;

  // Timeline
  markdown += `## Timeline\n\n`;

  const parseIfNeeded = (data: any) => {
    if (typeof data === 'string') {
      try {
        return JSON.parse(data);
      } catch {
        return data;
      }
    }
    return data;
  };

  timeline.forEach((event) => {
    const timestamp = formatDateOnly(event.timestamp);

    if (event.type === 'checkpoint') {
      markdown += `### ${timestamp} - Checkpoint: ${event.data.checkpoint_id}\n`;
      markdown += `**${event.data.title || 'Checkpoint'}**\n\n`;

      const memories = parseIfNeeded(event.data.learned_memories);
      if (Array.isArray(memories) && memories.length > 0) {
        markdown += `**Learned Memories** (${memories.length}):\n`;
        memories.forEach(m => markdown += `- ${m}\n`);
        markdown += `\n`;
      }

      const decisions = parseIfNeeded(event.data.decisions);
      if (Array.isArray(decisions) && decisions.length > 0) {
        markdown += `**Decisions** (${decisions.length}):\n`;
        decisions.forEach(d => {
          const decision = typeof d === 'string' ? d : d.decision;
          markdown += `- ${decision}\n`;
          if (d.reasoning) markdown += `  - Reasoning: ${d.reasoning}\n`;
        });
        markdown += `\n`;
      }
    } else if (event.type === 'decision') {
      markdown += `### ${timestamp} - Decision\n`;
      markdown += `${event.data.decision || 'Decision'}\n\n`;
    } else if (event.type === 'insight') {
      markdown += `### ${timestamp} - Insight\n`;
      markdown += `${event.data.insight || event.data.pattern || 'Insight'}\n\n`;
    }
  });

  markdown += `\n---\n\n`;
  markdown += `*Generated by TAQWIN Dashboard - ${formatDateTime(new Date())}*\n`;

  return markdown;
}
