import React, { useMemo, useCallback, useState, useEffect, useRef } from 'react';
import ReactFlow, {
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  ConnectionMode,
  MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';
import type { ReactFlowInstance } from 'reactflow';
import { X, Network, GitBranch, Share2, Layers, Hexagon, LocateFixed, RefreshCw, Activity } from 'lucide-react';
import { ShowMenu } from './ShowMenu';
import { Project, SessionListItem } from '../../../services/data/TaqwinDataService';
import { Document } from './DocumentList';
import { ProjectNode } from './nodes/ProjectNode';
import { SessionNode } from './nodes/SessionNode';
import { SessionDocumentsNode } from './nodes/SessionDocumentsNode';
import { ProjectDocumentsNode } from './nodes/ProjectDocumentsNode';
import { DocumentViewerNode, DOCLIST_VIEWER_W, DOCLIST_VIEWER_H } from './nodes/DocumentViewerNode';
import { CheckpointNode } from './nodes/CheckpointNode';
import { EventNode } from './nodes/EventNode';
import { PromptNode } from './nodes/PromptNode';
// P-055.2: boundary-layer containers + the improvised/ticket card families
import { BoundaryNode } from './nodes/BoundaryNode';
import { ImprovisedNode } from './nodes/ImprovisedNode';
import { TicketNode } from './nodes/TicketNode';
import { ObstacleAwareEdge } from './edges/ObstacleAwareEdge';
import { resolveCollisionsAABB, evaluateGeometricAudit } from './layout/collisionSolver';
import type { Rect } from './layout/collisionSolver';
// P-055.2: CYCLE / PROMPT / TICKET / CHECKPOINT / DEV EVENTS boundary layers
import { buildLensGroups, buildBoundaryLayers } from './layout/boundaries';
import {
  ENGINE_META,
  ENGINE_CYCLE,
  evaluateAutoEngine,
  layoutHexPack,
  layoutRadialCluster,
} from './layout/engines';
import type { EngineId, AutoEngineResult } from './layout/engines';
import { formatDateOnly } from '../../../utils/datetime';
import { usePersistedState } from '../../../hooks/usePersistedState';
import { TimelineEventDetail } from './TimelineEventDetail';
import type { TimelineEvent } from './TimelineEventDetail';

interface RelationshipGraphProps {
  projects: Project[];
  allSessions: SessionListItem[];
  allDocuments: Document[];
  onClose: () => void;
  /** overlay = fullscreen fixed layer (default); embedded = fills parent container */
  variant?: 'overlay' | 'embedded';
  /** hide the internal header/stats row (when host already renders chrome) */
  hideHeader?: boolean;
  /** show a spinner instead of the canvas while the host is still loading data */
  loading?: boolean;
  /** Bridge-layer scope token (T-GRAPH-03): when it changes, the canvas
   *  animates fitView onto the new (possibly narrowed) node set. */
  focusKey?: string;
  /** Node ids to ring (same yellow ring as search matches) — the bridge's
   *  emphasized selection (T-INT-02). */
  highlightIds?: string[];
  /** When set, the animated fitView frames ONLY these nodes (focus on the
   *  selection) instead of the whole scope (T-INT-02). */
  fitNodeIds?: string[];
  /** T-MSW-01: 'single' = only the selected project's sessions; 'multi' =
   *  every project in the current scope shows its sessions. */
  sessionMode?: 'single' | 'multi';
  /** T-MSW-02: header switch callback — provided only by the graph-lens
   *  instance (dashboard sub-tab / THV overlay stay single-mode). */
  onSessionModeChange?: (mode: 'single' | 'multi') => void;
  /** T-MSW-02: fired when a project BLOCK is clicked — the host locks focus
   *  so the clicked project's sessions open (same as a hierarchy-list click). */
  onProjectFocus?: (projectId: string) => void;
  /** T-VAL-02: TRUE per-project counts from the host's FULL data (not the
   *  scoped render set) — keeps badges truthful at any session-visibility
   *  scope. Absent → falls back to scoped-derived counts (dashboard/overlay). */
  projectStats?: Record<string, { sessions: number; documents: number }>;
  onNavigateToProject?: (projectId: string) => void;
  onNavigateToSession?: (sessionId: string, projectId: string) => void;
  onNavigateToDocument?: (documentId: string) => void;
  /** P-031.2: session checkpoints — rendered as spiral checkpoint blocks
   *  chained cp -> next-cp, with graphEvents attached to their checkpoint. */
  checkpoints?: any[];
  /** P-031.2: timeline events ({id, timestamp, title}) that connect to the
   *  first checkpoint at-or-after their timestamp (else the last one). */
  graphEvents?: { id: string; timestamp: string; title: string; type?: string; data?: any }[];
  /** P-051: prompts as first-class graph nodes — flexible teal rectangles
   *  anchored to the checkpoint they were processed before (dashed teal edge). */
  graphPrompts?: { id: string; timestamp: string; title?: string; data?: any }[];
  /** P-055.2: improvised prompt versions (iteration_no 0 = "improvised v1")
   *  — rendered inside their PROMPT boundary next to the raw prompt. */
  graphImprovised?: { id: string; promptId: string; iterationNo: number; text: string; timestamp: string }[];
  /** P-055.2: tickets produced by each prompt — nested TICKET boundary. */
  graphTickets?: { id: string; promptId: string; title: string; text: string; status: string; priority: string; timestamp: string }[];
  /** P-052.3: floating cycle-stats HUD on the canvas. */
  cycleStats?: { total: number; cycle: number; phase?: string } | null;
  /** P-053.4: partial-load failures keyed by source (documents/prompts/
   *  sessions/files) — surfaced inside the Show menu. */
  dataErrors?: Record<string, string>;
  /** P-033.3: session-viewer mode — render ONLY this session (no project
   *  block, no sibling sessions) anchored to its checkpoint chain. */
  viewerSessionId?: string;
  /** P-034: when set (graph lens), the header + controls bar are hidden and
   *  their content is published here for the host to render in the top
   *  FullViewer Toolbar — the canvas gets the full lens height. */
  onExternalControls?: (node: React.ReactNode) => void;
}

interface GraphStats {
  totalProjects: number;
  totalSessions: number;
  totalDocuments: number;
  orphanedSessions: number;
  orphanedDocuments: number;
}

// Define nodeTypes outside component to prevent recreation on each render
const nodeTypes = {
  project: ProjectNode,
  session: SessionNode,
  doclist: SessionDocumentsNode,
  projectdoclist: ProjectDocumentsNode,
  docviewer: DocumentViewerNode,
  checkpoint: CheckpointNode,
  event: EventNode,
  prompt: PromptNode,
  // P-055.2: boundary containers render FIRST (zIndex -1, pointer-events none)
  boundary: BoundaryNode,
  improvised: ImprovisedNode,
  ticket: TicketNode,
};

// P-038 Phase 4: obstacle-aware router for EVERY edge (module scope = stable)
const edgeTypes = { obstacle: ObstacleAwareEdge };

// P-038 Phase 3d: engine glyph (module scope — stable across renders)
const engineIcon = (id: EngineId) => {
  const cls = 'w-3.5 h-3.5';
  if (id === 'tree') return <GitBranch className={cls} />;
  if (id === 'spider') return <Share2 className={cls} />;
  if (id === 'hybrid') return <Network className={cls} />;
  if (id === 'cluster') return <Layers className={cls} />;
  return <Hexagon className={cls} />;
};

// P-052.3: one row of the floating cycle-stats card (module scope — stable)
const StatRow = ({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  color: string;
}) => (
  <div className="flex items-center justify-between text-[10px] gap-2">
    <span className="text-zinc-400 flex items-center gap-1.5 truncate">
      <Icon className={`w-3 h-3 flex-shrink-0 ${color}`} />
      {label}
    </span>
    <span className={`${color} font-mono flex-shrink-0`}>{value}</span>
  </div>
);

// True rendered node dimensions (must match nodes/*.tsx widths)
// T-GAP-01: heights updated after T-TEXT-01 enlarged the typography — the old
// 120/115 reservations left ~10px gaps under the new card sizes (the
// "overlapped" default view). Gaps widened for clear separation.
const PROJECT_W = 220;
const PROJECT_H = 170;
const SESSION_W = 180;
const SESSION_H = 135;
const SIBLING_GAP = 96; // horizontal gap between sibling subtrees
const LEVEL_GAP = 64; // vertical gap parent block -> next block
const SESSION_ROW_GAP = 48; // horizontal gap between session CELLS in a row
const SESSIONS_PER_ROW = 3; // wrap sessions into rows of max 3
const SESSION_ROW_GAP_V = 44; // vertical gap between wrapped session rows
// Compact doc-list box (one per session, replaces individual doc nodes)
// T-WIDTH: 180 → 270 (1.5×) — full titles were overflowing the old width.
const DOCLIST_W = 270;
// P-038 acceptance: both gaps honor the ≥24px clearance contract (the old
// 14/18 left every session↔doclist pair under the AABB pad, forcing solver
// pushes on static geometry).
const DOCLIST_SIDE_GAP = 24; // horizontal gap between session and its side doc box
const DOCLIST_BELOW_GAP = 24; // vertical gap session -> doc box placed below
const DOCLIST_HEADER_H = 30; // matches text-xs header row (T-TEXT-01)
const DOCLIST_ROW_H = 36; // multi-line full titles (was 28 single-line truncate)
const DOCLIST_MORE_H = 22; // +/− expand toggle row
const DOCLIST_PAD = 10;
const DOCLIST_MAX_ROWS = 4;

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

const estimateDocListHeight = (docCount: number, expanded = false): number => {
  if (docCount <= 0) return 0;
  const showAll = expanded || docCount <= DOCLIST_MAX_ROWS;
  const rows = (showAll ? docCount : DOCLIST_MAX_ROWS) * DOCLIST_ROW_H;
  const toggle = docCount > DOCLIST_MAX_ROWS ? DOCLIST_MORE_H : 0;
  return DOCLIST_PAD + DOCLIST_HEADER_H + rows + toggle + DOCLIST_PAD;
};

/** Real rendered size of a node (must match nodes/*.tsx widths/heights). */
const nodeSize = (n: Node): { w: number; h: number } => {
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
const attachEdgeHandles = (edges: Edge[], nodes: Node[]): Edge[] => {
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

/**
 * P-045: flag the newest checkpoint and newest event with `data.latest` so
 * the cards render a breathing background glow marking "the last node".
 */
const markLatestNodes = (nodes: Node[]): Node[] => {
  let cpId: string | null = null;
  let cpT = -Infinity;
  let evId: string | null = null;
  let evT = -Infinity;
  let prId: string | null = null;
  let prT = -Infinity;
  for (const n of nodes) {
    if (n.type === 'checkpoint') {
      const t = new Date(n.data?.checkpoint?.created_at || 0).getTime();
      if (Number.isFinite(t) && t >= cpT) {
        cpT = t;
        cpId = n.id;
      }
    } else if (n.type === 'event') {
      const t = new Date(n.data?.timestamp || 0).getTime();
      if (Number.isFinite(t) && t >= evT) {
        evT = t;
        evId = n.id;
      }
    } else if (n.type === 'prompt') {
      // P-051: newest prompt also gets the breathing glow
      const t = new Date(n.data?.timestamp || 0).getTime();
      if (Number.isFinite(t) && t >= prT) {
        prT = t;
        prId = n.id;
      }
    }
  }
  if (!cpId && !evId && !prId) return nodes;
  return nodes.map(n =>
    n.id === cpId || n.id === evId || n.id === prId
      ? { ...n, data: { ...n.data, latest: true } }
      : n,
  );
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
type CpPlacement = 'vertical' | 'spiral' | 'lane-right' | 'lane-bottom';

// Exported for the Phase 3 bbox-scan acceptance test (tests 1..100 checkpoint
// chains through the real builder + AABB solver).
export const buildCheckpointBlocks = (
  checkpoints: any[],
  graphEvents: { id: string; timestamp: string; title: string; type?: string; data?: any }[],
  baseNodes: Node[],
  placement: CpPlacement,
  graphPrompts: { id: string; timestamp: string; title?: string; data?: any }[] = [],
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
  const promptText = (p: (typeof graphPrompts)[number]) =>
    promptPreview(p.data?.raw_text ?? p.data?.title ?? p.title);
  const promptH = (p: (typeof graphPrompts)[number]) => estimatePromptHeight(promptText(p));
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
    prEdges.push({
      id: `edge-${p.id}-${cpId}`,
      source: p.id,
      target: cpId,
      type: 'straight',
      // P-051 color table: teal dash — distinct from orange event dashes
      style: { stroke: '#14b8a6', strokeDasharray: '3 4', strokeWidth: 1.4 },
    });
  };

  // P-052.1: the OVERALL spine — session -> P1 -> P2 -> ... -> PN. Each
  // prompt segment ends where the NEXT prompt arrives; its events hang off
  // the checkpoint the prompt anchored to (checkpoint -> docs/dev events).
  const spineEdges: Edge[] = [];
  const flatPrompts = groups
    .flatMap(g => g.prompts)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  if (flatPrompts.length > 0) {
    flatPrompts.slice(1).forEach((p, i) => {
      spineEdges.push({
        id: `edge-prompt-spine-${i}`,
        source: flatPrompts[i].id,
        target: p.id,
        type: 'straight',
        style: { stroke: '#14b8a6', strokeWidth: 1.8 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#14b8a6', width: 16, height: 16 },
      });
    });
    // Entry: session -> first prompt (the spine's root)
    baseNodes
      .filter(n => n.type === 'session')
      .forEach(n => {
        spineEdges.push({
          id: `edge-${n.id}-prompt-spine`,
          source: n.id,
          target: flatPrompts[0].id,
          type: 'straight',
          style: { stroke: '#14b8a6', strokeWidth: 1.8 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#14b8a6', width: 16, height: 16 },
        });
      });
  }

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
          source: ev.id,
          target: groups[i].cpId,
          type: 'straight',
          // P-038 Phase 4 color table: c2e = #fb923c dash 2/4, no arrow
          style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
        });
      });

      // P-051: prompts stack in a LEFT column beside the checkpoint —
      // heights flow from the text; the chain advances by the tallest column.
      const prsV = groups[i].prompts;
      let prStackH = 0;
      if (prsV.length) {
        prStackH = prsV.reduce((s, p) => s + promptH(p), 0) + (prsV.length - 1) * 16;
        let prY = cpY;
        prsV.forEach(p => {
          pushPrompt(p, cpX - PROMPT_W - 72, prY, groups[i].cpId);
          prY += promptH(p) + 16;
        });
      }

      cursorY += Math.max(CP_H, stackH, prStackH) + 48;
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
    groups.forEach(g => {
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
          source: ev.id,
          target: g.cpId,
          type: 'straight',
          // P-038 Phase 4 color table: c2e = #fb923c dash 2/4, no arrow
          style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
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
      const rowPitch = EV_H + GAP + 8;
      const groupH = rowPitch + EV_H;
      const pitchY = Math.max(CP_H + GAP + 24, groupH + GAP);
      const totalH = (cps.length - 1) * pitchY;
      const centerX = maxCx + 240;
      const centerY0 = (minCy + maxCy) / 2 - totalH / 2;
      cps.forEach((cp, i) => {
        const ccy = centerY0 + i * pitchY;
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
            source: ev.id,
            target: groups[i].cpId,
            type: 'straight',
            style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
          });
        });

        // P-051: prompts stack LEFT of the checkpoint (variable heights,
        // centered on the checkpoint row)
        const prsR = groups[i].prompts;
        if (prsR.length) {
          const prGap = 16;
          const prTotal = prsR.reduce((s, p) => s + promptH(p), 0) + (prsR.length - 1) * prGap;
          let prY = ccy - prTotal / 2;
          const prX = cpX - PROMPT_W - 72;
          prsR.forEach(p => {
            pushPrompt(p, prX, prY, groups[i].cpId);
            prY += promptH(p) + prGap;
          });
        }
      });
    } else {
      // lane-bottom: horizontal lane under the bbox, events stacked below
      const pitchX = CP_W + GAP + 36;
      const totalW = (cps.length - 1) * pitchX;
      const laneTop = maxBottom + 220;
      const centerX0 = (minCx + maxCx) / 2 - totalW / 2;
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
            source: ev.id,
            target: groups[i].cpId,
            type: 'straight',
            style: { stroke: '#fb923c', strokeDasharray: '2 4', strokeWidth: 1.4 },
          });
        });

        // P-051: prompts stack ABOVE the checkpoint (grow upward from the lane)
        const prsB = groups[i].prompts;
        if (prsB.length) {
          const prGap = 16;
          const prTotal = prsB.reduce((s, p) => s + promptH(p), 0) + (prsB.length - 1) * prGap;
          let prY = laneTop - prTotal - 48;
          const prX = cpX + (CP_W - PROMPT_W) / 2;
          prsB.forEach(p => {
            pushPrompt(p, prX, prY, groups[i].cpId);
            prY += promptH(p) + prGap;
          });
        }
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

  const nodes = [...baseNodes, ...cpNodes, ...evNodes, ...prNodes];
  const edges = attachEdgeHandles(
    [...anchorEdges, ...chainEdges, ...evEdges, ...prEdges, ...spineEdges],
    nodes,
  );
  return { nodes, edges };
};

export const RelationshipGraph: React.FC<RelationshipGraphProps> = ({
  projects,
  allSessions,
  allDocuments,
  onClose,
  variant = 'overlay',
  hideHeader = false,
  loading = false,
  focusKey,
  highlightIds,
  fitNodeIds,
  sessionMode = 'single',
  onSessionModeChange,
  onProjectFocus,
  projectStats,
  onNavigateToProject,
  onNavigateToSession,
  onNavigateToDocument,
  checkpoints,
  graphEvents,
  graphPrompts,
  // P-055.2: improvised versions + tickets feed the PROMPT/TICKET boundaries
  graphImprovised = [],
  graphTickets = [],
  cycleStats,
  dataErrors,
  viewerSessionId,
  onExternalControls,
}) => {
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [showProjects, setShowProjects] = usePersistedState('knez.graph.showProjects', true);
  const [showSessions, setShowSessions] = usePersistedState('knez.graph.showSessions', true);
  // P-054.3: documents ON by default in the evolution lens — the old
  // `false` default (plus its stale persisted value) hid every doc-list.
  // Key bumped to v2 so a previously persisted `false` cannot override.
  const [showDocuments, setShowDocuments] = usePersistedState('knez.graph.showDocuments.v2', true);
  // P-051: prompts are a PRIMARY evolution-lens element — visible by default
  const [showPrompts, setShowPrompts] = usePersistedState('knez.graph.showPrompts', true);
  // P-055.1.3: boundary-layer members get their own Show switches
  const [showCheckpoints, setShowCheckpoints] = usePersistedState('knez.graph.showCheckpoints', true);
  const [showEvents, setShowEvents] = usePersistedState('knez.graph.showEvents', true);
  // P-055.1.3: per-version improvised visibility — key "1" = improvised v1
  // (iteration_no 0); missing key = shown.
  const [impVisible, setImpVisible] = usePersistedState<Record<string, boolean>>(
    'knez.graph.impVisible',
    {},
  );
  const [orphanFilter, setOrphanFilter] = usePersistedState<'none' | 'sessions' | 'documents'>('knez.graph.orphanFilter', 'none');
  const [searchQuery, setSearchQuery] = useState('');
  // T-LAY-01 / P-038 Phase 3d: layout engine — org-chart tree, radial spider,
  // tree+telemetry-lane hybrid, orbital clusters, or honeycomb pack.
  const [layoutMode, setLayoutMode] = usePersistedState<EngineId>('knez.graph.layoutMode', 'tree');
  // P-038 Phase 3d: auto-engine — score engines for viewport + data and follow
  // the winner; any manual engine pick drops back to override.
  const [autoEngine, setAutoEngine] = usePersistedState('knez.graph.autoEngine', false);
  const [scoreboardOn, setScoreboardOn] = useState(false);
  // P-038 Phase 3c: tree orientation — auto flips to horizontal at AR ≥ 1.65
  const [treeOrient, setTreeOrient] = usePersistedState<'auto' | 'h' | 'v'>('knez.graph.treeOrient', 'auto');
  // P-038 Phase 6: viewport size (canvas AR feeds the auto-engine scorer)
  const [vpSize, setVpSize] = useState({ w: 1280, h: 720, ar: 1280 / 720 });
  // P-038 Phase 2: semantic-zoom LOD — below 0.45x cards degrade to chips
  const [lodLow, setLodLow] = useState(false);
  // Document viewer as a graph node (nearest empty space + fit session+doclist+viewer)
  const [docViewer, setDocViewer] = useState<{
    doc: Document;
    sessionId: string;
    projectId: string;
  } | null>(null);
  // P-044: checkpoint/event "View Details" opens the shared timeline detail UI
  const [detailEvent, setDetailEvent] = useState<TimelineEvent | null>(null);
  // P-050: nodes glowing as the "current location" after Locate is pressed
  const [locateIds, setLocateIds] = useState<string[]>([]);
  // P-054.2: ONE cancellable blink timer — stacking setTimeouts per press
  // left stale timers fighting the fresh glow.
  const locateTimerRef = useRef<number | null>(null);
  // P-052.3: floating cycle-stats HUD popover
  const [cycleStatsOpen, setCycleStatsOpen] = useState(false);

  // Keep latest navigation callbacks in a ref so the expensive layout memo
  // depends ONLY on data (+ document visibility), never on inline closures.
  const navRef = useRef({ onNavigateToProject, onNavigateToSession, onNavigateToDocument });
  navRef.current = { onNavigateToProject, onNavigateToSession, onNavigateToDocument };

  // P-038 Phase 3c: horizontal tree when the canvas is wide (AR ≥ 1.65 —
  // reference layoutTreeMode isHorizontal) or the user forces it.
  const treeH = treeOrient === 'h' || (treeOrient === 'auto' && vpSize.ar >= 1.65);

  // Transform data into graph nodes and edges
  const [expandedDocLists, setExpandedDocLists] = useState<Set<string>>(new Set());

  const toggleDocListExpand = (sessionId: string) => {
    setExpandedDocLists(prev => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });
  };

  const { nodes: initialNodes, edges: initialEdges, stats, orphanSessionIds, orphanDocumentIds } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];

    // P-033.3: session-viewer mode — the graph belongs to ONE session, so the
    // project block and sibling sessions are never rendered. Just the session
    // node (anchor for the checkpoint chain built later).
    if (viewerSessionId) {
      const s = allSessions.find(x => (x.session_id || x.id) === viewerSessionId);
      if (s) {
        const sid = s.session_id || s.id;
        nodes.push({
          id: `session-${sid}`,
          type: 'session',
          position: { x: 40, y: 40 },
          data: {
            session: s,
            documentCount:
              allDocuments.filter(d => d.session_id === sid).length || s.document_count || 0,
            onNavigate: () => navRef.current.onNavigateToSession?.(sid, s.project_id || ''),
          },
        });
        // P-054.3: the session's document box is part of the evolution lens —
        // it used to be skipped entirely in viewer mode (only the main layout
        // path created `doclist-` nodes), so documents were never visible.
        const sessionDocs = allDocuments.filter(d => d.session_id === sid);
        if (sessionDocs.length > 0) {
          const isExpanded = expandedDocLists.has(sid);
          nodes.push({
            id: `doclist-${sid}`,
            type: 'doclist',
            // right of the session anchor — inside the doc side gap
            position: { x: 40 + SESSION_W + DOCLIST_SIDE_GAP, y: 40 },
            data: {
              documents: sessionDocs,
              expanded: isExpanded,
              matched: false,
              onToggleExpand: () => toggleDocListExpand(sid),
              onOpenDocument: (docId: string) => {
                const doc = sessionDocs.find(d => d.document_id === docId);
                if (doc) {
                  setDocViewer({ doc, sessionId: sid, projectId: s.project_id || '' });
                  navRef.current.onNavigateToDocument?.(docId);
                }
              },
            },
          });
          edges.push({
            id: `edge-session-${sid}-doclist`,
            source: `session-${sid}`,
            target: `doclist-${sid}`,
            type: 'step',
            animated: false,
            // P-038 Phase 4 (reference p2d): emerald dashed, no arrow
            style: { stroke: '#10b981', strokeWidth: 1.5, strokeDasharray: '4 4' },
          });
        }
      }
      const viewerStats: GraphStats = {
        totalProjects: 0,
        totalSessions: s ? 1 : 0,
        totalDocuments: s ? allDocuments.filter(d => d.session_id === (s.session_id || s.id)).length : 0,
        orphanedSessions: 0,
        orphanedDocuments: 0,
      };
      return { nodes, edges, stats: viewerStats, orphanSessionIds: [], orphanDocumentIds: [] };
    }

    // Precomputed lookup maps — O(1) access instead of O(N) filters inside recursion
    const sessionsByProject = new Map<string, SessionListItem[]>();
    const docsBySession = new Map<string, Document[]>();
    // Project-level global knowledge records: project_id OR project_name (DA005 drift)
    const docsByProject = new Map<string, Document[]>();
    allSessions.forEach(s => {
      const pid = s.project_id || '';
      const list = sessionsByProject.get(pid) || [];
      list.push(s);
      sessionsByProject.set(pid, list);
    });
    allDocuments.forEach(d => {
      const sid = d.session_id || '';
      const list = docsBySession.get(sid) || [];
      list.push(d);
      docsBySession.set(sid, list);

      const pkeys: string[] = [];
      if (d.project_id) pkeys.push(d.project_id);
      if (d.project_name) pkeys.push(d.project_name);
      for (const pk of pkeys) {
        const plist = docsByProject.get(pk) || [];
        if (!plist.find(x => x.document_id === d.document_id)) {
          plist.push(d);
        }
        docsByProject.set(pk, plist);
      }
    });

    const projectDocsFor = (projectId: string, projectName?: string): Document[] => {
      const a = docsByProject.get(projectId) || [];
      const b = projectName ? docsByProject.get(projectName) || [] : [];
      if (b.length === 0) return a;
      const seen = new Set(a.map(x => x.document_id));
      return [...a, ...b.filter(x => !seen.has(x.document_id))];
    };

    const orphanSessionIds = (sessionsByProject.get('') || []).map(s => s.session_id || s.id);
    const orphanDocumentIds = (docsBySession.get('') || []).map(d => d.document_id);
    const orphanedSessions = orphanSessionIds.length;
    const orphanedDocuments = orphanDocumentIds.length;

    // Build root list (projects whose parent is missing or absent)
    const projectMap = new Map<string, Project>();
    projects.forEach(p => projectMap.set(p.project_id, p));
    const rootProjects = projects.filter(
      p => !p.parent_project_id || !projectMap.has(p.parent_project_id)
    );

    const stats: GraphStats = {
      totalProjects: projects.length,
      totalSessions: allSessions.length,
      totalDocuments: allDocuments.length,
      orphanedSessions,
      orphanedDocuments,
    };

    // Width a project subtree occupies horizontally.
    // Sessions wrap into rows of SESSIONS_PER_ROW; edge sessions carry their
    // doc-list box on their side, so a "cell" = session + side-doc area.
    const sessionCellW = showDocuments
      ? SESSION_W + DOCLIST_SIDE_GAP + DOCLIST_W
      : SESSION_W;

    const calculateSubtreeWidth = (project: Project): number => {
      const sessionCount = (sessionsByProject.get(project.project_id) || []).length;
      let sessionAreaWidth = 0;
      if (sessionCount > 0) {
        const cols = Math.min(sessionCount, SESSIONS_PER_ROW);
        sessionAreaWidth = cols * sessionCellW + (cols - 1) * SESSION_ROW_GAP;
      }
      const pdocW =
        showDocuments && projectDocsFor(project.project_id, project.project_name).length > 0
          ? DOCLIST_W
          : 0;

      const children = project.children || [];
      if (children.length === 0) {
        return Math.max(PROJECT_W, pdocW, sessionAreaWidth);
      }
      const childrenWidth = children.reduce(
        (total, child, i) => total + calculateSubtreeWidth(child) + (i > 0 ? SIBLING_GAP : 0),
        0
      );
      return Math.max(PROJECT_W, pdocW, sessionAreaWidth, childrenWidth);
    };

    const getProjectSessions = (projectId: string): SessionListItem[] =>
      (sessionsByProject.get(projectId) || []).filter(Boolean);

    // Recursive layout — org-chart style:
    //   project card on top
    //   → its sessions in a HORIZONTAL row directly beneath it
    //   → each session's compact doc-list box beneath that session
    //   → child-project subtrees below the whole block
    const layoutNode = (project: Project, x: number, y: number): number => {
      const subtreeW = calculateSubtreeWidth(project);
      const nodeX = x + (subtreeW - PROJECT_W) / 2;
      const projectId = project.project_id;
      const projectSessions = getProjectSessions(projectId);

      const projectDocCount = projectSessions.reduce(
        (sum, s) => sum + (docsBySession.get(s.session_id || s.id) || []).length,
        0
      );

      nodes.push({
        id: `project-${projectId}`,
        type: 'project',
        position: { x: nodeX, y },
        data: {
          project,
          // T-VAL-02: prefer TRUE counts from the host's full data — scoped
          // counts read 0 at the default single-session scope.
          sessionCount: projectStats?.[projectId]?.sessions ?? projectSessions.length,
          documentCount: projectStats?.[projectId]?.documents ?? projectDocCount,
          childCount: (project.children || []).length,
          onNavigate: () => navRef.current.onNavigateToProject?.(projectId),
        },
      });

      // --- PROJECT DOCS: global knowledge shelf (project-level records) ---
      let sessionsTop = y + PROJECT_H + LEVEL_GAP;
      const projectDocs = showDocuments
        ? projectDocsFor(projectId, project.project_name)
        : [];
      if (projectDocs.length > 0) {
        const pKey = `p:${projectId}`;
        const isExpanded = expandedDocLists.has(pKey);
        const listH = estimateDocListHeight(projectDocs.length, isExpanded);
        const pdx = nodeX + (PROJECT_W - DOCLIST_W) / 2;
        const pdy = y + PROJECT_H + 8;
        nodes.push({
          id: `pdoclist-${projectId}`,
          type: 'projectdoclist',
          position: { x: pdx, y: pdy },
          data: {
            documents: projectDocs,
            expanded: isExpanded,
            matched: false,
            projectId,
            onToggleExpand: () => toggleDocListExpand(pKey),
            onOpenDocument: (docId: string) => {
              const doc = projectDocs.find(d => d.document_id === docId);
              if (doc) {
                setDocViewer({
                  doc,
                  sessionId: doc.session_id || '',
                  projectId,
                });
                navRef.current.onNavigateToDocument?.(docId);
              }
            },
          },
        });
        edges.push({
          id: `edge-project-${projectId}-pdoclist`,
          source: `project-${projectId}`,
          target: `pdoclist-${projectId}`,
          type: 'step',
          animated: false,
          // violet dashed = project-level global records (vs emerald session DOCS)
          style: { stroke: '#c084fc', strokeWidth: 1.5, strokeDasharray: '6 4' },
        });
        sessionsTop = pdy + listH + LEVEL_GAP;
      }

      let deepestY = sessionsTop - LEVEL_GAP;

      // --- Sessions wrapped into rows of max 3, org-chart style ---
      // Edge sessions of each row carry their doc-list box on their SIDE
      // (left col -> left side, right col -> right side, middle -> below).
      if (projectSessions.length > 0) {
        const firstRowY = sessionsTop;
        let rowTopY = firstRowY;

        for (let s = 0; s < projectSessions.length; s += SESSIONS_PER_ROW) {
          const rowSessions = projectSessions.slice(s, s + SESSIONS_PER_ROW);
          const cols = rowSessions.length;
          const rowW = cols * sessionCellW + (cols - 1) * SESSION_ROW_GAP;
          const rowStartX = x + (subtreeW - rowW) / 2;
          let rowBottomY = rowTopY + SESSION_H;

          rowSessions.forEach((session, ci) => {
            const sessionId = session.session_id || session.id;
            const sessionDocs = showDocuments ? docsBySession.get(sessionId) || [] : [];

            // Doc placement: left col -> left side, right col -> right side,
            // single/middle sessions -> below.
            const side: 'left' | 'right' | 'below' =
              !showDocuments || cols === 1
                ? 'below'
                : ci === 0
                ? 'left'
                : ci === cols - 1
                ? 'right'
                : 'below';

            const cellX = rowStartX + ci * (sessionCellW + SESSION_ROW_GAP);
            const sx =
              side === 'left'
                ? cellX + DOCLIST_W + DOCLIST_SIDE_GAP
                : side === 'right'
                ? cellX
                : cellX + (sessionCellW - SESSION_W) / 2;

            nodes.push({
              id: `session-${sessionId}`,
              type: 'session',
              position: { x: sx, y: rowTopY },
              data: {
                session,
                // PG count first, then the session_state doc_registry fallback
                documentCount:
                  (docsBySession.get(sessionId) || []).length || session.document_count || 0,
                onNavigate: () =>
                  navRef.current.onNavigateToSession?.(sessionId, projectId),
              },
            });

            edges.push({
              id: `edge-project-${projectId}-session-${sessionId}`,
              source: `project-${projectId}`,
              target: `session-${sessionId}`,
              type: 'step',
              animated: false,
              // P-038 Phase 4 (reference p2s): indigo-400, 1.5px, no arrow
              style: { stroke: '#818cf8', strokeWidth: 1.5 },
            });

            rowBottomY = Math.max(rowBottomY, rowTopY + SESSION_H);

            // --- ONE compact doc-list box per session ---
            if (showDocuments && sessionDocs.length > 0) {
              const isExpanded = expandedDocLists.has(sessionId);
              const listH = estimateDocListHeight(sessionDocs.length, isExpanded);
              const dx =
                side === 'left'
                  ? cellX
                  : side === 'right'
                  ? sx + SESSION_W + DOCLIST_SIDE_GAP
                  : sx;
              const dy =
                side === 'below'
                  ? rowTopY + SESSION_H + DOCLIST_BELOW_GAP
                  : rowTopY + Math.max(0, (SESSION_H - listH) / 2);

              nodes.push({
                id: `doclist-${sessionId}`,
                type: 'doclist',
                position: { x: dx, y: dy },
                data: {
                  documents: sessionDocs,
                  expanded: isExpanded,
                  matched: false,
                  onToggleExpand: () => toggleDocListExpand(sessionId),
                  onOpenDocument: (docId: string) => {
                    const doc = sessionDocs.find(d => d.document_id === docId);
                    if (doc) {
                      setDocViewer({ doc, sessionId, projectId });
                      navRef.current.onNavigateToDocument?.(docId);
                    }
                  },
                },
              });
              edges.push({
                id: `edge-session-${sessionId}-doclist`,
                source: `session-${sessionId}`,
                target: `doclist-${sessionId}`,
                type: 'step',
                animated: false,
                // P-038 Phase 4 (reference p2d): emerald dashed, no arrow
                style: { stroke: '#10b981', strokeWidth: 1.5, strokeDasharray: '4 4' },
              });
              rowBottomY = Math.max(
                rowBottomY,
                side === 'below' ? dy + listH : dy + Math.min(listH, SESSION_H)
              );
            }
          });

          rowTopY = rowBottomY + SESSION_ROW_GAP_V;
        }

        deepestY = Math.max(deepestY, rowTopY - SESSION_ROW_GAP_V);
      }

      // --- Child-project subtrees laid out below the entire block ---
      const children = project.children || [];
      if (children.length > 0) {
        const childStartY = deepestY + LEVEL_GAP;
        let childCursorX = x;
        children.forEach(child => {
          edges.push({
            id: `edge-parent-${projectId}-child-${child.project_id}`,
            source: `project-${projectId}`,
            target: `project-${child.project_id}`,
            type: 'step',
            animated: false,
            // P-038 Phase 4 (reference p2p): purple dashed 7/5 + arrow
            style: { stroke: '#a855f7', strokeWidth: 2.1, strokeDasharray: '7,5' },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: '#a855f7',
              width: 25,
              height: 25,
            },
          });

          layoutNode(child, childCursorX, childStartY);
          // P-038 Phase 3c: reference childX += 460 minimum column pitch
          childCursorX += Math.max(460, calculateSubtreeWidth(child) + SIBLING_GAP);
        });
      }

      // Bottom-most Y of this subtree is resolved by recursion; the caller
      // only needs this subtree's own depth for sibling alignment.
      return deepestY;
    };

    // P-038 Phase 3c — HORIZONTAL org-chart (reference layoutTreeMode
    // isHorizontal): project card on the left; sessions in columns of ≤3
    // rows to its right (band top clamped to the card so subtree extents
    // stay honest); child-project subtrees stack BELOW the own block in the
    // same column-x, advancing by max(360, childH + SIBLING_GAP) — the
    // reference's childY += 360 pitch with dynamic growth for deeper blocks.
    // Returns the subtree's {w, h} extent measured from (x, y).
    const layoutNodeH = (
      project: Project,
      x: number,
      y: number,
    ): { w: number; h: number } => {
      const projectId = project.project_id;
      const projectSessions = getProjectSessions(projectId);
      const projectDocCount = projectSessions.reduce(
        (sum, s) => sum + (docsBySession.get(s.session_id || s.id) || []).length,
        0,
      );

      nodes.push({
        id: `project-${projectId}`,
        type: 'project',
        position: { x, y },
        data: {
          project,
          sessionCount: projectStats?.[projectId]?.sessions ?? projectSessions.length,
          documentCount: projectStats?.[projectId]?.documents ?? projectDocCount,
          childCount: (project.children || []).length,
          onNavigate: () => navRef.current.onNavigateToProject?.(projectId),
        },
      });

      const projectCY = y + PROJECT_H / 2;
      const VERT_ROWS = 3;
      const anyDocs =
        showDocuments &&
        projectSessions.some(
          s => (docsBySession.get(s.session_id || s.id) || []).length > 0,
        );
      const colW = SESSION_W + (anyDocs ? DOCLIST_SIDE_GAP + DOCLIST_W : 0);

      let blockRight = x + PROJECT_W;
      let blockBottom = y + PROJECT_H;

      // --- PROJECT DOCS under the project card (horizontal layout) ---
      const hProjectDocs = showDocuments
        ? projectDocsFor(projectId, project.project_name)
        : [];
      if (hProjectDocs.length > 0) {
        const pKey = `p:${projectId}`;
        const isExpanded = expandedDocLists.has(pKey);
        const listH = estimateDocListHeight(hProjectDocs.length, isExpanded);
        const pdx = x + (PROJECT_W - DOCLIST_W) / 2;
        const pdy = y + PROJECT_H + 8;
        nodes.push({
          id: `pdoclist-${projectId}`,
          type: 'projectdoclist',
          position: { x: pdx, y: pdy },
          data: {
            documents: hProjectDocs,
            expanded: isExpanded,
            matched: false,
            projectId,
            onToggleExpand: () => toggleDocListExpand(pKey),
            onOpenDocument: (docId: string) => {
              const doc = hProjectDocs.find(d => d.document_id === docId);
              if (doc) {
                setDocViewer({ doc, sessionId: doc.session_id || '', projectId });
                navRef.current.onNavigateToDocument?.(docId);
              }
            },
          },
        });
        edges.push({
          id: `edge-project-${projectId}-pdoclist`,
          source: `project-${projectId}`,
          target: `pdoclist-${projectId}`,
          type: 'step',
          animated: false,
          style: { stroke: '#c084fc', strokeWidth: 1.5, strokeDasharray: '6 4' },
        });
        blockBottom = Math.max(blockBottom, pdy + listH);
        blockRight = Math.max(blockRight, pdx + DOCLIST_W);
      }

      if (projectSessions.length > 0) {
        const bandRows = Math.min(VERT_ROWS, projectSessions.length);
        const bandH = bandRows * SESSION_H + (bandRows - 1) * SESSION_ROW_GAP;
        // Center the band on the project, but never above the card top —
        // sibling stacking below depends on h measuring from y.
        const bandTop = Math.max(y, projectCY - bandH / 2);

        projectSessions.forEach((session, i) => {
          const col = Math.floor(i / VERT_ROWS);
          const row = i % VERT_ROWS;
          const sessionId = session.session_id || session.id;
          const sessionDocs = showDocuments ? docsBySession.get(sessionId) || [] : [];
          const sx = x + PROJECT_W + LEVEL_GAP + col * (colW + SESSION_ROW_GAP);
          const sy = bandTop + row * (SESSION_H + SESSION_ROW_GAP);

          nodes.push({
            id: `session-${sessionId}`,
            type: 'session',
            position: { x: sx, y: sy },
            data: {
              session,
              documentCount:
                (docsBySession.get(sessionId) || []).length || session.document_count || 0,
              onNavigate: () =>
                navRef.current.onNavigateToSession?.(sessionId, projectId),
            },
          });
          edges.push({
            id: `edge-project-${projectId}-session-${sessionId}`,
            source: `project-${projectId}`,
            target: `session-${sessionId}`,
            type: 'step',
            animated: false,
            // P-038 Phase 4 (reference p2s): indigo-400, 1.5px, no arrow
            style: { stroke: '#818cf8', strokeWidth: 1.5 },
          });

          blockRight = Math.max(blockRight, sx + colW);
          blockBottom = Math.max(blockBottom, sy + SESSION_H);

          if (showDocuments && sessionDocs.length > 0) {
            const isExpanded = expandedDocLists.has(sessionId);
            const listH = estimateDocListHeight(sessionDocs.length, isExpanded);
            const dx = sx + SESSION_W + DOCLIST_SIDE_GAP;
            const dy = sy + Math.max(0, (SESSION_H - listH) / 2);
            nodes.push({
              id: `doclist-${sessionId}`,
              type: 'doclist',
              position: { x: dx, y: dy },
              data: {
                documents: sessionDocs,
                expanded: isExpanded,
                matched: false,
                onToggleExpand: () => toggleDocListExpand(sessionId),
                onOpenDocument: (docId: string) => {
                  const doc = sessionDocs.find(d => d.document_id === docId);
                  if (doc) {
                    setDocViewer({ doc, sessionId, projectId });
                    navRef.current.onNavigateToDocument?.(docId);
                  }
                },
              },
            });
            edges.push({
              id: `edge-session-${sessionId}-doclist`,
              source: `session-${sessionId}`,
              target: `doclist-${sessionId}`,
              type: 'step',
              animated: false,
              // P-038 Phase 4 (reference p2d): emerald dashed, no arrow
              style: { stroke: '#10b981', strokeWidth: 1.5, strokeDasharray: '4 4' },
            });
            blockRight = Math.max(blockRight, dx + DOCLIST_W);
            blockBottom = Math.max(blockBottom, dy + listH);
          }
        });
      }

      // Child-project subtrees below the own block, in the session column-x
      const children = project.children || [];
      let childrenBottom = blockBottom;
      let maxChildW = 0;
      if (children.length > 0) {
        const childX = x + PROJECT_W + LEVEL_GAP;
        let cursorY = blockBottom + LEVEL_GAP;
        children.forEach((child, ci) => {
          edges.push({
            id: `edge-parent-${projectId}-child-${child.project_id}`,
            source: `project-${projectId}`,
            target: `project-${child.project_id}`,
            type: 'step',
            animated: false,
            // P-038 Phase 4 (reference p2p): purple dashed 7/5 + arrow
            style: { stroke: '#a855f7', strokeWidth: 2.1, strokeDasharray: '7,5' },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: '#a855f7',
              width: 25,
              height: 25,
            },
          });
          const sub = layoutNodeH(child, childX, cursorY);
          maxChildW = Math.max(maxChildW, sub.w);
          cursorY +=
            ci < children.length - 1 ? Math.max(360, sub.h + SIBLING_GAP) : sub.h;
        });
        childrenBottom = cursorY;
      }

      const subtreeRight = Math.max(
        blockRight,
        children.length > 0 ? x + PROJECT_W + LEVEL_GAP + maxChildW : 0,
      );
      return { w: subtreeRight - x, h: childrenBottom - y };
    };

    // Layout root projects — horizontally stacked (vertical tree) or stacked
    // vertically at the left (horizontal tree; reference root pitch 620).
    if (treeH) {
      let currentY = 40;
      rootProjects.forEach(rootProject => {
        const sub = layoutNodeH(rootProject, 40, currentY);
        currentY += Math.max(620, sub.h + SIBLING_GAP);
      });
    } else {
      let currentX = 40;
      rootProjects.forEach(rootProject => {
        layoutNode(rootProject, currentX, 40);
        currentX += calculateSubtreeWidth(rootProject) + SIBLING_GAP * 2;
      });
    }

    return { nodes, edges, stats, orphanSessionIds, orphanDocumentIds };
    // NOTE: navigation callbacks intentionally excluded — read through navRef
  }, [projects, allSessions, allDocuments, showDocuments, projectStats, viewerSessionId, treeH, expandedDocLists]);

  // T-LAY-01: Spider (radial) layout — zero-dependency re-position pass over
  // the tree structure (BFS depth → concentric rings, recursive angular
  // sectors per subtree — the ELK-radial / custom-radial pattern from the
  // layout research: Dagre/D3/ELK all considered, none needed as a dep).
  const displayNodes = useMemo(() => {
    // P-038 Phase 3d: pure re-position engines over the same node set
    if (layoutMode === 'cluster') return layoutRadialCluster(initialNodes, initialEdges, nodeSize);
    if (layoutMode === 'hex') return layoutHexPack(initialNodes, nodeSize);
    if (layoutMode !== 'spider') return initialNodes;

    const outgoing = new Map<string, string[]>();
    const hasParent = new Set<string>();
    for (const e of initialEdges) {
      if (!outgoing.has(e.source)) outgoing.set(e.source, []);
      outgoing.get(e.source)!.push(e.target);
      hasParent.add(e.target);
    }
    const roots = initialNodes.filter(n => !hasParent.has(n.id)).map(n => n.id);
    if (roots.length === 0) return initialNodes;

    const RING = 300; // radial gap per depth (fits 170-high project blocks + gap)
    const pos = new Map<string, { x: number; y: number }>();

    // T-SPFAN (corrected): the short/med/long tiers are about SESSIONS inside
    // one project's fan, NOT project branches. Projects sit at the uniform
    // depth base (arcFloor keeps angular spacing, parentRadius keeps rings
    // monotonic); only big session fans stagger across radii below.
    const placeChildren = (
      parentId: string,
      sectorStart: number,
      sectorSpan: number,
      depth: number,
      parentRadius: number,
    ) => {
      const children = outgoing.get(parentId) ?? [];
      if (children.length === 0) return;
      const childSpan = sectorSpan / children.length;
      const arcFloor = (PROJECT_W + 90) / Math.max(childSpan, 0.01);
      const baseRadius = Math.max(depth * RING, arcFloor, parentRadius + RING * 0.55);

      // Partition: sessions claim the first angular slice, child projects /
      // doc-lists follow (per-child slice width stays identical to before).
      const sessionKids = children.filter(id => id.startsWith('session-'));
      const otherKids = children.filter(id => !id.startsWith('session-'));
      const sessionSector =
        sessionKids.length > 0 ? sectorSpan * (sessionKids.length / children.length) : 0;
      const otherSector = sectorSpan - sessionSector;

      const n = sessionKids.length;
      if (n > 0) {
        // P-038 Phase 3b — chord-capacity ring packing (reference spider-v2):
        //  • LAYER0 = parentRadius + 280 clears the parent card (139 + 90 + 24
        //    = 253 → 280) so sessions never bite into the project block;
        //  • LAYER_GAP = 160 ≥ SESSION_H(135) + 25 — adjacent rings can't
        //    collide vertically;
        //  • capacity per ring = how many blocks fit on that ring's arc with
        //    min chord SESSION_W + ARC_GAP:  θ = 2·asin(minChord / 2r),
        //    cap = floor(sector / θ) clamped 2..12;
        //  • single layer (n ≤ cap0): sessions spread evenly across the sector;
        //  • multi-layer: slot-aligned per ring with an ODD-RING half-step
        //    interleave so each block lands BETWEEN the previous ring's slots
        //    (keeps the "between the previous layer" intent with guaranteed
        //    gaps — the golden-angle step's uneven gaps were the P-035 defect).
        const ARC_GAP = 24;
        const MIN_CHORD = SESSION_W + ARC_GAP; // 204px
        const LAYER0 = parentRadius + 280;
        const LAYER_GAP = 160;
        const capAt = (r: number): number => {
          const theta = 2 * Math.asin(Math.min(1, MIN_CHORD / (2 * r)));
          return Math.max(2, Math.min(12, Math.floor(sessionSector / theta)));
        };
        const cap0 = capAt(LAYER0);
        const childSector = sessionSector / n;

        if (n <= cap0) {
          // Single ring — even spread across the whole sector
          const step = sessionSector / n;
          sessionKids.forEach((sid, i) => {
            const angle = sectorStart + (i + 0.5) * step;
            pos.set(sid, { x: Math.cos(angle) * LAYER0, y: Math.sin(angle) * LAYER0 });
            placeChildren(sid, angle - childSector / 2, childSector, depth + 1, LAYER0);
          });
        } else {
          // Multi-ring — slot-aligned, odd rings offset by half a slot
          let idx = 0;
          for (let layer = 0; idx < n; layer++) {
            const radius = LAYER0 + layer * LAYER_GAP;
            const cap = capAt(radius);
            const count = Math.min(cap, n - idx);
            const step = sessionSector / cap;
            const oddOffset = layer % 2 === 1 ? step / 2 : 0;
            for (let j = 0; j < count; j++, idx++) {
              const sid = sessionKids[idx];
              const angle = sectorStart + oddOffset + (j + 0.5) * step;
              pos.set(sid, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
              placeChildren(sid, angle - childSector / 2, childSector, depth + 1, radius);
            }
          }
        }
      }

      otherKids.forEach((cid, i) => {
        const span = otherSector / Math.max(otherKids.length, 1);
        const angle = sectorStart + sessionSector + (i + 0.5) * span;
        pos.set(cid, { x: Math.cos(angle) * baseRadius, y: Math.sin(angle) * baseRadius });
        placeChildren(cid, sectorStart + sessionSector + i * span, span, depth + 1, baseRadius);
      });
    };

    if (roots.length === 1) {
      // True spider: single root at the exact center, legs radiate outward.
      pos.set(roots[0], { x: 0, y: 0 });
      placeChildren(roots[0], -Math.PI / 2, Math.PI * 2, 1, 0);
    } else {
      // Forest: roots share an inner ring sized so every root block gets a
      // full block-width of arc (T-GAP-02).
      const sector = (Math.PI * 2) / roots.length;
      const rootRadius = Math.max(RING * 0.55, (roots.length * (PROJECT_W + 90)) / (Math.PI * 2));
      roots.forEach((rootId, i) => {
        const start = -Math.PI / 2 + i * sector;
        const angle = start + sector / 2;
        pos.set(rootId, { x: Math.cos(angle) * rootRadius, y: Math.sin(angle) * rootRadius });
        placeChildren(rootId, start, sector, 1, rootRadius);
      });
    }

    return initialNodes.map(n => {
      const p = pos.get(n.id);
      if (!p) return n;
      const { w, h } = nodeSize(n);
      return { ...n, position: { x: p.x - w / 2, y: p.y - h / 2 } };
    });
  }, [layoutMode, initialNodes, initialEdges]);

  // Spider legs: straight radiating edges instead of orthogonal step routing.
  // T-EDGE-01: ALSO attach each end on the side FACING the other node — the
  // line leaves the source's near edge and enters the target's near edge, so
  // it never passes through either block (replaces the old top/bottom-center
  // default-handle behavior; top-center only remains when the target really
  // is above). Runs on the FINAL displayNodes positions, so it holds for both
  // tree and spider layouts.
  const displayEdges = useMemo(() => {
    const radial = layoutMode === 'spider' || layoutMode === 'cluster' || layoutMode === 'hex';
    const base = radial
      ? initialEdges.map(e => ({ ...e, type: 'straight' as const }))
      : initialEdges;
    return attachEdgeHandles(base, displayNodes);
  }, [layoutMode, initialEdges, displayNodes]);

  // P-031.2: append the checkpoint spiral + event blocks AFTER the layout pass
  // (tree bbox for tree mode, radial bbox for spider mode), then run the P-038
  // Phase 3a AABB solver — guarantees ≥24px clearance in BOTH modes.
  const { nodes: finalNodes, edges: checkpointEdges } = useMemo(() => {
    if (!checkpoints || checkpoints.length === 0) {
      return { nodes: resolveCollisionsAABB(displayNodes, nodeSize, 24, 80), edges: [] as Edge[] };
    }
    // P-038 Phase 3d: engine → checkpoint placement mapping
    const placement: CpPlacement =
      layoutMode === 'tree'
        ? treeH
          ? 'lane-right'
          : 'vertical'
        : layoutMode === 'spider'
        ? 'spiral'
        : layoutMode === 'hybrid'
        ? 'lane-right'
        : 'lane-bottom'; // cluster / hex
    const built = buildCheckpointBlocks(checkpoints, graphEvents || [], displayNodes, placement, graphPrompts || []);
    // P-045: newest checkpoint/event get the breathing background glow
    return {
      nodes: resolveCollisionsAABB(markLatestNodes(built.nodes), nodeSize, 24, 80),
      edges: built.edges,
    };
  }, [displayNodes, checkpoints, graphEvents, graphPrompts, layoutMode, treeH]);

  // P-055.2: improvised prompt versions (v1 = iteration_no 0) + ticket cards
  // hang off the raw prompt they derive from — versions in a column UNDER the
  // prompt, tickets in a stack to its RIGHT — then the whole set is re-solved
  // so the new cards never overlap an existing one.
  const lensContent = useMemo(() => {
    const promptByRawId = new Map<string, Node>();
    for (const n of finalNodes) {
      if (n.type !== 'prompt') continue;
      const pd = n.data?.promptData || {};
      promptByRawId.set(String(pd.prompt_id ?? n.id.replace(/^prompt-/, '')), n);
    }
    if (promptByRawId.size === 0) return finalNodes;

    const GAP = 28; // ≥ the solver's 24px pad — pre-satisfies clearance
    const impByPrompt = new Map<string, typeof graphImprovised>();
    for (const imp of graphImprovised) {
      const list = impByPrompt.get(imp.promptId) || [];
      list.push(imp);
      impByPrompt.set(imp.promptId, list);
    }
    const tktByPrompt = new Map<string, typeof graphTickets>();
    for (const tkt of graphTickets) {
      const list = tktByPrompt.get(tkt.promptId) || [];
      list.push(tkt);
      tktByPrompt.set(tkt.promptId, list);
    }

    const extra: Node[] = [];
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
      let tY = pNode.position.y;
      for (const tkt of tkts) {
        const text = promptPreview(tkt.text);
        extra.push({
          id: tkt.id,
          type: 'ticket',
          position: { x: pNode.position.x + PROMPT_W + GAP, y: tY },
          data: {
            title: tkt.title,
            text,
            status: tkt.status,
            priority: tkt.priority,
            timestamp: tkt.timestamp,
          },
        } as Node);
        tY += estimateTicketHeight(text) + GAP;
      }
    });
    if (extra.length === 0) return finalNodes;
    return resolveCollisionsAABB([...finalNodes, ...extra], nodeSize, 24, 80);
  }, [finalNodes, graphImprovised, graphTickets]);

  // P-055.2: which cards are actually on canvas — mirrors filteredNodes'
  // toggle rules so a boundary never wraps a hole (toggled-off content).
  const presentIds = useMemo(() => {
    const orphanIdSet =
      orphanFilter === 'sessions'
        ? new Set(orphanSessionIds)
        : orphanFilter === 'documents'
        ? new Set(orphanDocumentIds)
        : null;
    const ids = new Set<string>();
    for (const n of lensContent) {
      if (n.type === 'project' && !showProjects) continue;
      if (n.type === 'session' && !showSessions) continue;
      if ((n.type === 'doclist' || n.type === 'projectdoclist') && !showDocuments) continue;
      if (n.type === 'prompt' && !showPrompts) continue;
      if (n.type === 'improvised') {
        if (!showPrompts) continue;
        if (impVisible[String(n.data?.version ?? '')] === false) continue;
      }
      if (n.type === 'ticket' && !showPrompts) continue;
      if (n.type === 'checkpoint' && !showCheckpoints) continue;
      if (n.type === 'event' && !showEvents) continue;
      // orphan-only mode applies to EVERY card type (mirrors filteredNodes)
      if (orphanIdSet && !orphanIdSet.has(n.id.replace(/^(session|doclist)-/, ''))) {
        continue;
      }
      ids.add(n.id);
    }
    return ids;
  }, [
    lensContent,
    showProjects,
    showSessions,
    showDocuments,
    showPrompts,
    showCheckpoints,
    showEvents,
    impVisible,
    orphanFilter,
    orphanSessionIds,
    orphanDocumentIds,
  ]);

  // P-055.2: BOUNDARY LAYERS — CYCLE ⊇ n×PROMPT{primary}[raw, improvised]
  // ⊇ TICKET{new node}; CHECKPOINT{secondary} ⊇ DEV EVENTS + the document
  // box (already boundary-shaped → kept as direct content). Each rect is the
  // AABB of its content so children always stay inside; siblings are pushed
  // clear (rigid subtree translation) so containers never overlap.
  const { nodes: boundaryNodes, content: layoutContent } = useMemo(() => {
    const prompts = lensContent.filter(n => n.type === 'prompt');
    const doclists = lensContent
      .filter(n => n.type === 'doclist')
      .map(n => {
        const docs = (n.data?.documents as unknown[]) as { created_at?: string }[];
        let ts = '';
        for (const d of docs || []) {
          const t = String(d.created_at || '');
          if (t && (!ts || t > ts)) ts = t;
        }
        return { id: n.id, timestamp: ts };
      });
    const groups = buildLensGroups({
      presentIds,
      prompts,
      improvised: graphImprovised,
      tickets: graphTickets,
      checkpoints: checkpoints || [],
      events: graphEvents || [],
      doclists,
    });
    // The session is the layout anchor — intruding boundaries get pushed out
    // of ITS space instead of shoving the anchor away.
    const immovableIds = new Set(
      lensContent.filter(n => n.type === 'session').map(n => n.id),
    );
    return buildBoundaryLayers(lensContent, groups, nodeSize, {
      immovableIds,
      presentIds,
    });
  }, [lensContent, presentIds, graphImprovised, graphTickets, checkpoints, graphEvents]);

  // P-038 Phase 4: every edge routes through the obstacle-aware custom type;
  // obstacle rects (post-solver, top-left) ride along on edge data — the same
  // array reference on every edge keeps memo cost flat.
  // T-EDGE-FIX: re-attach handles against FINAL (post-AABB-solver) positions —
  // displayEdges was computed pre-solver, so focus/zoom used stale handle sides.
  const finalEdges = useMemo(() => {
    // P-055.2: re-attach against the post-separation content (boundaries are
    // containers — never obstacles, edges cross them freely by design).
    const reattached = attachEdgeHandles(displayEdges, layoutContent);
    const base =
      checkpointEdges.length > 0 ? [...reattached, ...checkpointEdges] : reattached;
    const obstacles: Rect[] = layoutContent.map(n => {
      const { w, h } = nodeSize(n);
      return { id: n.id, x: n.position.x, y: n.position.y, w, h };
    });
    return base.map(e => {
      // Force the intended semantic stroke — BaseEdge must never fall back to
      // the default grey when style is partial after re-attach/obstacle wrap.
      const style = { ...(e.style || {}) };
      if (
        e.id.includes('-doclist') ||
        e.target.startsWith('doclist-') ||
        e.source.startsWith('doclist-') ||
        e.target.startsWith('pdoclist-') ||
        e.source.startsWith('pdoclist-')
      ) {
        const isProject = e.target.startsWith('pdoclist-') || e.source.startsWith('pdoclist-');
        style.stroke = style.stroke || (isProject ? '#c084fc' : '#10b981');
        style.strokeWidth = style.strokeWidth || 1.5;
      }
      return {
        ...e,
        type: 'obstacle',
        style,
        data: { ...(e.data || {}), obstacles },
      };
    });
  }, [displayEdges, checkpointEdges, layoutContent]);

  // --- Document viewer node: nearest empty space + edges + fit targets ---
  const findNearestEmptySlot = useCallback(
    (anchor: { x: number; y: number; w: number; h: number }, occupied: Node[]): { x: number; y: number } => {
      const GAP = 56;
      const candidates: { x: number; y: number }[] = [
        { x: anchor.x + anchor.w + GAP, y: anchor.y },
        { x: anchor.x - DOCLIST_VIEWER_W - GAP, y: anchor.y },
        { x: anchor.x, y: anchor.y + anchor.h + GAP },
        { x: anchor.x, y: anchor.y - DOCLIST_VIEWER_H - GAP },
      ];
      // spiral outward from the first free side
      for (let ring = 1; ring <= 6; ring++) {
        candidates.push(
          { x: anchor.x + anchor.w + GAP + ring * 40, y: anchor.y + ring * 40 },
          { x: anchor.x - DOCLIST_VIEWER_W - GAP - ring * 40, y: anchor.y - ring * 40 },
          { x: anchor.x + ring * 40, y: anchor.y + anchor.h + GAP + ring * 40 },
        );
      }
      const rects = occupied.map(n => {
        const { w, h } = nodeSize(n);
        return { x: n.position.x, y: n.position.y, w, h };
      });
      const overlaps = (r: { x: number; y: number }) =>
        rects.some(
          o =>
            r.x < o.x + o.w + 16 &&
            r.x + DOCLIST_VIEWER_W + 16 > o.x &&
            r.y < o.y + o.h + 16 &&
            r.y + DOCLIST_VIEWER_H + 16 > o.y,
        );
      for (const c of candidates) {
        if (!overlaps(c)) return c;
      }
      return { x: anchor.x + anchor.w + GAP, y: anchor.y };
    },
    [],
  );

  const nodesWithViewer = useMemo(() => {
    // P-055.2: boundary containers FIRST (they paint behind via zIndex -1),
    // then the content cards they wrap.
    const base: Node[] = [...boundaryNodes, ...layoutContent];
    if (!docViewer) return base;
    const sid = docViewer.sessionId;
    const anchor =
      layoutContent.find(n => n.id === `doclist-${sid}`) ||
      layoutContent.find(n => n.id === `session-${sid}`);
    if (!anchor) return base;
    const aw = nodeSize(anchor);
    const slot = findNearestEmptySlot(
      { x: anchor.position.x, y: anchor.position.y, w: aw.w, h: aw.h },
      layoutContent,
    );
    const viewerNode: Node = {
      id: `docviewer-${docViewer.doc.document_id}`,
      type: 'docviewer',
      position: slot,
      data: {
        document: docViewer.doc,
        matched: true,
        onClose: () => setDocViewer(null),
      },
    };
    return [...base, viewerNode];
  }, [boundaryNodes, layoutContent, docViewer, findNearestEmptySlot]);

  const edgesWithViewer = useMemo(() => {
    if (!docViewer) return finalEdges;
    const vid = `docviewer-${docViewer.doc.document_id}`;
    const sid = docViewer.sessionId;
    const extra: Edge[] = [
      {
        id: `edge-doclist-${sid}-viewer`,
        source: `doclist-${sid}`,
        target: vid,
        type: 'obstacle',
        animated: false,
        style: { stroke: '#f472b6', strokeWidth: 1.8 },
        data: { obstacles: [] },
      },
      {
        id: `edge-session-${sid}-viewer`,
        source: `session-${sid}`,
        target: vid,
        type: 'obstacle',
        animated: false,
        style: { stroke: '#f472b6', strokeWidth: 1.4, strokeDasharray: '4 4' },
        data: { obstacles: [] },
      },
    ];
    const withObs = attachEdgeHandles([...finalEdges, ...extra], nodesWithViewer);
    // P-055.2: boundary containers are NOT obstacles — edges cross them by
    // design (their content is what must be routed around).
    const obstacles: Rect[] = nodesWithViewer
      .filter(n => n.type !== 'boundary')
      .map(n => {
        const { w, h } = nodeSize(n);
        return { id: n.id, x: n.position.x, y: n.position.y, w, h };
      });
    return withObs.map(e => {
      const style = { ...(e.style || {}) };
      if (e.target.startsWith('doclist-') || e.source.startsWith('doclist-') || e.target.startsWith('pdoclist-') || e.source.startsWith('pdoclist-')) {
        const isProject = e.target.startsWith('pdoclist-') || e.source.startsWith('pdoclist-');
        style.stroke = style.stroke || (isProject ? '#c084fc' : '#10b981');
        style.strokeWidth = style.strokeWidth || 1.5;
      }
      return {
        ...e,
        type: 'obstacle' as const,
        style,
        data: { ...(e.data || {}), obstacles },
      };
    });
  }, [finalEdges, nodesWithViewer, docViewer]);

  // P-038 Phase 5: live geometric audit (toggle via the controls bar)
  // P-055.2: audited on the CONTENT cards — boundaries contain their children
  // by design, so counting them would report every group as an "overlap".
  const [auditOn, setAuditOn] = useState(false);
  const audit = useMemo(
    () => (auditOn ? evaluateGeometricAudit(layoutContent, nodeSize, finalEdges.length) : null),
    [auditOn, layoutContent, finalEdges],
  );

  // P-038 Phase 3d: auto-engine — data-shape stats from the base layout
  const engineStats = useMemo(() => {
    const hasParent = new Set<string>();
    const outgoing = new Map<string, string[]>();
    for (const e of initialEdges) {
      hasParent.add(e.target);
      if (!outgoing.has(e.source)) outgoing.set(e.source, []);
      outgoing.get(e.source)!.push(e.target);
    }
    let projCount = 0;
    let sessCount = 0;
    for (const n of initialNodes) {
      if (n.type === 'project') projCount++;
      else if (n.type === 'session') sessCount++;
    }
    const roots = initialNodes.filter(n => !hasParent.has(n.id)).map(n => n.id);
    const depth = new Map<string, number>();
    const queue: string[] = [];
    roots.forEach(id => {
      depth.set(id, 0);
      queue.push(id);
    });
    let maxDepth = 0;
    while (queue.length > 0) {
      const id = queue.shift()!;
      const d = depth.get(id)!;
      maxDepth = Math.max(maxDepth, d);
      for (const kid of outgoing.get(id) || []) {
        if (!depth.has(kid)) {
          depth.set(kid, d + 1);
          queue.push(kid);
        }
      }
    }
    return {
      projCount,
      rootProjCount: roots.filter(id => id.startsWith('project-')).length,
      sessCount,
      cpCount: checkpoints?.length ?? 0,
      evCount: graphEvents?.length ?? 0,
      maxDepth,
    };
  }, [initialNodes, initialEdges, checkpoints, graphEvents]);

  const autoResult: AutoEngineResult = useMemo(
    () =>
      evaluateAutoEngine({
        ar: vpSize.ar,
        w: vpSize.w,
        h: vpSize.h,
        ...engineStats,
      }),
    [vpSize, engineStats],
  );

  // Follow the scorer while AUTO is on; a manual engine pick flips AUTO off
  // in the click handler, so this never fights the user.
  useEffect(() => {
    if (autoEngine && autoResult.winner !== layoutMode) {
      setLayoutMode(autoResult.winner);
    }
  }, [autoEngine, autoResult.winner, layoutMode]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  // Fresh-read refs for the bridge fitView effect: the 60ms timer must see
  // the LATEST synced nodes / fit target ids, not the render that scheduled it.
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const fitIdsRef = useRef(fitNodeIds);
  fitIdsRef.current = fitNodeIds;

  // Re-sync graph when underlying data or layout mode changes (fixes stale-node
  // bug). User-dragged positions are discarded on data change — data is truth.
  useEffect(() => {
    setNodes(nodesWithViewer);
    setEdges(edgesWithViewer);
  }, [nodesWithViewer, edgesWithViewer, setNodes, setEdges]);

  // Bridge layer (T-GRAPH-03 / T-INT-02): animate fitView when the focus
  // scope OR the layout mode changes. Runs AFTER the re-sync effect above so
  // the new layout is applied; when fitNodeIds is set, frame ONLY those nodes
  // (the selection stays centered) with a sane maxZoom, else frame the whole
  // scope. T-TIER-02: minZoom floor keeps node text legible.
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  // When a document viewer node opens, zoom to frame session + doclist + viewer.
  const fitSignal = docViewer ? `dv-${docViewer.doc.document_id}` : '';
  const prevFitRef = useRef<string>('');
  // cp count joins the signal so adding/removing checkpoint blocks re-frames;
  // when checkpoints are present the ref starts null so the FIRST run fires
  // (mount fitView otherwise only sees the pre-sync nodes and misses the spiral).
  const layoutSignal = `${focusKey ?? ''}|${layoutMode}|${treeH ? 'h' : 'v'}|cp${checkpoints?.length ?? 0}`;
  const prevFocusKeyRef = useRef<string | null>(
    checkpoints && checkpoints.length > 0 ? null : layoutSignal,
  );
  useEffect(() => {
    if (prevFocusKeyRef.current === layoutSignal) return;
    prevFocusKeyRef.current = layoutSignal;
    const timer = window.setTimeout(() => {
      const instance = rfInstanceRef.current;
      if (!instance) return;
      // P-043: never fit against a 0×0 / hidden container — a degenerate
      // bounds calc yields a NaN/zero viewport and the whole graph vanishes
      // until the next explicit refit.
      const box = canvasRef.current;
      if (!box || box.clientWidth < 10 || box.clientHeight < 10) return;
      // P-038 Phase 2: fit clamp [0.1, 1.1] (reference) — LOD covers legibility
      const base = { duration: 400, padding: 0.15, minZoom: 0.1, maxZoom: 1.1 };
      const fitIds = fitIdsRef.current;
      if (fitIds && fitIds.length > 0) {
        const idSet = new Set(fitIds);
        const targets = nodesRef.current.filter(n => idSet.has(n.id));
        if (targets.length > 0) {
          instance.fitView({ ...base, nodes: targets, maxZoom: 1.5 });
          return;
        }
      }
      instance.fitView(base);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [layoutSignal]);

  // P-031.2 (2.1): refit when the canvas BECOMES visible. FullViewer mounts
  // every lens/tab via display:none, so ReactFlow's fitView-on-init runs at
  // 0x0 and the viewport stays "compacted" until something forces a refit.
  const canvasRef = useRef<HTMLDivElement>(null);

  // When a document viewer node opens, zoom to frame session + doclist + viewer.
  useEffect(() => {
    if (!fitSignal || fitSignal === prevFitRef.current) return;
    prevFitRef.current = fitSignal;
    const timer = window.setTimeout(() => {
      const instance = rfInstanceRef.current;
      const box = canvasRef.current;
      if (!instance || !box || box.clientWidth < 10 || box.clientHeight < 10) return;
      const sid = docViewer?.sessionId;
      const pid = docViewer?.projectId;
      const targets = nodesRef.current.filter(
        n =>
          n.id === `docviewer-${docViewer?.doc.document_id}` ||
          (sid && (n.id === `session-${sid}` || n.id === `doclist-${sid}`)) ||
          (pid && (n.id === `project-${pid}` || n.id === `pdoclist-${pid}`)),
      );
      if (targets.length > 0) {
        instance.fitView({
          duration: 450,
          padding: 0.2,
          minZoom: 0.2,
          maxZoom: 1.25,
          nodes: targets,
        });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [fitSignal, docViewer]);

  const wasHiddenRef = useRef(false);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const fitNow = () => {
      const instance = rfInstanceRef.current;
      if (!instance) return;
      // P-043: skip degenerate containers (hidden pane mid-toggle) — fitting
      // a 0×0 box corrupts the viewport and the graph disappears on zoom.
      if (el.clientWidth < 10 || el.clientHeight < 10) return;
      const base = { duration: 0, padding: 0.15, minZoom: 0.1, maxZoom: 1.1 };
      const fitIds = fitIdsRef.current;
      if (fitIds && fitIds.length > 0) {
        const idSet = new Set(fitIds);
        const targets = nodesRef.current.filter(n => idSet.has(n.id));
        if (targets.length > 0) {
          instance.fitView({ ...base, nodes: targets, maxZoom: 1.5 });
          return;
        }
      }
      instance.fitView(base);
    };
    let lastW = el.clientWidth;
    let lastH = el.clientHeight;
    let resizeTimer = 0;
    // P-038 Phase 6: seed the viewport size the auto-engine scores against
    if (lastW > 0 && lastH > 0) {
      setVpSize({ w: lastW, h: lastH, ar: lastW / lastH });
    }
    const ro = new ResizeObserver(() => {
      const visible = el.clientWidth > 0 && el.clientHeight > 0;
      if (visible && wasHiddenRef.current) {
        wasHiddenRef.current = false;
        // Defer one frame so ReactFlow re-measures the freshly-shown container.
        window.setTimeout(fitNow, 50);
        lastW = el.clientWidth;
        lastH = el.clientHeight;
        setVpSize({ w: lastW, h: lastH, ar: lastW / lastH });
      } else if (!visible) {
        wasHiddenRef.current = true;
      } else if (el.clientWidth !== lastW || el.clientHeight !== lastH) {
        // P-038 Phase 2: auto-fit on resize — 250ms settle so split-pane
        // drags refit once when the drag ends (reference uses 45ms for its
        // discrete presets; continuous drags need a longer debounce).
        lastW = el.clientWidth;
        lastH = el.clientHeight;
        setVpSize({ w: lastW, h: lastH, ar: lastW / lastH });
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(fitNow, 250);
      }
    });
    ro.observe(el);
    if (el.clientWidth === 0 || el.clientHeight === 0) wasHiddenRef.current = true;
    return () => {
      ro.disconnect();
      window.clearTimeout(resizeTimer);
    };
  }, []);

  // P-050: floating Locate control — zooms to the CURRENT location (viewer
  // session / bridge focus / latest checkpoint+event) and lights the target
  // nodes with a cyan glow for a few seconds.
  const handleLocate = useCallback(() => {
    const instance = rfInstanceRef.current;
    if (!instance) return;
    const all = nodesRef.current;
    if (all.length === 0) return;
    const focus = fitIdsRef.current;
    const focusSet = focus && focus.length > 0 ? new Set(focus) : null;
    // P-053.1: Locate is a FULL VIEW of the whole graph — not a zoom into a
    // subset. Fitting every node keeps all prompts visible (incl. the last
    // 7) under hybrid and the other patterns; the low minZoom guarantees it
    // even on large canvases. The glow BLINKS on EVERY prompt node (raw AND
    // improvised forms), not just the latest one.
    const promptNodes = showPrompts
      ? all.filter(n => n.type === 'prompt' || n.type === 'improvised')
      : [];
    let glowIds: string[];
    if (promptNodes.length > 0) {
      glowIds = promptNodes.map(n => n.id);
    } else if (viewerSessionId) {
      glowIds = all
        .filter(n => n.id === `session-${viewerSessionId}` || n.data?.latest)
        .map(n => n.id);
    } else if (focusSet) {
      glowIds = all.filter(n => focusSet.has(n.id)).map(n => n.id);
    } else {
      glowIds = all.filter(n => !!n.data?.latest).map(n => n.id);
    }
    setLocateIds(glowIds);
    // P-054.2: cancel the previous blink window instead of stacking timers
    if (locateTimerRef.current != null) window.clearTimeout(locateTimerRef.current);
    locateTimerRef.current = window.setTimeout(
      () => {
        locateTimerRef.current = null;
        setLocateIds(prev => prev.filter(id => !glowIds.includes(id)));
      },
      5000,
    );

    // P-054.1: DETERMINISTIC viewport. ReactFlow's fitView silently no-ops
    // when the d3 store hasn't initialized (nodesInitialized false / hidden
    // 0×0 canvas), which is why Locate never moved the view. Compute the
    // AABB ourselves and drive setViewport directly — it doesn't depend on
    // fitView's internal readiness checks.
    const box = canvasRef.current;
    if (!box) return;
    const cw = box.clientWidth;
    const ch = box.clientHeight;
    if (cw < 10 || ch < 10) return; // hidden lens — refit effect handles it
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of all) {
      if (n.hidden) continue;
      const { w, h } = nodeSize(n);
      if (n.position.x < minX) minX = n.position.x;
      if (n.position.y < minY) minY = n.position.y;
      if (n.position.x + w > maxX) maxX = n.position.x + w;
      if (n.position.y + h > maxY) maxY = n.position.y + h;
    }
    if (!Number.isFinite(minX)) return;
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const PADDING = 0.2;
    const rawZoom = Math.min(
      (cw * (1 - 2 * PADDING)) / contentW,
      (ch * (1 - 2 * PADDING)) / contentH,
    );
    const zoom = Math.max(0.02, Math.min(1.25, rawZoom));
    const viewport = {
      x: cw / 2 - (minX + contentW / 2) * zoom,
      y: ch / 2 - (minY + contentH / 2) * zoom,
      zoom,
    };
    // Double-rAF: ReactFlow may still be flushing the latest node sync /
    // transform on this tick — apply after the paint settles.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const inst = rfInstanceRef.current;
        if (inst) inst.setViewport(viewport, { duration: 500 });
      });
    });
  }, [viewerSessionId, showPrompts]);

  // P-034: the controls content is shared — rendered inside the internal
  // controls bar by default hosts, or published to the top FullViewer
  // Toolbar through onExternalControls (graph lens) so the canvas keeps
  // the full lens height.
  // P-053.4: Show-menu error map — host load failures (and a missing
  // prompt payload) surface next to their switch instead of dying silently.
  const showErrors: Record<string, string | undefined> = {
    sessions: dataErrors?.sessions || dataErrors?.hierarchy,
    documents: dataErrors?.documents,
    prompts:
      dataErrors?.prompts || (showPrompts && !graphPrompts ? 'Prompt data not loaded' : undefined),
    // P-055.1.3: dev events ride the file-change/timeline payload
    events: dataErrors?.files,
  };

  // P-055.1.3: improvised versions present in this session — v1 = iteration 0
  const impVersions = useMemo(() => {
    const set = new Set<number>();
    for (const imp of graphImprovised) set.add(imp.iterationNo + 1);
    return [...set].sort((a, b) => a - b);
  }, [graphImprovised]);

  const controlsContent = (
    <>
      <div className="flex items-center gap-4">
        {/* P-053.4: all node check items live in ONE Show button (switch per
            node, error display inline) — shared logic with FullViewHeader.
            P-055.1.3: node list ORDER = prompt (grouped: raw prompt,
            improvised v1…) → checkpoint → dev event → document; scope items
            (projects/sessions) stay ahead of the evolution-lens block. */}
        <ShowMenu
          title="Show"
          align="left"
          errors={showErrors}
          items={[
            ...(viewerSessionId
              ? []
              : [
                  {
                    key: 'projects',
                    label: 'Projects',
                    color: 'text-purple-400',
                    checked: showProjects,
                    onChange: setShowProjects,
                  },
                  {
                    key: 'sessions',
                    label: 'Sessions',
                    color: 'text-blue-400',
                    checked: showSessions,
                    onChange: setShowSessions,
                  },
                ]),
            // ── PROMPT group: raw prompt → improvised v1, v2, … ──
            {
              key: 'prompts',
              label: 'Raw prompt',
              color: 'text-teal-400',
              checked: showPrompts,
              onChange: setShowPrompts,
              groupLabel: 'Prompt',
            },
            ...impVersions.map(v => ({
              key: `imp-v${v}`,
              label: `Improvised v${v}`,
              color: 'text-violet-400',
              checked: showPrompts && impVisible[String(v)] !== false,
              onChange: (checked: boolean) =>
                setImpVisible(prev => ({ ...prev, [String(v)]: checked })),
              groupLabel: 'Prompt',
              indent: 1,
            })),
            // ── boundary-layer members ──
            {
              key: 'checkpoints',
              label: 'Checkpoint',
              color: 'text-amber-400',
              checked: showCheckpoints,
              onChange: setShowCheckpoints,
            },
            {
              key: 'events',
              label: 'Dev event',
              color: 'text-orange-400',
              checked: showEvents,
              onChange: setShowEvents,
            },
            {
              key: 'documents',
              label: 'Document',
              color: 'text-pink-400',
              checked: showDocuments,
              onChange: setShowDocuments,
            },
          ]}
        />
      </div>

      <div className="flex items-center gap-4">
        {/* T-MSW-02: session visibility switch — one project at a time vs
            every project in the current scope (graph-lens instance only) */}
        {onSessionModeChange && (
          <button
            onClick={() => onSessionModeChange(sessionMode === 'single' ? 'multi' : 'single')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
              sessionMode === 'multi'
                ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
            }`}
            title={
              sessionMode === 'single'
                ? 'Show sessions of EVERY project in the current scope (multi)'
                : 'Show only the selected project’s sessions (one at a time)'
            }
            aria-pressed={sessionMode === 'multi'}
          >
            <Layers className="w-3.5 h-3.5" />
            Sessions: {sessionMode === 'multi' ? 'All' : 'One'}
          </button>
        )}
        {/* P-038 Phase 3d: engine selector — cycles Tree → Spider → Hybrid →
            Cluster → Hex (manual pick drops AUTO) */}
        <button
          onClick={() => {
            setAutoEngine(false);
            setLayoutMode(m => ENGINE_CYCLE[(ENGINE_CYCLE.indexOf(m) + 1) % ENGINE_CYCLE.length]);
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
            layoutMode === 'tree'
              ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
              : 'border-purple-500 bg-purple-600/20 text-purple-200'
          }`}
          title={`Layout engine: ${ENGINE_META[layoutMode].hint} — click to cycle`}
        >
          {engineIcon(layoutMode)}
          {ENGINE_META[layoutMode].name}
        </button>
        {/* P-038 Phase 3c: tree orientation — auto flips horizontal at ≥1.65:1 */}
        {layoutMode === 'tree' && (
          <button
            onClick={() =>
              setTreeOrient(o => (o === 'auto' ? 'h' : o === 'h' ? 'v' : 'auto'))
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
              treeOrient !== 'auto'
                ? 'border-indigo-500 bg-indigo-600/20 text-indigo-200'
                : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
            }`}
            title="Tree orientation: Auto = horizontal when the canvas aspect ≥ 1.65:1"
            aria-pressed={treeOrient !== 'auto'}
          >
            {treeOrient === 'auto' ? 'Auto' : treeOrient === 'h' ? 'H-Tree' : 'V-Tree'}
          </button>
        )}
        {/* P-038 Phase 3d: auto engine — follow the scorer */}
        <button
          onClick={() => setAutoEngine(v => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
            autoEngine
              ? 'border-purple-500 bg-purple-600/20 text-purple-200'
              : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
          }`}
          title={`Auto engine — pick the best layout for this viewport + data (${autoResult.reason})`}
          aria-pressed={autoEngine}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${autoEngine ? 'bg-purple-400' : 'bg-zinc-500'}`}
          />
          Auto
        </button>
        {/* P-038 Phase 3d: scoreboard visibility */}
        <button
          onClick={() => setScoreboardOn(v => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
            scoreboardOn || autoEngine
              ? 'border-purple-500 bg-purple-600/20 text-purple-200'
              : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
          }`}
          title="Toggle the engine scoreboard"
          aria-pressed={scoreboardOn || autoEngine}
        >
          Scores
        </button>
        {/* P-038 Phase 5: geometric audit toggle */}
        <button
          onClick={() => setAuditOn(v => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
            auditOn
              ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200'
              : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
          }`}
          title="Toggle geometric overlap audit HUD"
          aria-pressed={auditOn}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${auditOn && audit && audit.overlaps > 0 ? 'bg-rose-400' : 'bg-emerald-400'}`} />
          Audit
        </button>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search name / id…"
          aria-label="Search nodes by name or id"
          className="w-44 px-3 py-1.5 text-sm bg-zinc-800 border border-zinc-700 rounded text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-purple-500"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="text-xs text-zinc-400 hover:text-zinc-200"
            title="Clear search"
          >
            clear
          </button>
        )}
      </div>

      {(stats.orphanedSessions > 0 || stats.orphanedDocuments > 0 || orphanFilter !== 'none') && (
        <div className="flex items-center gap-3 text-sm">
          {stats.orphanedSessions > 0 && (
            <button
              onClick={() => setOrphanFilter(f => (f === 'sessions' ? 'none' : 'sessions'))}
              aria-pressed={orphanFilter === 'sessions'}
              className={`px-3 py-1 rounded border transition-colors ${
                orphanFilter === 'sessions'
                  ? 'bg-amber-600/60 border-amber-500 text-white'
                  : 'bg-amber-900/30 border-amber-800 text-amber-300 hover:bg-amber-900/50'
              }`}
              title={orphanFilter === 'sessions' ? 'Showing only orphaned sessions — click to reset' : 'Show only orphaned sessions'}
            >
              ⚠️ {stats.orphanedSessions} orphaned sessions
            </button>
          )}
          {stats.orphanedDocuments > 0 && (
            <button
              onClick={() => setOrphanFilter(f => (f === 'documents' ? 'none' : 'documents'))}
              aria-pressed={orphanFilter === 'documents'}
              className={`px-3 py-1 rounded border transition-colors ${
                orphanFilter === 'documents'
                  ? 'bg-amber-600/60 border-amber-500 text-white'
                  : 'bg-amber-900/30 border-amber-800 text-amber-300 hover:bg-amber-900/50'
              }`}
              title={orphanFilter === 'documents' ? 'Showing only orphaned documents — click to reset' : 'Show only orphaned documents'}
            >
              ⚠️ {stats.orphanedDocuments} orphaned documents
            </button>
          )}
          {orphanFilter !== 'none' && (
            <button
              onClick={() => setOrphanFilter('none')}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              show all
            </button>
          )}
        </div>
      )}
    </>
  );

  // P-034: publish the controls (with the stats line the removed header used
  // to carry) to the host toolbar. Primitive deps only — a host re-render
  // never re-fires this, so no update loops.
  useEffect(() => {
    if (!onExternalControls) return;
    onExternalControls(
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-xs text-zinc-400 whitespace-nowrap">
          {stats.totalProjects} Projects • {stats.totalSessions} Sessions • {stats.totalDocuments} Documents
        </span>
        <span className="h-4 w-px bg-zinc-700 shrink-0" />
        {controlsContent}
      </div>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onExternalControls, stats, viewerSessionId, showProjects, showSessions, showDocuments, showPrompts, showCheckpoints, showEvents, impVisible, impVersions, dataErrors, graphPrompts, searchQuery, layoutMode, sessionMode, orphanFilter, onSessionModeChange, autoEngine, scoreboardOn, treeOrient, autoResult.reason, auditOn]);

  // Filter nodes based on toggle state
  const filteredNodes = useMemo(() => {
    const orphanIdSet =
      orphanFilter === 'sessions'
        ? new Set(orphanSessionIds)
        : orphanFilter === 'documents'
        ? new Set(orphanDocumentIds)
        : null;

    const q = searchQuery.trim().toLowerCase();
    const matchSet = new Set<string>();
    if (q) {
      // P-055.2: search the LIVE node set — `initialNodes` is only the base
      // data layer, so prompt-family cards (raw/improvised/ticket) never
      // reached the haystack through it.
      nodes.forEach(n => {
        const hay =
          n.type === 'project'
            ? `${n.data.project.project_name} ${n.data.project.project_id}`
            : n.type === 'session'
            ? `${n.data.session.name} ${n.data.session.display_id}`
            : n.type === 'prompt' || n.type === 'improvised'
            ? `${n.data.title || ''} ${n.data.text || ''}`
            : n.type === 'ticket'
            ? `${n.data.title || ''} ${n.data.text || ''} ${n.data.status || ''} ${n.data.priority || ''}`
            : (n.data.documents || [])
                .map((d: { title: string; doc_type: string }) => `${d.title} ${d.doc_type}`)
                .join(' ');
        if (hay.toLowerCase().includes(q)) matchSet.add(n.id);
      });
    }

    // Bridge emphasis (T-INT-02): ring the focused selection like a search hit
    const highlightSet = new Set(highlightIds || []);
    // P-050: current-location glow targets
    const locateSet = locateIds.length > 0 ? new Set(locateIds) : null;
    // T-MSW-03: with a PROJECT focused, every other project block sits at 25%
    // opacity (hover restores 100% inside ProjectNode).
    const projectFocusActive = (highlightIds || []).some(id => id.startsWith('project-'));

    return nodes
      .filter(node => {
        if (node.type === 'project' && !showProjects) return false;
        if (node.type === 'session' && !showSessions) return false;
        if (node.type === 'doclist' && !showDocuments) return false;
        if (node.type === 'projectdoclist' && !showDocuments) return false;
        // P-051: prompt blocks follow their own toggle (default on)
        if (node.type === 'prompt' && !showPrompts) return false;
        // P-055.2: improvised versions + tickets ride the prompt switch, and
        // every improvised version keeps its own Show switch (missing key =
        // shown). They fall through to the orphan rule below like prompts do.
        if (node.type === 'improvised') {
          if (!showPrompts) return false;
          if (impVisible[String(node.data?.version ?? '')] === false) return false;
        }
        if (node.type === 'ticket' && !showPrompts) return false;
        // P-055.1.3: boundary-layer members get their own switches
        if (node.type === 'checkpoint' && !showCheckpoints) return false;
        if (node.type === 'event' && !showEvents) return false;
        // P-055.2: boundary containers only exist for groups whose members
        // are visible (presentIds mirrors these rules) — always render them
        // and never let the orphan prefix-strip touch `bnd-*` ids.
        if (node.type === 'boundary') return true;
        // Document viewer nodes always render when open (independent of docs toggle)
        if (node.type === 'docviewer') return true;
        // Orphan-only mode: keep only the orphaned entities themselves
        if (orphanIdSet && !orphanIdSet.has(node.id.replace(/^(session|doclist)-/, ''))) return false;
        return true;
      })
      .map(node => {
        let next = node;
        if ((q && matchSet.has(node.id)) || highlightSet.has(node.id)) {
          next = { ...next, data: { ...next.data, matched: true } };
        }
        if (projectFocusActive && next.type === 'project' && !highlightSet.has(node.id)) {
          next = { ...next, data: { ...next.data, dimmed: true } };
        }
        // P-038 Phase 1: selected card glow (reference .selected state)
        if (selectedNode && node.id === selectedNode.id) {
          next = { ...next, data: { ...next.data, selected: true } };
        }
        // P-050: locate glow — cyan breathing halo on the current location
        if (locateSet && locateSet.has(node.id)) {
          next = { ...next, data: { ...next.data, located: true } };
        }
        return next;
      });
  }, [nodes, showProjects, showSessions, showDocuments, showPrompts, showCheckpoints, showEvents, impVisible, orphanFilter, orphanSessionIds, orphanDocumentIds, searchQuery, highlightIds, selectedNode, locateIds]);

  const filteredEdges = useMemo(() => {
    // Only show edges where both source and target nodes are visible
    const visibleNodeIds = new Set(filteredNodes.map(n => n.id));

    // Effective highlight = bridge focus ∪ graph click selection.
    // ROOT CAUSE of dark doc edges: project focus only put `project-*` in hl,
    // so session→doclist edges were never "incident" and stayed at 0.15.
    const hl = new Set<string>(highlightIds || []);
    if (selectedNode) {
      hl.add(selectedNode.id);
      if (selectedNode.type === 'project') {
        const pid = selectedNode.data?.project?.project_id;
        hl.add(`pdoclist-${pid}`);
        for (const n of nodes) {
          if (n.type === 'session' && (n.data?.session?.project_id || '') === pid) {
            const sid = n.data.session.session_id || n.data.session.id;
            hl.add(n.id);
            hl.add(`doclist-${sid}`);
          }
        }
      }
    }
    const focusActive = hl.size > 0;
    if (!focusActive) return edges;

    // session_id → project_id (from session nodes) so project focus can
    // mark that project's session/doclist edges as incident (opacity 100).
    const sessionProject = new Map<string, string>();
    for (const n of nodes) {
      if (n.type === 'session' && n.data?.session) {
        const sid = String(n.data.session.session_id || n.data.session.id || '');
        sessionProject.set(sid, n.data.session.project_id || '');
      }
    }

    const related = (id: string): boolean => {
      if (hl.has(id)) return true;
      const pm = /^pdoclist-(.+)$/.exec(id);
      if (pm) return hl.has(`project-${pm[1]}`) || hl.has(`pdoclist-${pm[1]}`);
      const m = /^(doclist|session)-(.+)$/.exec(id);
      if (m) {
        const sid = m[2];
        if (hl.has(`session-${sid}`) || hl.has(`doclist-${sid}`)) return true;
        // Project focus → every session/doclist under a highlighted project
        const pid = sessionProject.get(sid);
        if (pid && hl.has(`project-${pid}`)) return true;
      }
      const projM = /^project-(.+)$/.exec(id);
      if (projM && hl.has(`project-${projM[1]}`)) return true;
      return false;
    };

    return edges
      .filter(edge => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target))
      .map(edge => {
        const incident = related(edge.source) || related(edge.target);
        const baseStyle = { ...(edge.style || {}), opacity: 1 };
        if (edge.target.startsWith('doclist-') || edge.source.startsWith('doclist-') || edge.target.startsWith('pdoclist-') || edge.source.startsWith('pdoclist-')) {
          const isProject = edge.target.startsWith('pdoclist-') || edge.source.startsWith('pdoclist-');
          baseStyle.stroke = baseStyle.stroke || (isProject ? '#c084fc' : '#10b981');
          baseStyle.strokeWidth = baseStyle.strokeWidth || 1.5;
        }
        return incident
          ? {
              ...edge,
              style: {
                ...baseStyle,
                opacity: 1,
                strokeWidth: Math.max(2.6, Number(baseStyle.strokeWidth) || 1.5),
              },
            }
          : { ...edge, style: { ...baseStyle, opacity: 0.15 } };
      });
  }, [edges, filteredNodes, highlightIds, selectedNode, nodes]);

  const onNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
    // T-MSW-02: clicking a project BLOCK also locks the bridge focus so that
    // project's sessions open (same behavior as clicking it in the list).
    if (node.type === 'project' && onProjectFocus) {
      const projectId = node.data?.project?.project_id || node.id.replace(/^project-/, '');
      onProjectFocus(projectId);
    }
  }, [onProjectFocus]);

  // ESC: first press clears selection, second closes (overlay only —
  // embedded graphs live inside host modals that own their ESC semantics).
  useEffect(() => {
    if (variant !== 'overlay') return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSelectedNode(prev => {
        if (prev) return null;
        onClose();
        return prev;
      });
      // Close document viewer node first if open
      setDocViewer(prev => {
        if (prev) {
          onClose();
          return null;
        }
        return prev;
      });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [variant, onClose]);

  // Navigate away from the graph; only overlay mode owns closing the layer
  const handleNavigateAway = useCallback((navigate: () => void) => {
    navigate();
    if (variant === 'overlay') onClose();
  }, [variant, onClose]);

  const onNodeDoubleClick = useCallback((_event: React.MouseEvent, node: Node) => {
    if (node.data.onNavigate) {
      handleNavigateAway(node.data.onNavigate);
    }
  }, [handleNavigateAway]);

  const isEmpty = initialNodes.length === 0;
  const filterKey = `${showProjects}-${showSessions}-${showDocuments}`;

  if (loading || isEmpty) {
    const isEmbedded = variant === 'embedded';
    return (
      <div
        className={`${
          isEmbedded ? 'relative h-full w-full' : 'fixed inset-0 z-50'
        } bg-zinc-950 flex items-center justify-center`}
      >
        {loading ? (
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-zinc-700 border-t-purple-500 rounded-full animate-spin" />
            <span className="text-sm text-zinc-400">Loading graph data…</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center px-6">
            <Network className="w-10 h-10 text-zinc-700" />
            <div className="text-sm font-medium text-zinc-300">Nothing to visualize</div>
            <div className="text-xs text-zinc-500 max-w-xs">
              No projects, sessions or documents matched. Adjust the filters or load data first.
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        variant === 'overlay'
          ? 'fixed inset-0 z-50 bg-zinc-950 flex flex-col'
          : 'relative h-full w-full bg-zinc-950 flex flex-col overflow-hidden'
      }
    >
      {/* Header — hidden entirely when controls are published to the Toolbar */}
      {!hideHeader && !onExternalControls && (
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900">
          <div>
            <h2 className="text-xl font-semibold text-zinc-100 flex items-center gap-2">
              📊 Relationship Graph
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              {stats.totalProjects} Projects • {stats.totalSessions} Sessions • {stats.totalDocuments} Documents
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-zinc-800 rounded transition-colors"
            title="Close"
            aria-label="Close graph"
          >
            <X className="w-5 h-5 text-zinc-400" />
          </button>
        </div>
      )}

      {/* Controls Bar — hidden when published to the top Toolbar (P-034) */}
      {!onExternalControls && (
        <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800 bg-zinc-900/50">
          {controlsContent}
        </div>
      )}

      {/* Graph Canvas */}
      <div ref={canvasRef} className={`flex-1 relative min-h-0 ${lodLow ? 'graph-lod' : ''}`}>
        {/* key forces a remount (and thus fitView) when the visible node set
            changes shape — otherwise the viewport stays zoomed into empty space */}
        <ReactFlow
          key={filterKey}
          nodes={filteredNodes}
          edges={filteredEdges}
          edgeTypes={edgeTypes}
          noWheelClassName="rf-no-wheel"
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          onNodeDoubleClick={onNodeDoubleClick}
          onInit={(instance) => {
            rfInstanceRef.current = instance;
          }}
          // P-038 Phase 2: semantic-zoom LOD + reference zoom clamps
          onMove={(_e, vp) => setLodLow(vp.zoom < 0.45)}
          nodeTypes={nodeTypes}
          connectionMode={ConnectionMode.Loose}
          fitView
          fitViewOptions={{ minZoom: 0.1, maxZoom: 1.1, padding: 0.15 }}
          minZoom={0.1}
          maxZoom={2.4}
          attributionPosition="bottom-left"
          className="bg-zinc-950"
        >
          <Background color="#27272a" gap={16} />
          <Controls className="bg-zinc-900 border-zinc-800" />
          <MiniMap
            // T-INT-03: reactflow 11.11.4 defaults pannable/zoomable to FALSE
            // (static thumbnail). Enable real navigation: mouse-drag pans the
            // viewport, wheel/scroll zooms smoothly (zoomStep 2 ≈ 24%/notch
            // instead of the default 10 ≈ 4x jump), and click/tap jumps the
            // viewport to that spot. Touch-DRAG panning is library-limited to
            // mousemove events — touch users navigate via tap-jump + pinch on
            // the main canvas.
            pannable
            zoomable
            zoomStep={2}
            onClick={(_event, position) => {
              const instance = rfInstanceRef.current;
              if (instance) {
                instance.setCenter(position.x, position.y, {
                  zoom: instance.getZoom(),
                  duration: 250,
                });
              }
            }}
            ariaLabel="Mini map — drag to pan, scroll to zoom, click or tap to jump"
            nodeColor={(node) => {
              // P-038: reference palette (matches card border tints)
              if (node.type === 'project') return '#a855f7';
              if (node.type === 'session') return '#818cf8';
              if (node.type === 'doclist') return '#10b981';
              if (node.type === 'projectdoclist') return '#c084fc';
              if (node.type === 'checkpoint') return '#f59e0b';
              if (node.type === 'event') return '#fb923c';
              // P-055.2: boundary containers + prompt-family families
              if (node.type === 'boundary') return '#3f3f46';
              if (node.type === 'improvised') return '#8b5cf6';
              if (node.type === 'ticket') return '#f472b6';
              if (node.type === 'prompt') return '#14b8a6';
              return '#27272a';
            }}
            maskColor="rgba(0, 0, 0, 0.6)"
            className="bg-zinc-900 border border-zinc-800"
          />
        </ReactFlow>

        {/* P-052.2: floating Locate — BOTTOM centre; frames the prompts +
            their connected nodes (glow on the prompt hubs) */}
        <button
          onClick={handleLocate}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-cyan-700/60 bg-zinc-900/95 shadow-xl font-mono text-[10px] text-cyan-300 hover:bg-zinc-800 hover:text-cyan-200 transition-colors"
          title="Zoom to the prompts and everything connected to them (what happened after each prompt)"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          Locate
        </button>

        {/* P-052.3: floating cycle-stats icons — button opens the stat card */}
        {cycleStats && (
          <>
            <button
              onClick={() => setCycleStatsOpen(v => !v)}
              className={`absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border shadow-xl font-mono text-[10px] transition-colors ${
                cycleStatsOpen
                  ? 'border-teal-500 bg-teal-500/15 text-teal-200'
                  : 'border-teal-700/60 bg-zinc-900/95 text-teal-300 hover:bg-zinc-800 hover:text-teal-200'
              }`}
              title="Cycle stats"
              aria-pressed={cycleStatsOpen}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cycleStatsOpen ? 'animate-spin' : ''}`} />
              C{cycleStats.cycle}/5
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
            </button>
            {cycleStatsOpen && (
              <div className="absolute top-12 right-2 z-20 w-56 rounded-md border border-zinc-700 bg-zinc-900/95 shadow-xl p-2.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[10px] text-teal-300 tracking-wide">CYCLE STATS</span>
                  <button
                    onClick={() => setCycleStatsOpen(false)}
                    className="text-zinc-500 hover:text-zinc-200 text-xs"
                    title="Close"
                  >
                    ✕
                  </button>
                </div>
                {/* cycle progress */}
                <div className="mb-2">
                  <div className="flex items-center justify-between text-[10px] mb-1">
                    <span className="text-zinc-400 flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 text-teal-300" /> Cycle
                    </span>
                    <span className="text-teal-300 font-mono">{cycleStats.cycle}/5</span>
                  </div>
                  <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, (cycleStats.cycle / 5) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <StatRow icon={Activity} label="Total prompts" value={cycleStats.total} color="text-emerald-400" />
                  <StatRow icon={Network} label="Prompts on canvas" value={graphPrompts?.length ?? 0} color="text-teal-300" />
                  <StatRow icon={GitBranch} label="Checkpoints" value={engineStats.cpCount} color="text-amber-400" />
                  <StatRow icon={Share2} label="Events" value={engineStats.evCount} color="text-orange-400" />
                  {cycleStats.phase && (
                    <StatRow icon={Layers} label="Phase" value={cycleStats.phase} color="text-zinc-300" />
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* P-038 Phase 5: geometric audit HUD (overlap count swaps emerald↔rose).
            P-050 floating-UI tiers: HUD cluster (audit/scoreboard/Locate) z-20
            → side panels (detail card) z-30 → full overlays z-40. */}
        {audit && (
          <div className="absolute top-2 left-2 z-20 flex items-center gap-3 px-3 py-1.5 rounded-md border border-zinc-700 bg-zinc-900/95 shadow-xl font-mono text-[10px] pointer-events-none">
            <span className={audit.overlaps > 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
              {audit.overlaps > 0 ? `${audit.overlaps} OVERLAP` : 'NO OVERLAP'}
            </span>
            <span className="text-zinc-400">gap {audit.minGap.toFixed(0)}px</span>
            <span className="text-zinc-500">{audit.ms.toFixed(1)}ms</span>
            <span className="text-zinc-500">{audit.nodes}N · {audit.edges}E</span>
          </div>
        )}

        {/* P-038 Phase 3d: engine scoreboard + AUTO reason (reference
            renderScoreboard / updateEngineHUD) — click a row to override */}
        {(scoreboardOn || autoEngine) && (
          <div className="absolute top-12 left-2 z-20 w-60 rounded-md border border-zinc-700 bg-zinc-900/95 shadow-xl p-2">
            <div className="flex items-center justify-between mb-1.5 px-1 gap-2">
              <span className="font-mono text-[10px] text-zinc-300 break-words">
                {ENGINE_META[layoutMode].name}
                <span className={autoEngine ? 'text-purple-300' : 'text-zinc-500'}>
                  {' · '}
                  {autoEngine ? autoResult.reason : 'Manual Override'}
                </span>
              </span>
              <span
                className={`font-mono text-[9px] px-1.5 py-0.5 rounded border shrink-0 ${
                  autoEngine
                    ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}
              >
                {autoEngine ? 'AUTO' : 'MANUAL'}
              </span>
            </div>
            {(Object.keys(autoResult.scores) as EngineId[])
              .slice()
              .sort((a, b) => autoResult.scores[b] - autoResult.scores[a])
              .map(id => {
                const active = layoutMode === id;
                const score = autoResult.scores[id];
                return (
                  <button
                    key={id}
                    onClick={() => {
                      setAutoEngine(false);
                      setLayoutMode(id);
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded border transition mb-1 ${
                      active
                        ? 'bg-purple-500/15 border-purple-500/45 text-white'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                    }`}
                    title={ENGINE_META[id].hint}
                  >
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-medium">{ENGINE_META[id].name}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          active ? 'text-purple-300 font-semibold' : 'text-zinc-500'
                        }`}
                      >
                        {score}%
                      </span>
                    </div>
                    <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          active ? 'bg-purple-500' : 'bg-zinc-600'
                        }`}
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </button>
                );
              })}
          </div>
        )}

        {/* Selected Node Detail Panel */}
        {selectedNode && (
          <div className="absolute top-4 right-4 w-80 max-w-[calc(100%-2rem)] bg-zinc-900 border border-zinc-800 rounded-lg shadow-2xl p-4 z-30">
            <div className="flex items-start justify-between mb-3">
              <div>
                <div className="text-xs text-zinc-500 uppercase">{selectedNode.type}</div>
                <div className="text-sm font-semibold text-zinc-100 mt-1">
                  {selectedNode.type === 'project' && selectedNode.data.project.project_name}
                  {selectedNode.type === 'session' && selectedNode.data.session.name}
                </div>
              </div>
              <button
                onClick={() => setSelectedNode(null)}
                className="p-1 hover:bg-zinc-800 rounded transition-colors"
              >
                <X className="w-4 h-4 text-zinc-400" />
              </button>
            </div>

            <div className="space-y-2 text-sm">
              {selectedNode.type === 'project' && (
                <>
                  <div className="flex justify-between text-zinc-400">
                    <span>Sessions:</span>
                    <span className="text-zinc-200">{selectedNode.data.sessionCount}</span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Documents:</span>
                    <span className="text-zinc-200">{selectedNode.data.documentCount}</span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-2 font-mono break-all">
                    {selectedNode.data.project.project_path}
                  </div>
                </>
              )}

              {selectedNode.type === 'session' && (
                <>
                  <div className="flex justify-between text-zinc-400">
                    <span>Display ID:</span>
                    <span className="text-zinc-200 font-mono">{selectedNode.data.session.display_id}</span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Documents:</span>
                    <span className="text-zinc-200">{selectedNode.data.documentCount}</span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-2">
                    {formatDateOnly(selectedNode.data.session.created_at)}
                  </div>
                </>
              )}

              {/* P-044: checkpoint stats — memories / decisions / learnings */}
              {selectedNode.type === 'checkpoint' && (() => {
                const cp = selectedNode.data.checkpoint || {};
                const count = (v: any) => {
                  let p = v;
                  if (typeof p === 'string') {
                    try { p = JSON.parse(p || '[]'); } catch { p = []; }
                  }
                  return Array.isArray(p) ? p.length : 0;
                };
                const stats = [
                  { label: 'memories', value: count(cp.learned_memories), color: 'text-blue-300' },
                  { label: 'decisions', value: count(cp.decisions), color: 'text-orange-300' },
                  { label: 'learnings', value: count(cp.findings), color: 'text-yellow-300' },
                ];
                return (
                  <>
                    <div className="flex justify-between text-zinc-400">
                      <span>Checkpoint ID:</span>
                      <span className="text-zinc-200 font-mono break-all ml-2" title={selectedNode.data.checkpointId}>
                        {selectedNode.data.checkpointId}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 mt-3">
                      {stats.map(s => (
                        <div key={s.label} className="bg-zinc-950/60 border border-zinc-800 rounded-md py-1.5 flex flex-col items-center">
                          <span className={`text-sm font-bold font-mono ${s.color}`}>{s.value}</span>
                          <span className="text-[9px] uppercase tracking-wide text-zinc-500">{s.label}</span>
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}

              {/* P-044: event summary — files changed feeds the shared detail */}
              {selectedNode.type === 'event' && (() => {
                const d = selectedNode.data.eventData || {};
                let content: any = d.content;
                if (typeof content === 'string') {
                  try { content = JSON.parse(content); } catch { content = null; }
                }
                const files = content?.data?.files || d.files;
                const fileCount = Array.isArray(files) ? files.length : 0;
                return (
                  <>
                    <div className="text-zinc-200 text-sm font-medium leading-snug">
                      {selectedNode.data.title}
                    </div>
                    <div className="flex justify-between text-zinc-400 mt-2">
                      <span>Time:</span>
                      <span className="text-zinc-200 font-mono text-xs">
                        {formatDateOnly(selectedNode.data.timestamp)}
                      </span>
                    </div>
                    {fileCount > 0 && (
                      <div className="flex justify-between text-zinc-400">
                        <span>Files changed:</span>
                        <span className="text-cyan-300 font-mono">{fileCount}</span>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* P-051: prompt summary — full raw text lives in the detail
                  overlay (TimelineEventDetail prompt section) */}
              {selectedNode.type === 'prompt' && (() => {
                const d = selectedNode.data.promptData || {};
                const status = d.status || d.processing_status;
                return (
                  <>
                    <div className="text-teal-300 text-sm font-medium leading-snug break-words">
                      {selectedNode.data.title} · Prompt
                    </div>
                    <div className="flex justify-between text-zinc-400 mt-2">
                      <span>Time:</span>
                      <span className="text-zinc-200 font-mono text-xs">
                        {formatDateOnly(selectedNode.data.timestamp)}
                      </span>
                    </div>
                    {status && (
                      <div className="flex justify-between text-zinc-400">
                        <span>Status:</span>
                        <span className="text-teal-300 font-mono text-xs">{status}</span>
                      </div>
                    )}
                    <div className="mt-3 text-zinc-300 text-xs leading-relaxed whitespace-pre-wrap break-words">
                      {String(d.raw_text || selectedNode.data.text || '')}
                    </div>
                  </>
                );
              })()}
            </div>

            <button
              onClick={() => {
                if (selectedNode.type === 'checkpoint') {
                  const cp = selectedNode.data.checkpoint;
                  setDetailEvent({
                    type: 'checkpoint',
                    timestamp: cp?.created_at || new Date().toISOString(),
                    data: cp || {
                      checkpoint_id: selectedNode.data.checkpointId,
                      title: selectedNode.data.title,
                    },
                  });
                } else if (selectedNode.type === 'event') {
                  setDetailEvent({
                    type: selectedNode.data.eventType === 'dev_event' ? 'dev_event' : 'event',
                    timestamp: selectedNode.data.timestamp,
                    data: selectedNode.data.eventData || { title: selectedNode.data.title },
                  });
                } else if (selectedNode.type === 'prompt') {
                  // P-051: reuse the shared prompt detail (full raw text, badges)
                  setDetailEvent({
                    type: 'prompt',
                    timestamp: selectedNode.data.timestamp,
                    data: selectedNode.data.promptData || { title: selectedNode.data.title },
                  });
                } else if (selectedNode.data.onNavigate) {
                  handleNavigateAway(selectedNode.data.onNavigate);
                }
              }}
              className="w-full mt-4 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm font-medium transition-colors"
            >
              View Details
            </button>
          </div>
        )}

        {/* Document viewer node is the selection UI — no floating top-right card */}

        {/* P-044: shared timeline detail overlay (checkpoint / event nodes) */}
        {detailEvent && (
          <div
            className="absolute inset-0 z-40 bg-zinc-950/90 flex justify-end"
            onClick={() => setDetailEvent(null)}
          >
            <div
              className="w-full sm:w-[560px] max-w-full h-full bg-zinc-900 border-l border-zinc-800 shadow-2xl flex flex-col"
              onClick={e => e.stopPropagation()}
            >
              <TimelineEventDetail event={detailEvent} onClose={() => setDetailEvent(null)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
