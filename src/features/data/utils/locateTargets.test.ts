import { describe, expect, it } from 'vitest';
import type { Node, Edge } from 'reactflow';
import { resolveLocateTargets, locateChipLabel, frameForLocate, LOCATE_PROMPT_WINDOW } from './locateTargets';

// ── P-069 — Locate target resolution ────────────────────────────────────────
//
// Contract: FIT = the last 7 prompts + each one's flow-wire group
// (prompt → improvised → tickets → checkpoint → dev events); GLOW = only the
// NEWEST prompt's group. The walk must never leak across the cp→cp chain.
// Fallbacks (no prompts on canvas) keep the P-053.1 full-view semantics.

const pad = (i: number) => String(i).padStart(2, '0');

const n = (id: string, type: string, data: Record<string, unknown> = {}): Node =>
  ({ id, type, position: { x: 0, y: 0 }, data } as Node);

const e = (source: string, target: string): Edge => ({ id: `${source}->${target}`, source, target });

/**
 * `count` prompt groups wired exactly like lensBlocks' P-060 flow wire:
 *   prompt → improvised → ticket → checkpoint → event
 * plus the cp→cp chain and a session anchor (the leak vectors the walk
 * must NOT follow). Group 1 and group 3 have NO extras (direct prompt→cp).
 * Newest timestamps last, but arrays are shuffled by the caller when it
 * wants to prove order-independence.
 */
const buildGraph = (count: number) => {
  const nodes: Node[] = [n('session-s1', 'session')];
  const edges: Edge[] = [];
  for (let i = 1; i <= count; i++) {
    const ts = `2026-01-${pad(i)}T00:00:00Z`;
    nodes.push(n(`prompt-${i}`, 'prompt', { timestamp: ts, promptData: { prompt_id: `p-${i}` } }));
    nodes.push(n(`cp-${i}`, 'checkpoint', { checkpoint: { created_at: ts } }));
    nodes.push(n(`ev-${i}`, 'event', { timestamp: ts }));
    if (i === 1 || i === 3) {
      edges.push(e(`prompt-${i}`, `cp-${i}`)); // no extras → direct wire
    } else {
      nodes.push(n(`imp-${i}`, 'improvised', { timestamp: ts, version: 1 }));
      nodes.push(n(`tkt-${i}`, 'ticket', { timestamp: ts }));
      edges.push(e(`prompt-${i}`, `imp-${i}`));
      edges.push(e(`imp-${i}`, `tkt-${i}`));
      edges.push(e(`tkt-${i}`, `cp-${i}`));
    }
    edges.push(e(`cp-${i}`, `ev-${i}`)); // orange cp → dev event hop
    if (i > 1) edges.push(e(`cp-${i - 1}`, `cp-${i}`)); // cp chain (leak vector)
  }
  edges.push(e('session-s1', 'cp-1')); // anchor (leak vector)
  // newest flags as markLatestNodes would stamp them
  const latest = [`prompt-${count}`, `cp-${count}`, `ev-${count}`];
  return {
    nodes: nodes.map(x => (latest.includes(x.id) ? ({ ...x, data: { ...x.data, latest: true } } as Node) : x)),
    edges,
  };
};

describe('resolveLocateTargets — prompt mode (FIT = last 7, GLOW = newest chain)', () => {
  it(`frames the last ${LOCATE_PROMPT_WINDOW} prompt groups and nothing older`, () => {
    const { nodes, edges } = buildGraph(10);
    const { fitIds } = resolveLocateTargets(nodes, edges, { showPrompts: true });
    const fit = new Set(fitIds);
    // newest 7 = prompts 4..10 (window over RAW prompts, newest first);
    // every one of those groups owns the full extras chain (only groups
    // 1 and 3 in the fixture are extras-free, both outside the window)
    for (let i = 4; i <= 10; i++) {
      expect(fit.has(`prompt-${i}`)).toBe(true);
      expect(fit.has(`cp-${i}`)).toBe(true);
      expect(fit.has(`ev-${i}`)).toBe(true);
      expect(fit.has(`imp-${i}`)).toBe(true);
      expect(fit.has(`tkt-${i}`)).toBe(true);
    }
    // the 3 oldest prompts AND their chain are outside the window
    for (let i = 1; i <= 3; i++) {
      expect(fit.has(`prompt-${i}`)).toBe(false);
      expect(fit.has(`cp-${i}`)).toBe(false);
      expect(fit.has(`ev-${i}`)).toBe(false);
    }
    // the walk never leaks along the cp→cp chain or the session anchor
    expect(fit.has('session-s1')).toBe(false);
    expect(fit.size).toBe(LOCATE_PROMPT_WINDOW * 5); // 7×(prompt,cp,ev,imp,tkt)
  });

  it('pulses ONLY the newest prompt chain — prompt → versions → tickets → cp → dev events', () => {
    const { nodes, edges } = buildGraph(10);
    const { glowIds } = resolveLocateTargets(nodes, edges, { showPrompts: true });
    expect(new Set(glowIds)).toEqual(
      new Set(['prompt-10', 'imp-10', 'tkt-10', 'cp-10', 'ev-10']),
    );
  });

  it('a group with no extras pulses prompt → checkpoint → dev events directly', () => {
    const { nodes, edges } = buildGraph(3); // groups 1 and 3 are extras-free
    const { glowIds, fitIds } = resolveLocateTargets(nodes, edges, { showPrompts: true });
    expect(new Set(glowIds)).toEqual(new Set(['prompt-3', 'cp-3', 'ev-3']));
    // 3×(prompt, cp, ev) + group 2's extras (imp-2, tkt-2)
    expect(fitIds).toHaveLength(11);
    expect(fitIds).not.toContain('session-s1');
  });

  it('picks the window by TIMESTAMP, not array order', () => {
    const { nodes, edges } = buildGraph(10);
    const shuffled = [...nodes].reverse();
    const { fitIds, glowIds } = resolveLocateTargets(shuffled, edges, { showPrompts: true });
    expect(fitIds).toContain('prompt-10');
    expect(fitIds).not.toContain('prompt-3');
    expect(glowIds).toContain('prompt-10');
    expect(glowIds).not.toContain('prompt-9');
  });

  it('frames every prompt group when there are fewer than the window', () => {
    const { nodes, edges } = buildGraph(3);
    const { fitIds } = resolveLocateTargets(nodes, edges, { showPrompts: true });
    // 3 groups: two extras-free (9 cards) + group 2's improvised/ticket
    expect(fitIds).toHaveLength(11);
  });

  it('skips toggled-off cards via the present set (fit AND glow)', () => {
    const { nodes, edges } = buildGraph(10);
    const present = new Set(nodes.map(x => x.id).filter(id => id !== 'cp-10' && id !== 'ev-10'));
    const { fitIds, glowIds } = resolveLocateTargets(nodes, edges, {
      showPrompts: true,
      present,
    });
    expect(fitIds).not.toContain('cp-10');
    expect(glowIds).not.toContain('cp-10');
    expect(glowIds).not.toContain('ev-10');
    expect(glowIds).toContain('prompt-10'); // the latest prompt still breathes
    expect(fitIds).toContain('prompt-9');
  });

  it('resolves safely on an empty graph', () => {
    const res = resolveLocateTargets([], [], { showPrompts: true, viewerSessionId: 's1' });
    expect(res).toEqual({ fitIds: [], glowIds: [] });
  });
});

describe('resolveLocateTargets — fallbacks (no prompts on canvas)', () => {
  const bare = () => buildGraph(0);

  it('full-views the canvas and pulses viewer session + latest nodes', () => {
    const { nodes, edges } = bare();
    const withLatest = [
      ...nodes,
      n('cp-9', 'checkpoint', { latest: true }),
      n('ev-9', 'event', { latest: true }),
    ];
    const { fitIds, glowIds } = resolveLocateTargets(withLatest, edges, {
      showPrompts: false,
      viewerSessionId: 's1',
    });
    expect(fitIds).toHaveLength(withLatest.length); // P-053.1 full view kept
    expect(new Set(glowIds)).toEqual(new Set(['session-s1', 'cp-9', 'ev-9']));
  });

  it('glows the bridge focus when there is no viewer session', () => {
    const { nodes, edges } = bare();
    const { fitIds, glowIds } = resolveLocateTargets(nodes, edges, {
      showPrompts: false,
      focusIds: ['session-s1'],
    });
    expect(fitIds).toHaveLength(nodes.length);
    expect(glowIds).toEqual(['session-s1']);
  });

  it('glows only the newest flagged nodes as the last resort', () => {
    const { nodes, edges } = bare();
    const withLatest = [...nodes, n('cp-9', 'checkpoint', { latest: true })];
    const { glowIds } = resolveLocateTargets(withLatest, edges, { showPrompts: false });
    expect(glowIds).toEqual(['cp-9']);
  });

  it('applies the present set to the fallback too', () => {
    const { nodes, edges } = bare();
    const present = new Set(['session-s1']);
    const { fitIds, glowIds } = resolveLocateTargets(nodes, edges, {
      showPrompts: false,
      present,
      viewerSessionId: 's1',
    });
    expect(fitIds).toEqual(['session-s1']);
    expect(glowIds).toEqual(['session-s1']);
  });
});

describe('frameForLocate — P-073 camera target (zoom to the pulse)', () => {
  it('frames the glowing chain when one exists', () => {
    expect(frameForLocate(['prompt-10', 'cp-10'], ['prompt-4', 'prompt-10', 'cp-10'])).toEqual([
      'prompt-10',
      'cp-10',
    ]);
  });

  it('falls back to the context window when nothing glows', () => {
    expect(frameForLocate([], ['prompt-4', 'cp-4'])).toEqual(['prompt-4', 'cp-4']);
  });

  it('copies — caller arrays are never handed out by reference', () => {
    const glow = ['x'];
    const out = frameForLocate(glow, []);
    expect(out).not.toBe(glow);
    expect(frameForLocate([], [])).toEqual([]);
  });
});

describe('locateChipLabel — readable "Now:" label for the glow', () => {
  it('names the newest chain: prompt → checkpoint → event count', () => {
    const { nodes } = buildGraph(10);
    const withNums = nodes.map(x =>
      x.type === 'prompt'
        ? ({ ...x, data: { ...x.data, promptData: { prompt_number: 12 } } } as Node)
        : x.type === 'checkpoint'
          ? ({ ...x, data: { ...x.data, index: 7 } } as Node)
          : x,
    );
    const glow = ['prompt-10', 'imp-10', 'tkt-10', 'cp-10', 'ev-10'];
    // the NEWEST prompt is #12 and its checkpoint is #7 in this fixture
    expect(locateChipLabel(withNums, glow)).toBe('Now: P012 → CP007 +1 event');
  });

  it('counts plural events', () => {
    const nodes = [
      n('cp-1', 'checkpoint', { index: 3 }),
      n('ev-1', 'event'),
      n('ev-2', 'event'),
    ];
    expect(locateChipLabel(nodes, ['cp-1', 'ev-1', 'ev-2'])).toBe('Now: CP003 +2 events');
  });

  it('falls back to the node title for a single non-chain node (stat jump)', () => {
    const nodes = [n('file-9', 'file', { title: 'spec.md' })];
    expect(locateChipLabel(nodes, ['file-9'])).toBe('Now: spec.md');
  });

  it('falls back to a generic label for multi-node non-chain glow', () => {
    const nodes = [n('session-s1', 'session'), n('file-1', 'file', { title: 'a.md' })];
    expect(locateChipLabel(nodes, ['session-s1', 'file-1'])).toBe('Now: current location');
  });

  it('returns an empty string when nothing glows', () => {
    expect(locateChipLabel([], [])).toBe('');
  });
});
