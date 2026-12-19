import React, { useState, useEffect } from 'react';
import { Maximize2, Minimize2, Columns, Layout, PanelRightClose, PanelRightOpen, RefreshCw, Bot } from 'lucide-react';
import type { LensType, LayoutMode, RightPanelContent } from './types';
import { LENS_REGISTRY } from './types';
import { Breadcrumb } from './Breadcrumb';
import type { Crumb } from './crumbs';

const LAYOUT_ICONS: Record<LayoutMode, React.ReactNode> = {
  full: <Layout className="w-4 h-4" />,
  compact: <Minimize2 className="w-4 h-4" />,
  split: <Columns className="w-4 h-4" />,
  focus: <Maximize2 className="w-4 h-4" />,
};

interface ToolbarProps {
  activeLens: LensType;
  layoutMode: LayoutMode;
  rightPanel: RightPanelContent;
  onCycleLayout: () => void;
  onToggleRightPanel: () => void;
  onRefresh: () => void;
  /** P-070: "where am I" chain (Project › Session › Lens › … › detail) —
   *  replaces the old lens-title + session-name pair. */
  crumbs?: Crumb[];
  /** P-034: lens-specific controls published via FullViewerContext
   *  toolbarExtras (graph lens stats/filters/toggles live here now). */
  extras?: React.ReactNode;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  activeLens,
  layoutMode,
  rightPanel,
  onCycleLayout,
  onToggleRightPanel,
  onRefresh,
  crumbs,
  extras,
}) => {
  const lensDef = LENS_REGISTRY.find(l => l.id === activeLens);
  const [spinning, setSpinning] = useState(false);

  // Agents launcher state broadcast by PlaygroundContainer (side panel / full view)
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [agentsFullView, setAgentsFullView] = useState(false);
  useEffect(() => {
    const onState = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      setAgentsOpen(!!detail.open);
      setAgentsFullView(!!detail.fullView);
    };
    window.addEventListener('playground:agents-state', onState);
    return () => window.removeEventListener('playground:agents-state', onState);
  }, []);

  const showAgentsControls = activeLens === 'playground';

  return (
    <div className="h-10 border-b border-zinc-800 bg-zinc-900/50 flex items-center justify-between px-4">
      <div className="flex items-center gap-3 min-w-0">
        {crumbs && crumbs.length > 0 ? (
          <Breadcrumb crumbs={crumbs} />
        ) : (
          <h1 className="text-sm font-semibold text-zinc-100">
            {lensDef?.label || 'Dashboard'}
          </h1>
        )}
        {showAgentsControls && (
          <div className="flex items-center gap-1 pl-1 border-l border-zinc-800">
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('playground:toggle-agents'))}
              className={`w-7 h-7 rounded flex items-center justify-center transition-all ${
                agentsOpen || agentsFullView
                  ? 'text-white bg-zinc-800'
                  : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'
              }`}
              title="AI Agent Playgrounds (side panel)"
              aria-label="Toggle AI Agent Playgrounds side panel"
              aria-pressed={agentsOpen}
            >
              <Bot className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* P-034: lens-specific extras slot (graph stats/filters/toggles) */}
      {extras && (
        <div className="flex items-center gap-3 flex-1 min-w-0 px-4 overflow-x-auto scrollbar-hide">
          {extras}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          onClick={() => {
            onRefresh();
            setSpinning(true);
            setTimeout(() => setSpinning(false), 1200);
          }}
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-all"
          title="Refresh all (R)"
          aria-label="Refresh all views"
        >
          <RefreshCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
        </button>
        <button
          onClick={onCycleLayout}
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-all"
          title={`Layout: ${layoutMode}`}
        >
          {LAYOUT_ICONS[layoutMode]}
        </button>
        <button
          onClick={onToggleRightPanel}
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-all"
          title={`Right panel: ${rightPanel} — click to cycle (agent → metadata → file detail)`}
          aria-label={`Right panel: ${rightPanel}. Click to cycle.`}
        >
          {rightPanel === 'none' ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
