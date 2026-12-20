import React, { useCallback } from 'react';
import { LayoutDashboard, Activity, Network } from 'lucide-react';
import { TaqwinHierarchicalView } from '../../data/TaqwinHierarchicalView';
import { ActiveSessionsPanel } from '../../dashboard/ActiveSessionsPanel';
import { RelationshipGraph } from '../../data/components/RelationshipGraph';
import { useFullViewer } from '../FullViewerContext';
import type { DashboardSubTab, SessionContext } from '../types';
import { useGraphData } from '../../../hooks/useGraphData';
import { colors, borderRadius } from '../../../design/tokens';

export const DashboardLens: React.FC = () => {
  const {
    sessionContext, setSessionContext,
    navigation, setActiveSubTab,
    setSelectedSessionId, setSelectedProjectId, setViewLevel,
    requestSqliteNavigate, refreshToken,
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

  const {
    projects: graphProjects,
    sessions: graphSessions,
    documents: graphDocuments,
    loading: graphLoading,
    error: graphError,
    retry: retryGraph,
  } = useGraphData({ enabled: navigation.activeSubTab === 'graph', refreshSignal: refreshToken });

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
            refreshSignal={refreshToken}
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
              // P-074: select ONLY — the old setActiveSubTab('hierarchy')
              // jump here fired on the FIRST click of a double-click and
              // hid this list before the second click could land, making
              // detail-on-double-click unreachable. The hierarchy tab is
              // one click away; selection is visible via the row ring.
              handleActivityContextChange({ sessionId, projectId });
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
                  onClick={retryGraph}
                  className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-xs text-zinc-300"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <RelationshipGraph
              hideHeader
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
                requestSqliteNavigate({ tableName: 'documents', filter: documentId, source: 'postgres' });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
