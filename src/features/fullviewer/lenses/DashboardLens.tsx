import React, { useCallback, useState, useEffect } from 'react';
import { LayoutDashboard, Activity, Network } from 'lucide-react';
import { TaqwinHierarchicalView } from '../../data/TaqwinHierarchicalView';
import { ActiveSessionsPanel } from '../../dashboard/ActiveSessionsPanel';
import { RelationshipGraph } from '../../data/components/RelationshipGraph';
import { useFullViewer } from '../FullViewerContext';
import type { DashboardSubTab, SessionContext } from '../types';
import { logger } from '../../../services/utils/LogService';
import { colors, borderRadius } from '../../../design/tokens';

export const DashboardLens: React.FC = () => {
  const {
    sessionContext, setSessionContext,
    navigation, setActiveSubTab,
    setSelectedSessionId, setSelectedProjectId, setViewLevel,
    requestSqliteNavigate,
  } = useFullViewer();
  const { selectedSessionId, selectedProjectId, viewLevel } = navigation;

  const handleActivityContextChange = useCallback((ctx: SessionContext) => {
    setSessionContext(ctx);
    if (ctx.sessionId) setSelectedSessionId(ctx.sessionId);
    if (ctx.projectId) setSelectedProjectId(ctx.projectId);
    if (ctx.sessionId && ctx.projectId) setViewLevel('session-detail');
    else if (ctx.projectId) setViewLevel('sessions');
    else setViewLevel('projects');
  }, [setSessionContext, setSelectedSessionId, setSelectedProjectId, setViewLevel]);

  // Graph data state
  const [graphProjects, setGraphProjects] = useState<any[]>([]);
  const [graphSessions, setGraphSessions] = useState<any[]>([]);
  const [graphDocuments, setGraphDocuments] = useState<any[]>([]);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);

  useEffect(() => {
    if (navigation.activeSubTab === 'graph') {
      setGraphLoading(true);
      setGraphError(null);
      import('../../../services/data/TaqwinDataService')
        .then(({ taqwinDataService }) => {
          return Promise.all([
            taqwinDataService.getProjectHierarchy(),
            taqwinDataService.listSessions(10000),
            taqwinDataService.getSessionDocuments(''),
          ]);
        })
        .then(([projects, sessions, documents]) => {
          setGraphProjects(projects);
          setGraphSessions(sessions);
          setGraphDocuments(documents);
        })
        .catch((err) => {
          logger.error('graph', 'Failed to load graph data', { error: String(err) });
          setGraphError(err instanceof Error ? err.message : 'Failed to load graph data');
        })
        .finally(() => setGraphLoading(false));
    }
  }, [navigation.activeSubTab]);

  const tabs = [
    { id: 'hierarchy' as DashboardSubTab, label: 'Hierarchy', icon: LayoutDashboard },
    { id: 'sessions' as DashboardSubTab, label: 'Sessions', icon: Activity },
    { id: 'graph' as DashboardSubTab, label: 'Graph', icon: Network },
  ];

  return (
    <div className="flex flex-col h-full">
      <div className={`flex gap-1 px-4 py-2 border-b ${colors.border.default} bg-zinc-900/30 flex-shrink-0`} role="tablist" aria-label="Dashboard views">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={navigation.activeSubTab === tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 ${borderRadius.md} text-xs transition-all ${
                navigation.activeSubTab === tab.id
                  ? `${colors.semantic.blue[500]} text-white shadow-sm`
                  : `${colors.text.tertiary} hover:text-zinc-200 hover:bg-zinc-800`
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 flex flex-col overflow-hidden" style={{ display: navigation.activeSubTab === 'hierarchy' ? 'flex' : 'none' }}>
          <TaqwinHierarchicalView
            onNavigateToSqlite={(tableName, filter, issueType) =>
              requestSqliteNavigate({ tableName, filter, issueType })
            }
            onActivityContextChange={handleActivityContextChange}
            onNavigateToGraph={(sessionId, projectId) => {
              if (sessionId) setSelectedSessionId(sessionId);
              if (projectId) setSelectedProjectId(projectId);
              setActiveSubTab('graph');
            }}
            controlledNavigation={{
              viewLevel,
              selectedProjectId,
              selectedSessionId,
              onViewLevelChange: setViewLevel,
              onSelectedProjectIdChange: setSelectedProjectId,
              onSelectedSessionIdChange: setSelectedSessionId,
            }}
          />
        </div>
        <div className="flex-1 flex flex-col overflow-hidden" style={{ display: navigation.activeSubTab === 'sessions' ? 'flex' : 'none' }}>
          <ActiveSessionsPanel
            currentSessionId={sessionContext.sessionId}
            currentProjectId={sessionContext.projectId}
            onSessionClick={(sessionId, projectId) => {
              handleActivityContextChange({ sessionId, projectId });
              setActiveSubTab('hierarchy');
            }}
          />
        </div>
        <div className="flex-1 flex flex-col overflow-hidden" style={{ display: navigation.activeSubTab === 'graph' ? 'flex' : 'none' }}>
          {graphLoading ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                <p className="text-sm text-zinc-400">Loading graph data...</p>
              </div>
            </div>
          ) : graphError ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <p className="text-sm text-red-400 mb-2">{graphError}</p>
                <button
                  onClick={() => setActiveSubTab('graph')}
                  className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-xs text-zinc-300"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <RelationshipGraph
              projects={graphProjects}
              allSessions={graphSessions}
              allDocuments={graphDocuments}
              onClose={() => setActiveSubTab('hierarchy')}
              onNavigateToProject={(projectId) => {
                setSelectedProjectId(projectId);
                setViewLevel('sessions');
                setActiveSubTab('hierarchy');
              }}
              onNavigateToSession={(sessionId, projectId) => {
                setSelectedSessionId(sessionId);
                if (projectId) setSelectedProjectId(projectId);
                setViewLevel('session-detail');
                setActiveSubTab('hierarchy');
              }}
              onNavigateToDocument={(documentId) => {
                requestSqliteNavigate({ tableName: 'documents', filter: documentId });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
