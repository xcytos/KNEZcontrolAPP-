import React, { useState } from 'react';
import { LayoutDashboard, BarChart3, Columns2, HardDrive, Network, GitBranch, Terminal, MessageSquare, ChevronLeft } from 'lucide-react';
import type { LensType } from './types';

const LENS_ICONS: Record<LensType, React.ReactNode> = {
  dashboard: <LayoutDashboard className="w-5 h-5" />,
  evolution: <BarChart3 className="w-5 h-5" />,
  combined: <Columns2 className="w-5 h-5" />,
  explorer: <HardDrive className="w-5 h-5" />,
  graph: <Network className="w-5 h-5" />,
  repository: <GitBranch className="w-5 h-5" />,
  playground: <Terminal className="w-5 h-5" />,
  chat: <MessageSquare className="w-5 h-5" />,
};

const LENS_ORDER: LensType[] = ['dashboard', 'evolution', 'combined', 'explorer', 'graph', 'repository', 'playground', 'chat'];

interface ActivityBarProps {
  activeLens: LensType;
  onLensChange: (lens: LensType) => void;
}

/**
 * P-045: the collapse state lives INSIDE this component. Toggling re-renders
 * only this rail — never FullViewer, never the lens tree, never the context —
 * so hide/show is instant and nothing else can flip the state back (the old
 * context-level toggle re-rendered the entire 8-lens tree, which read as
 * flicker/lag and made the bar appear to bounce back).
 */
export const ActivityBar: React.FC<ActivityBarProps> = ({ activeLens, onLensChange }) => {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    // In-flow rail: a normal flex child (no absolute anchoring), always
    // visible and clickable regardless of what the lens content renders.
    return (
      <button
        onClick={() => setCollapsed(false)}
        type="button"
        className="w-6 flex-shrink-0 h-full bg-zinc-900 border-r border-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
        title="Show Activity Bar"
        aria-label="Show activity bar"
        aria-expanded={false}
      >
        <ChevronLeft className="w-4 h-4 rotate-180" />
      </button>
    );
  }

  return (
    <div className="w-12 flex-shrink-0 bg-zinc-900 border-r border-zinc-800 flex flex-col items-center py-4 gap-1 overflow-hidden">
      {LENS_ORDER.map((lens, i) => (
        <button
          key={lens}
          type="button"
          onClick={() => onLensChange(lens)}
          className={`w-10 h-10 flex-shrink-0 rounded-lg flex items-center justify-center transition-all ${
            activeLens === lens
              ? 'bg-blue-600 text-white shadow-lg'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'
          }`}
          title={`${lens.charAt(0).toUpperCase() + lens.slice(1)} (${i + 1})`}
          aria-label={`${lens} lens, shortcut ${i + 1}`}
        >
          {LENS_ICONS[lens]}
        </button>
      ))}
      <div className="flex-1 min-h-0" />
      <button
        onClick={() => setCollapsed(true)}
        type="button"
        className="w-10 h-10 flex-shrink-0 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
        title="Hide Activity Bar"
        aria-label="Hide activity bar"
        aria-expanded={true}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
    </div>
  );
};
