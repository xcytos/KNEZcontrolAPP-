import React, { useState, useRef } from 'react';
import {
  LayoutDashboard,
  BarChart3,
  Columns2,
  HardDrive,
  Network,
  GitBranch,
  Terminal,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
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

/**
 * P-047 root cause (verified — no unmount path exists in the app):
 * AppContent has a single return (loading is an inline overlay), Model/
 * Session/Playground providers always render children, FullViewer is
 * explicitly persistent ("rendered persistently to preserve state"), there
 * are no keys on the chain, and the only reloads are the manual ErrorBoundary
 * / PromptsView buttons. So the bar "re-expanding" comes from a SECOND toggle
 * event — the collapsed rail sits exactly where the cursor rests after
 * clicking hide, so a double-click/tap (Windows default interval 500ms)
 * re-expands it — plus full reloads (HMR, manual reload) resetting useState.
 *
 * Fixes: localStorage persistence (survives reload/remount/restart) and a
 * 550ms toggle lock (just above the OS double-click window).
 */
const STORAGE_KEY = 'knez.activityBar.collapsed';
const TOGGLE_LOCK_MS = 550;

const readPersistedCollapsed = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

interface ActivityBarProps {
  activeLens: LensType;
  onLensChange: (lens: LensType) => void;
}

/**
 * P-045/P-047: collapse state lives INSIDE this component — toggling
 * re-renders only this rail (instant, never bounces via context/tree
 * re-renders). P-048: redesigned toggle affordances — PanelLeftClose at the
 * bottom of the bar to collapse, a full-height rail with PanelLeftOpen +
 * vertical ACTIVITY label to expand.
 */
export const ActivityBar: React.FC<ActivityBarProps> = ({ activeLens, onLensChange }) => {
  const [collapsed, setCollapsed] = useState(readPersistedCollapsed);
  const lastToggleRef = useRef(0);

  const toggle = () => {
    const now = Date.now();
    // P-047: ignore click bounce / double-clicks inside the OS window —
    // otherwise the second click lands on the rail and re-expands instantly.
    if (now - lastToggleRef.current < TOGGLE_LOCK_MS) return;
    lastToggleRef.current = now;
    const next = !collapsed;
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // storage unavailable — state still applies for this mount
    }
    setCollapsed(next);
  };

  if (collapsed) {
    // In-flow rail: a normal flex child (no absolute anchoring), always
    // visible and clickable regardless of what the lens content renders.
    return (
      <button
        onClick={toggle}
        type="button"
        className="w-7 flex-shrink-0 h-full bg-zinc-900 border-r border-zinc-800 flex flex-col items-center justify-center gap-2.5 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors group"
        title="Show Activity Bar"
        aria-label="Show activity bar"
        aria-expanded={false}
      >
        <PanelLeftOpen className="w-4 h-4 transition-colors group-hover:text-purple-300" />
        <span className="[writing-mode:vertical-rl] rotate-180 text-[9px] font-semibold uppercase tracking-[0.18em] text-zinc-600 group-hover:text-zinc-400 select-none">
          Activity
        </span>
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
      {/* P-048: redesigned collapse control — a bordered handle with the
          PanelLeftClose glyph instead of the bare chevron */}
      <button
        onClick={toggle}
        type="button"
        className="w-10 h-9 flex-shrink-0 rounded-md border border-zinc-700/70 bg-zinc-800/60 hover:bg-zinc-700 hover:border-zinc-600 flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors"
        title="Collapse activity bar"
        aria-label="Hide activity bar"
        aria-expanded={true}
      >
        <PanelLeftClose className="w-4 h-4" />
      </button>
    </div>
  );
};
