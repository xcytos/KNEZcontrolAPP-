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
import { buildCheckpointBlocks } from '../RelationshipGraph';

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
