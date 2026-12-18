import type { Edge, Node } from 'reactflow';
import {
  buildCheckpointBlocks,
  nodeSize,
  attachEdgeHandles,
  attachLensExtras,
  estimateDocListHeight,
  PROJECT_W,
  PROJECT_H,
  SESSION_W,
  SESSION_H,
  LEVEL_GAP,
  SESSION_ROW_GAP,
  SIBLING_GAP,
  DOCLIST_W,
  DOCLIST_SIDE_GAP,
  type CpPlacement,
} from './lensBlocks';
import { resolveCollisionsAABB, evaluateGeometricAudit } from './collisionSolver';
import {
  buildLensGroups,
  buildBoundaryLayers,
  type GroupSpec,
} from './boundaries';

// ── P-063: full-graph layout audit over REAL session data ─────────────────
//
// The extraction half lives in scripts/extract-audit-sessions.py (reads the
// live taqwin_memory.db + Document Manager metadata and writes the fixture);
// THIS half rebuilds the graph with the ACTUAL relationship-graph pipeline —
// buildCheckpointBlocks → AABB solve → attachLensExtras → AABB solve →
// boundary layers — and measures it the way the user audits it:
//
//   overlap              pairwise card overlap after EVERY pass (must be 0)
//   boundary collisions  box containment / intrusion / sibling-box clashes
//                        (must be 0)
//   overall pixels       bounding-box W×H + area of the whole graph
//   spacing              fill ratio (cards vs canvas) + pairs sitting below
//                        the 24px design pad ("unoptimized spacing")
//
// Everything here is pure — no React — so the tests can run the exact code
// the component renders with.

export const AUDIT_PLACEMENTS: CpPlacement[] = [
  'vertical',
  'spiral',
  'lane-right',
  'lane-bottom',
];

/** Design clearance every card pair must keep (solver pad). */
const DESIGN_PAD = 24;
/** Tolerance when testing card ⊆ boundary containment (rounding). */
const CONTAIN_TOL = 1.5;

// ── fixture shape (scripts/extract-audit-sessions.py output) ──────────────

export interface AuditCheckpoint {
  checkpoint_id: string;
  title: string | null;
  created_at: string;
  type?: string | null;
}
export interface AuditEvent {
  event_id: string;
  event_type: string | null;
  created_at: string;
  title: string;
}
export interface AuditPrompt {
  prompt_id: string;
  prompt_number: number | null;
  range_id?: string | null;
  raw_text: string;
  type_class?: string | null;
  status?: string | null;
  cycle?: number | null;
  created_at: string;
}
export interface AuditImprovised {
  iteration_id: string;
  prompt_id: string;
  scope?: string | null;
  cycle_number?: number | null;
  iteration_no: number;
  improvised_text: string;
  created_at: string;
}
export interface AuditTicket {
  ticket_id: string;
  prompt_id: string;
  iteration_id?: string | null;
  scope?: string | null;
  cycle_number?: number | null;
  type?: string | null;
  description: string;
  priority?: string | null;
  status?: string | null;
  created_at: string;
}
export interface AuditDocument {
  document_id: string;
  title: string;
  doc_type?: string;
  created_at: string;
}
export interface AuditSessionFixture {
  session_id: string;
  display_id: string;
  name: string;
  project_id: string;
  project_path?: string;
  status?: string;
  created_at: string;
  counts: Record<string, number>;
  links?: Record<string, unknown>;
  documents: AuditDocument[];
  checkpoints: AuditCheckpoint[];
  events: AuditEvent[];
  prompts: AuditPrompt[];
  improvised: AuditImprovised[];
  tickets: AuditTicket[];
}

// ── base layer (geometry mirror of RelationshipGraph's vertical tree) ─────

const VERT_ROWS = 3; // component's session-band rows (layoutNode)

/**
 * Project / session / doclist base nodes for the audited sessions, using the
 * SAME constants and band geometry as RelationshipGraph's tree layout
 * (project card left, session cells in a 3-row band right of it, doclist
 * beside each session). One node per real record — no callbacks (the audit
 * never renders).
 */
export const buildAuditBase = (
  sessions: AuditSessionFixture[],
): { nodes: Node[]; edges: Edge[] } => {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // group sessions by project, preserving first-seen order
  const byProject = new Map<string, AuditSessionFixture[]>();
  for (const s of sessions) {
    const list = byProject.get(s.project_id) || [];
    list.push(s);
    byProject.set(s.project_id, list);
  }

  let currentX = 40;
  byProject.forEach((projectSessions, projectId) => {
    const x = currentX;
    const y = 40;
    const projectDocCount = projectSessions.reduce((sum, s) => sum + s.documents.length, 0);
    nodes.push({
      id: `project-${projectId}`,
      type: 'project',
      position: { x, y },
      data: {
        project: { project_id: projectId, project_name: projectId },
        sessionCount: projectSessions.length,
        documentCount: projectDocCount,
        childCount: 0,
      },
    } as Node);

    const projectCY = y + PROJECT_H / 2;
    const anyDocs = projectSessions.some(s => s.documents.length > 0);
    const colW = SESSION_W + (anyDocs ? DOCLIST_SIDE_GAP + DOCLIST_W : 0);

    let blockRight = x + PROJECT_W;

    const bandRows = Math.min(VERT_ROWS, projectSessions.length);
    const bandH = bandRows * SESSION_H + (bandRows - 1) * SESSION_ROW_GAP;
    const bandTop = Math.max(y, projectCY - bandH / 2);

    projectSessions.forEach((s, i) => {
      const col = Math.floor(i / VERT_ROWS);
      const row = i % VERT_ROWS;
      const sx = x + PROJECT_W + LEVEL_GAP + col * (colW + SESSION_ROW_GAP);
      const sy = bandTop + row * (SESSION_H + SESSION_ROW_GAP);

      nodes.push({
        id: `session-${s.session_id}`,
        type: 'session',
        position: { x: sx, y: sy },
        data: { session: s, documentCount: s.documents.length },
      } as Node);
      edges.push({
        id: `edge-project-${projectId}-session-${s.session_id}`,
        source: `project-${projectId}`,
        target: `session-${s.session_id}`,
        type: 'step',
      } as Edge);

      if (s.documents.length > 0) {
        const listH = estimateDocListHeight(s.documents.length, false);
        const dx = sx + SESSION_W + DOCLIST_SIDE_GAP;
        const dy = sy + Math.max(0, (SESSION_H - listH) / 2);
        nodes.push({
          id: `doclist-${s.session_id}`,
          type: 'doclist',
          position: { x: dx, y: dy },
          data: { documents: s.documents, expanded: false },
        } as Node);
        edges.push({
          id: `edge-session-${s.session_id}-doclist`,
          source: `session-${s.session_id}`,
          target: `doclist-${s.session_id}`,
          type: 'step',
        } as Edge);
        blockRight = Math.max(blockRight, dx + DOCLIST_W);
      } else {
        blockRight = Math.max(blockRight, sx + SESSION_W);
      }
    });

    currentX = blockRight + SIBLING_GAP * 2;
  });

  return { nodes, edges };
};

// ── full graph (the ACTUAL component pipeline, minus React) ───────────────

export interface FullGraph {
  label: string;
  placement: CpPlacement;
  /** final rendered set: boundary nodes first, then content cards */
  nodes: Node[];
  /** content cards only (what the overlap audit measures) */
  content: Node[];
  boundaryNodes: Node[];
  edges: Edge[];
  groups: GroupSpec[];
  /** raw inputs, kept for the audit's bookkeeping */
  sessions: AuditSessionFixture[];
}

/** Newest document timestamp of a doclist node (buckets it into a checkpoint). */
const newestDocTs = (n: Node): string => {
  const docs = (n.data?.documents as unknown[]) as { created_at?: string }[];
  let ts = '';
  for (const d of docs || []) {
    const t = String(d.created_at || '');
    if (t && (!ts || t > ts)) ts = t;
  }
  return ts;
};

/**
 * Rebuilds the graph for the given sessions through the EXACT pipeline the
 * component runs:
 *   1. base nodes (project/session/doclist geometry mirror)
 *   2. buildCheckpointBlocks  — cp chain + events + prompt columns
 *   3. resolveCollisionsAABB(24, 80)
 *   4. attachLensExtras       — io columns + P-061 ticket stacks (shared code)
 *   5. resolveCollisionsAABB(24, 240)
 *   6. buildLensGroups + buildBoundaryLayers — CYCLE/PROMPT/TICKET/CHECKPOINT
 *      boxes with the P-058 separation pass (sessions immovable)
 *   7. edge handles re-attached against the FINAL positions
 *
 * markLatestNodes (P-045 glow) is deliberately skipped — it only styles the
 * newest cards, no geometry.
 */
export const buildFullGraph = (
  sessions: AuditSessionFixture[],
  placement: CpPlacement,
  label = 'combined',
): FullGraph => {
  const { nodes: base, edges: baseEdges } = buildAuditBase(sessions);

  const cps = sessions.flatMap(s => s.checkpoints);
  const events = sessions.flatMap(s =>
    s.events.map(e => ({
      id: `ev-${e.event_id}`,
      timestamp: e.created_at,
      title: e.title,
      type: e.event_type === 'dev_event' ? 'dev_event' : 'event',
      data: e,
    })),
  );
  const prompts = sessions.flatMap(s =>
    s.prompts.map(p => ({
      id: `prompt-${p.prompt_id}`,
      timestamp: p.created_at,
      title:
        p.prompt_number != null ? `P${String(p.prompt_number).padStart(3, '0')}` : 'Prompt',
      data: { ...p, prompt_id: p.prompt_id },
    })),
  );
  const improvised = sessions.flatMap(s =>
    s.improvised.map(it => ({
      id: `imp-${it.iteration_id}`,
      promptId: String(it.prompt_id),
      iterationNo: Number(it.iteration_no ?? 0),
      text: String(it.improvised_text ?? ''),
      timestamp: String(it.created_at ?? ''),
    })),
  );
  const tickets = sessions.flatMap(s =>
    s.tickets.map(t => ({
      id: `ticket-${t.ticket_id}`,
      promptId: String(t.prompt_id),
      title: String(t.ticket_id),
      text: String(t.description || t.type || 'Ticket'),
      status: String(t.status || ''),
      priority: String(t.priority || ''),
      timestamp: String(t.created_at || ''),
    })),
  );

  // 2–3: builder + first solve (same pads/iterations as the component)
  const built = buildCheckpointBlocks(cps, events, base, placement, prompts, {
    improvised,
    tickets,
  });
  const solved1 = resolveCollisionsAABB(built.nodes, nodeSize, DESIGN_PAD, 80);

  // 4–5: lens extras + full re-solve
  const extra = attachLensExtras(solved1, improvised, tickets);
  const lensContent = extra.length
    ? resolveCollisionsAABB([...solved1, ...extra], nodeSize, DESIGN_PAD, 240)
    : solved1;

  // 6: boundary layers (every card present; sessions are the immovable anchor)
  const presentIds = new Set(lensContent.map(n => n.id));
  const promptNodes = lensContent.filter(n => n.type === 'prompt');
  const doclists = lensContent
    .filter(n => n.type === 'doclist')
    .map(n => ({ id: n.id, timestamp: newestDocTs(n) }));
  const groups = buildLensGroups({
    presentIds,
    prompts: promptNodes,
    improvised,
    tickets,
    checkpoints: cps,
    events,
    doclists,
  });
  const immovableIds = new Set(
    lensContent.filter(n => n.type === 'session').map(n => n.id),
  );
  const { nodes: boundaryNodes, content } = buildBoundaryLayers(
    lensContent,
    groups,
    nodeSize,
    { immovableIds, presentIds },
  );

  // 7: handles against final positions (base + checkpoint-side edges)
  const edges = [
    ...attachEdgeHandles(baseEdges, content),
    ...attachEdgeHandles(built.edges, content),
  ];

  return {
    label,
    placement,
    nodes: [...boundaryNodes, ...content],
    content,
    boundaryNodes,
    edges,
    groups,
    sessions,
  };
};

// ── metrics ───────────────────────────────────────────────────────────────

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GraphAudit {
  label: string;
  placement: CpPlacement;
  /** card quantity by node type — "full nodes and their quantity" */
  byType: Record<string, number>;
  nodes: number;
  /** connections — every rendered edge */
  edges: number;
  /** pairwise card overlap after all passes — MUST BE 0 */
  overlaps: number;
  /** worst card clearance (px, hypot for diagonal pairs) */
  minGap: number;
  /** containment + intrusion + sibling-box violations — MUST BE 0 */
  boundaryCollisions: number;
  boundaryDetails: string[];
  /** overall pixels taken by the whole graph (cards + boundary boxes) */
  bboxW: number;
  bboxH: number;
  bboxArea: number;
  /** Σ card areas / bbox area — spacing efficiency (higher = tighter) */
  fillRatio: number;
  cardArea: number;
  /** pairs below the 24px design pad but not overlapping ("unoptimized") */
  tightPairs: number;
  /** pairs closer than the tightest DESIGNED gap (16px ticket in-group) */
  crowdingPairs: number;
  solveMs: number;
}

const rectsOf = (nodes: Node[]): Rect[] =>
  nodes.map(n => {
    const { w, h } = nodeSize(n);
    return { id: n.id, x: n.position.x, y: n.position.y, w, h };
  });

const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const contains = (outer: Rect, inner: Rect, tol: number): boolean =>
  inner.x >= outer.x - tol &&
  inner.y >= outer.y - tol &&
  inner.x + inner.w <= outer.x + outer.w + tol &&
  inner.y + inner.h <= outer.y + outer.h + tol;

/** All card ids claimed by a group tree (descendants included). */
const collectContent = (g: GroupSpec, out = new Set<string>()): Set<string> => {
  for (const id of g.content) out.add(id);
  for (const c of g.children) collectContent(c, out);
  return out;
};

/**
 * Boundary collision audit:
 *   containment — every card a box claims must sit fully inside it;
 *   intrusion   — no card outside the box may touch it;
 *   sibling     — two boxes that are NOT legally nested must not intersect
 *                 (legal = one is an ancestor of the other in the group tree).
 */
export const auditBoundaries = (
  g: FullGraph,
): { collisions: number; details: string[] } => {
  const details: string[] = [];
  const contentRects = rectsOf(g.content);
  const rectById = new Map(contentRects.map(r => [r.id, r]));
  const bRectById = new Map<string, Rect>();
  for (const n of g.boundaryNodes) {
    bRectById.set(n.id, {
      id: n.id,
      x: n.position.x,
      y: n.position.y,
      w: Number(n.data?.w) || 0,
      h: Number(n.data?.h) || 0,
    });
  }

  // ancestor relations from the group tree
  const parentOf = new Map<string, string>();
  const link = (grp: GroupSpec) => {
    for (const c of grp.children) {
      parentOf.set(c.id, grp.id);
      link(c);
    }
  };
  for (const grp of g.groups) link(grp);
  const isAncestor = (a: string, b: string): boolean => {
    let cur = parentOf.get(b);
    while (cur) {
      if (cur === a) return true;
      cur = parentOf.get(cur);
    }
    return false;
  };

  // every group that produced an emitted boundary node
  const emitted: GroupSpec[] = [];
  const walk = (grp: GroupSpec) => {
    if (grp.emit !== false && bRectById.has(grp.id)) emitted.push(grp);
    for (const c of grp.children) walk(c);
  };
  for (const grp of g.groups) walk(grp);

  let collisions = 0;
  const push = (msg: string) => {
    collisions++;
    if (details.length < 12) details.push(msg);
  };

  for (const grp of emitted) {
    const bRect = bRectById.get(grp.id)!;
    const members = collectContent(grp);

    // containment
    for (const id of members) {
      const r = rectById.get(id);
      if (!r) continue;
      if (!contains(bRect, r, CONTAIN_TOL)) {
        push(`containment: ${id} escapes ${grp.id}`);
      }
    }
    // intrusion (content cards that do not belong to this box)
    for (const r of contentRects) {
      if (members.has(r.id)) continue;
      if (intersects(r, bRect)) {
        push(`intrusion: ${r.id} inside ${grp.id}`);
      }
    }
    // sibling boxes (neither is an ancestor of the other)
    for (const other of emitted) {
      if (other.id === grp.id) continue;
      if (isAncestor(grp.id, other.id) || isAncestor(other.id, grp.id)) continue;
      const oRect = bRectById.get(other.id)!;
      if (intersects(bRect, oRect)) {
        // report each pair once
        if (grp.id < other.id) push(`sibling-box: ${grp.id} ∩ ${other.id}`);
      }
    }
  }
  return { collisions, details };
};

/**
 * Full metric set for one built graph — the numbers the audit reports and
 * the assertions gate on.
 */
export const auditGraph = (g: FullGraph): GraphAudit => {
  const geo = evaluateGeometricAudit(g.content, nodeSize, g.edges.length);

  const byType: Record<string, number> = {};
  for (const n of g.content) {
    const t = n.type || 'default';
    byType[t] = (byType[t] || 0) + 1;
  }

  // overall pixels: bbox over EVERYTHING (cards + boundary boxes)
  const allRects = [...rectsOf(g.content), ...rectsOf(g.boundaryNodes)];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of allRects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  }
  const bboxW = Number.isFinite(minX) ? Math.round(maxX - minX) : 0;
  const bboxH = Number.isFinite(minY) ? Math.round(maxY - minY) : 0;
  const cardArea = rectsOf(g.content).reduce((s, r) => s + r.w * r.h, 0);

  // spacing: clearance per pair (same semantics as evaluateGeometricAudit)
  const boxes = rectsOf(g.content).map(r => ({
    cx: r.x + r.w / 2,
    cy: r.y + r.h / 2,
    w: r.w,
    h: r.h,
  }));
  let tightPairs = 0;
  let crowdingPairs = 0;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const gapX = Math.abs(a.cx - b.cx) - (a.w + b.w) / 2;
      const gapY = Math.abs(a.cy - b.cy) - (a.h + b.h) / 2;
      if (gapX < 0 && gapY < 0) continue; // overlap — counted separately
      const clearance =
        gapX >= 0 && gapY >= 0 ? Math.hypot(gapX, gapY) : Math.max(gapX, gapY);
      if (clearance < DESIGN_PAD) {
        tightPairs++;
        if (clearance < 16) crowdingPairs++; // tighter than ticket in-group
      }
    }
  }

  const { collisions, details } = auditBoundaries(g);

  return {
    label: g.label,
    placement: g.placement,
    byType,
    nodes: g.content.length,
    edges: g.edges.length,
    overlaps: geo.overlaps,
    minGap: Math.round(geo.minGap * 10) / 10,
    boundaryCollisions: collisions,
    boundaryDetails: details,
    bboxW,
    bboxH,
    bboxArea: bboxW * bboxH,
    fillRatio: bboxW * bboxH ? Math.round((cardArea / (bboxW * bboxH)) * 1000) / 1000 : 0,
    cardArea,
    tightPairs,
    crowdingPairs,
    solveMs: Math.round(geo.ms * 10) / 10,
  };
};

/** One printable row of the audit table (used by audit.test.ts). */
export const formatAuditRow = (a: GraphAudit): string =>
  `${a.label.padEnd(14)} ${a.placement.padEnd(11)} ` +
  `N=${String(a.nodes).padStart(4)} E=${String(a.edges).padStart(4)} ` +
  `OVL=${String(a.overlaps).padStart(3)} BND=${String(a.boundaryCollisions).padStart(3)} ` +
  `gap=${String(a.minGap).padStart(6)} ` +
  `bbox=${a.bboxW}x${a.bboxH} fill=${a.fillRatio.toFixed(3)} ` +
  `tight=${a.tightPairs} crowd=${a.crowdingPairs} ${a.solveMs}ms`;
