import type { Node, Edge } from 'reactflow';

/**
 * P-069: Locate target resolution — WHAT the Locate button frames and WHAT
 * it pulses.
 *
 * Old behavior (P-053.1): fit the ENTIRE canvas and blink EVERY prompt node
 * — useless as a "you are here" affordance (the whole graph at once, every
 * prompt breathing, no signal).
 *
 * New contract:
 *  - FIT   → the last LOCATE_PROMPT_WINDOW prompts (newest first) PLUS each
 *            one's flow-wire group, so the recent tail of the session fills
 *            the screen ("zoom till 7 prompts are visible");
 *  - GLOW  → ONLY the newest prompt's group — the current location:
 *            last prompt → its improvised version(s) → its tickets → the
 *            checkpoint it anchors to → that checkpoint's dev events.
 *
 * The walk follows the P-060 flow wire (prompt → io → tickets → checkpoint
 * → event) via the graph's own edges, and the stage rules below make sure it
 * can NEVER leak across the cp→cp chain or session anchors — a checkpoint
 * only yields event children, never the next checkpoint.
 */

/** How many of the most recent prompts the Locate view frames. */
export const LOCATE_PROMPT_WINDOW = 7;

/** Allowed flow-wire hops per stage (mirrors pushPrompt/evEdges in lensBlocks). */
const FLOW_NEXT: Record<string, ReadonlySet<string>> = {
  prompt: new Set(['improvised', 'ticket', 'checkpoint']),
  improvised: new Set(['ticket', 'checkpoint']),
  ticket: new Set(['checkpoint']),
  checkpoint: new Set(['event']),
};

export interface LocateTargets {
  /** Context window — the last-7-prompt set (framing FALLBACK when
   *  nothing glows, e.g. everything hidden by Show toggles). */
  fitIds: string[];
  /** Node ids that pulse as the "current location" (5s breathe glow). */
  glowIds: string[];
}

export interface LocateOptions {
  /** Prompt nodes exist AND the Show→Prompts switch is on. */
  showPrompts: boolean;
  /** presentIds — only on-canvas cards may be framed/glowed (toggle rules). */
  present?: ReadonlySet<string>;
  /** Viewer session — fallback "you are here" when no prompts are on canvas. */
  viewerSessionId?: string;
  /** Bridge/focus selection — second fallback (fitNodeIds prop). */
  focusIds?: string[] | null;
}

/** Timestamp of a card (invalid → 0, so undated cards sort oldest). */
const ts = (v: unknown): number => {
  const t = v ? new Date(String(v)).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};

export const resolveLocateTargets = (
  nodes: Node[],
  edges: Edge[],
  opts: LocateOptions,
): LocateTargets => {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const out = new Map<string, string[]>();
  for (const e of edges) {
    if (!e.source || !e.target) continue;
    const list = out.get(e.source);
    if (list) list.push(e.target);
    else out.set(e.source, [e.target]);
  }
  const visible = (id: string) => !opts.present || opts.present.has(id);

  /** BFS down the flow wire from `rootId`, stopping at stage boundaries. */
  const groupOf = (rootId: string): string[] => {
    const seen = new Set<string>([rootId]);
    const queue = [rootId];
    while (queue.length) {
      const cur = queue.shift()!;
      const node = byId.get(cur);
      if (!node) continue;
      const nextTypes = FLOW_NEXT[node.type ?? ''];
      if (!nextTypes) continue;
      for (const t of out.get(cur) || []) {
        const tn = byId.get(t);
        if (!tn || seen.has(t) || !nextTypes.has(tn.type ?? '')) continue;
        seen.add(t);
        queue.push(t);
      }
    }
    return [...seen];
  };

  // ── 1) PROMPT MODE: frame the last-N window, pulse the newest group ──────
  if (opts.showPrompts) {
    const prompts = nodes
      .filter(n => n.type === 'prompt')
      // NEWEST FIRST — Array.prototype.sort is stable, so equal timestamps
      // keep canvas order (same tie rule as markLatestNodes).
      .sort((a, b) => ts(b.data?.timestamp) - ts(a.data?.timestamp));
    if (prompts.length > 0) {
      const recent = prompts.slice(0, LOCATE_PROMPT_WINDOW);
      const fit = new Set<string>();
      for (const p of recent) {
        for (const id of groupOf(p.id)) if (visible(id)) fit.add(id);
      }
      const glow = groupOf(recent[0].id).filter(visible);
      return { fitIds: [...fit], glowIds: glow };
    }
  }

  // ── 2) FALLBACKS (no prompts on canvas): full view + location chain ──────
  // Frames everything on canvas (P-053.1 full-view semantics preserved for
  // prompt-less graphs); glow = viewer session + latest, else focus, else
  // the newest checkpoint/event/prompt (markLatestNodes flags).
  const fitIds = nodes.filter(n => visible(n.id)).map(n => n.id);
  let glowIds: string[];
  if (opts.viewerSessionId) {
    const sid = `session-${opts.viewerSessionId}`;
    glowIds = nodes.filter(n => visible(n.id) && (n.id === sid || n.data?.latest)).map(n => n.id);
  } else if (opts.focusIds && opts.focusIds.length > 0) {
    glowIds = opts.focusIds.filter(visible);
  } else {
    glowIds = nodes.filter(n => visible(n.id) && !!n.data?.latest).map(n => n.id);
  }
  return { fitIds, glowIds };
};

/**
 * P-073: WHICH set the Locate camera frames — the PULSE first.
 *
 * P-069 made the viewport fit the 7-prompt context window, but on a spread
 * graph that reads as "zooming OUT" while the glowing chain shrinks to a
 * dot (user report). The camera now frames the pulsing nodes themselves
 * (fit the glow), falling back to the window only when nothing glows.
 */
export const frameForLocate = (glowIds: readonly string[], fitIds: readonly string[]): string[] =>
  glowIds.length > 0 ? [...glowIds] : [...fitIds];

/**
 * P-070: the readable "Now:" label for the glow — turns the pulsing id set
 * into `Now: P012 → CP007 +3 events` so the current location is text, not
 * just a halo. Shown while the 5s glow lives (graph's Locate chip).
 */
export const locateChipLabel = (nodes: Node[], ids: readonly string[]): string => {
  if (ids.length === 0) return '';
  const set = new Set(ids);
  const byType = (type: string) => nodes.find(n => set.has(n.id) && n.type === type);
  const pr = byType('prompt');
  const cp = byType('checkpoint');
  const count = (type: string) => nodes.filter(n => set.has(n.id) && n.type === type).length;

  const chain: string[] = [];
  if (pr) {
    const pd = pr.data?.promptData as { prompt_number?: unknown } | undefined;
    const num = pd?.prompt_number;
    chain.push(num != null ? `P${String(num).padStart(3, '0')}` : 'prompt');
  }
  if (cp) {
    const idx = cp.data?.index;
    chain.push(idx != null ? `CP${String(idx).padStart(3, '0')}` : 'checkpoint');
  }
  let label = chain.join(' → ');
  const events = count('event');
  if (events > 0) label += ` +${events} event${events === 1 ? '' : 's'}`;
  if (label) return `Now: ${label}`;

  // Fallback glow (session / latest / a single jumped node): name it.
  const first = nodes.find(n => set.has(n.id));
  const title = first?.data?.title;
  return `Now: ${ids.length === 1 ? String(title || first?.type || 'location') : 'current location'}`;
};
