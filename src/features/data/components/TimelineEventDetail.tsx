import React, { useState } from 'react';
import {
  CheckCircle,
  Target,
  Lightbulb,
  Layers,
  FileText,
  Activity,
  X,
  MessageSquare,
  Radio,
  Flag,
} from 'lucide-react';
import { DocumentViewer } from './DocumentViewer';
import { formatDateTime, formatDateOnly, formatTimeOnly } from '../../../utils/datetime';
import { Document } from './DocumentList';

/**
 * P-044 shared timeline detail panel — extracted from SessionEvolutionChart's
 * inline `selectedEvent` block so the relationship graph checkpoint/event
 * nodes can open the exact same detail UI ("reuse that shared UI component").
 */
export interface TimelineEvent {
  type:
    | 'checkpoint'
    | 'event'
    | 'dev_event'
    | 'decision'
    | 'insight'
    | 'pattern'
    | 'file'
    | 'document'
    | 'prompt'
    | 'cycle'
    | 'state';
  timestamp: string;
  data: any;
}

export const parseIfNeeded = (data: any) => {
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return data;
    }
  }
  return data;
};

export const getEventColor = (type: string) => {
  switch (type) {
    case 'checkpoint':
      return { bg: 'bg-blue-500', border: 'border-blue-400', text: 'text-blue-400' };
    case 'decision':
      return { bg: 'bg-orange-500', border: 'border-orange-400', text: 'text-orange-400' };
    case 'insight':
      return { bg: 'bg-yellow-500', border: 'border-yellow-400', text: 'text-yellow-400' };
    case 'pattern':
      return { bg: 'bg-green-500', border: 'border-green-400', text: 'text-green-400' };
    case 'file':
      return { bg: 'bg-cyan-500', border: 'border-cyan-400', text: 'text-cyan-400' };
    case 'document':
      return { bg: 'bg-pink-500', border: 'border-pink-400', text: 'text-pink-400' };
    case 'event':
      return { bg: 'bg-purple-500', border: 'border-purple-400', text: 'text-purple-400' };
    case 'dev_event':
      return { bg: 'bg-indigo-500', border: 'border-indigo-400', text: 'text-indigo-400' };
    case 'prompt':
      return { bg: 'bg-cyan-500', border: 'border-cyan-400', text: 'text-cyan-400' };
    case 'cycle':
      return { bg: 'bg-sky-500', border: 'border-sky-400', text: 'text-sky-400' };
    case 'state':
      return { bg: 'bg-zinc-600', border: 'border-zinc-500', text: 'text-zinc-400' };
    default:
      return { bg: 'bg-zinc-500', border: 'border-zinc-400', text: 'text-zinc-400' };
  }
};

export const getEventIcon = (type: string | undefined | null) => {
  if (!type) return Activity;
  switch (type) {
    case 'checkpoint':
      return CheckCircle;
    case 'decision':
      return Target;
    case 'insight':
      return Lightbulb;
    case 'pattern':
      return Layers;
    case 'file':
      return FileText;
    case 'document':
      return FileText;
    case 'dev_event':
      return Activity;
    case 'prompt':
      return MessageSquare;
    case 'cycle':
      return Radio;
    case 'state':
      return Flag;
    default:
      return Activity;
  }
};

export const formatTime = (dateStr: string) => {
  try {
    const date = new Date(dateStr);
    return {
      time: formatTimeOnly(date),
      date: formatDateOnly(date),
      full: formatDateTime(date),
    };
  } catch {
    return { time: '', date: '', full: dateStr };
  }
};

interface TimelineEventDetailProps {
  event: TimelineEvent;
  onClose: () => void;
  /**
   * P-066: when the HOST owns document display (the global node-detail
   * sidebar), "View Full Document" must hand the doc back instead of calling
   * onClose() — onClose unmounts the host and the internal DocumentViewer
   * below would never render. Legacy callers omit it and keep the old
   * set-viewing-document-then-close behavior.
   */
  onViewDocument?: (doc: Document) => void;
}

/**
 * The detail panel body (header + scrollable content). Callers wrap it in
 * their own container — the global NodeDetailPanel sidebar (P-066), or the
 * legacy per-viewer wrappers.
 */
export const TimelineEventDetail: React.FC<TimelineEventDetailProps> = ({
  event,
  onClose,
  onViewDocument,
}) => {
  const [viewingDocument, setViewingDocument] = useState<Document | null>(null);

  return (
    <>
      <div className="flex flex-col min-h-0 flex-1">
        {/* Header - Fixed */}
        <div className="flex items-start justify-between p-4 border-b border-zinc-800/50 flex-shrink-0">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className={`w-10 h-10 rounded-full ${getEventColor(event.type).bg} flex items-center justify-center flex-shrink-0`}>
              {React.createElement(getEventIcon(event.type), {
                className: 'w-5 h-5 text-white',
              })}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-zinc-200 truncate">
                {(() => {
                  let content = event.data?.content;
                  if (typeof content === 'string') {
                    try {
                      content = JSON.parse(content);
                    } catch {
                      content = null;
                    }
                  }
                  if ((event.type === 'event' || event.type === 'dev_event') && content) {
                    if (content.data?.trigger) return content.data.trigger;
                    if (content.trigger) return content.trigger;
                  }
                  return (
                    event.data?.title ||
                    event.data?.decision ||
                    event.data?.insight ||
                    event.data?.pattern ||
                    event.data?.file_path ||
                    event.type
                  );
                })()}
              </div>
              <div className="text-xs text-zinc-500 mt-0.5">
                {formatTime(event.timestamp).full} • {event.type}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-1 hover:bg-zinc-800 rounded transition-colors flex-shrink-0"
              aria-label="Close details"
            >
              <X className="w-4 h-4 text-zinc-400" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {(() => {
            const parsedData = {
              ...event.data,
              learned_memories: parseIfNeeded(event.data?.learned_memories),
              decisions: parseIfNeeded(event.data?.decisions),
              findings: parseIfNeeded(event.data?.findings),
              context: parseIfNeeded(event.data?.context || event.data?.context_data),
              metadata: parseIfNeeded(event.data?.metadata),
              files: (() => {
                let eventContent = parseIfNeeded(event.data?.content);
                return eventContent?.data?.files || event.data?.files;
              })(),
              trigger: (() => {
                let eventContent = parseIfNeeded(event.data?.content);
                return eventContent?.data?.trigger || eventContent?.trigger || event.data?.trigger;
              })(),
            };

            return (
              <>
                {/* Checkpoint ID (P-050: prompt/cycle/state entries get their
                    own sections below instead of a checkpoint box) */}
                {event.type !== 'prompt' &&
                  event.type !== 'cycle' &&
                  event.type !== 'state' &&
                  (parsedData.checkpoint_id || parsedData.title) && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <CheckCircle className="w-3 h-3" />
                      Checkpoint Details:
                    </div>
                    <div className="text-xs bg-zinc-800/50 p-3 rounded space-y-2">
                      {parsedData.checkpoint_id && (
                        <div>
                          <div className="text-zinc-500 text-[10px] uppercase tracking-wide mb-1">Checkpoint ID:</div>
                          <div className="font-mono text-sm text-blue-300 bg-blue-950/50 px-2 py-1.5 rounded border border-blue-800/30 break-all">
                            {parsedData.checkpoint_id}
                          </div>
                        </div>
                      )}
                      {parsedData.title && (
                        <div>
                          <div className="text-zinc-500 text-[10px] uppercase tracking-wide mb-1">Title:</div>
                          <div className="text-zinc-200">{parsedData.title}</div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* P-050: prompt entry — full raw text, never trimmed */}
                {event.type === 'prompt' && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <MessageSquare className="w-3 h-3" />
                      Prompt{parsedData.prompt_number != null ? ` P${String(parsedData.prompt_number).padStart(3, '0')}` : ''}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {parsedData.status && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-cyan-950/60 border-cyan-800/60 text-cyan-300">
                          {parsedData.status}
                        </span>
                      )}
                      {parsedData.processing_status && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-zinc-800 border-zinc-700 text-zinc-300">
                          {parsedData.processing_status}
                        </span>
                      )}
                      {parsedData.type_class && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-zinc-800 border-zinc-700 text-zinc-300">
                          {parsedData.type_class}
                        </span>
                      )}
                      {parsedData.cycle != null && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-sky-950/60 border-sky-800/60 text-sky-300">
                          cycle {parsedData.cycle}
                        </span>
                      )}
                    </div>
                    <pre className="text-xs text-zinc-300 bg-zinc-800/50 p-3 rounded whitespace-pre-wrap break-words leading-relaxed">
                      {String(parsedData.raw_text || '(empty)')}
                    </pre>
                  </div>
                )}

                {/* P-050: cycle entry — status + consolidated meaning */}
                {event.type === 'cycle' && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <Radio className="w-3 h-3" />
                      Cycle {parsedData.cycle_number ?? parsedData.cycle_key ?? ''}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {parsedData.status && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-sky-950/60 border-sky-800/60 text-sky-300">
                          {parsedData.status}
                        </span>
                      )}
                      {parsedData.analysis_status && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-zinc-800 border-zinc-700 text-zinc-300">
                          {parsedData.analysis_status}
                        </span>
                      )}
                      {parsedData.prompts_logged != null && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded border bg-zinc-800 border-zinc-700 text-zinc-300">
                          {parsedData.prompts_logged} prompts
                        </span>
                      )}
                    </div>
                    {parsedData.consolidated_meaning ? (
                      <div>
                        <div className="text-[10px] text-zinc-500 uppercase tracking-wide mb-1">
                          Consolidated meaning
                        </div>
                        <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                          {parsedData.consolidated_meaning}
                        </p>
                      </div>
                    ) : (
                      <div className="text-xs text-zinc-600 italic">No consolidated meaning yet.</div>
                    )}
                  </div>
                )}

                {/* P-050: state snapshot — the session_state blob at a glance */}
                {event.type === 'state' && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <Flag className="w-3 h-3" />
                      Session State{parsedData.phase ? ` · ${parsedData.phase}` : ''}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        ['Prompts', parsedData.prompt_tracker?.total_prompts ?? parsedData.prompt_tracker?.total ?? '—'],
                        ['Cycle', parsedData.prompt_tracker?.current_cycle ?? parsedData.prompt_tracker?.cycle ?? '—'],
                        [
                          'Tickets',
                          parsedData.ticket_tracker
                            ? `${parsedData.ticket_tracker.tickets_closed ?? parsedData.ticket_tracker.fulfilled ?? 0}/${parsedData.ticket_tracker.tickets_created ?? parsedData.ticket_tracker.total ?? 0}`
                            : '—',
                        ],
                        [
                          'Checkpoints',
                          parsedData.checkpoint_tracker?.checkpoints_created ??
                            parsedData.checkpoint_tracker?.total ??
                            '—',
                        ],
                        [
                          'Dev events',
                          parsedData.dev_event_tracker?.events_logged ?? parsedData.dev_event_tracker?.total ?? '—',
                        ],
                        ['Phase', parsedData.phase || '—'],
                      ] as Array<[string, any]>).map(([k, v]) => (
                        <div key={k} className="bg-zinc-800/50 p-2 rounded">
                          <div className="text-[10px] text-zinc-500 uppercase">{k}</div>
                          <div className="text-sm font-mono text-zinc-200">{v}</div>
                        </div>
                      ))}
                    </div>
                    {parsedData.last_action && (
                      <div className="mt-2 text-xs text-zinc-400">
                        Last action:{' '}
                        <span className="font-mono text-zinc-300">{parsedData.last_action.action}</span>{' '}
                        via <span className="font-mono text-zinc-300">{parsedData.last_action.tool}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Two-Column Grid for Memories and Decisions */}
                {(Array.isArray(parsedData.learned_memories) && parsedData.learned_memories.length > 0) ||
                (Array.isArray(parsedData.decisions) && parsedData.decisions.length > 0) ? (
                  <div className="grid grid-cols-2 gap-4">
                    {Array.isArray(parsedData.learned_memories) && parsedData.learned_memories.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                          <Lightbulb className="w-3 h-3" />
                          Learned Memories ({parsedData.learned_memories.length}):
                        </div>
                        <div className="space-y-1.5">
                          {parsedData.learned_memories.map((memory: string, idx: number) => (
                            <div key={idx} className="text-xs text-zinc-300 bg-zinc-800/50 p-2.5 rounded flex items-start gap-2">
                              <span className="text-blue-400 flex-shrink-0 mt-0.5">•</span>
                              <span className="leading-relaxed">{memory}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {Array.isArray(parsedData.decisions) && parsedData.decisions.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                          <Target className="w-3 h-3" />
                          Decisions ({parsedData.decisions.length}):
                        </div>
                        <div className="space-y-2">
                          {parsedData.decisions.map((decision: any, idx: number) => (
                            <div key={idx} className="text-xs bg-zinc-800/50 p-3 rounded space-y-1.5">
                              <div className="font-medium text-orange-300">
                                {typeof decision === 'string' ? decision : decision.decision || 'Decision'}
                              </div>
                              {decision.reasoning && (
                                <div className="text-zinc-400">
                                  <span className="text-zinc-500">Reasoning:</span> {decision.reasoning}
                                </div>
                              )}
                              {decision.alternatives && Array.isArray(decision.alternatives) && decision.alternatives.length > 0 && (
                                <div className="text-zinc-400">
                                  <span className="text-zinc-500">Alternatives:</span>
                                  <ul className="list-disc list-inside mt-1 space-y-0.5 pl-2">
                                    {decision.alternatives.map((alt: any, altIdx: number) => (
                                      <li key={altIdx}>{typeof alt === 'string' ? alt : JSON.stringify(alt)}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Findings */}
                {Array.isArray(parsedData.findings) && parsedData.findings.length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <Lightbulb className="w-3 h-3" />
                      Findings ({parsedData.findings.length}):
                    </div>
                    <div className="space-y-1.5">
                      {parsedData.findings.map((finding: string, idx: number) => (
                        <div key={idx} className="text-xs text-zinc-300 bg-zinc-800/50 p-2.5 rounded flex items-start gap-2">
                          <span className="text-yellow-400 flex-shrink-0 mt-0.5">•</span>
                          <span className="leading-relaxed">{finding}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Files (for dev events) */}
                {Array.isArray(parsedData.files) && parsedData.files.length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <FileText className="w-3 h-3" />
                      Files Changed ({parsedData.files.length}):
                    </div>
                    <div className="space-y-2">
                      {parsedData.files.map((file: any, idx: number) => (
                        <div key={idx} className="text-xs bg-zinc-800/50 p-3 rounded space-y-1">
                          <div className="font-medium text-cyan-300 font-mono text-[11px]">
                            {file.file || file.path || file}
                          </div>
                          {file.change && (
                            <div className="text-zinc-400">
                              <span className="text-zinc-500">Change:</span> {file.change}
                            </div>
                          )}
                          {file.reason && (
                            <div className="text-zinc-400">
                              <span className="text-zinc-500">Reason:</span> {file.reason}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Trigger (for dev events) */}
                {parsedData.trigger && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5">Trigger:</div>
                    <div className="text-xs text-zinc-300 bg-zinc-800/50 p-2.5 rounded">
                      {parsedData.trigger}
                    </div>
                  </div>
                )}

                {/* Context - 2 Column Grid */}
                {parsedData.context && typeof parsedData.context === 'object' && Object.keys(parsedData.context).length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5">Context:</div>
                    <div className="grid grid-cols-2 gap-3 bg-zinc-800/50 p-3 rounded">
                      {Object.entries(parsedData.context).map(([key, value]) => (
                        <div key={key} className="space-y-1">
                          <span className="text-zinc-500 font-medium text-[11px] block">{key}:</span>
                          <span className="text-zinc-300 text-xs block">
                            {typeof value === 'object' ? (
                              <pre className="whitespace-pre-wrap break-words font-mono text-[10px] overflow-hidden">
                                {JSON.stringify(value, null, 2)}
                              </pre>
                            ) : (
                              String(value)
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Document Content */}
                {event.type === 'document' && event.data && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5 flex items-center gap-2">
                      <FileText className="w-3 h-3" />
                      Document: {event.data.title}
                    </div>
                    <div className="text-xs bg-zinc-800/50 p-3 rounded space-y-2">
                      <div>
                        <span className="text-zinc-500">Type:</span>{' '}
                        <span className="text-pink-300">{event.data.doc_type}</span>
                      </div>
                      {event.data.is_large && (
                        <div className="text-orange-400">Large document (stored in filesystem)</div>
                      )}
                      {event.data.file_path && (
                        <div>
                          <span className="text-zinc-500">Path:</span>{' '}
                          <span className="text-cyan-300 font-mono text-[10px]">{event.data.file_path}</span>
                        </div>
                      )}
                      {event.data.content && (
                        <div>
                          <div className="text-zinc-500 mb-1">Preview:</div>
                          <div className="text-zinc-300 text-[11px] line-clamp-3">
                            {event.data.content.substring(0, 200)}...
                          </div>
                        </div>
                      )}
                      <button
                        onClick={() => {
                          const doc = event.data as Document;
                          if (onViewDocument) {
                            // P-066: host keeps itself mounted and swaps to
                            // its own document surface instead.
                            onViewDocument(doc);
                            return;
                          }
                          setViewingDocument(doc);
                          onClose();
                        }}
                        className="w-full mt-2 px-3 py-1.5 bg-pink-900/40 hover:bg-pink-900/60 border border-pink-700 rounded text-xs text-pink-200 transition-colors"
                      >
                        View Full Document
                      </button>
                    </div>
                  </div>
                )}

                {/* Metadata - Flex Row */}
                {parsedData.metadata && typeof parsedData.metadata === 'object' && Object.keys(parsedData.metadata).length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-zinc-400 mb-1.5">Metadata:</div>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(parsedData.metadata).map(([key, value]) => (
                        <div key={key} className="px-2.5 py-1.5 bg-zinc-800/50 border border-zinc-700/50 rounded text-xs">
                          <span className="text-zinc-500 font-medium">{key}:</span>{' '}
                          <span className="text-zinc-300">
                            {Array.isArray(value)
                              ? value.join(', ')
                              : typeof value === 'object'
                                ? JSON.stringify(value)
                                : String(value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* Document Viewer */}
      {viewingDocument && (
        <DocumentViewer
          document={viewingDocument}
          onClose={() => setViewingDocument(null)}
          showMetadataByDefault={false}
        />
      )}
    </>
  );
};

export default TimelineEventDetail;
