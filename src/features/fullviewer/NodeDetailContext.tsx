import React, { createContext, useContext, useState, useCallback, useMemo, ReactNode } from 'react';
import type { TimelineEvent } from '../data/components/TimelineEventDetail';
import type { Document } from '../data/components/DocumentList';

/**
 * P-066: GLOBAL node detail — one shared selection state for every viewer.
 *
 * Clicking a node/row in ANY viewer (relationship graph, timeline, prompts,
 * state section, hierarchy list, document lists…) opens the same detail
 * sidebar. Because the state lives HERE (App-level, outside the nested
 * FullViewerProvider), the detail SURVIVES lens/viewer switches — pick a
 * checkpoint in the graph, flip to the timeline, the detail is still there.
 *
 * Replaces the per-viewer floating popups (the graph's top-right w-80 card,
 * the timeline's bottom sheet) with one reusable surface.
 */
export type NodeDetailKind =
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
  | 'ticket'
  | 'state'
  | 'session'
  | 'project'
  | 'improvised'
  /** Document-container nodes (graph doclist / projectdoclist) → list body. */
  | 'doclist'
  | 'projectdoclist';

export interface NodeDetail {
  /** What kind of block this is — picks the panel body + label. */
  kind: NodeDetailKind;
  /** Stable identity — re-clicking the SAME node toggles the panel closed. */
  id: string;
  /** Which viewer opened it (graph | timeline | prompts | hierarchy | list…). */
  source: string;
  /** Short label for the panel header (falls back to id). */
  title?: string;
  /** Raw payload for card-style bodies (session/project/ticket/improvised). */
  data?: any;
  /** Checkpoint/event/prompt/cycle/state/details render via TimelineEventDetail. */
  event?: TimelineEvent;
  /** Documents render via the shared DocumentViewer (inline mode). */
  document?: Document;
}

interface NodeDetailContextType {
  detail: NodeDetail | null;
  openDetail: (detail: NodeDetail) => void;
  closeDetail: () => void;
  /** Same node re-clicked closes the panel; a different node swaps content. */
  toggleDetail: (detail: NodeDetail) => void;
}

const NodeDetailContext = createContext<NodeDetailContextType | null>(null);

/** Stable no-op fallback — data views may mount outside the provider (legacy
 *  embeds); degrade silently instead of crashing the whole tree. */
const FALLBACK: NodeDetailContextType = {
  detail: null,
  openDetail: () => {},
  closeDetail: () => {},
  toggleDetail: () => {},
};

export const NodeDetailProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [detail, setDetail] = useState<NodeDetail | null>(null);

  // P-066: identity-stable setters (FullViewerContext.test.tsx documents why:
  // unstable setter identities bust consumer memos/effects and previously
  // caused "Maximum update depth exceeded" loops).
  const openDetail = useCallback((next: NodeDetail) => setDetail(next), []);
  const closeDetail = useCallback(() => setDetail(null), []);
  const toggleDetail = useCallback(
    (next: NodeDetail) =>
      setDetail(prev => (prev && prev.id === next.id && prev.kind === next.kind ? null : next)),
    [],
  );

  const value = useMemo(
    () => ({ detail, openDetail, closeDetail, toggleDetail }),
    [detail, openDetail, closeDetail, toggleDetail],
  );

  return <NodeDetailContext.Provider value={value}>{children}</NodeDetailContext.Provider>;
};

export const useNodeDetail = (): NodeDetailContextType => {
  const ctx = useContext(NodeDetailContext);
  return ctx ?? FALLBACK;
};
