/**
 * P-070: history planner — decides HOW the URL syncs with app state.
 *
 * Extracted as a pure function so the push/replace/none decision (the part
 * that silently breaks Back/Forward when wrong) is unit-testable without a
 * DOM or a React render.
 *
 * Rules:
 *  - firstSync   → 'replace' : the boot entry must not be pushed on top of,
 *                  or Back would land on a blank URL.
 *  - same hash    → 'none'    : nothing to do (also the popstate-restore
 *                  echo: restoring state FROM the hash rebuilds the SAME
 *                  hash, so the restore never writes history).
 *  - restoring    → 'replace' : a sparse/foreign hash gets normalized in
 *                  place — pushing here would TRUNCATE the forward stack
 *                  and make Redo unreachable.
 *  - otherwise    → 'push'    : real user navigation becomes a Back stop.
 */

export type HistoryAction = 'replace' | 'push' | 'none';

export interface HistoryPlanInput {
  /** Very first sync after mount — normalize, don't grow the stack. */
  firstSync: boolean;
  /** Inside a popstate-restore window (URL → state just applied). */
  restoring: boolean;
  /** Hash the current app state would produce. */
  builtHash: string;
  /** window.location.hash ('' when the URL has no fragment). */
  currentHash: string;
}

/** '' and '#' are the same location (location.hash is '' for a bare URL). */
const norm = (h: string): string => (h === '' ? '#' : h);

export const planHistoryAction = (input: HistoryPlanInput): HistoryAction => {
  if (input.firstSync) return 'replace';
  if (norm(input.builtHash) === norm(input.currentHash)) return 'none';
  return input.restoring ? 'replace' : 'push';
};
