# Evolution Lens Relationship Graph — Problem Statement & Design Spec

> Status: implemented (P-050 … P-059) · Target: `SessionEvolutionFullView` evolution lens
> Owner session: CA024 · Last revised: 2026-12-13 (P-058/P-059)

---

## 1. Problem statement

### 1.1 What the lens must show

The evolution lens renders the *entire history of a control session* — every prompt,
its improvised versions, its tickets, every checkpoint, every checkpoint event, every
generated document — as one explorable graph. The user must be able to answer, at a
glance:

- Which prompts belong to which checkpoint / cycle?
- What did each prompt evolve into (improvised versions, tickets)?
- What happened inside each checkpoint (events, documents)?
- Where am I now (newest checkpoint/event glow)?

### 1.2 What kept going wrong

Audits against the geometry contract kept failing. The worst run reported
**`{88 OVERLAP gap -134px, 146 nodes, 75 edges}`** — 88 card pairs interpenetrating,
the deepest by 134 px. Root causes (P-058 trace):

| # | Root cause | Where |
|---|---|---|
| 1 | Boundary separation treated **full containment** between non-ancestor roster entries as legal nesting. The roster holds only top-level groups + free cards, so containment is *never* legal — a pushed group could land inside a third group (or a stray card be swallowed by a boundary) and pass straight through. | `layout/boundaries.ts` (`partiallyOverlaps` exemption) |
| 2 | Checkpoint prompt slots advanced by `promptH + 16`, ignoring the **improvised column below** each prompt and the **ticket stack to its right** — the next prompt in the column landed on top of them. | `buildCheckpointBlocks` |
| 3 | The ticket column crossed the checkpoint card: prompt at `cpX − PROMPT_W − 72` put the ticket stack's right edge at `cpX + 204` vs. a 200 px card. | `buildCheckpointBlocks` vertical / lane-right |
| 4 | `lane-bottom` pitch was checkpoint-sized (`CP_W + GAP + 36`), too narrow for the `[prompt | tickets]` unit — one checkpoint's tickets landed inside the next checkpoint's prompt column. | `buildCheckpointBlocks` lane-bottom |
| 5 | Document lists sat **beside their session** (base layout) but bucketed into checkpoint boundaries — producing giant boundary rects *and* violating the two-sided principle. | `buildCheckpointBlocks` + node compose |
| 6 | The lens-content solver ran only 80 greedy iterations over ~146 nodes after placement; residual overlaps survived. | `RelationshipGraph.tsx` (lensContent) |

### 1.3 The design principle (P-059)

> **The checkpoint card is the MIDDLE DIVIDER of its group.**
> `{prompts, tickets} | checkpoint | {events, documents}` — on every layout axis.

- **vertical** — prompts + tickets left of the card; events + documents right.
- **lane-right** — prompts + tickets left of the card; events + documents right.
- **lane-bottom** — prompts + tickets above the card; events + documents below.
- **spiral** — prompts ring the *outside*; events + documents form the inner ring;
  the card sits radially in the middle.

Assessment: **yes, this is the better principle.** It is the only rule that makes
*reading order* consistent across all four placements (input → checkpoint → output),
it is what users already infer from the timeline, and it collapses rules 3–5 above
into one invariant the solver and tests can check directly.

---

## 2. System overview

```
displayNodes (engine output)
   └─> buildCheckpointBlocks(checkpoints, events, baseNodes, placement,
                             prompts, {improvised, tickets})
          ├─ groups prompts by checkpoint (bucketOf: newest doc/cp rule)
          ├─ places per placement: vertical | lane-right | lane-bottom | spiral
          ├─ repositions doclists onto their checkpoint's events side (dlPos)
          └─ returns { nodes, cp/ev/pr cards, edges (cp chain + group flow) }
   └─> resolveCollisionsAABB(nodes, nodeSize, gap 24, 80 iters)
   └─> markLatestNodes (breathing glow on newest cp/event)
lensContent = [ ...base-with-dlPos, ...cpNodes, ...evNodes, ...prNodes,
                ...improvised (below prompt), ...tickets (right of prompt) ]
   └─> resolveCollisionsAABB(..., 24, 240 iters)          ← P-058
   └─> presentIds = ids of final nodes
   └─> buildLensGroups → buildBoundaryLayers               ← P-058 intersects fix
   └─> layoutContent (audit input; boundaries excluded)
   └─> evaluateGeometricAudit(layoutContent, nodeSize, finalEdges.length)
        [behind `auditOn` flag, default off]
```

## 3. Node inventory & sizes

| Type | Size (px) | Notes |
|---|---|---|
| `project` | 220 × 170 | lens root |
| `session` | 180 × 135 | one per session in scope |
| `checkpoint` | 200 × 110 | the divider card |
| `event` | 170 × 64 | grid (2-col) inside its checkpoint |
| `prompt` | 240 × `max(58, 36 + lines·14)` | `PROMPT_W = 240`, chars/line = 38 |
| `improvised` | 240 × same estimate | hangs **below** its prompt (starts +36) |
| `ticket` | 240 × `max(54, 34 + lines·14)` | stack **right** of its prompt (+36) |
| `doclist` | 270 × row-dependent | repositioned to events side (P-059) |
| `boundary` | padded content rect | cycle / checkpoint levels; `level` in `data` |

`nodeSize(n)` in `RelationshipGraph.tsx` is the single source of truth for the
pipeline; tests mirror it (`sizeOf` in `engines.test.ts`).

## 4. Edges (P-060 wiring model)

Two connection systems, no others:

1. **Cross-group chain** — `checkpoint(1) → checkpoint(2) → … → checkpoint(n)`
   (`chainEdges`, orange, arrowheaded): **top→down** on vertical axes
   (vertical / lane-right), **left→right** on lane-bottom, along the spiral in
   spider mode. The session anchors into `checkpoint(1)` (`anchorEdges`).
   The old teal prompt spine (`session → P1 → P2 → …`, P-052.1) was removed —
   it duplicated this chain diagonally across both axes.
2. **Group flow** — `prompt → io → tickets → checkpoint → dev event`
   (`prEdges` / `evEdges`, teal dash + teal arrows for prompt-side hops,
   orange dash + orange arrow for the event hop):
   - `prompt →` each improvised version (fan, sorted by iterationNo);
   - improvised versions → tickets (clamp-zip; tickets come straight from the
     prompt when a prompt has no versions);
   - last populated stage → checkpoint (a prompt with no extras keeps the
     direct `prompt → checkpoint` wire);
   - `checkpoint →` each dev event (direction **reversed** in P-060 — was
     `event → checkpoint`).

   On horizontal axes this flow reads **left→right** (prompt column → ticket
   stack → card → event grid); on lane-bottom it naturally runs top→down with
   the lane.

Every flow hop carries an arrowhead so direction is visible; edge handles are
re-attached against final post-solver positions (`finalEdges`) because the
io/ticket nodes only exist after `lensContent`. Edge count is reported into
the audit (`finalEdges.length`).

## 5. Layout pipeline contracts

1. **Placement** (`CpPlacement`) picks the axis: `vertical`, `lane-right`,
   `lane-bottom`, `spiral` (from `layoutMode` + viewport aspect; default `tree` →
   vertical / lane-right depending on `vp.ar ≥ 1.65`).
2. **Prompt slot reserve** (P-058 `reserveOf`): each prompt's vertical slot keeps
   `max(prH + 16, improvised column + 24, ticket stack + 24)` — the next prompt can
   never land on a prompt's extras.
3. **Prompt x** (P-059): `cpX − PROMPT_W·2 − 108` so the ticket stack
   (`prompt.x + PROMPT_W + 36`, width `PROMPT_W`) ends ≥ 24 px clear of the card.
4. **lane-bottom pitch** (P-058): `max(CP_W + GAP + 36, PROMPT_W·2 + 36 + 40)`,
   unit centered on the card.
5. **Doclists** (P-059): bucketed by newest-document timestamp (same `bucketOf`
   rule as boundaries), then placed on **their checkpoint's events side** per
   placement (vertical: below event grid at `cpX + CP_W + 72`; lane-right: right of
   the event stack; lane-bottom: below events, card-centered; spiral: inner side at
   `r = evR + 100 + h/2`). Their extent feeds the chain advance.
6. **Solvers**: `resolveCollisionsAABB(..., gap 24)` — 80 iters after placement,
   **240 iters** for the final lens-content pass (P-058).

## 6. Boundary hierarchy

- `buildLensGroups` buckets every present card into **cycle** → **checkpoint**
  groups (plus free singles) using the newest-timestamp rule.
- `buildBoundaryLayers` emits nested `boundary` rects (`BOUNDARY_PAD_X/TOP/BOTTOM`,
  `SEPARATE_GAP = 24`), then runs a separation pass:
  - **P-058 rule**: any intersection between two *roster* entries (top-level groups
    + free cards) is a conflict — including full containment, which is never legal
    for non-ancestor roster entries. `partiallyOverlaps` was deleted; the ancestor
    guard remains as defense-in-depth (true nesting never reaches the pass because
    children are not roster entries).
  - Pop-out push resolves conflicts iteratively; `MAX_SEPARATE_STEPS = 2000`
    (raised from 600 — containment now counts, ~35 roster entries in the lens).

## 7. Audit contract

`evaluateGeometricAudit(nodes, sizeOf, edgeCount)` (behind `auditOn`):

- **overlap**: any pair of content rects (boundaries excluded) with
  intersection depth > 0 → count + worst `gap` (negative = penetration);
- **minGap**: least edge-to-edge clearance among near misses;
- **PASS** requires 0 overlaps and ≥ 24 px clearance.

Known-good baseline after P-058: **0 overlaps** on the shipped data set.

## 8. Test coverage (acceptance)

`layout/engines.test.ts`:

- **P-058** — containment is never legal:
  - checkpoint group fully inside a cycle group → pushed back out, audit clean;
  - stray session swallowed by a boundary → shoved out, audit clean.
- **P-059** — two-sided layout:
  - vertical: prompt+ticket column ends ≥ 24 px clear of the card; slot reserve
    ≥ ticket-stack height;
  - vertical: doc list repositioned to the events side (right of + below card);
  - lane-bottom: `[prompt | tickets]` unit of checkpoint *i* never reaches the
    prompt column of checkpoint *i+1*.

## 9. Open questions / future work

- Drag-follow: boundaries do not follow card drag until recompute (accepted).
- Spiral prompts/events keep full rings (radially compliant already); if ring
  collisions appear at high counts, switch to arc-segmented rings.
- Audit is off by default (`auditOn`); consider a dev-only HUD readout.
