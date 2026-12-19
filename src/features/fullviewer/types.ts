export type LensType =
  | 'dashboard'
  | 'evolution'
  | 'combined'
  | 'explorer'
  | 'graph'
  | 'repository'
  | 'playground'
  | 'chat';

export type LayoutMode = 'compact' | 'full' | 'split' | 'focus';

export type RightPanelContent = 'agent' | 'metadata' | 'filedetail' | 'none';

export interface SessionContext {
  sessionId?: string;
  sessionName?: string;
  projectId?: string;
  projectName?: string;
}

export type DashboardSubTab = 'hierarchy' | 'sessions' | 'graph';
export type ViewLevel = 'projects' | 'sessions' | 'session-detail';
/** P-070: evolution lens sub-view — shared by every mounted evolution host
 *  (FullViewer + CombinedView + hierarchy embeds) and serialized into the
 *  location hash so back/forward restores it. */
export type EvolutionView = 'timeline' | 'graph' | 'prompts';

export interface NavigationState {
  activeSubTab: DashboardSubTab;
  viewLevel: ViewLevel;
  selectedProjectId: string | null;
  selectedSessionId: string | null;
  searchTerm: string;
  viewMode: 'timeline' | 'sections';
}

export interface FullViewerState {
  activeLens: LensType;
  layoutMode: LayoutMode;
  secondaryLens?: LensType;
  rightPanel: RightPanelContent;
  sessionContext: SessionContext;
  navigation: NavigationState;
  /** P-070: which evolution sub-view (timeline/graph/prompts) is active. */
  evolutionView: EvolutionView;
  /** Pending deep-link into Explorer's SQLite browser (from integrity rows) */
  sqliteNavigateRequest?: SqliteNavigateRequest | null;
}

export interface SqliteNavigateRequest {
  tableName: string;
  filter?: string;
  issueType?: string;
  /** deep-link target: sqlite tables live in SQLite browser, documents live in Postgres */
  source?: 'sqlite-browser' | 'postgres';
  /** bumped on every request so consumers can detect re-navigation */
  ts: number;
}

export interface LensDefinition {
  id: LensType;
  label: string;
  icon: string;
  description: string;
}

export const LENS_REGISTRY: LensDefinition[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', description: 'AI Operations overview, hierarchy, active sessions' },
  { id: 'evolution', label: 'Evolution', icon: 'BarChart3', description: 'Session evolution timeline & metrics' },
  { id: 'combined', label: 'Combined', icon: 'Columns2', description: 'Session evolution + playground in split view' },
  { id: 'explorer', label: 'Explorer', icon: 'HardDrive', description: 'Data sources: Hierarchy, SQLite, Postgres, Git' },
  { id: 'graph', label: 'Graph', icon: 'Network', description: 'Relationship graph with zoom & pan' },
  { id: 'repository', label: 'Repository', icon: 'GitBranch', description: 'File tree & visualization with session overlay' },
  { id: 'playground', label: 'Playground', icon: 'Terminal', description: 'AI agent playgrounds & PTY terminals' },
  { id: 'chat', label: 'Chat', icon: 'MessageSquare', description: 'TAQWIN Agent & chat pane' },
];
