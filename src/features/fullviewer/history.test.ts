import { describe, expect, it } from 'vitest';
import { planHistoryAction } from './history';

// ── P-070 — URL sync decision (Back/Forward correctness) ────────────────────

const base = { firstSync: false, restoring: false, builtHash: '#lens=graph', currentHash: '#lens=dashboard' };

describe('planHistoryAction', () => {
  it('replaces on the first sync — boot must never push on top of the entry page', () => {
    expect(planHistoryAction({ ...base, firstSync: true, builtHash: '#lens=dashboard', currentHash: '' })).toBe('replace');
  });

  it('pushes a real user navigation so Back can return to it', () => {
    expect(planHistoryAction(base)).toBe('push');
  });

  it('does nothing when the built hash already matches the URL', () => {
    expect(planHistoryAction({ ...base, currentHash: '#lens=graph' })).toBe('none');
  });

  it('treats a bare URL ("") and "#" as the same location', () => {
    expect(planHistoryAction({ ...base, builtHash: '#', currentHash: '' })).toBe('none');
    expect(planHistoryAction({ ...base, builtHash: '#', currentHash: '#' })).toBe('none');
  });

  it('never pushes during a popstate restore — the forward stack must survive', () => {
    // state restored from a SPARSE hash rebuilds a fuller hash; that
    // normalization must replace in place, not truncate Redo.
    expect(planHistoryAction({ ...base, restoring: true, builtHash: '#lens=graph&sub=hierarchy', currentHash: '#lens=graph' })).toBe('replace');
  });

  it('a restore that reproduces the URL exactly writes nothing (no echo loop)', () => {
    expect(planHistoryAction({ ...base, restoring: true, builtHash: '#lens=graph', currentHash: '#lens=graph' })).toBe('none');
  });
});
