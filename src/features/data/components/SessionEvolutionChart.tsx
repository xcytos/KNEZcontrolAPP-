import React, { useMemo, useEffect } from 'react';
import {
  Target,
  FileText,
  Brain,
  Clock,
  Calendar,
  Maximize2,
} from 'lucide-react';
import {
  getEventColor,
  getEventIcon,
  formatTime,
  parseIfNeeded,
} from './TimelineEventDetail';
import type { TimelineEvent } from './TimelineEventDetail';
import { useNodeDetail } from '../../fullviewer/NodeDetailContext';

interface SessionEvolutionChartProps {
  timeline: TimelineEvent[];
  sessionStart: string;
  sessionEnd: string;
  sessionId?: string;
  onOpenFullView?: () => void;
  /** P-052.3.2: stat-dot navigation — scroll to the k-th row of a stat type
   *  (index is 0-based; nonce changes re-trigger the scroll). */
  scrollTo?: { type: string; index: number; nonce: number } | null;
}

export const SessionEvolutionChart: React.FC<SessionEvolutionChartProps> = ({
  timeline,
  sessionId,
  onOpenFullView,
  scrollTo,
}) => {
  // P-066: selection lives in the App-level NodeDetailContext, so the detail
  // sidebar survives timeline <-> graph <-> prompts switches (the old local
  // bottom sheet unmounted on every view change).
  const { detail, toggleDetail } = useNodeDetail();
  // P-052.3.2: scroll container for stat-dot jumps
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // Normalize timestamp to UTC milliseconds for consistent sorting
  const normalizeTimestamp = (dateStr: string): number => {
    try {
      const date = new Date(dateStr);
      return date.getTime();  // UTC milliseconds
    } catch {
      return 0;
    }
  };

  // Sort timeline by timestamp (NEWEST FIRST for bottom-to-top display - latest at top)
  // P-050: prompt/cycle/state entries join the session activity feed
  const validTypes = new Set(['checkpoint', 'event', 'dev_event', 'decision', 'insight', 'pattern', 'file', 'document', 'prompt', 'cycle', 'state']);
  const sortedTimeline = useMemo(() => {
    return [...timeline]
      .filter(event => event && validTypes.has(event.type))
      .sort(
        (a, b) => normalizeTimestamp(b.timestamp) - normalizeTimestamp(a.timestamp)
      );
  }, [timeline]);

  // Get dynamic selected class for Tailwind (must be static class names)
  const getSelectedClass = (colors: { bg: string; border: string; text: string }) => {
    const colorMap: Record<string, string> = {
      'bg-blue-500': 'border-blue-500 shadow-lg shadow-blue-500/20',
      'bg-orange-500': 'border-orange-500 shadow-lg shadow-orange-500/20',
      'bg-yellow-500': 'border-yellow-500 shadow-lg shadow-yellow-500/20',
      'bg-green-500': 'border-green-500 shadow-lg shadow-green-500/20',
      'bg-cyan-500': 'border-cyan-500 shadow-lg shadow-cyan-500/20',
      'bg-pink-500': 'border-pink-500 shadow-lg shadow-pink-500/20',
      'bg-purple-500': 'border-purple-500 shadow-lg shadow-purple-500/20',
      'bg-indigo-500': 'border-indigo-500 shadow-lg shadow-indigo-500/20',
      'bg-zinc-500': 'border-zinc-500 shadow-lg shadow-zinc-500/20',
    };
    return colorMap[colors.bg] || 'border-blue-500 shadow-lg shadow-blue-500/20';
  };

  // P-052.3.2: per-type ordinals stamped on each row as data-ord-* attributes
  // (space-separated word lists so a checkpoint row can carry many memory
  // indices — matched with CSS ~= selectors). Counters reset every render.
  const ord: Record<string, number> = {
    checkpoints: 0, events: 0, decisions: 0, files: 0, documents: 0, prompts: 0, memories: 0,
  };
  const statOrdinalFor = (type: string): string | null => {
    switch (type) {
      case 'checkpoint': return 'checkpoints';
      case 'event':
      case 'dev_event': return 'events';
      case 'decision': return 'decisions';
      case 'file': return 'files';
      case 'document': return 'documents';
      case 'prompt': return 'prompts';
      default: return null;
    }
  };

  // P-052.3.2: jump to the k-th row of the requested stat type
  useEffect(() => {
    if (!scrollTo || !scrollRef.current) return;
    const sel = `[data-ord-${scrollTo.type}~="${scrollTo.index}"]`;
    const el = scrollRef.current.querySelector(sel) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [scrollTo]);

  // P-044: getEventColor / getEventIcon / formatTime now live in the shared
  // TimelineEventDetail module (reused by the relationship graph).

  // P-031.2.4: the header-type metrics ribbon (6 stat tiles) was removed —
  // stats live in the session-view sidebar. Only the Full View action remains.

  return (
    <div className="relative h-full flex flex-col bg-zinc-950">
      {/* Full View action (THV host) — slim bar, no stats */}
      {sessionId && onOpenFullView && (
        <div className="flex justify-end border-b border-zinc-800 bg-zinc-900/50 flex-shrink-0">
          <button
            onClick={onOpenFullView}
            className="flex-shrink-0 px-4 py-2 hover:bg-blue-900/30 transition-colors border-l border-zinc-800/50 group"
            title="Open Full View"
          >
            <div className="flex items-center gap-2 text-blue-400 group-hover:text-blue-300">
              <Maximize2 className="w-4 h-4" />
              <div className="text-[10px] uppercase tracking-wide">Full View</div>
            </div>
          </button>
        </div>
      )}

      {/* P-050: realtime simulator badge — the host re-polls every 30s */}
      <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 px-2 py-1 rounded-md border border-emerald-700/60 bg-zinc-900/95 shadow-xl font-mono text-[10px] text-emerald-300 select-none">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        LIVE · 30s
      </div>

      {/* Vertical Timeline - Main Content */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {sortedTimeline.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center text-zinc-400">
              <Brain className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No session evolution data</p>
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto py-8 px-6">
            {/* Timeline Container */}
            <div className="relative">
              {/* Vertical Line */}
              <div className="absolute left-8 top-0 bottom-0 w-0.5 bg-gradient-to-b from-blue-500 via-purple-500 to-zinc-700" />

              {/* Timeline Events */}
              <div className="space-y-6">
                {sortedTimeline.map((event, idx) => {
                const colors = getEventColor(event.type);
                const Icon = getEventIcon(event.type);
                const timeData = formatTime(event.timestamp);
                const eventId = `${event.type}:${event.timestamp}:${idx}`;
                const isSelected = detail?.id === eventId;
                const openDetail = () =>
                  toggleDetail({
                    kind: event.type,
                    id: eventId,
                    source: 'timeline',
                    title: event.data?.title || event.type,
                    event,
                  });

                // Parse JSON fields if needed (shared helper — P-044)
                const memories = parseIfNeeded(event.data?.learned_memories);
                const decisions = parseIfNeeded(event.data?.decisions);
                const memCount = Array.isArray(memories) ? memories.length : 0;
                const decCount = Array.isArray(decisions) ? decisions.length : 0;

                // Parse event content for dev events
                let eventContent = event.data?.content;
                if (typeof eventContent === 'string') {
                  try {
                    eventContent = JSON.parse(eventContent);
                  } catch (e) {
                    eventContent = null;
                  }
                }

                // Extract title/trigger from dev events
                const getEventTitle = () => {
                  // For dev events, check content.data or content.trigger
                  if (event.type === 'event' && eventContent) {
                    if (eventContent.data?.trigger) return eventContent.data.trigger;
                    if (eventContent.trigger) return eventContent.trigger;
                  }
                  
                  // Fallback to standard fields
                  return event.data?.title ||
                    event.data?.decision ||
                    event.data?.insight ||
                    event.data?.pattern ||
                    event.data?.file_path ||
                    event.type;
                };

                // Get file count from dev events
                const getFileCount = () => {
                  if (event.data?.files?.length) return event.data.files.length;
                  if (eventContent?.data?.files?.length) return eventContent.data.files.length;
                  return 0;
                };

                const fileCount = getFileCount();

                // P-052.3.2: stamp this row with its per-type stat ordinals
                // (space-separated list — a checkpoint row carries every
                // memory index it holds, matched via CSS ~= selectors)
                const rowOrd: Record<string, string> = {};
                const statKey = statOrdinalFor(event.type);
                if (statKey) {
                  rowOrd[`data-ord-${statKey}`] = String(ord[statKey]);
                  ord[statKey] += 1;
                }
                if (event.type === 'checkpoint' && memCount > 0) {
                  const memStart = ord.memories;
                  ord.memories += memCount;
                  rowOrd['data-ord-memories'] = Array.from(
                    { length: memCount },
                    (_, m) => memStart + m,
                  ).join(' ');
                }

                return (
                  <div
                    key={`${event.type}-${idx}`}
                    className="relative pl-20"
                    {...rowOrd}
                  >
                    {/* Timeline Dot */}
                    <div className="absolute left-0 top-0 flex items-center gap-4">
                      <button
                        onDoubleClick={openDetail}
                        title="Double-click to open the detail"
                        className={`w-16 h-16 rounded-full ${colors.bg} border-4 ${colors.border} flex items-center justify-center shadow-xl transition-all duration-200 hover:scale-110 ${
                          isSelected ? 'ring-4 ring-white ring-offset-2 ring-offset-zinc-950 scale-110' : ''
                        }`}
                      >
                        <Icon className="w-7 h-7 text-white drop-shadow-lg" />
                      </button>
                    </div>

                    {/* Event Card */}
                    <button
                      onDoubleClick={openDetail}
                      title="Double-click to open the detail"
                      className={`w-full text-left bg-zinc-900/80 border rounded-lg p-4 hover:bg-zinc-800/80 transition-all duration-200 ${
                        isSelected
                          ? getSelectedClass(colors)
                          : 'border-zinc-700 hover:border-zinc-600'
                      }`}
                    >
                      {/* Event Header */}
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-col gap-1 mb-1">
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-wide ${colors.bg} text-white`}>
                                {event.type}
                              </span>
                            </div>
                            {event.type === 'checkpoint' && event.data?.checkpoint_id && (
                              <div className="text-[11px] font-mono text-blue-400 bg-blue-950/50 px-2 py-1 rounded border border-blue-800/30">
                                {event.data.checkpoint_id}
                              </div>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-zinc-100 truncate">
                            {getEventTitle()}
                          </h3>
                        </div>
                        
                        {/* Time Badge */}
                        <div className="flex flex-col items-end flex-shrink-0">
                          <div className="flex items-center gap-1 text-xs text-zinc-400">
                            <Clock className="w-3 h-3" />
                            <span className="font-mono">{timeData.time}</span>
                          </div>
                          <div className="flex items-center gap-1 text-[10px] text-zinc-500 mt-0.5">
                            <Calendar className="w-2.5 h-2.5" />
                            <span>{timeData.date}</span>
                          </div>
                        </div>
                      </div>

                      {/* Event Metrics */}
                      {(memCount > 0 || decCount > 0 || fileCount > 0) && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {memCount > 0 && (
                            <span className="px-2 py-0.5 bg-blue-900/40 border border-blue-700/50 rounded text-[10px] text-blue-300 flex items-center gap-1">
                              <Brain className="w-3 h-3" />
                              {memCount} memories
                            </span>
                          )}
                          {decCount > 0 && (
                            <span className="px-2 py-0.5 bg-orange-900/40 border border-orange-700/50 rounded text-[10px] text-orange-300 flex items-center gap-1">
                              <Target className="w-3 h-3" />
                              {decCount} decisions
                            </span>
                          )}
                          {fileCount > 0 && (
                            <span className="px-2 py-0.5 bg-cyan-900/40 border border-cyan-700/50 rounded text-[10px] text-cyan-300 flex items-center gap-1">
                              <FileText className="w-3 h-3" />
                              {fileCount} files
                            </span>
                          )}
                        </div>
                      )}

                      {/* Event Preview Text */}
                      {event.data?.reasoning && (
                        <p className="text-xs text-zinc-400 mt-2 line-clamp-2">{event.data.reasoning}</p>
                      )}
                    </button>
                  </div>
                );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* P-066: the bottom sheet is gone — selection renders in the global
          NodeDetailPanel sidebar, which persists across viewer switches. */}
    </div>
  );
};
