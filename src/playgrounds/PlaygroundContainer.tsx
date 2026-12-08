import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Code, Plus, X, Eye, EyeOff, RefreshCw, ChevronUp, ChevronDown, Link2, Bot, Minimize2, Maximize2 } from 'lucide-react';
import { PlaygroundType } from '../domain/PlaygroundTypes';
import AgentManagerPanel from './AgentManagerPanel';
import { ViewManager } from '../features/viewer/ViewManager';
import { CreateViewDialog } from '../features/viewer/CreateViewDialog';
import { usePlaygroundState } from './PlaygroundContext';
import { taqwinDataService } from '../services/data/TaqwinDataService';
import { playgroundSDK } from '../services/playground/PlaygroundSDK';
import { formatDateTime } from '../utils/datetime';

interface PlaygroundContainerProps {
  /** Live FullViewer sessionContext id — enables "Use current" in the Assign Session dialog. */
  currentSessionId?: string;
}

export const PlaygroundContainer: React.FC<PlaygroundContainerProps> = ({ currentSessionId }) => {
  const {
    tabs, viewState, refreshTab,
    addTerminal, addOpenCode, launchAgent, closeTab, selectTab,
    registerViewport, showTerminalHeader, setShowTerminalHeader,
  } = usePlaygroundState();

  // Stable ID for this container instance — survives renders, unique per mount
  const containerIdRef = useRef(`pc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const handleViewportRef = useCallback((el: HTMLDivElement | null) => {
    registerViewport(containerIdRef.current, el);
  }, [registerViewport]);

  const [showSlidePanel, setShowSlidePanel] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [showAssignSession, setShowAssignSession] = useState(false);

  // Fix (CA024 T-012): the dialog previously delivered the view NAME where the sessionId
  // belonged — views were saved with garbage session refs. Now the dialog validates the
  // session against the live TAQWIN DB and returns the canonical UUID + projectId.
  const handleAssignSession = useCallback((
    name: string,
    sessionId?: string,
    projectId?: string,
    meta?: { sessionDisplayId?: string; sessionNameSnapshot?: string },
  ) => {
    if (!sessionId) return;
    const playgroundTabs = tabs
      .filter(t => t.type !== PlaygroundType.AGENT_MANAGER)
      .map(t => ({
        type: t.type as 'terminal' | 'opencode' | 'agent',
        label: t.label,
        agentId: t.agentId,
        agentSessionId: t.agentSessionId,
      }));
    ViewManager.create(name, sessionId, projectId, playgroundTabs, undefined, {
      ...meta,
      verifiedAt: new Date().toISOString(),
    });
    setShowAssignSession(false);
  }, [tabs]);

  const validateSessionRef = useCallback(
    (input: string) => taqwinDataService.validateSessionId(input).then(r => ({
      valid: r.valid,
      resolvedId: r.resolvedId,
      error: r.error,
      displayId: r.session?.display_id,
      sessionName: r.session?.name,
      sessionStatus: r.session?.status,
      projectId: r.session?.project_id,
    })),
    [],
  );

  const activeTab = tabs.find(t => t.id === viewState.panel.activeTabId);

  // Agents quick-access (CA024 T-016): launcher lives in the FullViewer Toolbar
  // lens header; the side-panel drawer is the DEFAULT load path.
  const [showAgents, setShowAgents] = useState(false);

  // Tab the user was on before entering the Agents full view — restored on exit.
  const agentsPrevTabRef = useRef<string | null>(null);
  const activeTabIdRef = useRef(viewState.panel.activeTabId);
  activeTabIdRef.current = viewState.panel.activeTabId;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const exitAgentsFullView = useCallback(() => {
    const fallback = tabsRef.current.find(t => t.type !== PlaygroundType.AGENT_MANAGER)?.id ?? null;
    const target = agentsPrevTabRef.current && agentsPrevTabRef.current !== 'agent-manager'
      ? agentsPrevTabRef.current
      : fallback;
    if (target) selectTab(target);
  }, [selectTab]);

  // Full-view entry: remember the current tab, close the side layer, select the
  // agent-manager tab. Triggered from the expand icon inside the agents side panel
  // (and the playground:agents-fullview window event for external dispatchers).
  const openAgentsFullView = useCallback(() => {
    const current = activeTabIdRef.current;
    if (current && current !== 'agent-manager') {
      agentsPrevTabRef.current = current;
    }
    setShowAgents(false);
    selectTab('agent-manager');
  }, [selectTab]);

  // Lens-header button (Toolbar) talks to this container via window events.
  useEffect(() => {
    const onToggleAgents = () => setShowAgents(v => !v);
    window.addEventListener('playground:toggle-agents', onToggleAgents);
    window.addEventListener('playground:agents-fullview', openAgentsFullView);
    return () => {
      window.removeEventListener('playground:toggle-agents', onToggleAgents);
      window.removeEventListener('playground:agents-fullview', openAgentsFullView);
    };
  }, [openAgentsFullView]);

  // Broadcast panel/full-view state so the Toolbar header buttons can show active styling.
  const isAgentsFullView = activeTab?.type === PlaygroundType.AGENT_MANAGER;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('playground:agents-state', {
      detail: { open: showAgents, fullView: isAgentsFullView },
    }));
  }, [showAgents, isAgentsFullView]);

  // Auto-uncollapse when the Agents full view is active — content must never be hidden for AgentManagerPanel
  useEffect(() => {
    if (activeTab?.type === PlaygroundType.AGENT_MANAGER) {
      setPanelCollapsed(false);
    }
  }, [activeTab?.type]);

  return (
    <div className="relative flex flex-col flex-1 min-h-0 bg-gray-900">
      <div className="flex items-center justify-between bg-gray-800 border-b border-gray-700 select-none flex-shrink-0">
        <div className="flex items-center overflow-x-auto">
          {tabs.filter(tab => tab.type !== PlaygroundType.AGENT_MANAGER).map(tab => {
            const Icon = tab.icon;
            const isActive = viewState.panel.activeTabId === tab.id;
            return (
              <div
                key={tab.id}
                className={`group flex items-center gap-1 px-2.5 py-2 text-xs font-medium border-r border-gray-700 cursor-pointer transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-800 text-gray-400 hover:text-gray-200 hover:bg-gray-700'
                }`}
                onClick={() => selectTab(tab.id)}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{tab.label}</span>
                {tab.closable && (
                  <>
                    {tab.type === PlaygroundType.TERMINAL && (
                      <button
                        onClick={(e) => refreshTab(tab.id, e)}
                        className="ml-1 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-gray-700 transition-opacity"
                        title="Restart Playground"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      onClick={(e) => closeTab(tab.id, e)}
                      className="ml-1 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-gray-700 transition-opacity"
                      title="Close"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            );
          })}
          <button
            onClick={addTerminal}
            className="flex items-center gap-1 px-2 py-2 text-xs text-gray-400 hover:text-white hover:bg-gray-700 transition-colors border-r border-gray-700"
            title="New Playground"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={addOpenCode}
            className="flex items-center gap-1 px-2 py-2 text-xs text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
            title="New OpenCode"
          >
            <Code className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-1 px-2 flex-shrink-0">
          <button
            onClick={() => setShowTerminalHeader(v => !v)}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
            title={showTerminalHeader ? 'Hide Playground Header' : 'Show Playground Header'}
          >
            {showTerminalHeader ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden min-h-0">
        <div className="flex flex-col overflow-hidden flex-1 min-h-0">
            <div
              className="flex flex-col overflow-hidden flex-1 min-h-0"
              style={{ display: panelCollapsed ? 'none' : 'flex' }}
            >
            {/* Viewport for shared terminal panels — rendered by PlaygroundProvider */}
            <div className="flex-1 relative bg-gray-900 min-h-0">
              {/* Always render viewport div so overlay has a positioning reference */}
              <div ref={handleViewportRef} className="absolute inset-0" />
              {/* Full-page Agents view — reached via the lens-header full-view icon (tab chip is hidden) */}
              {activeTab?.type === PlaygroundType.AGENT_MANAGER && (
                <div className="absolute inset-0 z-10 flex flex-col bg-gray-900">
                  <div className="flex items-center justify-between px-3 py-1.5 border-b border-gray-700 bg-gray-800 flex-shrink-0 select-none">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-gray-200">
                      <Bot className="w-3.5 h-3.5" />
                      Agents — full view
                    </span>
                    <button
                      onClick={exitAgentsFullView}
                      className="p-1 rounded hover:bg-gray-700 text-gray-300"
                      title="Exit full view"
                      aria-label="Exit Agents full view"
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-hidden min-h-0">
                    <AgentManagerPanel
                      sdk={undefined as any}
                      onLaunch={(agent) => {
                        exitAgentsFullView();
                        launchAgent(agent);
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {showSlidePanel && (
          <div className="w-64 border-l border-gray-700 bg-gray-900 flex-shrink-0 flex flex-col min-h-0">
            <div className="p-3 text-xs text-gray-400 font-medium border-b border-gray-700">
              Active Tabs
            </div>
            <div className="overflow-y-auto p-2" style={{ maxHeight: '40%' }}>
              {tabs.filter(tab => tab.type !== PlaygroundType.AGENT_MANAGER).map(tab => {
                const Icon = tab.icon;
                const isActive = viewState.panel.activeTabId === tab.id;
                return (
                  <div
                    key={tab.id}
                    onClick={() => selectTab(tab.id)}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer mb-0.5 ${
                      isActive
                        ? 'bg-gray-700 text-white'
                        : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="p-3 text-xs text-gray-400 font-medium border-t border-b border-gray-700">
              Past Sessions (persisted across restarts)
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {viewState.savedSessions.length === 0 ? (
                <div className="text-xs text-gray-600 px-2 py-1">
                  No previous sessions
                </div>
              ) : (
                viewState.savedSessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col gap-0.5 px-2 py-1.5 rounded text-xs mb-0.5 text-gray-400"
                  >
                    <span className="text-gray-300 truncate">{s.name}</span>
                    <span className="text-gray-600">
                      {formatDateTime(s.lastActivity)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between px-3 py-1 bg-gray-800 border-t border-gray-700 text-xs text-gray-400 flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPanelCollapsed(v => !v)}
            className="hover:text-white transition-colors p-0.5"
            title={panelCollapsed ? 'Expand Panel' : 'Collapse Panel'}
          >
            {panelCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          <span>{activeTab?.label || 'No tab'}</span>
          {viewState.savedSessions.length > 0 && (
            <>
              <span className="text-gray-600">|</span>
              <span>{viewState.savedSessions.length} session{viewState.savedSessions.length !== 1 ? 's' : ''} saved</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAssignSession(true)}
            className="hover:text-white transition-colors flex items-center gap-1"
            title="Assign a TAQWIN session to create a View"
          >
            <Link2 size={12} />
            <span>Assign Session</span>
          </button>
          <button
            onClick={() => setShowSlidePanel(v => !v)}
            className="hover:text-white transition-colors"
          >
            {showSlidePanel ? 'Hide Sessions' : 'Sessions'}
          </button>
        </div>
      </div>

      {showAssignSession && (
        <CreateViewDialog
          defaultName={`Playground - ${activeTab?.label || 'session'}`}
          onSave={handleAssignSession}
          onClose={() => setShowAssignSession(false)}
          requireSessionId
          currentSessionId={currentSessionId}
          validateSessionId={validateSessionRef}
        />
      )}

      {/* Agents quick-access — forward layer ON TOP of the playground.
          z-[60] beats the shared terminal overlay (z-index var(--z-modal)=50 rendered
          after children by PlaygroundProvider) — equal-z would lose on DOM order. */}
      {showAgents && (
        <div
          className="absolute inset-0 z-[60] bg-black/40 flex items-start justify-end"
          onClick={() => setShowAgents(false)}
        >
          <div
            className="w-96 h-full bg-gray-900 border-l border-gray-700 shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-2 border-b border-gray-700 flex items-center justify-between">
              <h3 className="text-xs font-medium text-gray-200">AI Agent Playgrounds</h3>
              <div className="flex items-center gap-1">
                <button
                  onClick={openAgentsFullView}
                  className="p-1 rounded hover:bg-gray-700 text-gray-300"
                  title="Agents full view"
                  aria-label="Open Agents full view"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
                <button
                  onClick={() => setShowAgents(false)}
                  className="p-1 rounded hover:bg-gray-700 text-gray-300"
                  title="Close"
                  aria-label="Close Agents panel"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden">
              <AgentManagerPanel
                sdk={playgroundSDK}
                onLaunch={(agent) => {
                  setShowAgents(false);
                  launchAgent(agent);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PlaygroundContainer;
