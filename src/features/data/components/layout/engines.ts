import type { Node, Edge } from 'reactflow';

/**
 * P-038 Phase 3d/6 — layout engine registry + pure engine passes + the
 * reference studio's `evaluateAutoEngine` scorer (ports of
 * relationship_graph_v2_dynamic_viewport_auto_engine_studio.html).
 *
 * Every function here is a PURE re-position pass over reactflow nodes
 * (TOP-LEFT positions). The AABB solver in collisionSolver.ts runs after
 * these as the final guarantee of ≥24px clearance.
 *
 * Dimension constants MUST stay in sync with RelationshipGraph.tsx
 * (PROJECT_W/H, SESSION_W/H) and nodes/*.tsx rendered sizes.
 */

export type EngineId = 'tree' | 'spider' | 'hybrid' | 'cluster' | 'hex';

export const ENGINE_META: Record<EngineId, { name: string; hint: string }> = {
  tree: { name: 'Tree', hint: 'Org-chart hierarchy (auto horizontal at ≥1.65:1)' },
  spider: { name: 'Spider', hint: 'Radial focus — single-root webs' },
  hybrid: { name: 'Hybrid', hint: 'Tree base + telemetry lane on the right' },
  cluster: { name: 'Cluster', hint: 'Orbital project clusters (multi-project)' },
  hex: { name: 'Hex', hint: 'Honeycomb dense pack' },
};

/** Toolbar cycle order for the engine button. */
export const ENGINE_CYCLE: EngineId[] = ['tree', 'spider', 'hybrid', 'cluster', 'hex'];

const SESSION_W = 180;
const SESSION_H = 135;
const DOCLIST_W = 180;
const DOCLIST_SIDE_GAP = 24;
const MIN_CLEARANCE = 24;
const ARC_GAP = 24;
const MIN_CHORD = SESSION_W + ARC_GAP; // 204
// Doc-list cells: session + 24 + doc-list packs as one 384px blob — ring
// chord/layer pitch must clear the CELL, not the bare session card.
const CELL_CHORD = SESSION_W + MIN_CLEARANCE + DOCLIST_W + MIN_CLEARANCE; // 408
const CELL_LAYER_GAP = Math.max(160, 180 + MIN_CLEARANCE); // doc-list h ≤ 180
const LAYER0 = 280; // parentRadius + 280 (reference spider-v2)
const LAYER_GAP = 160; // ≥ SESSION_H + 25

export type SizeOf = (n: Node) => { w: number; h: number };

/* ------------------------------------------------------------------ */
/* HEX SPIRAL (reference ENGINE 6)                                     */
/* ------------------------------------------------------------------ */

/** Axial hex-spiral coordinates: [[0,0], ring1…ring n] — cube-ring walk. */
export function hexSpiralCoords(count: number): Array<[number, number]> {
  const coords: Array<[number, number]> = [[0, 0]];
  let ring = 1;
  // Cyclic axial directions walking a ring: E → NE → NW → W → SW → SE
  // (adjacent hex directions; a non-cyclic order walks off-ring and emits
  // duplicate coordinates — the reference studio's dir table has this bug).
  const dirs: Array<[number, number]> = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  while (coords.length < count) {
    let q = -ring;
    let r = ring;
    for (let d = 0; d < 6 && coords.length < count; d++) {
      for (let step = 0; step < ring && coords.length < count; step++) {
        coords.push([q, r]);
        q += dirs[d][0];
        r += dirs[d][1];
      }
    }
    ring++;
  }
  return coords;
}

/**
 * Honeycomb seed layout: every node on a hex lattice (centers), sizes
 * ignored — the AABB solver spreads mixed-size cards to ≥24px afterwards.
 */
export function layoutHexPack(nodes: Node[], sizeOf: SizeOf): Node[] {
  if (nodes.length === 0) return nodes;
  const gap = MIN_CLEARANCE;
  const sx = 220 + gap; // horizontal pitch (reference)
  const sy = 165 + gap; // vertical pitch (reference)
  const coords = hexSpiralCoords(nodes.length);
  return nodes.map((n, i) => {
    const [q, r] = coords[i];
    const { w, h } = sizeOf(n);
    return {
      ...n,
      position: { x: sx * (q + r * 0.5) - w / 2, y: sy * r - h / 2 },
    };
  });
}

/* ------------------------------------------------------------------ */
/* RADIAL-CLUSTER (reference ENGINE 5)                                 */
/* ------------------------------------------------------------------ */

/**
 * Macro orbital view: ALL projects share an orbit ring sized by count
 * (orbitR = max(480, n·135)); each project's sessions pack into
 * chord-capacity rings around it (full 2π sector, LAYER0 280 / gap 160,
 * odd-ring half-step interleave); orphan sessions ride an outer ring;
 * doc-lists sit to the right of their session.
 */
export function layoutRadialCluster(
  nodes: Node[],
  edges: Edge[],
  sizeOf: SizeOf,
): Node[] {
  const projects = nodes.filter(n => n.type === 'project');
  if (projects.length === 0) return nodes;

  const sessionKidsOf = new Map<string, string[]>();
  const docParent = new Map<string, string>();
  const sessionParent = new Map<string, string>();
  for (const e of edges) {
    if (e.source.startsWith('project-') && e.target.startsWith('session-')) {
      const list = sessionKidsOf.get(e.source) || [];
      list.push(e.target);
      sessionKidsOf.set(e.source, list);
      sessionParent.set(e.target, e.source);
    } else if (e.source.startsWith('session-') && e.target.startsWith('doclist-')) {
      docParent.set(e.target, e.source);
    }
  }

  const pos = new Map<string, { x: number; y: number }>(); // centers
  const count = projects.length;
  const orbitR = count <= 1 ? 0 : Math.max(480, count * 135);
  // With doc-lists present every session carries a 384px cell — ring chord
  // and layer pitch must clear the cell, not the bare card.
  const hasDocs = nodes.some(n => n.type === 'doclist');
  const minChord = hasDocs ? CELL_CHORD : MIN_CHORD;
  const layerGap = hasDocs ? CELL_LAYER_GAP : LAYER_GAP;

  const capAt = (r: number): number => {
    const theta = 2 * Math.asin(Math.min(1, minChord / (2 * r)));
    return Math.max(2, Math.min(12, Math.floor((Math.PI * 2) / theta)));
  };
  let maxRingR = LAYER0; // outermost ring radius — keeps orphans outside it

  const packRings = (kids: string[], ccx: number, ccy: number) => {
    const n = kids.length;
    if (n === 0) return;
    const cap0 = capAt(LAYER0);
    if (n <= cap0) {
      const step = (Math.PI * 2) / n;
      kids.forEach((id, i) => {
        const a = i * step;
        pos.set(id, { x: ccx + Math.cos(a) * LAYER0, y: ccy + Math.sin(a) * LAYER0 });
      });
    } else {
      let idx = 0;
      for (let layer = 0; idx < n; layer++) {
        const radius = LAYER0 + layer * layerGap;
        maxRingR = Math.max(maxRingR, radius);
        const cap = capAt(radius);
        const take = Math.min(cap, n - idx);
        const step = (Math.PI * 2) / cap;
        const oddOffset = layer % 2 === 1 ? step / 2 : 0;
        for (let j = 0; j < take; j++, idx++) {
          const a = oddOffset + (j + 0.5) * step;
          pos.set(kids[idx], {
            x: ccx + Math.cos(a) * radius,
            y: ccy + Math.sin(a) * radius,
          });
        }
      }
    }
  };

  projects.forEach((p, idx) => {
    const theta = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
    const ccx = Math.cos(theta) * orbitR;
    const ccy = Math.sin(theta) * orbitR;
    pos.set(p.id, { x: ccx, y: ccy });
    packRings(sessionKidsOf.get(p.id) || [], ccx, ccy);
  });

  // Orphan sessions (no project parent) — outer ring beyond every cluster
  // (clear of the outermost session/doc-list cell + clearance both ways)
  const orphans = nodes
    .filter(n => n.type === 'session' && !sessionParent.has(n.id))
    .map(n => n.id);
  if (orphans.length > 0) {
    const rOrphan = orbitR + maxRingR + (hasDocs ? 440 : 340);
    const step = (Math.PI * 2) / orphans.length;
    orphans.forEach((id, i) => {
      const a = i * step - Math.PI / 2;
      pos.set(id, { x: Math.cos(a) * rOrphan, y: Math.sin(a) * rOrphan });
    });
  }

  // Doc-lists: right of their session (top-left aligned against session box)
  const out = nodes.map(n => {
    const c = pos.get(n.id);
    if (!c) return n;
    const { w, h } = sizeOf(n);
    return { ...n, position: { x: c.x - w / 2, y: c.y - h / 2 } };
  });

  const byId = new Map(out.map(n => [n.id, n]));
  return out.map(n => {
    if (n.type !== 'doclist') return n;
    const parentId = docParent.get(n.id);
    const parent = parentId ? byId.get(parentId) : undefined;
    if (!parent) return n;
    const { h } = sizeOf(n);
    return {
      ...n,
      position: {
        x: parent.position.x + SESSION_W + DOCLIST_SIDE_GAP,
        y: parent.position.y + (SESSION_H - h) / 2,
      },
    };
  });
}

/* ------------------------------------------------------------------ */
/* AUTO-ENGINE SCORER (reference evaluateAutoEngine)                   */
/* ------------------------------------------------------------------ */

export interface AutoEngineInput {
  /** viewport aspect ratio (w/h) */
  ar: number;
  w: number;
  h: number;
  projCount: number;
  rootProjCount: number;
  sessCount: number;
  cpCount: number;
  evCount: number;
  maxDepth: number;
}

export interface AutoEngineResult {
  scores: Record<EngineId, number>;
  /** human-readable reason for the current selection */
  reason: string;
  winner: EngineId;
  winnerScore: number;
}

const clamp599 = (v: number): number => Math.max(5, Math.min(99, Math.round(v)));

/**
 * Score every engine for the current viewport + data shape and pick the
 * winner. Ported from the reference (flex→tree mapping: our tree covers
 * both vertical and horizontal org-chart, so portrait bonuses land on it).
 */
export function evaluateAutoEngine(input: AutoEngineInput): AutoEngineResult {
  const { ar, w, h, projCount, rootProjCount, sessCount, cpCount, evCount, maxDepth } =
    input;

  const hasTelemetry = cpCount + evCount >= 4;
  const isNarrow = ar < 0.85 || w < 620;
  const isWide = ar >= 1.65;
  const isSquare = ar >= 0.85 && ar <= 1.45;
  const isUltraDense = sessCount >= 45 || cpCount >= 55;
  void h;

  const scores: Record<EngineId, number> = {
    tree: 46,
    spider: 50,
    hybrid: 48,
    cluster: 38,
    hex: 35,
  };

  const reasons: Record<EngineId, string> = {
    tree: `Hierarchy Depth ${maxDepth + 1}`,
    spider: `Balanced ${ar.toFixed(2)}:1 · Radial Focus`,
    hybrid: `Wide ${ar.toFixed(2)}:1 · Hybrid Telemetry`,
    cluster: `Global ${projCount} Projects`,
    hex: `Dense ${Math.max(sessCount, cpCount)} Nodes`,
  };

  // 1. Narrow / portrait viewports — org-chart wins (reference flex→tree)
  if (isNarrow) {
    scores.tree += 40;
    scores.spider -= 18;
    scores.hybrid -= 20;
    scores.cluster -= 15;
    reasons.tree = `Portrait ${ar.toFixed(2)}:1 · Vertical Tree`;
  }

  // 2. Ultrawide / wide landscape
  if (isWide) {
    if (hasTelemetry && projCount <= 4) {
      scores.hybrid += 42;
      reasons.hybrid = `Wide ${ar.toFixed(2)}:1 · Telemetry Lane`;
    } else {
      scores.tree += 34;
      scores.spider += 8;
      reasons.tree = `Wide ${ar.toFixed(2)}:1 · Horizontal Tree`;
    }
  }

  // 3. Square / balanced viewport with a single focused root
  if (isSquare && rootProjCount === 1 && projCount <= 4 && !isUltraDense) {
    scores.spider += 44;
    reasons.spider = `Square ${ar.toFixed(2)}:1 · Single Root`;
  }

  // 4. Multi-project global graph
  if (projCount >= 5) {
    if (isNarrow) {
      scores.tree += 24;
      reasons.tree = `Narrow · ${projCount}P Tree Wrap`;
    } else {
      scores.cluster += 54;
      scores.spider -= 10;
      reasons.cluster = `Global ${projCount}P · Orbital Clusters`;
    }
  }

  // 5. Ultra-dense single-type clusters
  if (isUltraDense) {
    if (isNarrow) {
      scores.tree += 26;
      reasons.tree = `Narrow · Dense Tree`;
    } else {
      scores.hex += 58;
      scores.spider -= 15;
      reasons.hex = `Dense ${sessCount + cpCount}N · Honeycomb`;
    }
  }

  (Object.keys(scores) as EngineId[]).forEach(k => {
    scores[k] = clamp599(scores[k]);
  });

  let winner: EngineId = 'tree';
  let winnerScore = -1;
  (Object.keys(scores) as EngineId[]).forEach(k => {
    if (scores[k] > winnerScore) {
      winnerScore = scores[k];
      winner = k;
    }
  });

  return { scores, reason: reasons[winner], winner, winnerScore };
}
