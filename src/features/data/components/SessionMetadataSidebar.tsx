import React, { useState } from 'react';
import {
  CheckCircle,
  Target,
  Brain,
  FileText,
  Activity,
  Calendar,
  Folder,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Users,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import { SessionData, SessionStats } from '../types/SessionFullViewTypes';
import { formatDateOnly } from '../../../utils/datetime';

interface SessionMetadataSidebarProps {
  session: SessionData | null;
  stats: SessionStats;
  loading?: boolean;
  allProjectSessions?: any[];
  onSwitchSession?: (sessionId: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** P-031.2.3: prompt-based states shown in the collapsed rail. */
  promptSummary?: { total: number; cycle: number; phase?: string } | null;
  /** P-052.3.2: stat card dot navigation — jump the view to the k-th item
   *  (0-based index) of the given stat type. */
  onStatDotClick?: (type: string, index: number) => void;
}

export const SessionMetadataSidebar: React.FC<SessionMetadataSidebarProps> = ({
  session,
  stats,
  loading,
  allProjectSessions = [],
  onSwitchSession,
  collapsed = false,
  onToggleCollapse,
  promptSummary = null,
  onStatDotClick,
}) => {
  const [sessionDropdownOpen, setSessionDropdownOpen] = useState(false);
  // P-052.3.2: which stat card's dot strip is open (stat type key)
  const [openDots, setOpenDots] = useState<string | null>(null);

  if (loading || !session) {
    return (
      <div className={`${collapsed ? 'w-12' : 'w-80'} border-r border-zinc-800 bg-zinc-900 flex flex-col transition-all duration-200`}>
        {collapsed ? (
          <button
            onClick={onToggleCollapse}
            className="p-3 hover:bg-zinc-800 transition-colors"
            title="Expand sidebar"
          >
            <ChevronRight className="w-5 h-5 text-zinc-400" />
          </button>
        ) : (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-4 bg-zinc-800 rounded w-3/4" />
            <div className="h-8 bg-zinc-800 rounded" />
            <div className="h-4 bg-zinc-800 rounded w-1/2" />
          </div>
        )}
      </div>
    );
  }

  if (collapsed) {
    return (
      <div className="w-12 border-r border-zinc-800 bg-zinc-900 flex flex-col transition-all duration-200">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-zinc-800 transition-colors border-b border-zinc-800 flex-shrink-0"
          title="Expand sidebar"
        >
          <ChevronRight className="w-5 h-5 text-zinc-400" />
        </button>

        {/* P-052.4: collapsed rail still shows the session NAME with its icon
            (vertical text fits the w-12 rail; full name in the title tooltip) */}
        <div
          className="flex flex-col items-center gap-1.5 py-2 border-b border-zinc-800 w-full flex-shrink-0"
          title={session.name}
        >
          <Activity className="w-4 h-4 text-blue-400 flex-shrink-0" />
          <span
            className="text-[10px] text-zinc-300 font-medium max-h-32 overflow-hidden text-center leading-tight"
            style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
          >
            {session.name}
          </span>
        </div>

        {/* P-031.2.3: ALL 6 stats + prompt states visible while collapsed */}
        <div className="flex-1 flex flex-col items-center py-3 space-y-3 overflow-y-auto scrollbar-hide">
          <div className="flex flex-col items-center gap-1" title="Checkpoints">
            <CheckCircle className="w-4 h-4 text-blue-400" />
            <span className="text-xs text-blue-400 font-semibold">{stats.checkpoints}</span>
          </div>
          <div className="flex flex-col items-center gap-1" title="Events">
            <Activity className="w-4 h-4 text-purple-400" />
            <span className="text-xs text-purple-400 font-semibold">{stats.events}</span>
          </div>
          <div className="flex flex-col items-center gap-1" title="Memories">
            <Brain className="w-4 h-4 text-green-400" />
            <span className="text-xs text-green-400 font-semibold">{stats.memories}</span>
          </div>
          <div className="flex flex-col items-center gap-1" title="Decisions">
            <Target className="w-4 h-4 text-orange-400" />
            <span className="text-xs text-orange-400 font-semibold">{stats.decisions}</span>
          </div>
          <div className="flex flex-col items-center gap-1" title="Files changed">
            <FileText className="w-4 h-4 text-cyan-400" />
            <span className="text-xs text-cyan-400 font-semibold">{stats.files}</span>
          </div>
          <div className="flex flex-col items-center gap-1" title="Documents">
            <FileText className="w-4 h-4 text-pink-400" />
            <span className="text-xs text-pink-400 font-semibold">{stats.documents}</span>
          </div>

          {promptSummary && (
            <div className="pt-2 mt-1 border-t border-zinc-800 w-8 flex flex-col items-center gap-1.5">
              <div className="flex flex-col items-center gap-0.5" title={`Prompts: ${promptSummary.total}`}>
                <MessageSquare className="w-4 h-4 text-emerald-400" />
                <span className="text-xs text-emerald-400 font-semibold">{promptSummary.total}</span>
              </div>
              <div
                className="flex flex-col items-center gap-0.5"
                title={`Prompt cycle: ${promptSummary.cycle}/5`}
              >
                <RefreshCw className="w-3.5 h-3.5 text-teal-300" />
                <span className="text-[10px] text-teal-300 font-mono font-semibold">
                  {promptSummary.cycle}/5
                </span>
              </div>
              {promptSummary.phase && (
                <div
                  className="text-[8px] text-zinc-500 font-mono tracking-tight"
                  title={`Phase: ${promptSummary.phase}`}
                >
                  {promptSummary.phase}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-900/30 text-green-400 border-green-800';
      case 'paused':
        return 'bg-yellow-900/30 text-yellow-400 border-yellow-800';
      case 'completed':
        return 'bg-blue-900/30 text-blue-400 border-blue-800';
      case 'archived':
        return 'bg-zinc-800/30 text-zinc-400 border-zinc-700';
      default:
        return 'bg-zinc-800/30 text-zinc-400 border-zinc-700';
    }
  };

  // formatDateOnly imported from utils/datetime.ts

  return (
    <div className="w-80 border-r border-zinc-800 bg-zinc-900 flex flex-col overflow-hidden transition-all duration-200">
      {/* Header with Collapse Button */}
      <div className="p-2 border-b border-zinc-800 flex items-center justify-between flex-shrink-0 bg-zinc-900/50">
        <div className="text-xs font-medium text-zinc-400 uppercase tracking-wide">
          Session View
        </div>
        <button
          onClick={onToggleCollapse}
          className="p-1 hover:bg-zinc-800 rounded transition-colors"
          title="Collapse sidebar"
        >
          <ChevronLeft className="w-4 h-4 text-zinc-400" />
        </button>
      </div>

      {/* Session Switcher Dropdown */}
      {allProjectSessions.length > 0 && (
        <div className="p-2 border-b border-zinc-800 flex-shrink-0 relative">
          <button
            onClick={() => setSessionDropdownOpen(!sessionDropdownOpen)}
            className="w-full flex items-center justify-between p-2 bg-zinc-800/50 hover:bg-zinc-800 rounded transition-colors group"
          >
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Activity className="w-4 h-4 text-blue-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-xs text-zinc-300 truncate font-medium">
                  {session.name}
                </div>
                <div className="text-[10px] text-zinc-500 font-mono">
                  {session.display_id}
                </div>
              </div>
            </div>
            <ChevronDown className={`w-4 h-4 text-zinc-400 flex-shrink-0 transition-transform ${sessionDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Dropdown Menu */}
          {sessionDropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setSessionDropdownOpen(false)}
              />
              <div className="absolute left-2 right-2 mt-1 bg-zinc-800 border border-zinc-700 rounded-lg shadow-xl z-50 max-h-64 overflow-y-auto">
                {allProjectSessions.map((s) => {
                  const isActive = s.session_id === session.session_id || s.id === session.session_id;
                  return (
                    <button
                      key={s.session_id || s.id}
                      onClick={() => {
                        if (onSwitchSession && !isActive) {
                          onSwitchSession(s.session_id || s.id);
                        }
                        setSessionDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 hover:bg-zinc-700 transition-colors flex items-center gap-2 ${
                        isActive ? 'bg-blue-900/30 border-l-2 border-blue-500' : ''
                      }`}
                    >
                      <Activity className={`w-3 h-3 flex-shrink-0 ${isActive ? 'text-blue-400' : 'text-zinc-500'}`} />
                      <div className="flex-1 min-w-0">
                        <div className={`text-xs truncate ${isActive ? 'text-blue-300 font-medium' : 'text-zinc-300'}`}>
                          {s.name}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono">
                          {s.display_id || s.session_id || s.id}
                        </div>
                      </div>
                      {isActive && (
                        <CheckCircle className="w-3 h-3 text-blue-400 flex-shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Compact Session Info */}
      <div className="p-2 border-b border-zinc-800 flex-shrink-0 space-y-1">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 text-[10px] font-medium rounded border ${getStatusColor(session.status)}`}>
            {session.status.toUpperCase()}
          </span>
          <div className="text-[10px] text-zinc-500 flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {formatDateOnly(session.created_at)}
          </div>
        </div>
        {session.project_name && (
          <div className="flex items-center gap-1 text-[10px] text-purple-400">
            <Folder className="w-3 h-3" />
            <span className="truncate">{session.project_name}</span>
          </div>
        )}
      </div>

      {/* Compact Metrics Grid — P-052.3.2: each card loads its dot strip */}
      <div className="p-2 border-b border-zinc-800 flex-shrink-0">
        <div className="grid grid-cols-3 gap-1">
          {[
            { key: 'checkpoints', label: 'CP', icon: CheckCircle, value: stats.checkpoints, color: 'text-blue-400' },
            { key: 'memories', label: 'Mem', icon: Brain, value: stats.memories, color: 'text-green-400' },
            { key: 'decisions', label: 'Dec', icon: Target, value: stats.decisions, color: 'text-orange-400' },
            { key: 'events', label: 'Evt', icon: Activity, value: stats.events, color: 'text-purple-400' },
            { key: 'files', label: 'Files', icon: FileText, value: stats.files, color: 'text-cyan-400' },
            { key: 'documents', label: 'Docs', icon: FileText, value: stats.documents, color: 'text-pink-400' },
          ].map(card => (
            <CompactMetric
              key={card.key}
              icon={card.icon}
              value={card.value}
              color={card.color}
              label={card.label}
              onClick={() => setOpenDots(prev => (prev === card.key ? null : card.key))}
              active={openDots === card.key}
            />
          ))}
        </div>
      </div>

      {/* P-033.2: prompt-based states also visible in the EXPANDED panel */}
      {promptSummary && (
        <div className="p-2 border-b border-zinc-800 flex-shrink-0">
          <div className="grid grid-cols-3 gap-1">
            <CompactMetric
              icon={MessageSquare}
              value={promptSummary.total}
              color="text-emerald-400"
              label="Prompts"
              onClick={() => setOpenDots(prev => (prev === 'prompts' ? null : 'prompts'))}
              active={openDots === 'prompts'}
            />
            <CompactMetric icon={RefreshCw} value={`${promptSummary.cycle}/5`} color="text-teal-300" label="Cycle" />
            {promptSummary.phase && (
              <CompactMetric icon={Activity} value={promptSummary.phase} color="text-zinc-300" label="Phase" />
            )}
          </div>
        </div>
      )}

      {/* P-052.3.2: dot strip for the open stat card — N numbered circles;
          clicking dot k jumps the timeline to that exact item */}
      {openDots && (() => {
        const allCards: { key: string; label: string; value: number }[] = [
          { key: 'checkpoints', label: 'Checkpoints', value: stats.checkpoints },
          { key: 'memories', label: 'Memories', value: stats.memories },
          { key: 'decisions', label: 'Decisions', value: stats.decisions },
          { key: 'events', label: 'Events', value: stats.events },
          { key: 'files', label: 'Files', value: stats.files },
          { key: 'documents', label: 'Documents', value: stats.documents },
          { key: 'prompts', label: 'Prompts', value: promptSummary?.total ?? 0 },
        ];
        const card = allCards.find(c => c.key === openDots);
        if (!card) return null;
        const count = Math.max(0, Number(card.value) || 0);
        const shown = Math.min(count, 120);
        return (
          <div className="p-2 border-b border-zinc-800 flex-shrink-0 bg-zinc-950/40">
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <span className="text-[10px] text-zinc-400 uppercase tracking-wide truncate">
                {card.label} · {count} — tap a dot to jump
              </span>
              <button
                onClick={() => setOpenDots(null)}
                className="text-zinc-500 hover:text-zinc-200 text-xs flex-shrink-0"
                title="Close dots"
              >
                ✕
              </button>
            </div>
            {count === 0 ? (
              <div className="text-[10px] text-zinc-600">None yet</div>
            ) : (
              <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto pr-1">
                {Array.from({ length: shown }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => onStatDotClick?.(card.key, i)}
                    title={`Go to ${card.label} #${i + 1}`}
                    className="w-5 h-5 rounded-full border border-teal-600/50 bg-teal-500/10 text-teal-300 text-[8px] font-mono flex items-center justify-center hover:bg-teal-500/30 hover:border-teal-400 transition-colors flex-shrink-0"
                  >
                    {i + 1}
                  </button>
                ))}
                {count > shown && (
                  <span className="text-[9px] text-zinc-500 self-center">+{count - shown}</span>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Scrollable Info Area */}
      <div className="flex-1 overflow-auto p-2 space-y-2">
        {allProjectSessions.length > 1 && (
          <div className="text-[10px] text-zinc-500 flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span>{allProjectSessions.length} sessions in project</span>
          </div>
        )}
      </div>
    </div>
  );
};

// Compact Metric Component
interface CompactMetricProps {
  icon: React.ElementType;
  value: number | string;
  color: string;
  label: string;
  /** P-052.3.2: makes the card clickable (loads the dot strip) */
  onClick?: () => void;
  active?: boolean;
}

const CompactMetric: React.FC<CompactMetricProps> = ({ icon: Icon, value, color, label, onClick, active }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center p-1.5 rounded transition-colors text-center ${
        active
          ? 'bg-teal-500/15 ring-1 ring-teal-500/70'
          : onClick
            ? 'bg-zinc-800/50 hover:bg-zinc-800 cursor-pointer'
            : 'bg-zinc-800/50'
      }`}
      title={onClick ? `${label} — click for ${value} navigable dots` : label}
    >
      <Icon className={`w-3 h-3 ${color} mb-0.5`} />
      <span className={`text-sm font-semibold ${color}`}>{value}</span>
      <span className="text-[9px] text-zinc-500 uppercase tracking-wide">{label}</span>
    </button>
  );
};
