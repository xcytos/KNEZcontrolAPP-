import { memo } from 'react';
import { BaseEdge, EdgeProps } from 'reactflow';

export interface ObstacleRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ObstacleEdgeData {
  /** Shared layout rects (top-left based) — same array reference on every edge. */
  obstacles: ObstacleRect[];
}

/**
 * P-038 Phase 4 — obstacle-aware edge router (reference `computeEdgePath`).
 * Uses the LIVE handle coordinates reactflow passes (so paths follow node
 * drags) plus the layout obstacle rects carried in edge data:
 *   1. sample the straight segment at t = .25 / .5 / .75 (pad 14px);
 *   2. first sample inside an obstacle → quadratic Q whose control point is
 *      pushed along the segment normal by halfDiag(obstacle) + 38, on the side
 *      away from the obstacle center (detour, never crosses the block);
 *   3. otherwise cubic C with handles max(36, 0.4·|Δ|) along the dominant axis.
 * Endpoint nodes are excluded from obstacle checks.
 */
export function obstaclePath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  obstacles: ObstacleRect[],
  excludeIds: string[],
): string {
  const dx = tx - sx;
  const dy = ty - sy;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);

  // --- obstacle detour -------------------------------------------------
  const skip = new Set(excludeIds);
  const pad = 14;
  for (const t of [0.25, 0.5, 0.75]) {
    const px = sx + dx * t;
    const py = sy + dy * t;
    for (const o of obstacles) {
      if (skip.has(o.id)) continue;
      if (
        px >= o.x - pad &&
        px <= o.x + o.w + pad &&
        py >= o.y - pad &&
        py <= o.y + o.h + pad
      ) {
        // segment normal, oriented away from the obstacle center
        const len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len;
        let ny = dx / len;
        const ocx = o.x + o.w / 2;
        const ocy = o.y + o.h / 2;
        if (nx * (px - ocx) + ny * (py - ocy) < 0) {
          nx = -nx;
          ny = -ny;
        }
        const halfDiag = Math.hypot(o.w, o.h) / 2;
        const clr = halfDiag + 38;
        return `M ${sx} ${sy} Q ${px + nx * clr} ${py + ny * clr} ${tx} ${ty}`;
      }
    }
  }

  // --- clean cubic ------------------------------------------------------
  const h = Math.max(36, Math.hypot(dx, dy) * 0.4);
  if (adx >= ady) {
    const s = dx >= 0 ? 1 : -1;
    return `M ${sx} ${sy} C ${sx + s * h} ${sy} ${tx - s * h} ${ty} ${tx} ${ty}`;
  }
  const s = dy >= 0 ? 1 : -1;
  return `M ${sx} ${sy} C ${sx} ${sy + s * h} ${tx} ${ty - s * h} ${tx} ${ty}`;
}

export const ObstacleAwareEdge = memo((props: EdgeProps) => {
  const { sourceX, sourceY, targetX, targetY, source, target, data, style } = props;
  const obstacles = (data as ObstacleEdgeData | undefined)?.obstacles ?? [];
  const path = obstaclePath(sourceX, sourceY, targetX, targetY, obstacles, [source, target]);
  // Pass style explicitly — BaseEdge must receive stroke/opacity so doclist
  // edges never fall back to the default dark grey path.
  return <BaseEdge {...props} path={path} style={{ opacity: 1, ...style }} />;
});

ObstacleAwareEdge.displayName = 'ObstacleAwareEdge';
