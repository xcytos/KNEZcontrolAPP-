export interface ViewPlaygroundTab {
  type: 'terminal' | 'opencode' | 'agent';
  label: string;
  agentId?: string;
  agentSessionId?: string;
}

export interface ViewLayout {
  splitPosition: number;
  showEvolution: boolean;
  showPlayground: boolean;
  showRightPanel: boolean;
}

export interface SavedView {
  id: string;
  name: string;
  createdAt: string;
  /** Canonical TAQWIN session UUID (validated at assign time). */
  sessionId: string;
  projectId?: string;
  playgroundTabs: ViewPlaygroundTab[];
  layout: ViewLayout;
  // Verification metadata (B: never store a dangling ref without a snapshot)
  sessionDisplayId?: string;   // e.g. CA024 — human-readable
  sessionNameSnapshot?: string; // name at assign time, shown even if session is deleted
  verifiedAt?: string;          // ISO timestamp of last successful validation
}

export interface ViewerStore {
  views: SavedView[];
  activeViewId: string | null;
}

export const DEFAULT_LAYOUT: ViewLayout = {
  splitPosition: 65,
  showEvolution: true,
  showPlayground: true,
  showRightPanel: false,
};

export const VIEWER_STORAGE_KEY = 'knez_saved_views';
