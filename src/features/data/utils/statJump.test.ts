import { describe, expect, it } from 'vitest';
import { resolveStatTarget } from './statJump';
import type { TimelineEvent, DocumentMetadata } from '../types/SessionFullViewTypes';

// ── P-068 — stat-dot target resolution (timeline ordinal semantics) ──────────
//
// The sidebar dots address items the SAME way the chart's data-ord-*
// attributes do: valid rows only, NEWEST FIRST. These tests lock that
// contract so graph/prompts jumps keep pointing at the identical item the
// timeline would scroll to.

const row = (
  type: TimelineEvent['type'],
  timestamp: string,
  data: any = {},
): TimelineEvent => ({ type, timestamp, data });

/** Deliberately OLDEST-FIRST — the resolver must sort newest-first itself. */
const timeline: TimelineEvent[] = [
  row('decision', '2025-12-30T10:00:00Z', { decision: 'Do it' }),
  row('document', '2025-12-31T10:00:00Z', { document_id: 'd-1' }),
  row('checkpoint', '2026-01-01T10:00:00Z', {
    checkpoint_id: 'c-old',
    title: 'Old CP',
    learned_memories: ['m3', 'm4', 'm5'],
  }),
  row('dev_event', '2026-01-02T10:00:00Z', { event_id: 'e-0' }),
  row('event', '2026-01-03T10:00:00Z', { event_id: 'e-1', title: 'Ev1' }),
  row('checkpoint', '2026-01-04T10:00:00Z', {
    checkpoint_id: 'c-new',
    title: 'New CP',
    learned_memories: ['m1', 'm2'],
  }),
  row('prompt', '2026-01-05T10:00:00Z', { prompt_id: 'p-9', title: 'P009' }),
];

const documents: DocumentMetadata[] = [
  {
    document_id: 'd-1',
    title: 'Spec',
    doc_type: 'specification',
    session_id: 's-1',
    created_at: '2025-12-31T10:00:00Z',
    updated_at: '2025-12-31T10:00:00Z',
    is_large: false,
    absolute_path: '/repo/spec.md',
  },
];

describe('resolveStatTarget', () => {
  it('resolves checkpoints newest-first with the graph node id', () => {
    const first = resolveStatTarget(timeline, documents, 'checkpoints', 0, 'graph');
    expect(first?.detail.kind).toBe('checkpoint');
    expect(first?.detail.title).toBe('New CP');
    expect(first?.nodeId).toBe('cp-c-new');
    expect(first?.detail.id).toBe('cp-c-new');

    const second = resolveStatTarget(timeline, documents, 'checkpoints', 1, 'graph');
    expect(second?.nodeId).toBe('cp-c-old');
    expect(second?.detail.title).toBe('Old CP');
  });

  it('returns null for out-of-range and negative indices', () => {
    expect(resolveStatTarget(timeline, documents, 'checkpoints', 2, 'graph')).toBeNull();
    expect(resolveStatTarget(timeline, documents, 'checkpoints', -1, 'graph')).toBeNull();
    expect(resolveStatTarget(timeline, documents, 'bogus', 0, 'graph')).toBeNull();
  });

  it('walks memory ordinal ranges across checkpoint rows', () => {
    // newest CP holds 2 memories (k 0-1), older CP holds 3 (k 2-4)
    expect(
      resolveStatTarget(timeline, documents, 'memories', 1, 'graph')?.nodeId,
    ).toBe('cp-c-new');
    expect(
      resolveStatTarget(timeline, documents, 'memories', 2, 'graph')?.nodeId,
    ).toBe('cp-c-old');
    expect(
      resolveStatTarget(timeline, documents, 'memories', 4, 'graph')?.nodeId,
    ).toBe('cp-c-old');
    expect(resolveStatTarget(timeline, documents, 'memories', 5, 'graph')).toBeNull();
  });

  it('parses stringified learned_memories (JSON blob shape)', () => {
    const tl = [
      row('checkpoint', '2026-01-02T00:00:00Z', {
        checkpoint_id: 'c-json',
        learned_memories: '["only"]',
      }),
    ];
    const hit = resolveStatTarget(tl, [], 'memories', 0, 'graph');
    expect(hit?.nodeId).toBe('cp-c-json');
    expect(resolveStatTarget(tl, [], 'memories', 1, 'graph')).toBeNull();
  });

  it('resolves events newest-first with graphEvents id formulas', () => {
    const first = resolveStatTarget(timeline, documents, 'events', 0, 'graph');
    expect(first?.detail.kind).toBe('event');
    expect(first?.nodeId).toBe('ev-e-1');
    expect(first?.detail.title).toBe('Ev1');

    const second = resolveStatTarget(timeline, documents, 'events', 1, 'graph');
    expect(second?.detail.kind).toBe('dev_event');
    expect(second?.nodeId).toBe('ev-e-0');
    expect(resolveStatTarget(timeline, documents, 'events', 2, 'graph')).toBeNull();
  });

  it('falls back to the raw event index when event_id is missing', () => {
    const tl = [
      row('event', '2026-01-02T00:00:00Z', { title: 'a' }),
      row('event', '2026-01-01T00:00:00Z', { title: 'b' }),
    ];
    // newest row is the FIRST event in raw order → graphEvents id ev-0
    expect(resolveStatTarget(tl, [], 'events', 0, 'graph')?.nodeId).toBe('ev-0');
    expect(resolveStatTarget(tl, [], 'events', 1, 'graph')?.nodeId).toBe('ev-1');
  });

  it('resolves prompts with graph + prompts-view identities', () => {
    const hit = resolveStatTarget(timeline, documents, 'prompts', 0, 'prompts');
    expect(hit?.detail.kind).toBe('prompt');
    expect(hit?.detail.title).toBe('P009');
    expect(hit?.nodeId).toBe('prompt-p-9');
    expect(hit?.promptId).toBe('p-9');
    expect(hit?.detail.event?.data?.prompt_id).toBe('p-9');
  });

  it('upgrades document rows to the full DocumentViewer body', () => {
    const hit = resolveStatTarget(timeline, documents, 'documents', 0, 'graph');
    expect(hit?.detail.kind).toBe('document');
    expect(hit?.detail.id).toBe('document:d-1');
    expect(hit?.detail.document?.document_id).toBe('d-1');
    expect(hit?.detail.document?.title).toBe('Spec');
    expect(hit?.detail.document?.content).toBe('');
    expect(hit?.detail.document?.file_path).toBe('/repo/spec.md');
    // no graph node for individual documents
    expect(hit?.nodeId).toBeUndefined();
    expect(resolveStatTarget(timeline, documents, 'documents', 1, 'graph')).toBeNull();
  });

  it('keeps event-style detail for rows without an upgrade path', () => {
    const hit = resolveStatTarget(timeline, documents, 'decisions', 0, 'graph');
    expect(hit?.detail.kind).toBe('decision');
    expect(hit?.detail.event?.data?.decision).toBe('Do it');
    // sortedIdx of the decision row in newest-first order = 6
    expect(hit?.detail.id).toBe('decision:2025-12-30T10:00:00Z:6');
    expect(hit?.nodeId).toBeUndefined();
  });

  it('does not mutate the input timeline', () => {
    const before = timeline.map(t => t.type);
    resolveStatTarget(timeline, documents, 'checkpoints', 0, 'graph');
    expect(timeline.map(t => t.type)).toEqual(before);
    expect(timeline[0].type).toBe('decision');
  });
});
