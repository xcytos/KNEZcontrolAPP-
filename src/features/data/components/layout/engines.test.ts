import { describe, it, expect } from 'vitest';
import type { Node, Edge } from 'reactflow';
import {
  ENGINE_CYCLE,
  ENGINE_META,
  evaluateAutoEngine,
  hexSpiralCoords,
  layoutHexPack,
  layoutRadialCluster,
} from './engines';
import type { EngineId } from './engines';
import { resolveCollisionsAABB, evaluateGeometricAudit } from './collisionSolver';
import {
  buildCheckpointBlocks,
  PROMPT_W,
  promptColumnOf,
  promptUnitOf,
  TICKET_GAP,
  TICKET_GROUP_GAP,
  estimateTicketHeight,
  promptPreview,
} from './lensBlocks';
import { buildLensGroups, buildBoundaryLayers } from './boundaries';

/**
 * P-038 Phase 3 acceptance — automated bbox-scan:
 *   sessions 1..50 and checkpoints 1..100 through each engine pass + the
 *   AABB solver must end with 0 overlaps and ≥24px minimum clearance.
 */

const sizeOf = (n: Node): { w: number; h: number } => {
  if (n.type === 'project') return { w: 220, h: 170 };
  if (n.type === 'session') return { w: 180, h: 135 };
  if (n.type === 'checkpoint') return { w: 200, h: 110 };
  if (n.type === 'event') return { w: 170, h: 64 };
  // P-058: prompt-family cards (mirror nodeSize in RelationshipGraph)
  if (n.type === 'prompt' || n.type === 'improvised') return { w: 240, h: 58 };
  if (n.type === 'ticket') return { w: 240, h: 54 };
  const docs = (n.data?.documents as unknown[]) || [];
  const rows = Math.min(docs.length, 4) * 28;
  const more = docs.length > 4 ? 18 : 0;
  return { w: 180, h: docs.length > 0 ? 10 + 30 + rows + more + 10 : 50 };
};

const makeGraph = (sessionCount: number, withDocs: boolean) => {
  const nodes: Node[] = [
    { id: 'project-1', type: 'project', position: { x: 0, y: 0 }, data: { project: { project_id: '1' } } } as Node,
  ];
  const edges: Edge[] = [];
  for (let i = 0; i < sessionCount; i++) {
    const sid = `s${i}`;
    nodes.push({
      id: `session-${sid}`,
      type: 'session',
      position: { x: 0, y: 0 },
      data: { session: { session_id: sid, name: `S${i}` } },
    } as Node);
    edges.push({
      id: `e-${i}`,
      source: 'project-1',
      target: `session-${sid}`,
    } as Edge);
    if (withDocs && i % 2 === 0) {
      nodes.push({
        id: `doclist-${sid}`,
        type: 'doclist',
        position: { x: 0, y: 0 },
        data: { documents: Array.from({ length: (i % 5) + 1 }, (_, k) => ({ document_id: `d${i}-${k}` })) },
      } as Node);
      edges.push({
        id: `ed-${i}`,
        source: `session-${sid}`,
        target: `doclist-${sid}`,
      } as Edge);
    }
  }
  return { nodes, edges };
};

const expectClean = (nodes: Node[], label: string) => {
  const audit = evaluateGeometricAudit(nodes, sizeOf, 0);
  expect(audit.overlaps, `${label}: overlaps`).toBe(0);
  expect(audit.minGap, `${label}: min clearance`).toBeGreaterThanOrEqual(24);
};

describe('hexSpiralCoords', () => {
  it('produces exactly `count` unique coordinates', () => {
    for (const count of [1, 7, 50, 100]) {
      const coords = hexSpiralCoords(count);
      expect(coords.length).toBe(count);
      const uniq = new Set(coords.map(([q, r]) => `${q},${r}`));
      expect(uniq.size).toBe(count);
    }
  });
});

describe('Phase 3 acceptance — bbox-scan (sessions 1..50)', () => {
  const COUNTS = [1, 5, 10, 25, 50];

  it('cluster engine: 0 overlaps, ≥24px clearance at every size', () => {
    for (const n of COUNTS) {
      const { nodes, edges } = makeGraph(n, true);
      const laid = layoutRadialCluster(nodes, edges, sizeOf);
      const solved = resolveCollisionsAABB(laid, sizeOf, 24, 80);
      expectClean(solved, `cluster n=${n}`);
    }
  });

  it('hex engine: 0 overlaps, ≥24px clearance at every size', () => {
    for (const n of COUNTS) {
      const { nodes } = makeGraph(n, true);
      const laid = layoutHexPack(nodes, sizeOf);
      const solved = resolveCollisionsAABB(laid, sizeOf, 24, 80);
      expectClean(solved, `hex n=${n}`);
    }
  });

  it('cluster with orphan sessions: outer-ring orphans stay clear', () => {
    const { nodes, edges } = makeGraph(10, false);
    // 3 orphans: sessions with no project edge
    for (let i = 0; i < 3; i++) {
      nodes.push({
        id: `session-o${i}`,
        type: 'session',
        position: { x: 0, y: 0 },
        data: { session: { session_id: `o${i}` } },
      } as Node);
    }
    const laid = layoutRadialCluster(nodes, edges, sizeOf);
    const solved = resolveCollisionsAABB(laid, sizeOf, 24, 80);
    expectClean(solved, 'cluster orphans');
  });
});

describe('Phase 3 acceptance — checkpoint lanes (checkpoints 1..100)', () => {
  const COUNTS = [1, 10, 50, 100];
  const baseNodes: Node[] = [
    { id: 'session-s1', type: 'session', position: { x: 40, y: 40 }, data: {} } as Node,
  ];
  const makeCps = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      checkpoint_id: `cp${i}`,
      created_at: new Date(2026, 0, 1 + i).toISOString(),
      title: `CP ${i}`,
    }));
  const makeEvents = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `ev${i}`,
      timestamp: new Date(2026, 0, 1 + Math.floor(i / 2)).toISOString(),
      title: `Event ${i}`,
    }));

  it.each(['lane-right', 'lane-bottom'] as const)(
    '%s placement: 0 overlaps, ≥24px clearance up to 100 checkpoints',
    placement => {
      for (const n of COUNTS) {
        const { nodes } = buildCheckpointBlocks(
          makeCps(n),
          makeEvents(n * 2),
          baseNodes,
          placement,
        );
        const solved = resolveCollisionsAABB(nodes, sizeOf, 24, 80);
        expectClean(solved, `${placement} cp=${n}`);
      }
    },
  );

  it('vertical placement keeps the original chain clean at 100 checkpoints', () => {
    const { nodes } = buildCheckpointBlocks(
      makeCps(100),
      makeEvents(0),
      baseNodes,
      'vertical',
    );
    const solved = resolveCollisionsAABB(nodes, sizeOf, 24, 80);
    expectClean(solved, 'vertical cp=100');
  });
});

describe('evaluateAutoEngine (reference scorer)', () => {
  const base = {
    ar: 16 / 9,
    w: 1600,
    h: 900,
    projCount: 2,
    rootProjCount: 1,
    sessCount: 8,
    cpCount: 0,
    evCount: 0,
    maxDepth: 2,
  };

  it('scores every engine and clamps to 5..99', () => {
    const r = evaluateAutoEngine(base);
    (Object.keys(ENGINE_META) as EngineId[]).forEach(k => {
      expect(r.scores[k]).toBeGreaterThanOrEqual(5);
      expect(r.scores[k]).toBeLessThanOrEqual(99);
    });
    expect(ENGINE_CYCLE).toContain(r.winner);
    expect(r.reason.length).toBeGreaterThan(0);
  });

  it('portrait / narrow viewport wins with tree', () => {
    const r = evaluateAutoEngine({ ...base, ar: 0.5, w: 500, h: 1000 });
    expect(r.winner).toBe('tree');
  });

  it('wide viewport + telemetry (≤4 projects) wins with hybrid', () => {
    const r = evaluateAutoEngine({
      ...base,
      ar: 2.2,
      w: 2400,
      h: 1090,
      cpCount: 3,
      evCount: 5,
    });
    expect(r.winner).toBe('hybrid');
  });

  it('wide viewport without telemetry wins with horizontal tree', () => {
    const r = evaluateAutoEngine({ ...base, ar: 2.2, w: 2400, h: 1090 });
    expect(r.winner).toBe('tree');
  });

  it('square viewport + single root wins with spider', () => {
    const r = evaluateAutoEngine({ ...base, ar: 1.0, w: 1000, h: 1000 });
    expect(r.winner).toBe('spider');
  });

  it('multi-project global graph wins with cluster', () => {
    const r = evaluateAutoEngine({ ...base, projCount: 8, rootProjCount: 4, ar: 1.5 });
    expect(r.winner).toBe('cluster');
  });

  it('ultra-dense graph wins with hex', () => {
    const r = evaluateAutoEngine({ ...base, sessCount: 60, cpCount: 0, ar: 1.5 });
    expect(r.winner).toBe('hex');
  });
});

/**
 * P-058 acceptance — the audit failure "88 OVERLAP gap -134px" traced to the
 * separation pass treating FULL CONTAINMENT between non-ancestor roster
 * entries as legal nesting (the old `partiallyOverlaps` exemption), so a
 * pushed group could land inside a third group — or a stray card could be
 * swallowed by a boundary — with interpenetrating contents. The roster holds
 * only top-level groups + free single cards, so containment is never legal.
 */
describe('P-058 separation — containment is never legal (swallow regression)', () => {
  const present = (content: Node[]) => new Set(content.map(n => n.id));

  const run = (content: Node[], groups: ReturnType<typeof buildLensGroups>) =>
    buildBoundaryLayers(content, groups, sizeOf, { presentIds: present(content) });

  const topLevelRects = (nodes: Node[]) =>
    nodes
      .filter(
        n =>
          n.type === 'boundary' &&
          (n.data?.level === 'cycle' || n.data?.level === 'checkpoint'),
      )
      .map(n => ({
        id: n.id,
        x: n.position.x,
        y: n.position.y,
        w: Number(n.data?.w),
        h: Number(n.data?.h),
      }));

  const contains = (a: Rect, b: Rect) =>
    a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

  type Rect = { x: number; y: number; w: number; h: number };

  const promptGroups = [
    { id: 'prompt-a', data: { promptData: { prompt_id: 'p1', cycle: 1 } } },
    { id: 'prompt-b', data: { promptData: { prompt_id: 'p2', cycle: 1 } } },
  ];
  const cp = [
    {
      checkpoint_id: 'c1',
      created_at: new Date(2026, 5, 1).toISOString(),
      title: 'CP',
    },
  ];
  const ev = [{ id: 'ev1', timestamp: new Date(2026, 5, 1).toISOString() }];

  it('pushes a checkpoint group fully inside a cycle group back out', () => {
    // Post-push "swallow" state: the checkpoint group's rect fits entirely
    // inside the cycle rect, but the two are NOT ancestor-related.
    const content: Node[] = [
      { id: 'prompt-a', type: 'prompt', position: { x: 0, y: 0 }, data: { text: 'x' } } as Node,
      { id: 'prompt-b', type: 'prompt', position: { x: 0, y: 400 }, data: { text: 'x' } } as Node,
      { id: 'cp-c1', type: 'checkpoint', position: { x: 40, y: 100 }, data: {} } as Node,
      // ≥24px below the card (pre-solved input, as the real pipeline feeds)
      { id: 'ev1', type: 'event', position: { x: 60, y: 240 }, data: {} } as Node,
    ];
    const groups = buildLensGroups({
      presentIds: present(content),
      prompts: promptGroups,
      improvised: [],
      tickets: [],
      checkpoints: cp,
      events: ev,
      doclists: [],
    });
    const { nodes, content: moved } = run(content, groups);

    const rects = topLevelRects(nodes);
    expect(rects.length).toBe(2);
    for (const a of rects) {
      for (const b of rects) {
        if (a.id === b.id) continue;
        expect(contains(a, b), `${a.id} contains ${b.id}`).toBe(false);
      }
    }
    // and the moved cards themselves stay clean
    expect(evaluateGeometricAudit(moved, sizeOf, 0).overlaps).toBe(0);
  });

  it('pushes a stray free card swallowed by a boundary back out', () => {
    // A session card sitting fully inside the cycle rect — the old pass
    // called this "nesting" and let it stay (boundaries.ts promised a shove).
    const content: Node[] = [
      { id: 'prompt-a', type: 'prompt', position: { x: 0, y: 0 }, data: { text: 'x' } } as Node,
      { id: 'prompt-b', type: 'prompt', position: { x: 0, y: 400 }, data: { text: 'x' } } as Node,
      { id: 'session-s1', type: 'session', position: { x: 40, y: 100 }, data: {} } as Node,
    ];
    const groups = buildLensGroups({
      presentIds: present(content),
      prompts: promptGroups,
      improvised: [],
      tickets: [],
      checkpoints: [],
      events: [],
      doclists: [],
    });
    const { nodes, content: moved } = run(content, groups);

    const cycle = topLevelRects(nodes).find(r => r.id.startsWith('bnd-cycle-'))!;
    const sm = moved.find(n => n.id === 'session-s1')!;
    const sessionRect = { x: sm.position.x, y: sm.position.y, w: 180, h: 135 };
    // shoved OUT of the boundary — and it actually moved
    expect(sm.position.y).not.toBe(100);
    expect(contains(cycle, sessionRect)).toBe(false);
    expect(evaluateGeometricAudit(moved, sizeOf, 0).overlaps).toBe(0);
  });
});

/**
 * P-059 acceptance — checkpoint acts as the MIDDLE divider: the prompt +
 * ticket cluster stays strictly on one side of the card, and document lists
 * are repositioned onto the events side of THEIR checkpoint (vertical shown;
 * lane-right/lane-bottom/spiral follow the same rule in buildCheckpointBlocks).
 */
describe('P-059 two-sided checkpoint layout', () => {
  const makeCp = (day: number) => [
    {
      checkpoint_id: 'c1',
      created_at: new Date(2026, 0, day).toISOString(),
      title: 'CP',
    },
  ];
  const session: Node = {
    id: 'session-s1',
    type: 'session',
    position: { x: 40, y: 40 },
    data: {},
  } as Node;
  const prompts = [
    {
      id: 'prompt-p1',
      timestamp: new Date(2026, 0, 1).toISOString(),
      title: 'P1',
      data: { prompt_id: 'p1', prompt_number: 1, cycle: 1, raw_text: 'hello' },
    },
    {
      id: 'prompt-p2',
      timestamp: new Date(2026, 0, 2).toISOString(),
      title: 'P2',
      data: { prompt_id: 'p2', prompt_number: 2, cycle: 1, raw_text: 'world' },
    },
  ];

  it('vertical: prompt + ticket column clears the checkpoint card', () => {
    const { nodes } = buildCheckpointBlocks(
      makeCp(1),
      [],
      [session],
      'vertical',
      prompts,
      { improvised: [], tickets: [{ promptId: 'p1', text: 't' }] },
    );
    const cpNode = nodes.find(n => n.type === 'checkpoint')!;
    const prs = nodes.filter(n => n.type === 'prompt');
    expect(prs.length).toBe(2);
    for (const pr of prs) {
      // ticket stack = prompt.x + PROMPT_W + 36, width PROMPT_W → must end
      // at least 24px clear of the card's left edge
      expect(pr.position.x + PROMPT_W + 36 + PROMPT_W).toBeLessThanOrEqual(
        cpNode.position.x - 24,
      );
    }
    // P-058 slot reserve: the ticket stack (54 + 36 = 90 tall, −36 bottom
    // gap + 24 clearance = 78) must fit before the next prompt starts
    expect(prs[1].position.y - prs[0].position.y).toBeGreaterThanOrEqual(78);
  });

  it('vertical: doc list lands on the events side of its checkpoint', () => {
    const doclist: Node = {
      id: 'doclist-s1',
      type: 'doclist',
      position: { x: 900, y: 40 },
      data: {
        documents: [{ document_id: 'd1', created_at: new Date(2026, 0, 5).toISOString() }],
      },
    } as Node;
    const { nodes } = buildCheckpointBlocks(
      makeCp(1),
      [{ id: 'ev0', timestamp: new Date(2026, 0, 1).toISOString(), title: 'E' }],
      [session, doclist],
      'vertical',
      [],
    );
    const cpNode = nodes.find(n => n.type === 'checkpoint')!;
    const dl = nodes.find(n => n.id === 'doclist-s1')!;
    // right of the card (events column) and below the card/event grid
    expect(dl.position.x).toBeGreaterThanOrEqual(cpNode.position.x + 200);
    expect(dl.position.y).toBeGreaterThanOrEqual(cpNode.position.y + 110);
    // repositioned away from its session anchor
    expect(dl.position).not.toEqual({ x: 900, y: 40 });
  });

  it('lane-bottom: pitch fits the prompt+ticket unit with a gutter', () => {
    const { nodes } = buildCheckpointBlocks(
      [
        { checkpoint_id: 'c1', created_at: new Date(2026, 0, 1).toISOString(), title: 'A' },
        { checkpoint_id: 'c2', created_at: new Date(2026, 0, 2).toISOString(), title: 'B' },
      ],
      [],
      [session],
      'lane-bottom',
      prompts,
      { improvised: [], tickets: [{ promptId: 'p1', text: 't' }] },
    );
    const prs = nodes.filter(n => n.type === 'prompt');
    const unit = PROMPT_W * 2 + 36;
    // prompt i's unit (prompt + ticket column) must not reach prompt i+1
    expect(prs.length).toBe(2);
    expect(prs[0].position.x + unit).toBeLessThanOrEqual(prs[1].position.x - 24);
  });
});

/**
 * P-060 acceptance — wiring model:
 *   group flow (horizontal-wise): prompt -> io -> tickets -> checkpoint -> dev event
 *   cross-group chain (vertical): checkpoint(1) -> checkpoint(2) -> ... -> cp(n)
 *                                 top->down on vertical axes, left->right on lane-bottom
 * plus removal of the competing teal prompt spine.
 */
describe('P-060 flow wiring', () => {
  const findEdge = (edges: Edge[], source: string, target: string) =>
    edges.find(e => e.source === source && e.target === target);

  const session: Node = {
    id: 'session-s1',
    type: 'session',
    position: { x: 40, y: 40 },
    data: {},
  } as Node;
  const prompts = [
    {
      id: 'prompt-p1',
      timestamp: new Date(2026, 0, 1).toISOString(),
      title: 'P1',
      data: { prompt_id: 'p1', prompt_number: 1, cycle: 1, raw_text: 'hello' },
    },
  ];
  const makeCp = (day: number) => [
    { checkpoint_id: 'c1', created_at: new Date(2026, 0, day).toISOString(), title: 'CP' },
  ];

  it('flows prompt -> io -> tickets -> checkpoint -> event with arrows', () => {
    const { edges } = buildCheckpointBlocks(
      makeCp(2),
      [{ id: 'ev1', timestamp: new Date(2026, 0, 2).toISOString(), title: 'E' }],
      [session],
      'vertical',
      prompts,
      {
        improvised: [{ id: 'io1', promptId: 'p1', iterationNo: 0, text: 'v' }],
        tickets: [{ id: 'tk1', promptId: 'p1', text: 't' }],
      },
    );
    // serial hops in flow order
    expect(findEdge(edges, 'prompt-p1', 'io1')).toBeTruthy();
    expect(findEdge(edges, 'io1', 'tk1')).toBeTruthy();
    expect(findEdge(edges, 'tk1', 'cp-c1')).toBeTruthy();
    // no direct shortcut prompt -> checkpoint while extras exist
    expect(findEdge(edges, 'prompt-p1', 'cp-c1')).toBeFalsy();
    // dev event hop REVERSED: checkpoint -> event, never event -> checkpoint
    expect(findEdge(edges, 'cp-c1', 'ev1')).toBeTruthy();
    expect(findEdge(edges, 'ev1', 'cp-c1')).toBeFalsy();
    // flow hops carry arrowheads so direction reads
    expect(findEdge(edges, 'prompt-p1', 'io1')!.markerEnd).toBeTruthy();
    expect(findEdge(edges, 'tk1', 'cp-c1')!.markerEnd).toBeTruthy();
    expect(findEdge(edges, 'cp-c1', 'ev1')!.markerEnd).toBeTruthy();
    // the teal prompt spine is gone
    expect(edges.some(e => e.id.includes('prompt-spine'))).toBe(false);
  });

  it('keeps checkpoint(1) -> checkpoint(2) chain top->down in vertical', () => {
    const { nodes, edges } = buildCheckpointBlocks(
      [
        { checkpoint_id: 'c1', created_at: new Date(2026, 0, 1).toISOString(), title: 'A' },
        { checkpoint_id: 'c2', created_at: new Date(2026, 0, 2).toISOString(), title: 'B' },
      ],
      [],
      [session],
      'vertical',
      [],
    );
    const c1 = nodes.find(n => n.id === 'cp-c1')!;
    const c2 = nodes.find(n => n.id === 'cp-c2')!;
    expect(c2.position.y).toBeGreaterThan(c1.position.y); // top -> down
    const chain = edges.find(e => e.id === 'edge-cp-chain-0')!;
    expect(chain.source).toBe('cp-c1');
    expect(chain.target).toBe('cp-c2');
    expect(chain.markerEnd).toBeTruthy();
  });

  it('prompt without extras keeps the direct prompt -> checkpoint wire', () => {
    const { edges } = buildCheckpointBlocks(makeCp(2), [], [session], 'vertical', prompts);
    const direct = findEdge(edges, 'prompt-p1', 'cp-c1');
    expect(direct).toBeTruthy();
    expect(direct!.markerEnd).toBeTruthy();
  });

  it('ticket without ios flows prompt -> ticket -> checkpoint', () => {
    const { edges } = buildCheckpointBlocks(makeCp(2), [], [session], 'vertical', prompts, {
      improvised: [],
      tickets: [{ id: 'tk1', promptId: 'p1', text: 't' }],
    });
    expect(findEdge(edges, 'prompt-p1', 'tk1')).toBeTruthy();
    expect(findEdge(edges, 'tk1', 'cp-c1')).toBeTruthy();
    expect(findEdge(edges, 'prompt-p1', 'cp-c1')).toBeFalsy();
  });
});

/**
 * P-061 acceptance — ticket groups:
 *   1. the prompt card is vertically CENTERED on its ticket group's total height;
 *   2. uniform TICKET_GAP inside a group, ≥ TICKET_GROUP_GAP (2×) between groups;
 *   3. the cp→cp chain line is as tall as the checkpoint's overall ticket group.
 */
describe('P-061 ticket groups', () => {
  const session: Node = {
    id: 'session-s1',
    type: 'session',
    position: { x: 40, y: 40 },
    data: {},
  } as Node;
  const mkPrompt = (n: number) => ({
    id: `prompt-p${n}`,
    timestamp: new Date(2026, 0, 1).toISOString(),
    title: `P${n}`,
    data: { prompt_id: `p${n}`, prompt_number: n, cycle: 1, raw_text: 'hello world' },
  });
  const p1 = mkPrompt(1);
  const p2 = mkPrompt(2);
  const mkTickets = (pid: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${pid}-t${i}`,
      promptId: pid,
      text: `ticket ${i} body`,
    }));
  const extras1 = { improvised: [], tickets: mkTickets('p1', 3) };
  const extrasBoth = {
    improvised: [],
    tickets: [...mkTickets('p1', 3), ...mkTickets('p2', 2)],
  };

  it('req 1 — the prompt is centered on its ticket group', () => {
    const u = promptUnitOf(p1, extras1);
    expect(u.tktTotal).toBeGreaterThan(u.prH); // group taller than the card
    expect(u.stackTop).toBeLessThan(0); // stack starts ABOVE the prompt top
    expect(u.stackTop + u.tktTotal / 2).toBeCloseTo(u.prH / 2, 6); // centers coincide
    // the unit extent contains the whole (possibly raised) stack
    expect(u.extentAbove).toBeGreaterThanOrEqual(-u.stackTop);
    expect(u.stackTop + u.tktTotal).toBeLessThanOrEqual(u.extentBelow + 1e-6);
  });

  it('req 2 — uniform in-group gap, ≥2× gap between groups', () => {
    expect(TICKET_GROUP_GAP).toBeGreaterThanOrEqual(TICKET_GAP * 2);
    const col = promptColumnOf([p1, p2], extrasBoth);
    const stack = (k: number): [number, number] => {
      const u = col.units[k];
      const top = col.tops[k] + u.stackTop;
      return [top, top + u.tktTotal];
    };
    const [a0, a1] = stack(0);
    const [b0, b1] = stack(1);
    // in-group height = Σ card heights + uniform gap × (n − 1)
    const cards = mkTickets('p1', 3).reduce(
      (s, t) => s + estimateTicketHeight(promptPreview(t.text)),
      0,
    );
    expect(col.units[0].tktTotal).toBe(cards + TICKET_GAP * 2);
    // group ↔ group separation
    expect(b0 - a1).toBeGreaterThanOrEqual(TICKET_GROUP_GAP);
    // every stack lives inside the column extent
    expect(a0).toBeGreaterThanOrEqual(0);
    expect(b1).toBeLessThanOrEqual(col.extent + 1e-6);
  });

  it('req 3 — the cp→cp line equals the overall ticket group height', () => {
    const { nodes } = buildCheckpointBlocks(
      [
        { checkpoint_id: 'c1', created_at: new Date(2026, 0, 1).toISOString(), title: 'A' },
        { checkpoint_id: 'c2', created_at: new Date(2026, 0, 2).toISOString(), title: 'B' },
      ],
      [],
      [session],
      'vertical',
      [p1],
      extras1,
    );
    const cp1 = nodes.find(n => n.id === 'cp-c1')!;
    const cp2 = nodes.find(n => n.id === 'cp-c2')!;
    const col = promptColumnOf([p1], extras1);
    expect(col.tktGroupH).toBeGreaterThan(0);
    // chain advance − CP_H(110) is exactly the ticket group's total height
    expect(cp2.position.y - (cp1.position.y + 110)).toBeCloseTo(col.tktGroupH, 6);
  });
});
