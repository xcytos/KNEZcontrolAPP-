import React, { useMemo, useState, useEffect } from 'react';
import { Loader, AlertCircle } from 'lucide-react';
import { RelationshipGraph } from '../../data/components/RelationshipGraph';
import { HierarchyListPanel } from '../../data/components/HierarchyListPanel';
import { useGraphData } from '../../../hooks/useGraphData';
import { ResizableSplitPane } from '../../../components/layout/ResizableSplitPane';
import { useHierarchyGraphBridge } from './graph/useHierarchyGraphBridge';
import { useFullViewer } from '../FullViewerContext';
import { filterProjectsByName } from '../../data/utils/graphScope';

interface GraphLensProps {
  onClose?: () => void;
  onNavigateToSession?: (sessionId: string, projectId: string) => void;
  onNavigateToProject?: (projectId: string) => void;
}

/**
 * Graph lens = attached two-view workspace (approved plan):
 *  LEFT  — lightweight HierarchyListPanel (projects tree + sessions)
 *  RIGHT — the existing RelationshipGraph, kept as the dumb base layer
 *  BRIDGE— useHierarchyGraphBridge feeds the graph narrowed, list-mirroring
 *          scopes (project blocks only by default; focused + connected when
 *          a row is hovered/locked) + focusKey for the animated fitView.
 *
 * Data comes from useGraphData's shared 60s module cache — no extra loads.
 */
export const GraphLens: React.FC<GraphLensProps> = ({ onClose, onNavigateToSession, onNavigateToProject }) => {
  const { projects: rawProjects, sessions: rawSessions, documents, loading, error } = useGraphData({ sessionLimit: 200 });
  const [searchTerm, setSearchTerm] = useState('');
  // T-MSW-01: 'single' = one project's sessions at a time; 'multi' = every
  // project in the current scope shows its sessions (header switch).
  const [sessionMode, setSessionMode] = useState<'single' | 'multi'>('single');

  // P-034: the graph's stats/filters/toggles live in the top FullViewer
  // Toolbar while THIS lens is active (lenses stay mounted via display:none,
  // so the slot must clear when another lens takes over).
  const { activeLens, setToolbarExtras } = useFullViewer();
  const [graphControls, setGraphControls] = useState<React.ReactNode>(null);
  // P-034: publish the controls while the graph lens owns the toolbar.
  // P-044 ownership rule: only clear OUR node — another publisher (the
  // evolution full-view header) may have written the slot after us, and
  // lens effects run in tree order (evolution mounts before graph).
  useEffect(() => {
    if (activeLens === 'graph') setToolbarExtras(graphControls);
    else setToolbarExtras(prev => (prev === graphControls ? null : prev));
  }, [activeLens, graphControls, setToolbarExtras]);

  // Shared normalization — keeps parent_project_id so the bridge can walk
  // ancestor chains (the previous inline mapping dropped it).
  const { projects, sessions } = useMemo(() => {
    const projects = (rawProjects || []).map((p: any) => ({
      project_id: p.project_id,
      project_name: p.project_name || p.name,
      project_path: p.project_path,
      parent_project_id: p.parent_project_id ?? null,
      sessions: p.sessions || [],
      children: p.children || [],
    }));
    const sessions = (rawSessions || []).map((s: any) => ({
      session_id: s.session_id || s.id,
      display_id: s.display_id || '',
      name: s.name || '',
      project_id: s.project_id,
      created_at: s.created_at,
      status: s.status,
      // T-VAL-01: pass the values through — these were dropped here, which
      // made every list-row checkpoint/document stat render as 0.
      checkpoint_count: s.checkpoint_count,
      document_count: s.document_count,
    }));
    return { projects, sessions };
  }, [rawProjects, rawSessions]);

  // The list and the default graph scope share the SAME filter, so the graph
  // always mirrors exactly the elements visible in the hierarchy list.
  const visibleProjects = useMemo(
    () => filterProjectsByName(projects, sessions, searchTerm),
    [projects, sessions, searchTerm],
  );

  const bridge = useHierarchyGraphBridge(projects, visibleProjects, sessions, sessionMode);

  // T-INT-04: keep list rows + badges truthful under search — a session stays
  // visible when its OWN name/id matches OR any ANCESTOR project name/id
  // matches (the tree renders the whole subtree of a matched project, so its
  // sessions must not vanish and zero-out the session-count badge).
  const listSessions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return sessions;

    const flat = new Map<string, any>();
    const walk = (list: any[]) => {
      for (const p of list) {
        flat.set(p.project_id, p);
        if (p.children?.length) walk(p.children);
      }
    };
    walk(projects);

    const projectSelfMatch = (pid: string) => {
      const p = flat.get(pid);
      return (
        !!p &&
        ((p.project_name || '').toLowerCase().includes(term) ||
          pid.toLowerCase().includes(term))
      );
    };
    const ancestorSelfMatch = (pid: string) => {
      let cur: string | undefined = pid;
      let guard = 0;
      while (cur && guard++ < 25) {
        if (projectSelfMatch(cur)) return true;
        const parent: string | undefined = flat.get(cur)?.parent_project_id;
        if (!parent || parent === cur) return false;
        cur = parent;
      }
      return false;
    };
    const sessionMatch = (s: any) =>
      (s.display_id || '').toLowerCase().includes(term) ||
      (s.name || '').toLowerCase().includes(term) ||
      (s.session_id || s.id || '').toLowerCase().includes(term);

    const visibleIds = new Set(visibleProjects.map(p => p.project_id));
    return sessions.filter(s => {
      const pid = s.project_id || '';
      if (!pid) return sessionMatch(s);
      if (!visibleIds.has(pid)) return false;
      return sessionMatch(s) || ancestorSelfMatch(pid);
    });
  }, [sessions, projects, visibleProjects, searchTerm]);

  // T-CPSTAT: per-session document counts for the hierarchy list rows —
  // documents live in Postgres, counted here from the already-loaded array.
  const docCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of documents || []) {
      const sid = d.session_id;
      if (sid) map[sid] = (map[sid] || 0) + 1;
    }
    return map;
  }, [documents]);

  // T-VAL-02: TRUE per-project counts from the FULL loaded sessions/documents
  // (not the One/All-scoped render set) — project badges must not read 0 at
  // the default single-session scope. Documents: Postgres count per session,
  // falling back to the session_state doc_registry stamp while PG is down.
  const projectStats = useMemo(() => {
    const map: Record<string, { sessions: number; documents: number }> = {};
    for (const s of sessions) {
      const pid = s.project_id || '';
      if (!map[pid]) map[pid] = { sessions: 0, documents: 0 };
      map[pid].sessions += 1;
      // normalize already coalesced session_id || id into session_id
      const sid = s.session_id || '';
      map[pid].documents += docCounts[sid] || s.document_count || 0;
    }
    return map;
  }, [sessions, docCounts]);

  // T-INT-04: real documents, scoped to the sessions actually in the graph —
  // keeps SessionNode documentCount badges and stats.totalDocuments truthful
  // (documents for sessions outside the scope would overstate the header stats).
  const scopedDocuments = useMemo(() => {
    const scopedSessionIds = new Set(
      bridge.scope.sessions.map((s: any) => s.session_id || s.id),
    );
    return (documents || []).filter(
      (d: any) => d.session_id && scopedSessionIds.has(d.session_id),
    );
  }, [documents, bridge.scope.sessions]);

  // T-INT-05: ESC clears the locked scope (graph's own ESC only runs in
  // overlay variant; embedded lives in this host). Ignore while typing.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (bridge.lockedFocus) bridge.clearFocus();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [bridge.lockedFocus, bridge.clearFocus]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader className="w-6 h-6 animate-spin text-blue-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center text-red-400">
        <AlertCircle className="w-5 h-5 mr-2" />
        {error}
      </div>
    );
  }

  return (
    <div className="h-full">
      <ResizableSplitPane
        left={
          <HierarchyListPanel
            projects={visibleProjects}
            sessions={listSessions}
            docCounts={docCounts}
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            hoverFocus={bridge.hoverFocus}
            lockedFocus={bridge.lockedFocus}
            effectiveFocus={bridge.effectiveFocus}
            onHoverChange={bridge.setHoverFocus}
            onFocusLock={bridge.toggleLockedFocus}
            onClearFocus={bridge.clearFocus}
            scopeCounts={{
              projects: bridge.scope.projects.length,
              sessions: bridge.scope.sessions.length,
            }}
          />
        }
        right={
          <RelationshipGraph
            variant="embedded"
            onExternalControls={setGraphControls}
            projects={bridge.scope.projects as any}
            allSessions={bridge.scope.sessions}
            allDocuments={scopedDocuments}
            focusKey={bridge.scope.scopeKey}
            highlightIds={bridge.scope.highlightIds}
            fitNodeIds={bridge.scope.fitNodeIds}
            projectStats={projectStats}
            sessionMode={sessionMode}
            onSessionModeChange={setSessionMode}
            onProjectFocus={(projectId) => {
              const project = projects.find(p => p.project_id === projectId);
              bridge.toggleLockedFocus({
                type: 'project',
                id: projectId,
                label: project?.project_name || projectId,
              });
            }}
            onClose={onClose || (() => {})}
            onNavigateToSession={onNavigateToSession}
            onNavigateToProject={onNavigateToProject}
          />
        }
        defaultLeftWidth={340}
        minLeftWidth={280}
        maxLeftWidth={560}
        storageKey="graph-lens"
      />
    </div>
  );
};

export default GraphLens;
