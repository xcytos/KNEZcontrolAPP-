import type { SessionListItem } from '../../../services/data/TaqwinDataService';

/**
 * Hierarchy-list <-> RelationshipGraph bridge scope logic (T-GRAPH-03).
 *
 * The graph stays a dumb base layer: this module decides WHICH blocks are
 * visible for the current hierarchy-list focus and produces a stable scopeKey
 * the graph uses to trigger its animated fitView.
 *
 * Scope rules (approved plan):
 *  - no focus        -> every project currently visible in the list (blocks only)
 *  - project focus   -> focused project + connected projects only
 *                       (ancestor chain via parent_project_id + descendant subtree)
 *  - session focus   -> owning project + its connected projects + that one session block
 *
 * scoped documents are always [] — the renderer shows project/session blocks only.
 */

export interface GraphFocus {
  type: 'project' | 'session';
  id: string;
  label?: string;
}

/** Minimal structural project shape shared by the list, bridge and graph. */
export interface ScopeProject {
  project_id: string;
  project_name?: string;
  project_path?: string;
  parent_project_id?: string | null;
  sessions?: SessionListItem[];
  children?: ScopeProject[];
}

export interface GraphScope {
  projects: ScopeProject[];
  sessions: any[];
  scopeKey: string;
  /** Graph node ids to ring (node data.matched) — the emphasized selection. */
  highlightIds: string[];
  /** When set, fitView frames ONLY these node ids (focus on the selection);
   *  undefined = fit the whole scoped layout. */
  fitNodeIds?: string[];
}

const keyOf = (ids: string[]): string => [...ids].sort().join('|');

/** Flatten a (possibly nested) project forest into an id-indexed map. */
function indexProjects(projects: ScopeProject[]): Map<string, ScopeProject> {
  const byId = new Map<string, ScopeProject>();
  const walk = (list: ScopeProject[]) => {
    for (const p of list) {
      if (!p || !p.project_id) continue;
      byId.set(p.project_id, p);
      if (p.children?.length) walk(p.children);
    }
  };
  walk(projects);
  return byId;
}

/**
 * Children of a project from either shape: explicit `children` arrays (as
 * produced by loadProjects enrichment) or a flat list linked by
 * `parent_project_id` (as produced by getProjectHierarchy).
 */
function childrenOf(byId: Map<string, ScopeProject>, projectId: string): ScopeProject[] {
  const direct = byId.get(projectId)?.children ?? [];
  if (direct.length > 0) return direct;
  return [...byId.values()].filter(p => p.parent_project_id === projectId);
}

/** Focused project + all ancestors + full descendant subtree. */
export function collectProjectWithConnected(allProjects: ScopeProject[], focusId: string): ScopeProject[] {
  const byId = indexProjects(allProjects);
  const focus = byId.get(focusId);
  if (!focus) return [];

  const out = new Map<string, ScopeProject>();
  out.set(focus.project_id, focus);

  // Ancestor chain ("connected" upward through parent_project_id)
  let current: ScopeProject | undefined = focus;
  while (current?.parent_project_id) {
    const parent = byId.get(current.parent_project_id);
    if (!parent || out.has(parent.project_id)) break;
    out.set(parent.project_id, parent);
    current = parent;
  }

  // Descendant subtree ("connected" downward)
  const addSubtree = (project: ScopeProject) => {
    for (const child of childrenOf(byId, project.project_id)) {
      if (!out.has(child.project_id)) {
        out.set(child.project_id, child);
        addSubtree(child);
      }
    }
  };
  addSubtree(focus);

  return [...out.values()];
}

/**
 * Pure scope computation. `allProjects` is the full universe (needed so a
 * focused project's parent is found even while a search narrows the list);
 * `visibleProjects` is what the hierarchy list currently shows and defines
 * the default (no-focus) scope.
 *
 * Scope rules (updated per feedback):
 *  - no focus      -> list-visible projects as blocks; `multi` mode also
 *                     shows their sessions (+ orphans)
 *  - project focus -> focused + connected projects; sessions: `single` =
 *                     ONLY the focused project's (T-SEL-01), `multi` = every
 *                     scoped project's (T-INT-01)
 *  - session focus -> owning project + connected + [prev, selected, next]
 *                     sibling sessions (same in both modes); viewport fits
 *                     the session nodes so the selected one is centered
 */
export function computeGraphScope(
  allProjects: ScopeProject[],
  visibleProjects: ScopeProject[],
  allSessions: any[],
  focus: GraphFocus | null,
  mode: 'single' | 'multi' = 'single',
): GraphScope {
  if (!focus) {
    // multi + no focus: every session belonging to a visible project (plus
    // unassigned orphans, which are part of the visible list)
    const visibleIds = new Set(visibleProjects.map(p => p.project_id));
    const scopedSessions =
      mode === 'multi'
        ? allSessions.filter(s => !s.project_id || visibleIds.has(s.project_id))
        : [];
    return {
      projects: visibleProjects,
      sessions: scopedSessions,
      scopeKey: `all:${mode}:${keyOf(visibleProjects.map(p => p.project_id))}:${keyOf(scopedSessions.map(s => s.session_id || s.id))}`,
      highlightIds: [],
    };
  }

  if (focus.type === 'project') {
    const scoped = collectProjectWithConnected(allProjects, focus.id);
    const scopedIds = new Set(scoped.map(p => p.project_id));
    // single (T-SEL-01): only the SELECTED project's session blocks.
    // multi  (T-INT-01): sessions of every scoped (connected) project.
    const scopedSessions =
      mode === 'multi'
        ? allSessions.filter(s => scopedIds.has(s.project_id || ''))
        : allSessions.filter(s => (s.project_id || '') === focus.id);
    return {
      projects: scoped,
      sessions: scopedSessions,
      scopeKey: `project:${mode}:${keyOf([...scopedIds])}:${keyOf(scopedSessions.map(s => s.session_id || s.id))}`,
      highlightIds: [`project-${focus.id}`],
    };
  }

  const session = allSessions.find(s => (s.session_id || s.id) === focus.id);
  if (!session) {
    return {
      projects: visibleProjects,
      sessions: [],
      scopeKey: `all:${mode}:${keyOf(visibleProjects.map(p => p.project_id))}`,
      highlightIds: [],
    };
  }

  const owningProjectId = session.project_id || '';
  const scopedProjects = owningProjectId
    ? collectProjectWithConnected(allProjects, owningProjectId)
    : [];

  // T-INT-02: prev + next siblings in list order (same project; orphans
  // sibling with other orphans), selected kept in the middle for layout.
  const sessionIdOf = (s: any) => s.session_id || s.id;
  const siblings = allSessions.filter(s => (s.project_id || '') === owningProjectId);
  const index = siblings.findIndex(s => sessionIdOf(s) === focus.id);
  const prev = index > 0 ? siblings[index - 1] : null;
  const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null;
  const scopedSessions = [prev, session, next].filter(Boolean) as any[];

  const sessionId = sessionIdOf(session);
  return {
    projects: scopedProjects,
    sessions: scopedSessions,
    scopeKey: `session:${sessionId}:${keyOf(scopedSessions.map(sessionIdOf))}`,
    highlightIds: [`session-${sessionId}`],
    // Frame only the session row (prev/selected/next) — selected sits centered.
    fitNodeIds: scopedSessions.map(s => `session-${sessionIdOf(s)}`),
  };
}

/** Case-insensitive filter the list and the default scope share, so the
 *  graph always mirrors exactly what the hierarchy list shows. */
export function filterProjectsByName(
  projects: ScopeProject[],
  sessions: any[],
  term: string,
): ScopeProject[] {
  const trimmed = term.trim().toLowerCase();
  if (!trimmed) return projects;

  const sessionsByProject = new Map<string, any[]>();
  for (const s of sessions) {
    const pid = s.project_id || '';
    if (!sessionsByProject.has(pid)) sessionsByProject.set(pid, []);
    sessionsByProject.get(pid)!.push(s);
  }

  const sessionMatches = (s: any) =>
    (s.display_id || '').toLowerCase().includes(trimmed) ||
    (s.name || '').toLowerCase().includes(trimmed) ||
    (s.session_id || s.id || '').toLowerCase().includes(trimmed);

  const matchProject = (p: ScopeProject): boolean => {
    const self =
      (p.project_name || '').toLowerCase().includes(trimmed) ||
      (p.project_id || '').toLowerCase().includes(trimmed);
    if (self) return true;
    if ((p.children || []).some(matchProject)) return true;
    return (sessionsByProject.get(p.project_id) || []).some(sessionMatches);
  };

  return projects.filter(matchProject);
}

export function filterSessionsByName(sessions: any[], term: string): any[] {
  const trimmed = term.trim().toLowerCase();
  if (!trimmed) return sessions;
  return sessions.filter(
    s =>
      (s.display_id || '').toLowerCase().includes(trimmed) ||
      (s.name || '').toLowerCase().includes(trimmed) ||
      (s.session_id || s.id || '').toLowerCase().includes(trimmed),
  );
}
