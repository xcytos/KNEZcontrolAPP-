import type { Node } from 'reactflow';

export type SizeOf = (n: Node) => { w: number; h: number };

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * P-038 Phase 3a — AABB relaxation solver ported from the reference studio
 * (`resolveCollisionsAABB`). Pushes overlapping nodes apart until every pair
 * keeps at least `pad` px of clearance (or `maxIter` is exhausted).
 *
 * Positions are TOP-LEFT based (reactflow convention); pushes are applied to
 * centers and written back as top-left.
 */
export function resolveCollisionsAABB(
  nodes: Node[],
  sizeOf: SizeOf,
  pad = 24,
  maxIter = 80,
): Node[] {
  if (nodes.length < 2) return nodes;

  const pos = nodes.map(n => {
    const { w, h } = sizeOf(n);
    return { x: n.position.x, y: n.position.y, w, h };
  });

  for (let iter = 0; iter < maxIter; iter++) {
    let moved = false;
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        const a = pos[i];
        const b = pos[j];
        const acx = a.x + a.w / 2;
        const acy = a.y + a.h / 2;
        const bcx = b.x + b.w / 2;
        const bcy = b.y + b.h / 2;
        const overlapX = (a.w + b.w) / 2 + pad - Math.abs(acx - bcx);
        const overlapY = (a.h + b.h) / 2 + pad - Math.abs(acy - bcy);
        if (overlapX > 0 && overlapY > 0) {
          // Push apart along the axis of least penetration
          if (overlapX < overlapY) {
            const dir = acx <= bcx ? 1 : -1;
            const push = (overlapX + 0.5) * 0.5;
            a.x -= dir * push;
            b.x += dir * push;
          } else {
            const dir = acy <= bcy ? 1 : -1;
            const push = (overlapY + 0.5) * 0.5;
            a.y -= dir * push;
            b.y += dir * push;
          }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  return nodes.map((n, i) =>
    n.position.x === pos[i].x && n.position.y === pos[i].y
      ? n
      : { ...n, position: { x: pos[i].x, y: pos[i].y } },
  );
}

export interface GeometricAudit {
  overlaps: number;
  minGap: number;
  ms: number;
  nodes: number;
  edges: number;
}

/**
 * P-038 Phase 5 — live geometric audit (reference `evaluateGeometricAudit`):
 * pairwise overlap count + worst clearance + compute time. Reads positions
 * WITHOUT mutating them.
 */
export function evaluateGeometricAudit(
  nodes: Node[],
  sizeOf: SizeOf,
  edgeCount: number,
): GeometricAudit {
  const t0 = performance.now();
  let overlaps = 0;
  let minGap = Infinity;

  const boxes = nodes.map(n => {
    const { w, h } = sizeOf(n);
    return { cx: n.position.x + w / 2, cy: n.position.y + h / 2, w, h };
  });

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const gapX = Math.abs(a.cx - b.cx) - (a.w + b.w) / 2;
      const gapY = Math.abs(a.cy - b.cy) - (a.h + b.h) / 2;
      if (gapX < 0 && gapY < 0) {
        overlaps++;
        // least penetration (negative) is the "gap" for overlapping pairs
        minGap = Math.min(minGap, Math.max(gapX, gapY));
      } else if (gapX >= 0 && gapY >= 0) {
        // P-038 acceptance correction: for diagonally-separated pairs the
        // true rect-to-rect clearance is hypot(gapX, gapY). The reference's
        // min(gapX, gapY) under-reports clear diagonal pairs (8px x-offset
        // with 173px y-separation is NOT an 8px gap) and contradicts the
        // solver's terminal contract (every pair ≥24px on at least one axis).
        minGap = Math.min(minGap, Math.hypot(gapX, gapY));
      } else {
        // separated on one axis — clearance is the positive separation
        minGap = Math.min(minGap, Math.max(gapX, gapY));
      }
    }
  }

  if (!Number.isFinite(minGap)) minGap = 0;
  return {
    overlaps,
    minGap,
    ms: performance.now() - t0,
    nodes: nodes.length,
    edges: edgeCount,
  };
}
