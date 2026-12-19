import type { TimelineEvent, DocumentMetadata } from '../types/SessionFullViewTypes';
import type { NodeDetail } from '../../fullviewer/NodeDetailContext';
import type { Document } from '../components/DocumentList';
import { parseIfNeeded } from '../components/TimelineEventDetail';

/**
 * P-068: stat-dot target resolution for the session metadata sidebar.
 *
 * The sidebar's "tap a dot to jump" dots used to FORCE the timeline view —
 * the only view that could map a stat ordinal onto a row via the chart's
 * data-ord-* attributes. This helper resolves the SAME k-th item the chart
 * would scroll to (same validity filter, same NEWEST-FIRST ordering), so
 * every view can address one canonical target:
 *
 *  - `detail`    → opens it in the GLOBAL detail sidebar (works in every
 *                  view: graph, prompts/state, or timeline);
 *  - `nodeId`    → the relationship-graph node id for that item (when the
 *                  graph renders it) so the graph can center + glow it;
 *  - `promptId`  → lets the prompts view scroll to the exact list row
 *                  (order-independent — works under asc AND desc sorts).
 */

/** Mirror of the chart's validTypes — rows outside it never get ordinals. */
const VALID_TYPES = new Set<string>([
  'checkpoint',
  'event',
  'dev_event',
  'decision',
  'insight',
  'pattern',
  'file',
  'document',
  'prompt',
  'cycle',
  'state',
]);

/** Mirror of the chart's normalizeTimestamp (invalid → 0; sorts newest first). */
const normTs = (v: unknown): number => {
  const t = v ? new Date(String(v)).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** Index of `target` among the rows matching `pred` in RAW timeline order
 *  (the i the graph builders use when an entity has no id). */
const rawIndex = (
  rows: TimelineEvent[],
  pred: (t: TimelineEvent) => boolean,
  target: TimelineEvent,
): number => {
  let i = 0;
  for (const t of rows) {
    if (!pred(t)) continue;
    if (t === target) return i;
    i++;
  }
  return -1;
};

export interface ResolvedStatTarget {
  detail: NodeDetail;
  /** Relationship-graph node id for the same item (when the graph has one). */
  nodeId?: string;
  /** Prompts-view list row identity — exact match, independent of sorting. */
  promptId?: string;
}

/** DocumentMetadata → the shared Document shape DocumentViewer expects
 *  (the same mapping the graph applies to its allDocuments prop). */
const asDocument = (d: DocumentMetadata): Document =>
  ({
    ...d,
    content: '',
    file_path: d.absolute_path || undefined,
    session_id: d.session_id || '',
  }) as unknown as Document;

export const resolveStatTarget = (
  timeline: TimelineEvent[],
  documents: DocumentMetadata[],
  type: string,
  index: number,
  source: string,
): ResolvedStatTarget | null => {
  if (!Number.isFinite(index) || index < 0) return null;

  // Chart mirror: valid rows, NEWEST FIRST — data-ord-* ordinals count down
  // this same ordering, so index k addresses the identical item.
  const sorted = timeline
    .filter(t => t && VALID_TYPES.has(t.type))
    .sort((a, b) => normTs(b.timestamp) - normTs(a.timestamp));

  // Graph node id for a row — the SAME id formulas the graph builders use
  // (lensBlocks makeCpNode: cp-<id>; graphPrompts: prompt-<id ?? rawIdx>;
  // graphEvents: ev-<event_id ?? rawIdx>).
  const nodeIdFor = (row: TimelineEvent): string | undefined => {
    if (row.type === 'checkpoint') {
      return row.data?.checkpoint_id ? `cp-${row.data.checkpoint_id}` : undefined;
    }
    if (row.type === 'prompt') {
      if (row.data?.prompt_id) return `prompt-${row.data.prompt_id}`;
      const raw = rawIndex(timeline, t => t.type === 'prompt', row);
      return raw >= 0 ? `prompt-${raw}` : undefined;
    }
    if (row.type === 'event' || row.type === 'dev_event') {
      if (row.data?.event_id) return `ev-${row.data.event_id}`;
      const raw = rawIndex(
        timeline,
        t => t.type === 'event' || t.type === 'dev_event',
        row,
      );
      return raw >= 0 ? `ev-${raw}` : undefined;
    }
    return undefined;
  };

  const build = (row: TimelineEvent, sortedIdx: number): ResolvedStatTarget => {
    const nodeId = nodeIdFor(row);
    // Document rows upgrade to the full DocumentViewer body when the
    // metadata is available (the chart opens them event-style; the global
    // sidebar can render the actual document).
    if (row.type === 'document' && row.data?.document_id) {
      const docId = row.data.document_id;
      const meta = documents.find(d => d.document_id === docId);
      if (meta) {
        return {
          detail: {
            kind: 'document',
            id: `document:${meta.document_id}`,
            source,
            title: meta.title || 'Document',
            document: asDocument(meta),
          },
        };
      }
    }
    return {
      detail: {
        kind: row.type,
        id: nodeId ?? `${row.type}:${row.timestamp}:${sortedIdx}`,
        source,
        title: row.data?.title || row.type,
        event: row,
      },
      nodeId,
      promptId:
        row.type === 'prompt'
          ? String(row.data?.prompt_id ?? '') || undefined
          : undefined,
    };
  };

  /** The index-th row matching pred (chart ordinal semantics). */
  const nth = (pred: (r: TimelineEvent) => boolean): ResolvedStatTarget | null => {
    let seen = 0;
    for (let i = 0; i < sorted.length; i++) {
      const row = sorted[i];
      if (!pred(row)) continue;
      if (seen === index) return build(row, i);
      seen++;
    }
    return null;
  };

  switch (type) {
    case 'checkpoints':
      return nth(r => r.type === 'checkpoint');
    case 'memories': {
      // The chart stamps memory ordinals ACROSS checkpoint rows (each row
      // carries every memory index it holds, space-separated) — walk the
      // same ranges so index k lands on the checkpoint holding memory k.
      let k = index;
      for (let i = 0; i < sorted.length; i++) {
        const row = sorted[i];
        if (row.type !== 'checkpoint') continue;
        const mems = parseIfNeeded(row.data?.learned_memories);
        const n = Array.isArray(mems) ? mems.length : 0;
        if (k < n) return build(row, i);
        k -= n;
      }
      return null;
    }
    case 'events':
      return nth(r => r.type === 'event' || r.type === 'dev_event');
    case 'decisions':
      return nth(r => r.type === 'decision');
    case 'files':
      return nth(r => r.type === 'file');
    case 'documents':
      return nth(r => r.type === 'document');
    case 'prompts':
      return nth(r => r.type === 'prompt');
    default:
      return null;
  }
};
