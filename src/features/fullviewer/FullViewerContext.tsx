import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import type { LensType, LayoutMode, RightPanelContent, FullViewerState, NavigationState, DashboardSubTab, EvolutionView, ViewLevel, SqliteNavigateRequest } from './types';
import type { HashState } from './navigation';
import { useSession } from '../../contexts/SessionContext';
import { loadPersistedLayout, parseLocationHash } from './navigation';
import { logger } from '../../services/utils/LogService';

interface FullViewerContextType extends FullViewerState {
  setActiveLens: (lens: LensType) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  setSecondaryLens: (lens?: LensType) => void;
  setRightPanel: (panel: RightPanelContent) => void;
  setSessionContext: (ctx: Record<string, any>) => void;
  cycleLayoutMode: () => void;
  setActiveSubTab: (tab: DashboardSubTab) => void;
  setViewLevel: (level: ViewLevel) => void;
  setSelectedProjectId: (id: string | null) => void;
  setSelectedSessionId: (id: string | null) => void;
  setSearchTerm: (term: string) => void;
  setViewMode: (mode: 'timeline' | 'sections') => void;
  /** P-070: evolution sub-view (timeline/graph/prompts) — shared by every
   *  mounted evolution host and hash-serialized for Back/Forward restore. */
  setEvolutionView: (view: EvolutionView) => void;
  /** P-070: apply a parsed location hash (popstate) in ONE state write. */
  applyHashState: (hash: HashState) => void;
  requestSqliteNavigate: (req: Omit<SqliteNavigateRequest, 'ts'>) => void;
  clearSqliteNavigateRequest: () => void;
  refreshToken: number;
  refreshAll: () => void;
  /** P-034: slot for lens-specific controls rendered in the top Toolbar
   *  (graph lens publishes its stats/filters/toggles here; the evolution
   *  full-view header publishes here too — P-044). Functional updaters are
   *  allowed so publishers can do ownership-aware clears. */
  toolbarExtras: React.ReactNode;
  setToolbarExtras: React.Dispatch<React.SetStateAction<React.ReactNode>>;
}

const defaultNavigation: NavigationState = {
  activeSubTab: 'hierarchy',
  viewLevel: 'projects',
  selectedProjectId: null,
  selectedSessionId: null,
  searchTerm: '',
  viewMode: 'timeline',
};

const defaultState: FullViewerState = {
  activeLens: 'dashboard',
  layoutMode: 'split',
  rightPanel: 'none',
  sessionContext: {},
  navigation: defaultNavigation,
  evolutionView: 'timeline',
};

const FullViewerContext = createContext<FullViewerContextType | null>(null);

export const FullViewerProvider: React.FC<{ children: ReactNode; initialState?: Partial<FullViewerState> }> = ({
  children,
  initialState,
}) => {
  const session = useSession();
  
  const [state, setState] = useState<FullViewerState>(() => {
    const persisted = loadPersistedLayout();
    const hashed = parseLocationHash();
    return {
      ...defaultState,
      ...initialState,
      ...(persisted.activeLens ? { activeLens: persisted.activeLens } : {}),
      ...(persisted.layoutMode ? { layoutMode: persisted.layoutMode } : {}),
      ...(hashed.lens ? { activeLens: hashed.lens } : {}),
      navigation: {
        ...defaultNavigation,
        ...initialState?.navigation,
        ...(persisted.activeSubTab ? { activeSubTab: persisted.activeSubTab } : {}),
        ...(hashed.sub ? { activeSubTab: hashed.sub } : {}),
        ...(hashed.sessionId ? { selectedSessionId: hashed.sessionId, viewLevel: 'session-detail' as const } : {}),
        ...(hashed.projectId ? { selectedProjectId: hashed.projectId } : {}),
      },
      // P-070: sub-view restored from the hash ('timeline' when absent —
      // the build omits the default, so state→hash→state round-trips).
      evolutionView: hashed.view ?? 'timeline',
      sessionContext: {
        sessionId: hashed.sessionId || session.currentSessionId || undefined,
        sessionName: session.currentSessionName || undefined,
        projectId: hashed.projectId || session.currentProjectId || undefined,
        projectName: session.currentProjectName || undefined,
      },
    };
  });

  const setActiveLens = useCallback((lens: LensType) => {
    setState(prev => ({ ...prev, activeLens: lens }));
  }, []);

  const setLayoutMode = useCallback((mode: LayoutMode) => {
    setState(prev => ({ ...prev, layoutMode: mode }));
  }, []);

  const setSecondaryLens = useCallback((lens?: LensType) => {
    setState(prev => ({ ...prev, secondaryLens: lens }));
  }, []);

  const setRightPanel = useCallback((panel: RightPanelContent) => {
    setState(prev => ({ ...prev, rightPanel: panel }));
  }, []);

  const setSessionContext = useCallback((ctx: Record<string, any>) => {
    logger.info('dashboard', 'setSessionContext', { time: new Date().toISOString(), ...ctx });
    
    // Handle both old format (sessionId, projectId) and new format (currentSessionId, currentProjectId)
    const sessionId = ctx.currentSessionId ?? ctx.sessionId;
    const sessionName = ctx.currentSessionName ?? ctx.sessionName;
    const projectId = ctx.currentProjectId ?? ctx.projectId;
    const projectName = ctx.currentProjectName ?? ctx.projectName;
    
    if (sessionId !== undefined) {
      session.setSession(sessionId, sessionName, projectId, projectName);
    } else if (projectId !== undefined) {
      session.setProject(projectId, projectName);
    }
    
    setState(prev => ({
      ...prev,
      sessionContext: {
        ...prev.sessionContext,
        sessionId: sessionId ?? prev.sessionContext.sessionId,
        sessionName: sessionName ?? prev.sessionContext.sessionName,
        projectId: projectId ?? prev.sessionContext.projectId,
        projectName: projectName ?? prev.sessionContext.projectName,
      },
    }));
    // Depend on the STABLE setSession/setProject callbacks, NOT the `session`
    // context value: SessionProvider republishes its value with a new identity
    // on every write (unmemoized + lastUpdated: Date.now()), which used to
    // recreate this setter, bust DashboardLens.handleActivityContextChange and
    // re-fire TaqwinHierarchicalView's context-notify effect in an infinite
    // loop ("Maximum update depth exceeded").
  }, [session.setSession, session.setProject]);

  const cycleLayoutMode = useCallback(() => {
    setState(prev => {
      const modes: LayoutMode[] = ['split', 'compact', 'focus'];
      const idx = modes.indexOf(prev.layoutMode);
      const next = modes[(idx + 1) % modes.length];
      return { ...prev, layoutMode: next };
    });
  }, []);

  const setActiveSubTab = useCallback((tab: DashboardSubTab) => {
    setState(prev => ({ ...prev, navigation: { ...prev.navigation, activeSubTab: tab } }));
  }, []);

  const setViewLevel = useCallback((level: ViewLevel) => {
    setState(prev => ({ ...prev, navigation: { ...prev.navigation, viewLevel: level } }));
  }, []);

  const setSelectedProjectId = useCallback((id: string | null) => {
    setState(prev => ({ ...prev, navigation: { ...prev.navigation, selectedProjectId: id } }));
    if (id) {
      session.setProject(id);
    }
    // Stable member dep — see setSessionContext for why `[session]` looped.
  }, [session.setProject]);

  const setSelectedSessionId = useCallback((id: string | null) => {
    setState(prev => ({ ...prev, navigation: { ...prev.navigation, selectedSessionId: id } }));
    if (id) {
      session.setSession(id);
    }
    // Stable member dep — see setSessionContext for why `[session]` looped.
  }, [session.setSession]);

  const setSearchTerm = useCallback((term: string) => {
    setState(prev => ({ ...prev, navigation: { ...prev.navigation, searchTerm: term } }));
  }, []);

  const setViewMode = useCallback((mode: 'timeline' | 'sections') => {
    setState(prev => ({ ...prev, navigation: { ...prev.navigation, viewMode: mode } }));
  }, []);

  const setEvolutionView = useCallback((view: EvolutionView) => {
    setState(prev => ({ ...prev, evolutionView: view }));
  }, []);

  // P-070: popstate restore — apply EVERY hash key in one state write so
  // Back/Forward lands on a consistent snapshot (no torn intermediate
  // renders). Absent keys follow the same defaults the hash build uses, so
  // restoring rebuilds the SAME hash (the 'none' plan — no echo loop).
  // Names aren't in the hash: keep them only while the id is unchanged.
  const applyHashState = useCallback((h: HashState) => {
    setState(prev => ({
      ...prev,
      activeLens: h.lens ?? prev.activeLens,
      evolutionView: h.view ?? 'timeline',
      navigation: {
        ...prev.navigation,
        activeSubTab: h.sub ?? prev.navigation.activeSubTab,
        selectedSessionId: h.sessionId ?? null,
        selectedProjectId: h.projectId ?? null,
        viewLevel: h.sessionId
          ? 'session-detail'
          : h.projectId
            ? 'sessions'
            : 'projects',
      },
      sessionContext: {
        ...prev.sessionContext,
        sessionId: h.sessionId,
        sessionName:
          h.sessionId && h.sessionId === prev.sessionContext.sessionId
            ? prev.sessionContext.sessionName
            : undefined,
        projectId: h.projectId,
        projectName:
          h.projectId && h.projectId === prev.sessionContext.projectId
            ? prev.sessionContext.projectName
            : undefined,
      },
    }));
    // Keep SessionProvider aligned (same name-less call setSelected* uses).
    if (h.sessionId) session.setSession(h.sessionId, undefined, h.projectId, undefined);
    else if (h.projectId) session.setProject(h.projectId, undefined);
  }, [session.setSession, session.setProject]);

  const requestSqliteNavigate = useCallback((req: Omit<SqliteNavigateRequest, 'ts'>) => {
    setState(prev => ({
      ...prev,
      activeLens: 'explorer',
      sqliteNavigateRequest: { ...req, ts: Date.now() },
    }));
  }, []);

  const clearSqliteNavigateRequest = useCallback(() => {
    setState(prev => ({ ...prev, sqliteNavigateRequest: null }));
  }, []);

  const [refreshToken, setRefreshToken] = useState(0);
  const refreshAll = useCallback(() => {
    setRefreshToken((t) => t + 1);
  }, []);

  // P-034: Toolbar extras slot (lens-specific controls).
  const [toolbarExtras, setToolbarExtras] = useState<React.ReactNode>(null);

  return (
    <FullViewerContext.Provider value={{
      ...state,
      setActiveLens,
      setLayoutMode,
      setSecondaryLens,
      setRightPanel,
      setSessionContext,
      cycleLayoutMode,
      setActiveSubTab,
      setViewLevel,
      setSelectedProjectId,
      setSelectedSessionId,
      setSearchTerm,
      setViewMode,
      setEvolutionView,
      applyHashState,
      requestSqliteNavigate,
      clearSqliteNavigateRequest,
      refreshToken,
      refreshAll,
      toolbarExtras,
      setToolbarExtras,
    }}>
      {children}
    </FullViewerContext.Provider>
  );
};

export const useFullViewer = (): FullViewerContextType => {
  const ctx = useContext(FullViewerContext);
  if (!ctx) throw new Error('useFullViewer must be used within FullViewerProvider');
  return ctx;
};
