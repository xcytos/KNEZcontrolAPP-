import React, { useState } from 'react';
import { X, Activity, Network, Download, CheckSquare, Square, MessageSquare, ChevronDown } from 'lucide-react';
import { EventTypeFilters, ExportFormat } from '../types/SessionFullViewTypes';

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
  onClose,
  variant = 'page',
}) => {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [showMenuOpen, setShowMenuOpen] = useState(false);

  const exportFormats: ExportFormat[] = [
    { type: 'json', label: 'Export as JSON' },
    { type: 'markdown', label: 'Export as Markdown' },
  ];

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
      </div>

      {/* Center: Show dropdown (timeline filters — collapsed by default) */}
      {activeView === 'timeline' && (
        <div className="relative">
          <button
            onClick={() => setShowMenuOpen(v => !v)}
            aria-expanded={showMenuOpen}
            aria-haspopup="true"
            className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-all ${
              showMenuOpen
                ? 'border-blue-600 bg-blue-600/20 text-blue-300'
                : 'border-zinc-700 bg-zinc-800/50 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
            }`}
            title="Show timeline entries"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Show</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${showMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {showMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowMenuOpen(false)}
              />
              <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-48 bg-zinc-800 border border-zinc-700 rounded-lg shadow-xl z-50 py-1.5">
                {FILTER_ITEMS.map(item => {
                  const active = filters[item.key];
                  return (
                    <button
                      key={item.key}
                      onClick={() => onFilterChange({ ...filters, [item.key]: !active })}
                      aria-pressed={active}
                      className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium transition-colors ${
                        active ? 'text-zinc-100 hover:bg-zinc-700' : 'text-zinc-500 hover:bg-zinc-700 hover:text-zinc-300'
                      }`}
                    >
                      {active ? (
                        <CheckSquare className={`w-3.5 h-3.5 ${item.color}`} />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-zinc-600" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Right: Export & Close */}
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

        {/* Close Button */}
        <button
          onClick={onClose}
          className="p-2 hover:bg-zinc-800 rounded transition-colors"
          title="Close (ESC)"
          aria-label="Close session view"
        >
          <X className="w-5 h-5 text-zinc-400" />
        </button>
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
