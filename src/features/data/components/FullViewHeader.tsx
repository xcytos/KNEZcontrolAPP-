import React, { useState } from 'react';
import { Activity, Network, Download, MessageSquare } from 'lucide-react';
import { EventTypeFilters, ExportFormat } from '../types/SessionFullViewTypes';
import { ShowMenu } from './ShowMenu';

interface FullViewHeaderProps {
  activeView: 'timeline' | 'graph' | 'prompts';
  onViewChange: (view: 'timeline' | 'graph' | 'prompts') => void;
  filters: EventTypeFilters;
  onFilterChange: (filters: EventTypeFilters) => void;
  onExport: (format: 'json' | 'markdown') => void;
  onClose: () => void;
  /** P-044: 'page' = standalone modal header bar; 'toolbar' = content-only
   *  row published into the FullViewer top Toolbar extras slot. */
  variant?: 'page' | 'toolbar';
  /** P-053.2: session name lives in the header toolbar (removed from the
   *  sidebar rail). */
  sessionName?: string;
  /** P-053.4: partial-load failures keyed by source — shown inline in the
   *  Show menu next to the affected entry type. */
  dataErrors?: Record<string, string>;
}

// P-033.1: the six timeline filters live in a Show dropdown (collapsed by
// default) instead of six inline chips.
const FILTER_ITEMS: { key: keyof EventTypeFilters; label: string; color: string }[] = [
  { key: 'checkpoints', label: 'Checkpoints', color: 'text-blue-400' },
  { key: 'events', label: 'Events', color: 'text-purple-400' },
  { key: 'decisions', label: 'Decisions', color: 'text-orange-400' },
  { key: 'insights', label: 'Insights', color: 'text-yellow-400' },
  { key: 'files', label: 'Files', color: 'text-cyan-400' },
  { key: 'documents', label: 'Documents', color: 'text-pink-400' },
  // P-050: prompt + cycle entries in the session activity feed
  { key: 'prompts', label: 'Prompts', color: 'text-teal-400' },
  { key: 'cycles', label: 'Cycles', color: 'text-sky-400' },
];

export const FullViewHeader: React.FC<FullViewHeaderProps> = ({
  activeView,
  onViewChange,
  filters,
  onFilterChange,
  onExport,
  // P-055.1.2: the X/close icon is gone — ESC (modal) / the host's own
  // chrome owns dismissal, so `onClose` stays in the props contract but is
  // intentionally not destructured here.
  variant = 'page',
  sessionName,
  dataErrors,
}) => {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const exportFormats: ExportFormat[] = [
    { type: 'json', label: 'Export as JSON' },
    { type: 'markdown', label: 'Export as Markdown' },
  ];

  // P-053.4: load failures mapped onto the timeline filter keys (shared
  // ShowMenu renders them inline under the switch).
  const filterError = (key: keyof EventTypeFilters): string | undefined => {
    if (!dataErrors) return undefined;
    if (key === 'documents') return dataErrors.documents;
    if (key === 'files') return dataErrors.files;
    if (key === 'prompts' || key === 'cycles') return dataErrors.prompts;
    return dataErrors.hierarchy;
  };

  const content = (
    <>
      {/* Left: Tab Switcher */}
      <div className="flex items-center gap-1">
        <TabButton
          active={activeView === 'timeline'}
          onClick={() => onViewChange('timeline')}
          icon={Activity}
          label="Timeline"
        />
        <TabButton
          active={activeView === 'graph'}
          onClick={() => onViewChange('graph')}
          icon={Network}
          label="Relationship Graph"
        />
        <TabButton
          active={activeView === 'prompts'}
          onClick={() => onViewChange('prompts')}
          icon={MessageSquare}
          label="Prompts & State"
        />
        {/* P-053.2: session name moved here from the sidebar rail */}
        {sessionName && (
          <>
            <div className="w-px h-6 bg-zinc-700 mx-1.5 flex-shrink-0" />
            <div
              className="flex items-center gap-1.5 min-w-0 text-zinc-200"
              title={sessionName}
            >
              <Activity className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
              <span className="text-sm font-medium">{sessionName}</span>
            </div>
          </>
        )}
        {/* P-055.1.3: the Show button is CLIPPED to the LEFT side (right of
            the tabs + session name) instead of floating in the centre. */}
        {activeView === 'timeline' && (
          <div className="ml-2 flex-shrink-0">
            <ShowMenu
              title="Show"
              align="left"
              items={FILTER_ITEMS.map(item => ({
                key: item.key as string,
                label: item.label,
                color: item.color,
                checked: filters[item.key],
                onChange: (checked: boolean) => onFilterChange({ ...filters, [item.key]: checked }),
                error: filterError(item.key) ?? null,
              }))}
            />
          </div>
        )}
      </div>

      {/* Right: Export */}
      <div className="flex items-center gap-2">
        {/* Export Button with Dropdown */}
        <div className="relative">
          <button
            onClick={() => setExportMenuOpen(!exportMenuOpen)}
            className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-sm flex items-center gap-2 transition-colors"
            title="Export Session"
          >
            <Download className="w-4 h-4" />
            <span>Export</span>
          </button>

          {exportMenuOpen && (
            <>
              {/* Backdrop */}
              <div
                className="fixed inset-0 z-40"
                onClick={() => setExportMenuOpen(false)}
              />

              {/* Dropdown Menu */}
              <div className="absolute right-0 mt-2 w-48 bg-zinc-800 border border-zinc-700 rounded-lg shadow-xl z-50">
                {exportFormats.map((format) => (
                  <button
                    key={format.type}
                    onClick={() => {
                      onExport(format.type);
                      setExportMenuOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-700 transition-colors first:rounded-t-lg last:rounded-b-lg"
                  >
                    {format.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* P-055.1.2: the X/close icon was removed — dismissal is owned by
            ESC (modal hosts) / the host chrome. */}
      </div>
    </>
  );

  if (variant === 'toolbar') {
    return (
      <div className="flex items-center justify-between gap-3 w-full min-w-0">
        {content}
      </div>
    );
  }

  return (
    <div className="h-16 border-b border-zinc-800 bg-zinc-900 flex items-center justify-between px-6 flex-shrink-0">
      {content}
    </div>
  );
};

// TabButton Component
interface TabButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
}

const TabButton: React.FC<TabButtonProps> = ({ active, onClick, icon: Icon, label }) => {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`px-4 py-2 flex items-center gap-2 text-sm font-medium rounded transition-colors ${
        active
          ? 'bg-blue-600 text-white'
          : 'bg-transparent text-zinc-400 hover:text-zinc-300 hover:bg-zinc-800'
      }`}
    >
      <Icon className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );
};
