import type { Node } from 'reactflow';
import type { BoundaryLevel } from '../nodes/BoundaryNode';

export type SizeOf = (n: Node) => { w: number; h: number };

/**
 * P-055.2 — BOUNDARY LAYERS for the evolution lens.
 *
 * Hierarchy (outer → inner):
 *
 *   CYCLE BOUNDARY
 *     └ PROMPT BOUNDARY {primary}   [raw prompt, improvised v1…]
 *          └ TICKET BOUNDARY {new node}   [n× ticket nodes]
 *   CHECKPOINT BOUNDARY {secondary}
 *     ├ DEV EVENTS BOUNDARY   [n× file-change / dev-event nodes]
 *     └ document  (the doc-list is already a box → kept as direct content of
 *                  the checkpoint boundary, never re-wrapped in another box)
 *
 * A group's rect is the AABB of EVERY descendant + padding, so children can
 * never escape their container. Groups are emitted as `boundary` nodes with
 * `zIndex: -1` / `selectable: false`, so they paint behind the cards and
 * never steal a click.
 *
 * The "no overlaps" contract is enforced by a separation pass over EVERY
 * group (not just top-level): any two rects that PARTIALLY intersect —
 * i.e. neither contains the other — are pushed apart along the
 * least-penetration axis by translating the whole subtree rigidly, which
 * preserves containment. Pure containment (a nested boundary inside its
 * parent) is legal nesting and is skipped. Unclaimed cards join the pass as
 * single-card FREE groups so a stray card poking into a boundary gets shoved
 * back out instead of the boundary swallowing it.
 */
export interface GroupSpec {
  id: string;
  level: BoundaryLevel;
  label: string;
  count?: number;
  /** direct content children (real card ids) */
  content: string[];
  /** nested groups */
  children: GroupSpec[];
  /** free groups exist only for the separation pass and render nothing */
  emit?: boolean;
}

export const BOUNDARY_PAD_X = 22;
/** room for the level chip pinned to the top-left corner */
export const BOUNDARY_PAD_TOP = 34;
export const BOUNDARY_PAD_BOTTOM = 22;
/**
 * P-057: rect gap once two groups are pushed clear — was 4px, which packed
 * containers edge-to-edge and made the graph read as one dense slab. 24px of
 * box-to-box air (plus the wider padding) is what actually de-clutters the
 * view; the ≥24px card clearance contract only grows.
 */
const SEPARATE_GAP = 24;
/**
 * P-058: hard stop so pathological data can never spin the pass forever.
 * Raised 600 → 2000 because containment now also counts as a conflict
 * (pop-out pushes resolve over 2–3 iterations each) and the evolution lens
 * carries ~35 roster entries (15 cycles + ~18 checkpoints + frees).
 */
const MAX_SEPARATE_STEPS = 2000;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const collectContent = (g: GroupSpec, out: Set<string>): Set<string> => {
  for (const id of g.content) out.add(id);
  for (const c of g.children) collectContent(c, out);
  return out;
};

// ── group construction ──────────────────────────────────────────────────

export interface LensPrompt {
  id: string;
  data?: any;
}
export interface LensImprovised {
  id: string;
  promptId: string;
}
export interface LensTicket {
  id: string;
  promptId: string;
}
export interface LensEvent {
  id: string;
  timestamp: string;
}
export interface LensDocList {
  id: string;
  /** newest document timestamp — buckets the box into its checkpoint */
  timestamp: string;
}

/**
 * Builds the CYCLE / PROMPT / TICKET / CHECKPOINT / DEV EVENTS group tree
 * from the post-solver cards. `presentIds` filters out anything that is not
 * actually on the canvas (toggled off / filtered) so a boundary never wraps
 * a hole.
 */
export const buildLensGroups = (opts: {
  presentIds: Set<string>;
  prompts: LensPrompt[];
  improvised: LensImprovised[];
  tickets: LensTicket[];
  checkpoints: any[];
  events: LensEvent[];
  doclists?: LensDocList[];
}): GroupSpec[] => {
  const { presentIds, prompts, improvised, tickets, checkpoints, events } = opts;
  const doclists = opts.doclists || [];

  const cycleOrder: string[] = [];
  const cycleMap = new Map<string, GroupSpec>();
  const promptGroups: GroupSpec[] = [];

  // ── PROMPT boundary {primary} + nested TICKET boundary {new node} ──
  prompts.forEach((p, i) => {
    if (!presentIds.has(p.id)) return;
    // PromptNode stores the raw row under data.promptData (title/text at top)
    const pd = p.data?.promptData || p.data || {};
    const rawId = String(pd.prompt_id ?? p.id.replace(/^prompt-/, ''));
    const impIds = improvised
      .filter(x => x.promptId === rawId && presentIds.has(x.id))
      .map(x => x.id);
    const tktIds = tickets
      .filter(x => x.promptId === rawId && presentIds.has(x.id))
      .map(x => x.id);

    const children: GroupSpec[] = [];
    if (tktIds.length > 0) {
      children.push({
        id: `bnd-ticket-${rawId}-${i}`,
        level: 'ticket',
        label: 'Tickets',
        count: tktIds.length,
        content: tktIds,
        children: [],
      });
    }

    const num =
      p.data?.title || (pd.prompt_number != null ? `P${pd.prompt_number}` : 'Prompt');
    const pg: GroupSpec = {
      id: `bnd-prompt-${rawId}-${i}`,
      level: 'prompt',
      label: num,
      count: 1 + impIds.length,
      content: [p.id, ...impIds],
      children,
    };
    promptGroups.push(pg);

    // ── CYCLE boundary wraps every prompt boundary of that cycle ──
    const raw = pd.cycle;
    const key = raw == null || raw === '' ? '0' : String(raw);
    const label = key === '0' ? 'Prompt cycle' : `Cycle ${key}`;
    let cg = cycleMap.get(label);
    if (!cg) {
      cg = {
        id: `bnd-cycle-${cycleOrder.length}`,
        level: 'cycle',
        label,
        content: [],
        children: [],
      };
      cycleMap.set(label, cg);
      cycleOrder.push(label);
    }
    cg.children.push(pg);
  });

  const cycleGroups = cycleOrder.map(l => cycleMap.get(l)!).filter(Boolean);

  // ── CHECKPOINT boundary {secondary} + nested DEV EVENTS boundary ──
  const cps = [...checkpoints].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  const evBuckets: string[][] = cps.map(() => []);
  const docBuckets: string[][] = cps.map(() => []);
  const bucketOf = (timestamp: string): number => {
    const t = new Date(timestamp).getTime();
    let idx = cps.findIndex(cp => new Date(cp.created_at).getTime() >= t);
    if (idx === -1) idx = cps.length - 1;
    return idx;
  };
  const evSorted = [...events].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  for (const ev of evSorted) {
    if (!presentIds.has(ev.id)) continue;
    const idx = bucketOf(ev.timestamp);
    if (idx >= 0) evBuckets[idx].push(ev.id);
  }
  // The doc-list box rides INSIDE the checkpoint boundary (it is already a
  // boundary-shaped box → kept as direct content, never re-wrapped).
  for (const dl of doclists) {
    if (!presentIds.has(dl.id)) continue;
    const idx = bucketOf(dl.timestamp);
    if (idx >= 0) docBuckets[idx].push(dl.id);
  }

  const checkpointGroups: GroupSpec[] = [];
  cps.forEach((cp, i) => {
    const cpId = `cp-${cp.checkpoint_id}`;
    if (!presentIds.has(cpId)) return;
    const evIds = evBuckets[i];
    const docIds = docBuckets[i];
    // P-057: a box around a LONE checkpoint card groups nothing — the card's
    // own amber chrome already says "checkpoint", so skip the redundant box
    // (the card becomes a free group in the separation pass instead).
    if (evIds.length === 0 && docIds.length === 0) return;
    const children: GroupSpec[] = [];
    if (evIds.length > 0) {
      children.push({
        id: `bnd-devevents-${cp.checkpoint_id}`,
        level: 'devevents',
        label: 'Dev events',
        count: evIds.length,
        content: evIds,
        children: [],
      });
    }
    checkpointGroups.push({
      id: `bnd-cp-${cp.checkpoint_id}`,
      level: 'checkpoint',
      // P-057: short level label — the full title lives on the card, and as
      // a chip it used to smear a long uppercase strip across the canvas
      label: 'Checkpoint',
      count: 1 + evIds.length + docIds.length,
      content: [cpId, ...docIds],
      children,
    });
  });

  return [...cycleGroups, ...checkpointGroups];
};

// ── rect solving + separation ───────────────────────────────────────────

/**
 * Computes every group rect from live card positions, pushes partially
 * overlapping groups apart (rigid subtree translation keeps children
 * inside), then emits the `boundary` nodes.
 *
 * Returns the boundary nodes PLUS the (possibly repositioned) content so the
 * caller can keep a single source of truth for card positions.
 */
export const buildBoundaryLayers = (
  content: Node[],
  groups: GroupSpec[],
  sizeOf: SizeOf,
  opts: { immovableIds?: Set<string>; presentIds?: Set<string> } = {},
): { nodes: Node[]; content: Node[] } => {
  const immovable = opts.immovableIds ?? new Set<string>();
  // P-055: cards toggled OFF stay out of the separation roster — they keep
  // their positions but must not shove visible boundaries around.
  const present = opts.presentIds;

  const pos = new Map<string, Rect>();
  for (const n of content) {
    const { w, h } = sizeOf(n);
    pos.set(n.id, { x: n.position.x, y: n.position.y, w, h });
  }

  const rectOf = (g: GroupSpec): Rect | null => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const add = (r: Rect | null | undefined) => {
      if (!r) return;
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.x + r.w > maxX) maxX = r.x + r.w;
      if (r.y + r.h > maxY) maxY = r.y + r.h;
    };
    for (const id of g.content) add(pos.get(id));
    for (const c of g.children) add(rectOf(c));
    if (!Number.isFinite(minX)) return null;
    return {
      x: minX - BOUNDARY_PAD_X,
      y: minY - BOUNDARY_PAD_TOP,
      w: maxX - minX + BOUNDARY_PAD_X * 2,
      h: maxY - minY + BOUNDARY_PAD_TOP + BOUNDARY_PAD_BOTTOM,
    };
  };

  const translate = (g: GroupSpec, dx: number, dy: number) => {
    for (const id of g.content) {
      const r = pos.get(id);
      if (r) {
        r.x += dx;
        r.y += dy;
      }
    }
    for (const c of g.children) translate(c, dx, dy);
  };

  // Separation roster: real groups + a FREE group per unclaimed card so a
  // stray card poking into a boundary is shoved back out.
  const tops: GroupSpec[] = [...groups];
  const claimed = new Set<string>();
  for (const g of tops) collectContent(g, claimed);
  for (const n of content) {
    if (claimed.has(n.id)) continue;
    if (present && !present.has(n.id)) continue; // toggled off — hands off
    tops.push({
      id: `free-${n.id}`,
      level: 'cycle',
      label: '',
      content: [n.id],
      children: [],
      emit: false,
    });
  }

  // Ancestor map — containment pairs are legal nesting, never separated.
  const parentOf = new Map<string, string>();
  const link = (g: GroupSpec) => {
    for (const c of g.children) {
      parentOf.set(c.id, g.id);
      link(c);
    }
  };
  for (const g of groups) link(g);
  const isAncestor = (a: string, b: string): boolean => {
    let cur = parentOf.get(b);
    while (cur) {
      if (cur === a) return true;
      cur = parentOf.get(cur);
    }
    return false;
  };

  const isMovable = (g: GroupSpec): boolean =>
    !g.content.some(id => immovable.has(id));

  // Push apart until no two roster entries partially intersect. One move per
  // rect recompute (positions are dynamic AABBs, so a move can create a new
  // conflict elsewhere) with a hard step cap.
  for (let step = 0; step < MAX_SEPARATE_STEPS; step++) {
    const rects = new Map<string, Rect | null>();
    for (const g of tops) rects.set(g.id, rectOf(g));
    let moved = false;
    for (let i = 0; i < tops.length && !moved; i++) {
      const a = rects.get(tops[i].id);
      if (!a) continue;
      for (let j = i + 1; j < tops.length && !moved; j++) {
        const b = rects.get(tops[j].id);
        if (!b) continue;
        if (!intersects(a, b)) continue;
        // P-058: the roster holds only TOP-LEVEL groups + free single cards —
        // one roster rect fully containing another is NEVER legal nesting, it
        // is a SWALLOW (a pushed group landing inside a third group, or a
        // stray card swallowed by a boundary). The old `partiallyOverlaps`
        // exemption treated every containment as nesting, so interpenetrating
        // contents passed straight through and the audit reported them
        // ("88 OVERLAP gap -134px"). True nesting (child group inside its
        // parent) never reaches this pass — children are not roster entries —
        // and the ancestor guard stays as defense-in-depth.
        if (isAncestor(tops[i].id, tops[j].id) || isAncestor(tops[j].id, tops[i].id)) {
          continue; // nesting, not an overlap
        }
        // Prefer moving the FREE side (a real card intruding on a boundary),
        // else the smaller group — shoving the big container moves too much.
        let moveIdx = j;
        const aFree = tops[i].emit === false;
        const bFree = tops[j].emit === false;
        if (aFree && !bFree) moveIdx = i;
        else if (aFree === bFree) moveIdx = a.w * a.h >= b.w * b.h ? j : i;
        if (!isMovable(tops[moveIdx])) moveIdx = moveIdx === i ? j : i;
        if (!isMovable(tops[moveIdx])) break;
        const m = moveIdx === i ? a : b;
        const other = moveIdx === i ? b : a;
        // least-penetration axis
        const ox = Math.min(m.x + m.w, other.x + other.w) - Math.max(m.x, other.x);
        const oy = Math.min(m.y + m.h, other.y + other.h) - Math.max(m.y, other.y);
        const push = (ox < oy ? ox : oy) + SEPARATE_GAP;
        const mcx = m.x + m.w / 2;
        const mcy = m.y + m.h / 2;
        const ocx = other.x + other.w / 2;
        const ocy = other.y + other.h / 2;
        const dx = ox < oy ? (mcx <= ocx ? -push : push) : 0;
        const dy = ox < oy ? 0 : (mcy <= ocy ? -push : push);
        translate(tops[moveIdx], dx, dy);
        moved = true;
      }
    }
    if (!moved) break;
  }

  // Emit — outer group first so nested containers paint ON TOP of parents.
  const out: Node[] = [];
  const emit = (g: GroupSpec) => {
    if (g.emit !== false) {
      const r = rectOf(g);
      if (r) {
        const childIds = [...collectContent(g, new Set<string>())];
        out.push({
          id: g.id,
          type: 'boundary',
          position: { x: r.x, y: r.y },
          zIndex: -1,
          selectable: false,
          deletable: false,
          draggable: false,
          // wrapper-level pass-through: the container must never steal a
          // click from the canvas or the cards it holds
          className: 'pointer-events-none',
          data: {
            level: g.level,
            label: g.label,
            count: g.count,
            w: Math.round(r.w),
            h: Math.round(r.h),
            childIds,
          },
        } as Node);
      }
    }
    for (const c of g.children) emit(c);
  };
  for (const g of tops) emit(g);

  const movedContent = content.map(n => {
    const r = pos.get(n.id);
    if (!r || (r.x === n.position.x && r.y === n.position.y)) return n;
    return { ...n, position: { x: r.x, y: r.y } };
  });

  return { nodes: out, content: movedContent };
};
