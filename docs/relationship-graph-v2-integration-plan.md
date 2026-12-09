# Relationship Graph v2 — Integration Plan

> **Persistence note:** This document was authored for saving via TAQWIN Document Manager
> (session CA024, doc_type `plan`) on 2026-12-09, but the Document Manager MCP server was
> unreachable (create_document timed out `-32001`, then connection closed `-32000` — consistent
> with the known Supabase Postgres NXDOMAIN outage). This local file is the fallback copy;
> migrate it to Document Manager when the server is back
> (`document_manager.create_document`, session_id CA024, doc_type plan,
> slug `relationship-graph-v2-integration-plan`).

**Source reference:** `C:\Users\syedm\Downloads\ASSETS\controlAPP\plugin\relationship_graph_v2_dynamic_viewport_auto_engine_studio.html` (2077 lines, vanilla JS + Tailwind CDN + Inter/JetBrains Mono; 3-layer renderer: debug SVG / edges SVG / DOM cards under a transformed `#world`).
**Target:** `knez-control-app/src/features/data/components/RelationshipGraph.tsx` (+ `nodes/*.tsx`) — React 19 + reactflow 11.11.4 + Tailwind zinc.
**Session:** CA024 · **Prompt:** P-036/P-037 · **Status:** ALL PHASES COMPLETE (see §5 execution log).

---

## 1. Comparison — Reference Studio vs Ours

| Dimension | Reference (studio) | Ours (reactflow) | Gap |
|---|---|---|---|
| Node types | Project 220×170, Session 180×135, DocList 190×(44+20n), Checkpoint 200×110, Event pill 170×64 rounded-full | Same 5 types, identical dims (project/session/cp/event) | Style only |
| Card style | `bg-card #18181b`, type-tinted borders (purple/55, indigo/40, emerald/45, amber/50, orange/40), r12, mono badges PROJ/DOCS/CP/EV, stats cells on `bg-surface`, footer readouts (`R:…px`, `L{depth}`, `180×135·session`) | Flat per-type fills (blue-900/40 etc.), no badges/footer readouts | Reference richer |
| Typography | Inter + JetBrains Mono for ids/numbers | Tailwind defaults, font-mono on ids only | Partial |
| Selection/hover | hover z-30; selected `0 0 0 2px #f4f4f5, 0 0 28px rgba(168,85,247,.45)`; dimmed 0.2 | ring-yellow matched; dimmed projects 0.25; no glow | Reference glow |
| Edges | Obstacle-aware router: dominant-axis anchor + midpoint samples (t=.25/.5/.75, pad 14) → quadratic Q-detour (push `halfDiag+38`) else cubic C handles `max(36,.4Δ)`; typed colors `#818cf8` / `#a855f7` dash7/5+arrow / `#10b981` dash4/4 / `#f59e0b`+arrow / `#fb923c` dash2/4; dim 0.09 / highlight 2.6px | Dominant-axis handles + step/straight; no obstacle detour; similar colors; no dim/hilight states | Reference ahead |
| Layout engines | 6: flex-flow, spider-v2, hybrid, tree (vertical+horizontal), radial-cluster, hex-packed | 2: tree (org-chart) + spider (radial) + checkpoint chain/spiral | Reference ahead |
| Spider packing | LAYER0=280, rings +160, chord-capacity `2·asin(minChord/2r)`, odd-ring half-step interleave, subtree sector reservation, multi-root orbit | golden-angle fan (capacity 5, step 80 → P-035 overlap defects) | Reference math fixes our fan |
| Collision safety | AABB solver after every layout (80 iters, pad 24px) + geometric audit | spacing-by-construction only | Reference ahead |
| Viewport | ResizeObserver → 45ms debounce → auto-rescore → re-layout → fit; fit pad 64 clamp [0.1,1.1]; wheel clamp [0.1,2.4] cursor-anchored ×1.12; semantic zoom LOD <0.45 (cards → chips) | reactflow fitView (minZoom 0.55), focusKey animated fit, RO refit-on-visible | Reference richer |
| Auto engine | 6-engine scorer on aspect ratio + density (evaluateAutoEngine) with HUD pill + scoreboard | none | New capability |
| Debug/audit | live overlap HUD (emerald↔rose, min-gap px, ms, N/E), AABB/ring/zone debug overlays | none | Reference ahead |
| Ours-keep | — | node drag, search, ESC, detail card, focus bridge w/ hierarchy list, session-mode, toolbar controls, real TAQWIN data, checkpoint tree-chain, refit-on-visible | Ours ahead |

---

## 2. Six-Phase Integration Plan

### Phase 1 — Card/visual style system
Files: `nodes/*.tsx`, `RelationshipGraph.tsx` tokens.
Adopt: type-tinted borders (purple/indigo/emerald/amber/orange at /40–55), radius 12, mono type-badges (PROJ/SESS/DOCS/CP/EV), stats grid cells on `bg-surface`, footer readouts, JetBrains Mono for ids/numbers (add font import), event → rounded-full pill, selected glow `0 0 0 2px #f4f4f5 + purple bloom`, dimmed 0.2, hover z-lift.
**Acceptance:** visual parity with reference cards; build EXIT=0 + baseline tests.

### Phase 2 — Viewport engine
Files: RelationshipGraph viewport effects.
- fit: pad 64, clamp [0.1, 1.1]; wheel/zoom clamp [0.1, 2.4] cursor-anchored factor 1.12 (reactflow `minZoom/maxZoom/zoomSpeed` + `onMove` cursor math)
- resize: extend existing ResizeObserver → 45ms debounce → auto re-fit (`autoFitOnResize` flag, default on for embedded)
- Semantic zoom LOD: `onMove` → toggle wrapper class at scale < 0.45 → hide detail bodies/badges, 2px borders, 16px titles (cards become chips)

### Phase 3 — Layout engine upgrade
New modules: `src/features/data/components/layout/`
- **3a.** AABB solver `resolveCollisionsAABB(80, pad24)` as post-pass after `displayNodes`/`finalNodes` (both modes) → guarantees P-035 acceptance (zero overlaps, ≥24px clearance)
- **3b.** Spider fan replacement: chord-capacity packing (LAYER0=280 parent clearance, ring gap 160, capacity `2·asin(minChord/2r)`, odd-ring half-step interleave, subtree sector reservation) — fixes all three P-035 fan defects
- **3c.** Tree mode: horizontal-tree variant (row when ar ≥ 1.65) + child-column spacing 460/360
- **3d. (optional)** hybrid / radial-cluster / hex engines + evaluateAutoEngine AR scorer behind an "Auto" toolbar toggle
**Acceptance:** automated bbox-scan test (sessions 1..50, checkpoints 1..100 → 0 overlaps, min gap ≥ 24px); phyllotaxis testcases re-verified.

### Phase 4 — Obstacle-aware edge router
New custom reactflow edge type. Port `computeEdgePath`: dominant-axis anchor (keep handle pass) + midpoint sampling (t=.25/.5/.75, pad 14) → Q-detour push `halfDiag+38`, else cubic C `max(36,.4Δ)`; adopt reference color/dash/arrow table + dim 0.09 / highlight 2.6px wired to focus bridge (incident edges highlighted on selection).

### Phase 5 — Geometric audit HUD
Port `evaluateGeometricAudit` + HUD badge: overlap count (emerald↔rose), min gap px, layout ms, N/E — toggleable dev overlay (fits Ctrl+Shift+D dev-tool culture); proves Phase 3 live.

### Phase 6 — Auto-engine + viewport simulator (optional, last)
Aspect-ratio engine scorer + 21:9…9:16 viewport presets as dev-only tools; only after ≥3 engines exist (post-3d).

---

## 3. Sequencing & discipline
**1 → 2 → 3a/3b (core value) → 4 → 5 → 3c/3d/6 (stretch).**
Each phase = one commit; gate = `npm run build` EXIT=0 + `npm test` at exact pre-existing baseline (4 failed files / 20 failed tests) + FullViewerContext 2/2 green.
Out of scope: replacing reactflow, node dragging (keep), flex/hex engines until requested.

## 4. Known defects this plan closes
1. Spider session-fan layer0 golden gap (n≥5, chord 160<180) → Phase 3b
2. Cross-layer step 80 < SESSION_H 135 at inner radii → Phase 3b (ring gap 160)
3. LAYER0 180 vs project card clearance (needs 253) → Phase 3b (LAYER0 280)
4. Checkpoint spiral intrusion n≥16 · event ring r=150 overlap → already fixed (bb50992)
5. No overlap guarantee at all → Phase 3a solver

---

## 5. Execution log (2026-12-09, session CA024)

| Phase | Status | Notes |
|---|---|---|
| 1 — Card style system | ✅ done | all 5 node components restyled; JetBrains Mono via index.html + index.css |
| 2 — Viewport engine | ✅ done | fit clamp [0.1,1.1], maxZoom 2.4, semantic-zoom LOD <0.45, RO 250ms debounced refit. `zoomSpeed` dropped (not a reactflow v11 prop) |
| 3a — AABB solver | ✅ done | `layout/collisionSolver.ts` `resolveCollisionsAABB(80, pad24)` post-pass, both modes |
| 3b — Spider chord packing | ✅ done | LAYER0 280, ring gap 160, θ=2asin(minChord/2r), odd-ring half-step |
| 3c — Horizontal tree | ✅ done | `layoutNodeH` (columns of ≤3 rows, child pitch `max(360, h+96)`, vertical child columns `max(460, w+96)`); auto at AR ≥ 1.65 + Auto/H/V override button |
| 3d — hybrid / cluster / hex + auto engine | ✅ done | `layout/engines.ts`: `layoutRadialCluster` (orbit + chord rings, doc-list cell chord 408 / layer 204, orphan outer ring), `layoutHexPack` (fixed hex-spiral dirs — reference's dir table emits duplicates), `evaluateAutoEngine` scorer; checkpoint lanes `lane-right` / `lane-bottom` (reference `placeCheckpointsLane`); engine cycle button + AUTO toggle + scoreboard HUD |
| 4 — Obstacle-aware edges | ✅ done | `edges/ObstacleAwareEdge.tsx`, reference color/dash/arrow table, focus dim 0.09 / highlight 2.6 |
| 5 — Geometric audit HUD | ✅ done | audit badge + Audit toggle. **Deviation:** both-axes-separated pairs report `hypot(gapX,gapY)` (true rect clearance) instead of the reference's `min()` — the reference metric under-reports clear diagonal pairs and contradicts the solver's terminal contract |
| 6 — Auto-engine + viewport simulator | ✅ done | engine scorer feeds the AUTO toggle; 21:9 / 16:9 / 1:1 / 3:4 / 9:16 aspect-frame presets (dev `<select>`, fluid default) |

**Acceptance:** `layout/engines.test.ts` bbox-scan — sessions 1/5/10/25/50 through cluster + hex, checkpoints 1/10/50/100 through lane-right + lane-bottom + vertical chain → 0 overlaps, min clearance ≥ 24px; auto-engine scorer scenario tests. Gate: `npm run build` EXIT=0, `npm test` at exact pre-existing baseline (4 failed files / 20 failed tests).

**Also fixed along the way:** `DOCLIST_SIDE_GAP` 14→24 and `DOCLIST_BELOW_GAP` 18→24 (both violated the 24px clearance contract); lane-right checkpoint pitch sized to the event stack (184, was 158 → consecutive event groups collided).
