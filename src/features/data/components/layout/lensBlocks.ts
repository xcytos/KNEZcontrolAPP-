/**
 * P-061: pure layout math for the relationship graph — node sizing, doc-list
 * height estimates, T-EDGE-01 handle attachment and the checkpoint-block
 * builder (buildCheckpointBlocks). Extracted OUT of RelationshipGraph.tsx so
 * that file exports ONLY the React component: Vite Fast Refresh invalidates a
 * module (full page reload) whenever a non-component export changes identity,
 * which fired on every edit while buildCheckpointBlocks / promptPreview /
 * estimate* lived in the component file ("buildCheckpointBlocks export is
 * incompatible"). Pure module — no JSX, no React imports.
 */
import { Node, Edge, MarkerType } from 'reactflow';
import { DOCLIST_VIEWER_W, DOCLIST_VIEWER_H } from '../nodes/DocumentViewerNode';

// True rendered node dimensions (must match nodes/*.tsx widths)
// T-GAP-01: heights updated after T-TEXT-01 enlarged the typography — the old
// 120/115 reservations left ~10px gaps under the new card sizes (the
// "overlapped" default view). Gaps widened for clear separation.
export const PROJECT_W = 220;
export const PROJECT_H = 170;
export const SESSION_W = 180;
export const SESSION_H = 135;
export const SIBLING_GAP = 96; // horizontal gap between sibling subtrees
export const LEVEL_GAP = 64; // vertical gap parent block -> next block
export const SESSION_ROW_GAP = 48; // horizontal gap between session CELLS in a row
export const SESSIONS_PER_ROW = 3; // wrap sessions into rows of max 3
export const SESSION_ROW_GAP_V = 44; // vertical gap between wrapped session rows
// Compact doc-list box (one per session, replaces individual doc nodes)
// T-WIDTH: 180 → 270 (1.5×) — full titles were overflowing the old width.
export const DOCLIST_W = 270;
// P-038 acceptance: both gaps honor the ≥24px clearance contract (the old
// 14/18 left every session↔doclist pair under the AABB pad, forcing solver
// pushes on static geometry).
export const DOCLIST_SIDE_GAP = 24; // horizontal gap between session and its side doc box
export const DOCLIST_BELOW_GAP = 24; // vertical gap session -> doc box placed below
export const DOCLIST_HEADER_H = 30; // matches text-xs header row (T-TEXT-01)
export const DOCLIST_ROW_H = 36; // multi-line full titles (was 28 single-line truncate)
export const DOCLIST_MORE_H = 22; // +/− expand toggle row
export const DOCLIST_PAD = 10;
export const DOCLIST_MAX_ROWS = 4;

// ── P-051: prompt blocks — flexible rectangles ─────────────────────────
// Fixed width for layout math; HEIGHT flows from the wrapped text so long
// prompts/words never clip (break-all in PromptNode). The card shows a
// bounded preview; the FULL raw text opens in the detail overlay.
export const PROMPT_W = 240;
export const PROMPT_MIN_H = 58;
const PROMPT_PREVIEW_CHARS = 240;
const PROMPT_CHARS_PER_LINE = 38; // ~11px font inside 220px of content width

/** Normalized single-line preview shown on the card (bounded, never trimmed mid-word). */
export const promptPreview = (text: unknown): string => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > PROMPT_PREVIEW_CHARS ? `${t.slice(0, PROMPT_PREVIEW_CHARS)}…` : t;
};

/** Estimated RENDERED height for a prompt text — must match PromptNode.tsx. */
export const estimatePromptHeight = (text: unknown): number => {
  const lines = Math.max(1, Math.ceil(String(text ?? '').length / PROMPT_CHARS_PER_LINE));
  return Math.max(PROMPT_MIN_H, 36 + lines * 14);
};

/** P-055.2: ticket card height — must match TicketNode.tsx (min-h 54). */
export const estimateTicketHeight = (text: unknown): number => {
  const lines = Math.max(1, Math.ceil(String(text ?? '').length / PROMPT_CHARS_PER_LINE));
  return Math.max(54, 34 + lines * 14);
};

// ── P-061: prompt units, ticket groups and column flow ──────────────────
// A prompt and its tickets form one GROUP: the ticket cards stack to the
// RIGHT of the prompt with a uniform TICKET_GAP, and the prompt card sits at
// the CENTER of the group's total height (req 1). Two groups are kept at
// least TICKET_GROUP_GAP = 2 × TICKET_GAP apart (req 2), and the checkpoint
// chain line is driven by the checkpoint's OVERALL ticket-group height
// (req 3 — applied by the vertical / lane-right placements).
export const TICKET_GAP = 16; // uniform gap INSIDE one prompt's ticket group
export const TICKET_GROUP_GAP = 36; // ≥ 2 × TICKET_GAP between two groups
const IO_GAP = 36; // prompt → improvised column (P-057 air, unchanged)
const PROMPT_SLOT_GAP = 24; // gap between two prompt units (≥ solver pad 24)

/** Extras payload shared by the builder and the prompt-unit metrics. */
export interface PromptExtras {
  // id/iterationNo optional so older call sites (engines.test.ts fixtures)
  // keep compiling — P-060 only builds a flow hop when an id is present.
  improvised: { id?: string; promptId: string; text: string; iterationNo?: number }[];
  tickets: { id?: string; promptId: string; text: string }[];
}

/** Minimal prompt shape the layout metrics need. */
export interface PromptLike {
  id: string;
  timestamp: string;
  title?: string;
  data?: any;
}

/** Card preview text for a prompt (shared by pushPrompt and the metrics). */
export const promptTextOf = (p: PromptLike): string =>
  promptPreview(p.data?.raw_text ?? p.data?.title ?? p.title);

/** Estimated prompt card height for a prompt record. */
export const promptHeightOf = (p: PromptLike): number => estimatePromptHeight(promptTextOf(p));

export interface PromptUnit {
  prH: number; // raw prompt card height
  ioBottom: number; // improvised column bottom, measured from the prompt TOP
  tktTotal: number; // ticket group total height (0 when the prompt has none)
  stackTop: number; // centered stack top, from the prompt TOP (≤ 0 when taller)
  extentAbove: number; // unit extent ABOVE the prompt top (≥ 0)
  extentBelow: number; // unit extent BELOW the prompt top
}

/**
 * P-061 metrics for ONE prompt: the improvised column hangs below the card
 * (unchanged), the ticket group is centered on the card (req 1), and the
 * unit extent is what a column slot reserves so the NEXT prompt can never
 * land on top of either column.
 */
export const promptUnitOf = (p: PromptLike, extras?: PromptExtras): PromptUnit => {
  const prH = promptHeightOf(p);
  const raw = String(p.data?.prompt_id ?? p.id.replace(/^prompt-/, ''));
  const ios = (extras?.improvised || []).filter(i => i.promptId === raw);
  const tkts = (extras?.tickets || []).filter(t => t.promptId === raw);
  const ioH = ios.reduce((s, i) => s + estimatePromptHeight(promptPreview(i.text)), 0);
  const ioBottom = prH + ioH + IO_GAP * ios.length;
  const tktTotal = tkts.length
    ? tkts.reduce((s, t) => s + estimateTicketHeight(promptPreview(t.text)), 0) +
      TICKET_GAP * (tkts.length - 1)
    : 0;
  // P-061 req 1: the stack's CENTER coincides with the card's center — a
  // taller group starts ABOVE the prompt top (stackTop < 0).
  const stackTop = tktTotal ? (prH - tktTotal) / 2 : 0;
  return {
    prH,
    ioBottom,
    tktTotal,
    stackTop,
    extentAbove: Math.max(0, -stackTop),
    extentBelow: Math.max(ioBottom, stackTop + tktTotal),
  };
};

export interface PromptColumn {
  units: PromptUnit[];
  tops: number[]; // prompt i's top relative to the column top
  extent: number; // total column height
  tktGroupH: number; // OVERALL ticket-group union height (0 when none)
}

/**
 * Lay a checkpoint's prompts out as a column of prompt UNITS (P-061):
 *   - unit 0 is anchored so its extent starts at the column top (a centered
 *     stack can never poke above the column into the previous group);
 *   - consecutive units keep PROMPT_SLOT_GAP, raised to TICKET_GROUP_GAP
 *     (req 2) whenever BOTH neighbours own a ticket group;
 *   - tktGroupH is the union of every stack (incl. inter-group gaps) — the
 *     "overall ticket group" the cp→cp chain line adopts (req 3).
 */
export const promptColumnOf = (prompts: PromptLike[], extras?: PromptExtras): PromptColumn => {
  const units = prompts.map(p => promptUnitOf(p, extras));
  const tops: number[] = [];
  let y = 0;
  units.forEach((u, k) => {
    if (k === 0) {
      y = u.extentAbove;
    } else {
      const a = units[k - 1];
      const gap = a.tktTotal > 0 && u.tktTotal > 0 ? TICKET_GROUP_GAP : PROMPT_SLOT_GAP;
      y += a.extentBelow + gap + u.extentAbove;
    }
    tops.push(y);
  });
  const extent = units.length ? tops[units.length - 1] + units[units.length - 1].extentBelow : 0;
  let tTop = Infinity;
  let tBot = -Infinity;
  units.forEach((u, k) => {
    if (!u.tktTotal) return;
    const s = tops[k] + u.stackTop;
    tTop = Math.min(tTop, s);
    tBot = Math.max(tBot, s + u.tktTotal);
  });
  return { units, tops, extent, tktGroupH: tTop <= tBot ? tBot - tTop : 0 };
};

export const estimateDocListHeight = (docCount: number, expanded = false): number => {
  if (docCount <= 0) return 0;
  const showAll = expanded || docCount <= DOCLIST_MAX_ROWS;
  const rows = (showAll ? docCount : DOCLIST_MAX_ROWS) * DOCLIST_ROW_H;
  const toggle = docCount > DOCLIST_MAX_ROWS ? DOCLIST_MORE_H : 0;
  return DOCLIST_PAD + DOCLIST_HEADER_H + rows + toggle + DOCLIST_PAD;
};

/** Real rendered size of a node (must match nodes/*.tsx widths/heights). */
export const nodeSize = (n: Node): { w: number; h: number } => {
  if (n.type === 'project') return { w: PROJECT_W, h: PROJECT_H };
  if (n.type === 'session') return { w: SESSION_W, h: SESSION_H };
  if (n.type === 'docviewer') return { w: DOCLIST_VIEWER_W, h: DOCLIST_VIEWER_H };
  if (n.type === 'checkpoint') return { w: 200, h: 110 };
  if (n.type === 'event') return { w: 170, h: 64 };
  // P-051: prompt blocks flex their height with the text (width fixed)
  if (n.type === 'prompt') return { w: PROMPT_W, h: estimatePromptHeight(n.data?.text) };
  // P-055.2: improvised versions share prompt geometry; tickets flex too
  if (n.type === 'improvised') return { w: PROMPT_W, h: estimatePromptHeight(n.data?.text) };
  if (n.type === 'ticket') return { w: PROMPT_W, h: estimateTicketHeight(n.data?.text) };
  // P-055.2: boundary containers carry their computed AABB (post-solver)
  if (n.type === 'boundary') {
    return { w: Number(n.data?.w) || 160, h: Number(n.data?.h) || 120 };
  }
  // projectdoclist shares doclist geometry
  const docs = (n.data?.documents as unknown[]) || [];
  const expanded = !!n.data?.expanded;
  return {
    w: DOCLIST_W,
    h: estimateDocListHeight(docs.length, expanded) || DOCLIST_HEADER_H + DOCLIST_PAD * 2,
  };
};

/**
 * T-EDGE-01 shared handle attachment: pick the dominant axis between the two
 * node centers and pin each end to the side FACING the other node, so no line
 * ever passes through a block. Used by the base layout edges AND the
 * P-031.2 checkpoint chain/event edges.
 */
export const attachEdgeHandles = (edges: Edge[], nodes: Node[]): Edge[] => {
  const centerOf = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const { w, h } = nodeSize(n);
    centerOf.set(n.id, { x: n.position.x + w / 2, y: n.position.y + h / 2 });
  }
  return edges.map(e => {
    const sc = centerOf.get(e.source);
    const tc = centerOf.get(e.target);
    if (!sc || !tc) return e;
    const dx = tc.x - sc.x;
    const dy = tc.y - sc.y;
    let sourceHandle: string;
    let targetHandle: string;
    if (Math.abs(dx) >= Math.abs(dy)) {
      sourceHandle = dx >= 0 ? 's-right' : 's-left';
      targetHandle = dx >= 0 ? 't-left' : 't-right';
    } else {
      sourceHandle = dy >= 0 ? 's-bottom' : 's-top';
      targetHandle = dy >= 0 ? 't-top' : 't-bottom';
    }
    return { ...e, sourceHandle, targetHandle };
  });
};

// ── P-063: lens extras — the io column + ticket stacks ──────────────────
// Extracted from RelationshipGraph's lensContent so the component and the
// P-063 audit system run the EXACT same placement code (single source of
// truth; also keeps the component file export-clean for Fast Refresh).

/** One improvised prompt version (iteration) as the lens renders it. */
export interface LensIoRow {
  id: string;
  promptId: string;
  iterationNo: number;
  text: string;
  timestamp?: string;
}

/** One ticket card as the lens renders it. */
export interface LensTicketRow {
  id: string;
  promptId: string;
  title?: string;
  text: string;
  status?: string;
  priority?: string;
  timestamp?: string;
}

/**
 * Builds ONLY the extra cards that hang off the prompt nodes in `lensNodes`:
 *   - improvised versions in a column BELOW their prompt (uniform IO_GAP);
 *   - ticket stacks to the RIGHT of their prompt, vertically CENTERED on the
 *     card (P-061 req 1), uniform TICKET_GAP inside a group, never starting
 *     within TICKET_GROUP_GAP of the previous same-column group (req 2).
 * Returns [] when there is nothing to attach — the caller then keeps the
 * input untouched and skips the re-solve pass.
 */
export const attachLensExtras = (
  lensNodes: Node[],
  improvised: LensIoRow[],
  tickets: LensTicketRow[],
): Node[] => {
  const promptByRawId = new Map<string, Node>();
  for (const n of lensNodes) {
    if (n.type !== 'prompt') continue;
    const pd = n.data?.promptData || {};
    promptByRawId.set(String(pd.prompt_id ?? n.id.replace(/^prompt-/, '')), n);
  }
  if (promptByRawId.size === 0) return [];

  // P-057 air (36px) between a prompt, its improvised versions and the
  // ticket column — pre-satisfies the solver's 24px pad with room to spare.
  const GAP = IO_GAP;

  const impByPrompt = new Map<string, LensIoRow[]>();
  for (const imp of improvised) {
    const list = impByPrompt.get(imp.promptId) || [];
    list.push(imp);
    impByPrompt.set(imp.promptId, list);
  }
  const tktByPrompt = new Map<string, LensTicketRow[]>();
  for (const tkt of tickets) {
    const list = tktByPrompt.get(tkt.promptId) || [];
    list.push(tkt);
    tktByPrompt.set(tkt.promptId, list);
  }

  const extra: Node[] = [];
  // P-061 req 2: bottom of the previous ticket GROUP in this column — a new
  // group never starts within TICKET_GROUP_GAP (≥ 2× the uniform in-group
  // gap) of it.
  let lastTicketStack: { x: number; bottom: number } | null = null;
  promptByRawId.forEach((pNode, rawId) => {
    const pd = pNode.data?.promptData || {};
    const num =
      pd.prompt_number != null ? `P${String(pd.prompt_number).padStart(3, '0')}` : 'Prompt';
    const imps = [...(impByPrompt.get(rawId) || [])].sort(
      (a, b) => a.iterationNo - b.iterationNo,
    );
    let cursorY = pNode.position.y + estimatePromptHeight(pNode.data?.text) + GAP;
    for (const imp of imps) {
      const text = promptPreview(imp.text);
      extra.push({
        id: imp.id,
        type: 'improvised',
        position: { x: pNode.position.x, y: cursorY },
        data: {
          title: num,
          text,
          // display version: iteration_no 0 → v1
          version: imp.iterationNo + 1,
          timestamp: imp.timestamp,
        },
      } as Node);
      cursorY += estimatePromptHeight(text) + GAP;
    }
    const tkts = tktByPrompt.get(rawId) || [];
    if (tkts.length) {
      const heights = tkts.map(t => estimateTicketHeight(promptPreview(t.text)));
      const groupH =
        heights.reduce((s, h) => s + h, 0) + TICKET_GAP * (heights.length - 1);
      // P-061 req 1: the prompt card sits at the CENTER of its ticket
      // group — a taller group starts above the prompt top (dy < 0).
      let tY = pNode.position.y + (estimatePromptHeight(pNode.data?.text) - groupH) / 2;
      // P-061 req 2: never start this group inside the previous group's
      // TICKET_GROUP_GAP when both live in the same column.
      if (lastTicketStack && Math.abs(lastTicketStack.x - pNode.position.x) < 8) {
        tY = Math.max(tY, lastTicketStack.bottom + TICKET_GROUP_GAP);
      }
      let y = tY;
      tkts.forEach((tkt, k) => {
        const text = promptPreview(tkt.text);
        extra.push({
          id: tkt.id,
          type: 'ticket',
          position: { x: pNode.position.x + PROMPT_W + GAP, y },
          data: {
            title: tkt.title,
            text,
            status: tkt.status,
            priority: tkt.priority,
            timestamp: tkt.timestamp,
          },
        } as Node);
        y += heights[k] + TICKET_GAP;
      });
      lastTicketStack = { x: pNode.position.x, bottom: y - TICKET_GAP };
    }
  });
  return extra;
};

/**
 * P-031.2 / P-035: checkpoint blocks + their event children, placement-aware.
 *  - 'vertical'    → vertical org-chart chain under the viewed session, events
 *                    in a 4-column grid beside each checkpoint (tree, portrait).
 *  - 'spiral'      → ascending outward golden-angle spiral right of the base
 *                    bbox (spider).
 *  - 'lane-right'  → P-038 Phase 3d reference placeCheckpointsLane('right'):
 *                    a straight telemetry lane right of the bbox, events in a
 *                    2-column stack beside each checkpoint (hybrid engine +
 *                    horizontal tree).
 *  - 'lane-bottom' → reference placeCheckpointsLane('bottom'): a horizontal
 *                    lane below the bbox, events stacked under each checkpoint
 *                    (cluster / hex engines).
 * Chain edges (cp_i -> cp_{i+1}) + dashed event edges are returned with
 * handles already attached for the given node positions.
 */
export type CpPlacement = 'vertical' | 'spiral' | 'lane-right' | 'lane-bottom';

// Exported for the Phase 3 bbox-scan acceptance test (tests 1..100 checkpoint
// chains through the real builder + AABB solver).
export const buildCheckpointBlocks = (
  checkpoints: any[],
  graphEvents: { id: string; timestamp: string; title: string; type?: string; data?: any }[],
  baseNodes: Node[],
  placement: CpPlacement,
  graphPrompts: { id: string; timestamp: string; title?: string; data?: any }[] = [],
  // P-058: improvised versions + tickets per raw prompt id — used to reserve
  // slot height so the NEXT prompt in a column can never land on top of a
  // prompt's improvised column (below it) or ticket stack (right of it).
  // Optional with a default → existing call sites (engines.test.ts) stay valid.
  extras?: PromptExtras,
): { nodes: Node[]; edges: Edge[] } => {
  const cps = [...checkpoints].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  if (cps.length === 0) return { nodes: baseNodes, edges: [] };

  // Bounding box of the existing layout (centers via nodeSize)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of baseNodes) {
    const { w, h } = nodeSize(n);
    const cx = n.position.x + w / 2;
    const cy = n.position.y + h / 2;
    if (cx < minX) minX = cx;
    if (cy < minY) minY = cy;
    if (cx > maxX) maxX = cx;
    if (cy > maxY) maxY = cy;
  }
  if (!Number.isFinite(maxX)) { minX = 0; maxX = 0; minY = 0; maxY = 0; }

  const GOLDEN = Math.PI * (3 - Math.sqrt(5)); // ≈ 137.5° Vogel increment
  const R0 = 200;   // P-035: start radius — keeps the cp0→cp1 chord (≈456px)
                    // beyond the event-ring reach so fans can't collide
  const STEP = 88;  // radial growth per checkpoint (sqrt-scaled below)
  const CP_W = 200, CP_H = 110, EV_W = 170, EV_H = 64;

  // Group events under the checkpoint they happened before
  const groups: { cpId: string; events: typeof graphEvents; prompts: typeof graphPrompts }[] = cps.map(cp => ({
    cpId: `cp-${cp.checkpoint_id}`,
    events: [],
    prompts: [],
  }));
  const evSorted = [...graphEvents].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  for (const ev of evSorted) {
    const t = new Date(ev.timestamp).getTime();
    let idx = cps.findIndex(cp => new Date(cp.created_at).getTime() >= t);
    if (idx === -1) idx = cps.length - 1; // after the last checkpoint -> last cp
    if (idx < 0) continue;
    groups[idx].events.push(ev);
  }
  // P-051: prompts anchor with the SAME rule (first cp at-or-after timestamp)
  const prSorted = [...graphPrompts].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  for (const pr of prSorted) {
    const t = new Date(pr.timestamp).getTime();
    let idx = cps.findIndex(cp => new Date(cp.created_at).getTime() >= t);
    if (idx === -1) idx = cps.length - 1;
    if (idx < 0) continue;
    groups[idx].prompts.push(pr);
  }

  // P-051: prompt block factory — flexible teal rectangle (height from text)
  const prNodes: Node[] = [];
  const prEdges: Edge[] = [];
  // P-061: module-level helpers (shared with promptUnitOf/promptColumnOf),
  // aliased so the builder keeps its local names.
  const promptText = promptTextOf;
  const promptH = promptHeightOf;
  // P-060 flow wire: teal dash + teal arrowhead — prompt-side hops (prompt ->
  // io -> tickets -> checkpoint) read as one continuous directional line,
  // distinct from the orange checkpoint -> dev event hop.
  const FLOW_STYLE = { stroke: '#14b8a6', strokeDasharray: '3 4', strokeWidth: 1.4 };
  const FLOW_ARROW = { type: MarkerType.ArrowClosed, color: '#14b8a6', width: 16, height: 16 };
  const pushFlow = (id: string, source: string, target: string) =>
    prEdges.push({ id, source, target, type: 'straight', style: FLOW_STYLE, markerEnd: FLOW_ARROW });
  const pushPrompt = (p: (typeof graphPrompts)[number], x: number, y: number, cpId: string) => {
    prNodes.push({
      id: p.id,
      type: 'prompt',
      position: { x, y },
      data: {
        title: p.title || 'Prompt',
        text: promptText(p),
        timestamp: p.timestamp,
        promptData: p.data,
      },
    } as Node);
    // P-060: the group FLOW wire — prompt -> io -> tickets -> checkpoint,
    // one continuous teal dash with arrowheads so the direction reads
    // left->right on horizontal axes (vertical / lane-right) and top->down
    // on lane-bottom. Fan prompt -> each improvised version; tickets
    // clamp-zip from the versions (else straight from the prompt); the
    // checkpoint's inbound hop comes from the LAST populated stage, so a
    // prompt with no extras keeps the direct prompt -> checkpoint wire.
    const raw = String(p.data?.prompt_id ?? p.id.replace(/^prompt-/, ''));
    const ios = (extras?.improvised || [])
      .filter(i => i.promptId === raw && i.id)
      .sort((a, b) => (a.iterationNo ?? 0) - (b.iterationNo ?? 0));
    const tkts = (extras?.tickets || []).filter(t => t.promptId === raw && t.id);

    if (ios.length === 0 && tkts.length === 0) {
      pushFlow(`edge-${p.id}-${cpId}`, p.id, cpId);
      return;
    }
    ios.forEach(io => pushFlow(`edge-${p.id}-${io.id}`, p.id, io.id!));
    const srcs = ios.length ? ios.map(i => i.id!) : [p.id];
    tkts.forEach((t, j) => {
      const src = srcs[Math.min(j, srcs.length - 1)];
      pushFlow(`edge-${src}-${t.id}`, src, t.id!);
    });
    const tails = tkts.length ? tkts.map(t => t.id!) : ios.map(i => i.id!);
    tails.forEach(t => pushFlow(`edge-${t}-${cpId}`, t, cpId));
  };

  // P-058's reserveOf() is gone: prompt slots are whole UNITS now, computed
  // by promptColumnOf (P-061) — the unit extent covers the improvised column
  // AND the centered ticket group, and the inter-unit gap enforces the
  // ticket-group separation directly.

  // P-059: document lists bucket to the checkpoint whose created_at is at or
  // after the NEWEST document timestamp (same rule as boundaries.ts), so each
  // doc box is repositioned onto the EVENTS side of ITS card below — this is
  // what keeps {prompts,tickets} | checkpoint | {events,documents} on every
  // axis and stops a far-away doc box from inflating the checkpoint's
  // boundary rect across the whole canvas.
  const dlBuckets = new Map<number, Node[]>();
  baseNodes
    .filter(n => n.type === 'doclist')
    .forEach(dl => {
      const docs = (dl.data?.documents as unknown[]) as { created_at?: string }[];
      let ts = '';
      for (const d of docs || []) {
        const t = String(d.created_at || '');
        if (t && (!ts || t > ts)) ts = t;
      }
      const t = new Date(ts || 0).getTime();
      let idx = cps.findIndex(cp => new Date(cp.created_at).getTime() >= t);
      if (idx === -1) idx = cps.length - 1;
      if (idx < 0) return;
      const list = dlBuckets.get(idx) || [];
      list.push(dl);
      dlBuckets.set(idx, list);
    });
  /** final doc positions keyed by node id — filled by each placement branch */
  const dlPos = new Map<string, { x: number; y: number }>();

  // P-060: the cross-group wire is the CHECKPOINT chain only — chainEdges
  // below (cp(1) -> cp(2) -> ... -> cp(n): top->down on vertical axes,
  // left->right on lane-bottom). The old teal prompt spine
  // (session -> P1 -> P2 -> ...) duplicated that chain diagonally across both
  // axes and is gone: every prompt now reaches the chain through its own
  // flow wire (prompt -> io -> tickets -> checkpoint, built in pushPrompt),
  // and the session anchors straight into cp(1) via anchorEdges.

  const makeCpNode = (cp: any, i: number, x: number, y: number): Node => {
    const created = cp.created_at ? new Date(cp.created_at) : null;
    return {
      id: `cp-${cp.checkpoint_id}`,
      type: 'checkpoint',
      position: { x, y },
      data: {
        checkpoint: cp,
        checkpointId: cp.checkpoint_id,
        index: i + 1,
        total: cps.length,
        title: cp.title || cp.summary || 'Checkpoint',
        date: created ? created.toLocaleDateString() : '',
      },
    } as Node;
  };

  const cpNodes: Node[] = [];
  const evNodes: Node[] = [];
  const evEdges: Edge[] = [];

  if (placement === 'vertical') {
    // P-035.1 TREE: vertical org-chart — session on top, checkpoint chain as
    // a centered column beneath it, event children as a 4-column grid to the
    // RIGHT of each checkpoint (slot-height advances the chain so event-heavy
    // checkpoints never collide with the next chain block).
    const sessionNode = baseNodes.find(n => n.type === 'session');
    const sx = sessionNode ? sessionNode.position.x : 40;
    const sy = sessionNode ? sessionNode.position.y : 40;
    const sessSize = sessionNode ? nodeSize(sessionNode) : { w: SESSION_W, h: SESSION_H };
    const cpX = sx + (sessSize.w - CP_W) / 2;
    const EV_COL_GAP = 36, EV_ROW_GAP = 16, EV_COLS = 4;
    let cursorY = sy + sessSize.h + 64;

    cps.forEach((cp, i) => {
      const cpY = cursorY;
      cpNodes.push(makeCpNode(cp, i, cpX, cpY));

      const m = groups[i].events.length;
      const rows = Math.ceil(m / EV_COLS);
      const stackH = rows > 0 ? rows * EV_H + (rows - 1) * EV_ROW_GAP : 0;
      const gridTop = cpY + (CP_H - stackH) / 2;
      groups[i].events.forEach((ev, k) => {
        const col = k % EV_COLS;
        const row = Math.floor(k / EV_COLS);
        const ex = cpX + CP_W + 72 + col * (EV_W + EV_COL_GAP);
        const ey = gridTop + row * (EV_H + EV_ROW_GAP);
        evNodes.push({
          id: ev.id,
          type: 'event',
          position: { x: ex, y: ey },
          data: { title: ev.title, timestamp: ev.timestamp, eventType: ev.type, eventData: ev.data },
        } as Node);
        evEdges.push({
          id: `edge-${ev.id}-${groups[i].cpId}`,
          // P-060: flow direction reversed — checkpoint -> dev event with an
          // arrowhead, completing the group flow (prompt -> ... -> cp -> event)
          source: groups[i].cpId,
          target: ev.id,
          type: 'straight',
          // P-038 Phase 4 color table: c2e = #fb923c dash 2/4 + flow arrow
          style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#fb923c', width: 16, height: 16 },
        });
      });

      // P-051: prompts stack in a LEFT column beside the checkpoint —
      // heights flow from the text; the chain advances by the tallest column.
      // P-059: the column sits a full TICKET column left of the card, so the
      // ticket stack (prompt.x + PROMPT_W + 36, width PROMPT_W) ends at
      // cpX − 72 — prompts + tickets stay strictly on the checkpoint's left.
      // P-058: each slot reserves room for the improvised column below and the
      // ticket stack beside it, so the next prompt can never overlap them.
      const prsV = groups[i].prompts;
      let prStackH = 0;
      let tktGroupH = 0;
      if (prsV.length) {
        const prXV = cpX - PROMPT_W * 2 - 108;
        // P-061: a column of prompt UNITS — each prompt at the CENTER of its
        // ticket group, groups ≥ TICKET_GROUP_GAP apart, extent (incl. the
        // improvised column below) feeding the chain advance.
        const col = promptColumnOf(prsV, extras);
        prStackH = col.extent;
        tktGroupH = col.tktGroupH;
        prsV.forEach((p, k) => pushPrompt(p, prXV, cpY + col.tops[k], groups[i].cpId));
      }

      // P-059: documents ride the EVENTS side — below the event grid (or below
      // the card when this checkpoint has no events), in the event column.
      // dlExtent feeds the chain advance so the NEXT checkpoint's event grid
      // can never land on a doc box dropped here.
      let dlExtent = 0;
      (dlBuckets.get(i) || []).forEach(dl => {
        const { h } = nodeSize(dl);
        const evBottom = m > 0 ? gridTop + stackH : cpY + CP_H;
        dlPos.set(dl.id, { x: cpX + CP_W + 72, y: evBottom + 48 });
        dlExtent = Math.max(dlExtent, evBottom + 48 + h - cpY);
      });

      // P-061 req 3: the cp→cp line (advance − CP_H) is exactly the OVERALL
      // ticket-group height when that is the tallest column; event / prompt /
      // doc columns keep their old +48 clearance when THEY are taller.
      cursorY +=
        Math.max(CP_H + tktGroupH, stackH + 48, prStackH + 48, dlExtent + 48, CP_H + 48);
    });
  } else if (placement === 'spiral') {
    // P-035.2 SPIDER: ascending outward golden-angle spiral (2.2) — each
    // checkpoint connects to its NEXT one along the spiral; the whole spiral
    // sits right of the base bbox and can never intrude into it (cx uses maxR).
    const maxR = R0 + STEP * Math.sqrt(Math.max(cps.length - 1, 0));
    const cx = maxX + maxR + 180;
    const cy = (minY + maxY) / 2;
    const cpCenter = new Map<string, { x: number; y: number; angle: number }>();

    cps.forEach((cp, i) => {
      const angle = -Math.PI / 2 + i * GOLDEN;
      const r = R0 + STEP * Math.sqrt(i);
      const center = { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r, angle };
      cpCenter.set(`cp-${cp.checkpoint_id}`, center);
      cpNodes.push(makeCpNode(cp, i, center.x - CP_W / 2, center.y - CP_H / 2));
    });

    // Event children: full-circle even ring with a count-scaled radius —
    // adjacent events clear each other (chord ≥ 197px) and the parent (≥240).
    groups.forEach((g, gi) => {
      const center = cpCenter.get(g.cpId);
      if (!center) return;
      const m = g.events.length;
      const evR = Math.max(240, Math.ceil((m * 197) / (2 * Math.PI)) + 40);
      g.events.forEach((ev, k) => {
        const a = center.angle + Math.PI + (m > 1 ? (k * 2 * Math.PI) / m : 0);
        const r = evR + (k % 2) * 36;
        const ex = center.x + Math.cos(a) * r;
        const ey = center.y + Math.sin(a) * r;
        evNodes.push({
          id: ev.id,
          type: 'event',
          position: { x: ex - EV_W / 2, y: ey - EV_H / 2 },
          data: { title: ev.title, timestamp: ev.timestamp, eventType: ev.type, eventData: ev.data },
        } as Node);
        evEdges.push({
          id: `edge-${ev.id}-${g.cpId}`,
          // P-060: flow direction reversed — checkpoint -> dev event
          source: g.cpId,
          target: ev.id,
          type: 'straight',
          // P-038 Phase 4 color table: c2e = #fb923c dash 2/4 + flow arrow
          style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#fb923c', width: 16, height: 16 },
        });
      });

      // P-059: documents ride the EVENTS side — inward from the card, just
      // beyond the event ring (prompts ring the OUTSIDE, so the checkpoint
      // stays the radial middle: events/docs | card | prompts).
      (dlBuckets.get(gi) || []).forEach(dl => {
        const { w, h } = nodeSize(dl);
        const a = center.angle + Math.PI;
        const r = evR + 100 + h / 2;
        dlPos.set(dl.id, {
          x: center.x + Math.cos(a) * r - w / 2,
          y: center.y + Math.sin(a) * r - h / 2,
        });
      });

      // P-051: prompts on an OUTER ring — half-step angle offset so they
      // interleave between the event spokes instead of stacking on them.
      const prsS = g.prompts;
      if (prsS.length) {
        const prR = evR + 150 + Math.ceil((prsS.length * 300) / (2 * Math.PI));
        prsS.forEach((p, k) => {
          const a =
            center.angle +
            Math.PI +
            Math.PI / Math.max(prsS.length, 1) +
            (prsS.length > 1 ? (k * 2 * Math.PI) / prsS.length : 0);
          const r = prR + (k % 2) * 40;
          const h = promptH(p);
          pushPrompt(p, center.x + Math.cos(a) * r - PROMPT_W / 2, center.y + Math.sin(a) * r - h / 2, g.cpId);
        });
      }
    });
  } else {
    // P-038 Phase 3d — reference placeCheckpointsLane: a straight telemetry
    // lane of checkpoints beside ('right') or below ('bottom') the base bbox.
    // Coordinates above are CENTER-based; converted to top-left on push.
    const GAP = 24;
    const centers = baseNodes.map(n => {
      const { w, h } = nodeSize(n);
      return { cx: n.position.x + w / 2, cy: n.position.y + h / 2, w, h };
    });
    const minCx = centers.length ? Math.min(...centers.map(c => c.cx)) : 0;
    const maxCx = centers.length ? Math.max(...centers.map(c => c.cx)) : 0;
    const minCy = centers.length ? Math.min(...centers.map(c => c.cy)) : 0;
    const maxCy = centers.length ? Math.max(...centers.map(c => c.cy)) : 0;
    const maxBottom = centers.length
      ? Math.max(...centers.map(c => c.cy + c.h / 2))
      : 0;

    if (placement === 'lane-right') {
      // Pitch must clear the EVENT STACK (±rowPitch/2 ± EV_H/2 = 160px tall),
      // not just the checkpoint card — otherwise consecutive groups collide.
      // P-059: also clear a doc box centered on the row (dlMaxH + 104 covers
      // doc↔next-events and doc↔next-doc clearance on this axis).
      const rowPitch = EV_H + GAP + 8;
      const groupH = rowPitch + EV_H;
      let dlMaxH = 0;
      dlBuckets.forEach(list =>
        list.forEach(n => {
          dlMaxH = Math.max(dlMaxH, nodeSize(n).h);
        }),
      );
      // P-061: per-row advances instead of one uniform pitch — the chain line
      // between two cards is as tall as the upper row's OVERALL ticket group
      // (union of its prompt stacks), every other column keeps its old
      // clearance when taller, and the two centered prompt columns clear each
      // other (extent/2 + extent/2 + 36).
      const rowCols = cps.map((_, i) => promptColumnOf(groups[i].prompts, extras));
      const pitchAt = (i: number): number => {
        const a = rowCols[i];
        const b = rowCols[i + 1];
        return Math.max(
          CP_H + GAP + 24,
          groupH + GAP,
          dlMaxH + 104,
          CP_H + a.tktGroupH,
          a.extent / 2 + (b ? b.extent / 2 : 0) + 36,
        );
      };
      const rowOff: number[] = [];
      let acc = 0;
      for (let i = 0; i < cps.length; i++) {
        rowOff.push(acc);
        acc += pitchAt(i);
      }
      const totalH = rowOff[rowOff.length - 1] ?? 0;
      // P-059: the lane sits a TICKET column further right, so the widened
      // [prompt | tickets] cluster keeps the old single-column prompt
      // footprint over the base layout (prX lands at maxCx − 172 as before)
      // while the ticket stack ends 72px clear of the card.
      const centerX = maxCx + 240 + (PROMPT_W + 36);
      const centerY0 = (minCy + maxCy) / 2 - totalH / 2;
      cps.forEach((cp, i) => {
        const ccy = centerY0 + rowOff[i];
        const cpX = centerX - CP_W / 2;
        const cpY = ccy - CP_H / 2;
        cpNodes.push(makeCpNode(cp, i, cpX, cpY));

        // Events: 2-column stack right of the checkpoint (row pitch keeps
        // ≥24px between the stacked pair — the reference's ±36 left an 8px
        // seam the solver had to repair).
        groups[i].events.forEach((ev, k) => {
          const col = Math.floor(k / 2);
          const row = k % 2;
          const ex = cpX + CP_W + 72 + col * (EV_W + GAP);
          const ey = ccy + (row === 0 ? -rowPitch / 2 : rowPitch / 2) - EV_H / 2;
          evNodes.push({
            id: ev.id,
            type: 'event',
            position: { x: ex, y: ey },
            data: { title: ev.title, timestamp: ev.timestamp, eventType: ev.type, eventData: ev.data },
          } as Node);
          evEdges.push({
            id: `edge-${ev.id}-${groups[i].cpId}`,
            // P-060: flow direction reversed — checkpoint -> dev event
            source: groups[i].cpId,
            target: ev.id,
            type: 'straight',
            style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#fb923c', width: 16, height: 16 },
          });
        });

        // P-051: prompts stack LEFT of the checkpoint (variable heights,
        // centered on the checkpoint row). P-059: two columns wide — the
        // ticket stack sits between prompt and card, ending at cpX − 72.
        // P-058: slots reserve the improvised column + ticket stack height.
        const prsR = groups[i].prompts;
        if (prsR.length) {
          // P-061: prompt-unit column, centered on the row (tops from
          // promptColumnOf — centered ticket groups + group separation).
          const col = rowCols[i];
          const prX = cpX - PROMPT_W * 2 - 108;
          const colTop = ccy - col.extent / 2;
          prsR.forEach((p, k) => pushPrompt(p, prX, colTop + col.tops[k], groups[i].cpId));
        }

        // P-059: documents ride the EVENTS side — right of the 2-column event
        // stack (dropping them a row down would collide with the next
        // checkpoint's pitch, so they share the row, clear of the stack).
        (dlBuckets.get(i) || []).forEach(dl => {
          const cols = Math.ceil(groups[i].events.length / 2);
          dlPos.set(dl.id, {
            x: cpX + CP_W + 72 + cols * (EV_W + GAP),
            y: ccy - nodeSize(dl).h / 2,
          });
        });
      });
    } else {
      // lane-bottom: horizontal lane under the bbox, events stacked below.
      // P-059: pitch must fit the [prompt | tickets] unit (2·PROMPT_W + 36)
      // with a 40px gutter — the old CP-sized pitch let one checkpoint's
      // ticket stack land inside the next checkpoint's prompt column.
      const pitchX = Math.max(CP_W + GAP + 36, PROMPT_W * 2 + 36 + 40);
      const totalW = (cps.length - 1) * pitchX;
      const laneTop = maxBottom + 220;
      const centerX0 = (minCx + maxCx) / 2 - totalW / 2;
      const colsB = cps.map((_, i) => promptColumnOf(groups[i].prompts, extras));
      cps.forEach((cp, i) => {
        const cpX = centerX0 + i * pitchX - CP_W / 2;
        cpNodes.push(makeCpNode(cp, i, cpX, laneTop));

        groups[i].events.forEach((ev, k) => {
          const ex = cpX + (CP_W - EV_W) / 2;
          const ey = laneTop + CP_H + 52 + k * (EV_H + GAP);
          evNodes.push({
            id: ev.id,
            type: 'event',
            position: { x: ex, y: ey },
            data: { title: ev.title, timestamp: ev.timestamp, eventType: ev.type, eventData: ev.data },
          } as Node);
          evEdges.push({
            id: `edge-${ev.id}-${groups[i].cpId}`,
            // P-060: flow direction reversed — checkpoint -> dev event
            source: groups[i].cpId,
            target: ev.id,
            type: 'straight',
            style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#fb923c', width: 16, height: 16 },
          });
        });

        // P-051: prompts stack ABOVE the checkpoint (grow upward from the lane).
        // P-059: the [prompt | tickets] unit is centered on the card so the
        // ticket column stays above the lane (never inside the card or the
        // next checkpoint's column). P-058: slots reserve extras.
        const prsB = groups[i].prompts;
        if (prsB.length) {
          // P-061: same prompt-unit column as the other axes — extent measured
          // up from the lane, tops from promptColumnOf (centered ticket groups
          // stay above the lane: stack bottom = prY + extentBelow ≤ laneTop − 48).
          const col = colsB[i];
          const prX = cpX + (CP_W - (PROMPT_W * 2 + 36)) / 2;
          const prY = laneTop - col.extent - 48;
          prsB.forEach((p, k) => pushPrompt(p, prX, prY + col.tops[k], groups[i].cpId));
        }

        // P-059: documents ride the EVENTS side — below the event stack, in
        // the card's column.
        (dlBuckets.get(i) || []).forEach(dl => {
          const { w } = nodeSize(dl);
          const mB = groups[i].events.length;
          const evBottom =
            mB > 0
              ? laneTop + CP_H + 52 + (mB - 1) * (EV_H + GAP) + EV_H
              : laneTop + CP_H;
          dlPos.set(dl.id, { x: cpX + (CP_W - w) / 2, y: evBottom + 48 });
        });
      });
    }
  }

  // Chain: each checkpoint connects to its next checkpoint
  const chainEdges: Edge[] = cps.slice(0, -1).map((_, i) => ({
    id: `edge-cp-chain-${i}`,
    source: `cp-${cps[i].checkpoint_id}`,
    target: `cp-${cps[i + 1].checkpoint_id}`,
    type: 'straight',
    // P-038 Phase 4 color table: c2c = #f59e0b + arrow, 2.1px
    style: { stroke: '#f59e0b', strokeWidth: 2.1 },
    markerEnd: { type: MarkerType.ArrowClosed, color: '#f59e0b', width: 16, height: 16 },
  }));

  // P-033.3: the viewed session anchors into its checkpoint chain
  const anchorEdges: Edge[] = baseNodes
    .filter(n => n.type === 'session')
    .map(n => ({
      id: `edge-${n.id}-cp-anchor`,
      source: n.id,
      target: `cp-${cps[0].checkpoint_id}`,
      type: 'straight',
      style: { stroke: '#f59e0b', strokeWidth: 2.1 },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#f59e0b', width: 16, height: 16 },
    }));

  // P-059: doc boxes were repositioned onto their checkpoint's events side —
  // swap their positions in (everything else in baseNodes stays put).
  const nodes = [
    ...baseNodes.map(n => {
      const p = dlPos.get(n.id);
      return p ? { ...n, position: p } : n;
    }),
    ...cpNodes,
    ...evNodes,
    ...prNodes,
  ];
  const edges = attachEdgeHandles(
    [...anchorEdges, ...chainEdges, ...evEdges, ...prEdges],
    nodes,
  );
  return { nodes, edges };
};
