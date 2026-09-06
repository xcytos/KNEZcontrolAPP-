import React, { createContext, useContext, useState, useCallback, ReactNode, useRef } from 'react';

export type ViewLevel = 'projects' | 'sessions' | 'session-detail';

export interface SessionState {
  currentSessionId: string | null;
  currentProjectId: string | null;
  currentSessionName: string | null;
  currentProjectName: string | null;
  viewLevel: ViewLevel;
  lastUpdated: number;
}

// Legacy interface for backward compatibility
export interface SessionContextLegacy {
  sessionId?: string;
  sessionName?: string;
  projectId?: string;
  projectName?: string;
}

interface SessionContextType extends SessionState {
  setSession: (sessionId: string | null, sessionName?: string, projectId?: string, projectName?: string) => void;
  setProject: (projectId: string | null, projectName?: string) => void;
  setViewLevel: (level: ViewLevel) => void;
  clearSession: () => void;
  navigateToSession: (sessionId: string, projectId?: string, sessionName?: string) => void;
  navigateToProject: (projectId: string, projectName?: string) => void;
  navigateBack: () => void;
}

const defaultState: SessionState = {
  currentSessionId: null,
  currentProjectId: null,
  currentSessionName: null,
  currentProjectName: null,
  viewLevel: 'projects',
  lastUpdated: Date.now(),
};

const SessionContext = createContext<SessionContextType | null>(null);

export const SessionProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<SessionState>(defaultState);
  const navigationHistoryRef = useRef<SessionState[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  const pushHistory = useCallback(() => {
    navigationHistoryRef.current = [...navigationHistoryRef.current.slice(-9), stateRef.current];
  }, []);

  const setSession = useCallback((sessionId: string | null, sessionName?: string, projectId?: string, projectName?: string) => {
    setState(prev => {
      pushHistory();
      return {
        ...prev,
        currentSessionId: sessionId,
        currentSessionName: sessionName || prev.currentSessionName,
        currentProjectId: projectId || prev.currentProjectId,
        currentProjectName: projectName || prev.currentProjectName,
        viewLevel: sessionId ? 'session-detail' : prev.viewLevel,
        lastUpdated: Date.now(),
      };
    });
  }, [pushHistory]);

  const setProject = useCallback((projectId: string | null, projectName?: string) => {
    setState(prev => {
      pushHistory();
      return {
        ...prev,
        currentProjectId: projectId,
        currentProjectName: projectName || prev.currentProjectName,
        currentSessionId: projectId ? prev.currentSessionId : null,
        currentSessionName: projectId ? prev.currentSessionName : null,
        viewLevel: projectId ? 'sessions' : 'projects',
        lastUpdated: Date.now(),
      };
    });
  }, [pushHistory]);

  const setViewLevel = useCallback((level: ViewLevel) => {
    setState(prev => ({
      ...prev,
      viewLevel: level,
      lastUpdated: Date.now(),
    }));
  }, []);

  const clearSession = useCallback(() => {
    setState(() => {
      pushHistory();
      return {
        ...defaultState,
        lastUpdated: Date.now(),
      };
    });
  }, [pushHistory]);

  const navigateToSession = useCallback((sessionId: string, projectId?: string, sessionName?: string) => {
    setSession(sessionId, sessionName, projectId);
  }, [setSession]);

  const navigateToProject = useCallback((projectId: string, projectName?: string) => {
    setProject(projectId, projectName);
  }, [setProject]);

  const navigateBack = useCallback(() => {
    const history = navigationHistoryRef.current;
    if (history.length > 0) {
      const previousState = history[history.length - 1];
      navigationHistoryRef.current = history.slice(0, -1);
      setState(previousState);
    }
  }, []);

  return (
    <SessionContext.Provider value={{
      ...state,
      setSession,
      setProject,
      setViewLevel,
      clearSession,
      navigateToSession,
      navigateToProject,
      navigateBack,
    }}>
      {children}
    </SessionContext.Provider>
  );
};

export const useSession = (): SessionContextType => {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
};

export default SessionContext;
