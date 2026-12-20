import React, { useState, useMemo } from 'react';
import { ChevronRight, ChevronDown, Search, X, Folder, FolderOpen, Circle, FileText, GitBranch } from 'lucide-react';
import type { GraphFocus, ScopeProject } from '../utils/graphScope';
import { useNodeDetail } from '../../fullviewer/NodeDetailContext';

/**
 * Lightweight hierarchy list for the Graph lens (T-GRAPH-02).
 *
 * Purpose-built projects tree + sessions rows mirroring the hierarchy page's
 * left-navigator row styling, WITHOUT the address bar / detail panes of
 * TaqwinHierarchicalView. Every row participates in the bridge layer:
 *  - mouse enter/leave -> onHoverChange (temporary preview)
 *  - click             -> onFocusLock (locked scope, toggle on re-click)
 *
 * Data is already filtered by the host (search lives here but the predicate
 * is shared via graphScope.filterProjectsByName so list and graph scope stay
 * in sync).
 */

export interface HierarchyListPanelProps {
  /** Projects currently visible in the list (host applies the shared filter). */
  projects: ScopeProject[];
  /** All sessions (host filters for display; orphan group included). */
  sessions: any[];
  searchTerm: string;
  onSearchChange: (term: string) => void;
  hoverFocus: GraphFocus | null;
  lockedFocus: GraphFocus | null;
  effectiveFocus: GraphFocus | null;
  onHoverChange: (focus: GraphFocus | null) => void;
  onFocusLock: (focus: GraphFocus) => void;
  onClearFocus: () => void;
  /** Live bridge scope sizes shown in the footer (T-INT-05). */
  scopeCounts?: { projects: number; sessions: number };
  /** T-CPSTAT: per-session document counts (keyed by session_id) — documents
   *  live in Postgres, counted by the host from the loaded documents array. */
  docCounts?: Record<string, number>;
}

const STATUS_DOT: Record<string, string> = {
  active: 'bg-emerald-400',
  paused: 'bg-yellow-400',
  completed: 'bg-blue-400',
  archived: 'bg-zinc-500',
};

export const HierarchyListPanel: React.FC<HierarchyListPanelProps> = ({
  projects,
  sessions,
  searchTerm,
  onSearchChange,
  lockedFocus,
  effectiveFocus,
  onHoverChange,
  onFocusLock,
  onClearFocus,
  scopeCounts,
  docCounts,
}) => {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const sessionsByProject = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const s of sessions) {
      const pid = s.project_id || '';
      if (!map.has(pid)) map.set(pid, []);
      map.get(pid)!.push(s);
    }
    return map;
  }, [sessions]);

  const orphanSessions = useMemo(
    () => sessions.filter(s => !s.project_id),
    [sessions],
  );

  // T-ZOOM-02: only parentless items render at the top level — mirrors the
  // graph's root filter so mixed flat+nested arrays never show a child twice
  // (once as a root, once under its parent).
  const rootProjects = useMemo(() => {
    const ids = new Set(projects.map(p => p.project_id));
    return projects.filter(p => !p.parent_project_id || !ids.has(p.parent_project_id));
  }, [projects]);

  const toggleExpand = (projectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  const matches = (type: 'project' | 'session', id: string) =>
    !!effectiveFocus && effectiveFocus.type === type && effectiveFocus.id === id;

  const isLocked = (type: 'project' | 'session', id: string) =>
    !!lockedFocus && lockedFocus.type === type && lockedFocus.id === id;

  const rowFocusClass = (type: 'project' | 'session', id: string) => {
    if (matches(type, id)) return 'ring-1 ring-blue-500/80 bg-blue-900/30 border-blue-500/60';
    return 'border-transparent hover:bg-zinc-800/60';
  };

  const emitHover = (focus: GraphFocus | null) => onHoverChange(focus);
  const emitLock = (focus: GraphFocus) => onFocusLock(focus);
  // P-066: list rows open the SAME detail sidebar as graph/timeline nodes —
  // one selection context shared by every viewer.
  const { toggleDetail } = useNodeDetail();

  // T-CPSTAT: two per-session stats — documents (Postgres count from the
  // host) + checkpoints (batched SQLite aggregate on the session row),
  // icons and numbers, clipped to that session.
  const sessionStats = (s: any) => {
    const sid = s.session_id || s.id;
    // PG count first, then the session_state doc_registry fallback (T-VAL-01)
    const docs = docCounts?.[sid] ?? s.document_count ?? 0;
    const cps = s.checkpoint_count ?? 0;
    return (
      <>
        <span
          className="flex items-center gap-0.5 text-[10px] text-blue-200/90 flex-shrink-0"
          title={`${docs} document${docs === 1 ? '' : 's'}`}
        >
          <FileText className="w-3 h-3" />
          {docs}
        </span>
        <span
          className="flex items-center gap-0.5 text-[10px] text-blue-200/90 flex-shrink-0"
          title={`${cps} checkpoint${cps === 1 ? '' : 's'}`}
        >
          <GitBranch className="w-3 h-3" />
          {cps}
        </span>
      </>
    );
  };

  const renderProject = (project: ScopeProject, depth: number) => {
    const pid = project.project_id;
    const projectSessions = sessionsByProject.get(pid) || [];
    const childProjects = project.children || [];
    const isExpanded = expanded.has(pid);
    // T-SEL-02: chevron now toggles SESSIONS only — the child-project tree
    // below is always visible, so a project without sessions needs no toggle.
    const showSessions = isExpanded && projectSessions.length > 0;
    const locked = isLocked('project', pid);

    return (
      <div key={pid}>
        <div
          role="treeitem"
          aria-expanded={showSessions}
          className={`group flex items-center gap-1 rounded border-l-4 mb-1 transition-all cursor-pointer ${rowFocusClass('project', pid)}`}
          style={{ paddingLeft: 8 + depth * 12 }}
          onMouseEnter={() => emitHover({ type: 'project', id: pid, label: project.project_name })}
          onMouseLeave={() => emitHover(null)}
          onClick={() => {
            emitLock({ type: 'project', id: pid, label: project.project_name });
          }}
          onDoubleClick={(e) => {
            // P-078: the panel opens on DOUBLE click (single = lock/hover
            // only); the expand chevron keeps its own single click.
            if ((e.target as HTMLElement).closest('button')) return;
            toggleDetail({
              kind: 'project',
              id: `project:${pid}`,
              source: 'hierarchy',
              title: project.project_name || pid,
              data: { project, sessionCount: projectSessions.length },
            });
          }}
        >
          {projectSessions.length > 0 ? (
            <button
              onClick={(e) => toggleExpand(pid, e)}
              className="p-1 rounded hover:bg-zinc-700/60 text-zinc-500 hover:text-zinc-300 flex-shrink-0"
              title={isExpanded ? 'Hide sessions' : 'Show sessions'}
              aria-label={isExpanded ? 'Hide project sessions' : 'Show project sessions'}
            >
              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
          ) : (
            <span className="w-5 flex-shrink-0" aria-hidden="true" />
          )}
          {showSessions ? (
            <FolderOpen className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-amber-500/80 flex-shrink-0" />
          )}
          <span className="flex-1 min-w-0 text-xs text-zinc-200 truncate" title={project.project_name || pid}>
            {project.project_name || pid}
          </span>
          {locked && (
            <span className="text-[9px] px-1 rounded bg-blue-600/80 text-white flex-shrink-0" title="Locked scope">
              PIN
            </span>
          )}
          {childProjects.length > 0 && (
            <span
              className="text-[10px] text-amber-500/90 flex-shrink-0"
              title={`${childProjects.length} sub-project${childProjects.length === 1 ? '' : 's'}`}
            >
              {childProjects.length} sub
            </span>
          )}
          <span className="text-[10px] text-zinc-500 flex-shrink-0 pr-1.5" title={`${projectSessions.length} sessions`}>
            {projectSessions.length}
          </span>
        </div>

        {showSessions && projectSessions.map((s: any) => {
          const sid = s.session_id || s.id;
          const lockedSession = isLocked('session', sid);
          return (
            <div
              key={sid}
              role="treeitem"
              className={`flex items-center gap-1.5 rounded border-l-4 mb-0.5 transition-all cursor-pointer ${rowFocusClass('session', sid)}`}
              style={{ paddingLeft: 30 + depth * 12 }}
              onMouseEnter={() => emitHover({ type: 'session', id: sid, label: s.display_id || s.name })}
              onMouseLeave={() => emitHover(null)}
              onClick={() => {
                emitLock({ type: 'session', id: sid, label: s.display_id || s.name });
              }}
              onDoubleClick={(e) => {
                // P-078: detail on DOUBLE click; single click keeps the lock.
                if ((e.target as HTMLElement).closest('button')) return;
                toggleDetail({
                  kind: 'session',
                  id: `session:${sid}`,
                  source: 'hierarchy',
                  title: s.display_id || s.name || sid,
                  data: {
                    session: s,
                    documentCount: docCounts?.[sid] ?? s.document_count ?? 0,
                    checkpointCount: s.checkpoint_count ?? 0,
                  },
                });
              }}
            >
              <Circle
                className={`w-2 h-2 flex-shrink-0 fill-current ${STATUS_DOT[s.status] || 'bg-zinc-500'}`}
              />
              <span className="font-mono text-[10px] text-blue-300/90 flex-shrink-0">{s.display_id || ''}</span>
              <span className="flex-1 min-w-0 text-[11px] text-zinc-400 truncate" title={s.name}>
                {s.name}
              </span>
              {sessionStats(s)}
              {lockedSession && (
                <span className="text-[9px] px-1 rounded bg-blue-600/80 text-white flex-shrink-0 mr-1">PIN</span>
              )}
            </div>
          );
        })}

        {/* T-SEL-02: child projects are ALWAYS visible, connected by a dashed
            vertical line + a horizontal dash into each row — no expand gate */}
        {childProjects.length > 0 && (
          <div className="ml-3 border-l border-dashed border-zinc-700/70">
            {childProjects.map(child => (
              <div key={child.project_id} className="relative">
                <span
                  className="absolute -left-px top-1/2 -translate-y-1/2 w-2.5 border-t border-dashed border-zinc-700/70"
                  aria-hidden="true"
                />
                {renderProject(child, depth + 1)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-zinc-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">Hierarchy</h3>
          {lockedFocus && (
            <button
              onClick={onClearFocus}
              className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-blue-600/30 border border-blue-600/50 text-blue-200 hover:bg-blue-600/50 transition-colors"
              title="Clear locked scope"
            >
              <X className="w-2.5 h-2.5" />
              {lockedFocus.label || lockedFocus.id.slice(0, 8)}
            </button>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-zinc-800">
        <div className="relative">
          <Search className="w-3 h-3 text-zinc-500 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search projects / sessions…"
            className="w-full bg-zinc-800/70 border border-zinc-700 rounded pl-7 pr-7 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-blue-600/60"
          />
          {searchTerm && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-zinc-700 text-zinc-500 hover:text-zinc-300"
              title="Clear search"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto min-h-0 p-2" role="tree" aria-label="Project and session hierarchy">
        {projects.length === 0 && (
          <div className="text-xs text-zinc-600 px-2 py-4 text-center">
            No projects match{searchTerm ? ' the search' : ''}.
          </div>
        )}
        {rootProjects.map(p => renderProject(p, 0))}

        {orphanSessions.length > 0 && (
          <div className="mt-3 pt-2 border-t border-zinc-800">
            <div className="text-[10px] uppercase tracking-wider text-zinc-600 px-1 mb-1">
              Unassigned ({orphanSessions.length})
            </div>
            {orphanSessions.map((s: any) => {
              const sid = s.session_id || s.id;
              const lockedSession = isLocked('session', sid);
              return (
                <div
                  key={sid}
                  role="treeitem"
                  className={`flex items-center gap-1.5 rounded border-l-4 mb-0.5 transition-all cursor-pointer ${rowFocusClass('session', sid)}`}
                  style={{ paddingLeft: 12 }}
                  onMouseEnter={() => emitHover({ type: 'session', id: sid, label: s.display_id || s.name })}
                  onMouseLeave={() => emitHover(null)}
                  onClick={() => {
                    emitLock({ type: 'session', id: sid, label: s.display_id || s.name });
                  }}
                  onDoubleClick={(e) => {
                    // P-078: detail on DOUBLE click; single click keeps the lock.
                    if ((e.target as HTMLElement).closest('button')) return;
                    toggleDetail({
                      kind: 'session',
                      id: `session:${sid}`,
                      source: 'hierarchy',
                      title: s.display_id || s.name || sid,
                      data: {
                        session: s,
                        documentCount: docCounts?.[sid] ?? s.document_count ?? 0,
                        checkpointCount: s.checkpoint_count ?? 0,
                      },
                    });
                  }}
                >
                  <Circle className={`w-2 h-2 flex-shrink-0 fill-current ${STATUS_DOT[s.status] || 'bg-zinc-500'}`} />
                  <span className="font-mono text-[10px] text-blue-300/90 flex-shrink-0">{s.display_id || ''}</span>
                  <span className="flex-1 min-w-0 text-[11px] text-zinc-400 truncate" title={s.name}>
                    {s.name}
                  </span>
                  {sessionStats(s)}
                  {lockedSession && (
                    <span className="text-[9px] px-1 rounded bg-blue-600/80 text-white flex-shrink-0 mr-1">PIN</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer: bridge status */}
      <div className="px-3 py-1.5 border-t border-zinc-800 text-[10px] text-zinc-600 flex items-center justify-between gap-2">
        <span className="truncate">
          {scopeCounts
            ? `scope: ${scopeCounts.projects} proj · ${scopeCounts.sessions} sess`
            : `${projects.length} project${projects.length === 1 ? '' : 's'}`}
          {effectiveFocus ? ' · focused' : ' · all visible'}
        </span>
        <span className="flex-shrink-0" title="Hover previews · click pins the graph scope · Esc unlocks">
          hover=preview · click=pin
        </span>
      </div>
    </div>
  );
};

export default HierarchyListPanel;
