import React, { useEffect, useState } from 'react';
import { ActivityBar } from './ActivityBar';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';
import { DashboardLens } from './lenses/DashboardLens';
import { EvolutionLens } from './lenses/EvolutionLens';
import { ExplorerLens } from './lenses/ExplorerLens';
import { GraphLens } from './lenses/GraphLens';
import { RepositoryLens } from './lenses/RepositoryLens';
import { PlaygroundLens } from './lenses/PlaygroundLens';
import { ChatLens } from './lenses/ChatLens';
import { CombinedView } from '../viewer/CombinedView';
import { SessionContextPanel } from './panels/SessionContextPanel';
import { AgentChatPanel } from './panels/AgentChatPanel';
import { FileDetailPanel } from './panels/FileDetailPanel';
import { useFullViewer, FullViewerProvider } from './FullViewerContext';
import { LensErrorBoundary } from './LensErrorBoundary';
import { useFullViewerStats } from './hooks/useFullViewerStats';
import { LENS_ORDER, buildLocationHash, isEditableTarget, savePersistedLayout } from './navigation';
import type { LensType, RightPanelContent } from './types';

const RIGHT_PANEL_CYCLE: RightPanelContent[] = ['none', 'agent', 'metadata', 'filedetail'];

const FullViewerInner: React.FC<{
  connectionStatus: { online: boolean; isConnected: boolean; isModelReady: boolean; isDegraded: boolean };
}> = ({ connectionStatus }) => {
  const {
    activeLens, setActiveLens, layoutMode,
    showActivityBar, toggleActivityBar, rightPanel, setRightPanel,
    sessionContext, setSessionContext, cycleLayoutMode,
    secondaryLens, setSecondaryLens, refreshAll,
    toolbarExtras,
  } = useFullViewer();

  const { sessionMetrics: stats, statusBarMetrics: statusBarStats } = useFullViewerStats(sessionContext.sessionId);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const { navigation } = useFullViewer();

  useEffect(() => {
    if (activeLens === 'combined') {
      setRightPanel('none');
    }
  }, [activeLens, setRightPanel]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key >= '1' && e.key <= String(LENS_ORDER.length)) {
        setActiveLens(LENS_ORDER[Number(e.key) - 1]);
      } else if (e.key === 'r' || e.key === 'R') {
        refreshAll();
      } else if (e.key === '?') {
        setShowShortcuts((v) => !v);
      } else if (e.key === 'Escape' && showShortcuts) {
        setShowShortcuts(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveLens, refreshAll, showShortcuts]);

  useEffect(() => {
    savePersistedLayout({
      activeLens,
      activeSubTab: navigation.activeSubTab,
      layoutMode,
    });
    const hash = buildLocationHash({
      lens: activeLens,
      sub: activeLens === 'dashboard' ? navigation.activeSubTab : undefined,
      sessionId: navigation.selectedSessionId || undefined,
      projectId: navigation.selectedProjectId || undefined,
    });
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  }, [activeLens, layoutMode, navigation.activeSubTab, navigation.selectedSessionId, navigation.selectedProjectId]);

  const lensContent: Record<string, React.ReactNode> = {
    dashboard: <LensErrorBoundary lens="dashboard"><DashboardLens /></LensErrorBoundary>,
    evolution: <LensErrorBoundary lens="evolution"><EvolutionLens sessionContext={sessionContext} /></LensErrorBoundary>,
    combined: <LensErrorBoundary lens="combined"><CombinedView sessionContext={sessionContext} /></LensErrorBoundary>,
    explorer: <LensErrorBoundary lens="explorer"><ExplorerLens /></LensErrorBoundary>,
    graph: (
      <LensErrorBoundary lens="graph">
        <GraphLens
          onClose={() => setActiveLens('dashboard')}
          onNavigateToSession={(sessionId, projectId) => {
            setSessionContext({ sessionId, projectId });
            setActiveLens('evolution');
          }}
          onNavigateToProject={(projectId) => {
            setSessionContext({ projectId });
            setActiveLens('dashboard');
          }}
        />
      </LensErrorBoundary>
    ),
    repository: <LensErrorBoundary lens="repository"><RepositoryLens sessionContext={sessionContext} /></LensErrorBoundary>,
    playground: <LensErrorBoundary lens="playground"><PlaygroundLens /></LensErrorBoundary>,
    chat: <LensErrorBoundary lens="chat"><ChatLens sessionContext={sessionContext} /></LensErrorBoundary>,
  };

  const renderSecondaryLens = () => {
    if (!secondaryLens) return null;

    return (
      <div className="w-1/2 border-l border-zinc-800 bg-zinc-900/50 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-800 bg-zinc-900/80">
          <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
            {secondaryLens}
          </span>
          <button
            onClick={() => setSecondaryLens(undefined)}
            className="text-zinc-500 hover:text-zinc-300 text-xs"
          >
            Close
          </button>
        </div>
        <div className="flex-1 overflow-hidden">
          {lensContent[secondaryLens] || lensContent.dashboard}
        </div>
      </div>
    );
  };

  const renderRightPanel = () => {
    if (rightPanel === 'none') return null;
    if (layoutMode === 'compact' || layoutMode === 'focus') return null;

    switch (rightPanel) {
      case 'agent':
        return (
          <div className="w-80 border-l border-zinc-800 bg-zinc-900/30 flex flex-col overflow-hidden">
            <AgentChatPanel sessionContext={sessionContext} onClose={() => setRightPanel('none')} />
          </div>
        );
      case 'metadata':
        return (
          <div className="w-80 border-l border-zinc-800 bg-zinc-900/30 flex flex-col overflow-hidden">
            <SessionContextPanel sessionContext={sessionContext} stats={stats} onClose={() => setRightPanel('none')} />
          </div>
        );
      case 'filedetail':
        return (
          <div className="w-80 border-l border-zinc-800 bg-zinc-900/30 flex flex-col overflow-hidden">
            <FileDetailPanel onClose={() => setRightPanel('none')} />
          </div>
        );
      default:
        return null;
    }
  };

  const mainContentClass = layoutMode === 'compact' ? 'flex-1 overflow-hidden' : 'flex-1 flex flex-col overflow-hidden';

  return (
    // relative: anchors the ActivityBar reveal arrow (absolute left-0) to
    // THIS container — without it the button positions against a random
    // outer ancestor and the collapse/expand arrow stops receiving clicks.
    <div className="relative flex h-full bg-zinc-950 overflow-hidden">
      <ActivityBar
        activeLens={activeLens}
        onLensChange={setActiveLens}
        showActivityBar={showActivityBar}
        onToggle={toggleActivityBar}
      />

      <div className="flex-1 flex flex-col overflow-hidden">
        {(
          <Toolbar
            activeLens={activeLens}
            layoutMode={layoutMode}
            rightPanel={rightPanel}
            extras={toolbarExtras}
            onCycleLayout={cycleLayoutMode}
            onToggleRightPanel={() => {
              const idx = RIGHT_PANEL_CYCLE.indexOf(rightPanel);
              setRightPanel(RIGHT_PANEL_CYCLE[(idx + 1) % RIGHT_PANEL_CYCLE.length]);
            }}
            onRefresh={refreshAll}
            sessionContextName={sessionContext.sessionName}
          />
        )}

        <div className="flex-1 flex overflow-hidden">
          <div className={`${mainContentClass}`}>
            {Object.entries(lensContent).map(([lens, content]) => (
              <div key={lens} className="flex-1 flex flex-col overflow-hidden" style={{ display: activeLens === lens ? 'flex' : 'none' }}>
                {content}
              </div>
            ))}
          </div>
          {renderSecondaryLens()}
          {renderRightPanel()}
        </div>

        <StatusBar
          sessionContext={sessionContext}
          connectionStatus={connectionStatus}
          stats={statusBarStats}
        />
      </div>

      {showShortcuts && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-modal-top"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="bg-zinc-900 border border-zinc-700 rounded-lg shadow-xl p-5 w-72"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-sm font-semibold text-zinc-100 mb-3">Keyboard shortcuts</h2>
            <ul className="space-y-1.5">
              {LENS_ORDER.map((lens, i) => (
                <li key={lens} className="flex items-center gap-2 text-xs text-zinc-300">
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded font-mono text-[10px]">
                    {i + 1}
                  </kbd>
                  <span className="capitalize">{lens}</span>
                </li>
              ))}
              <li className="flex items-center gap-2 text-xs text-zinc-300 pt-1">
                <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded font-mono text-[10px]">R</kbd>
                <span>Refresh all views</span>
              </li>
              <li className="flex items-center gap-2 text-xs text-zinc-300">
                <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded font-mono text-[10px]">?</kbd>
                <span>Toggle this panel</span>
              </li>
            </ul>
            <button
              onClick={() => setShowShortcuts(false)}
              className="mt-4 w-full px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded text-xs text-zinc-200 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const FullViewer: React.FC<{
  initialLens?: LensType;
  connectionStatus: { online: boolean; isConnected: boolean; isModelReady: boolean; isDegraded: boolean };
}> = ({ initialLens = 'dashboard', connectionStatus }) => {
  return (
    <FullViewerProvider initialState={{ activeLens: initialLens }}>
      <FullViewerInner connectionStatus={connectionStatus} />
    </FullViewerProvider>
  );
};
