import { useEffect, useRef } from 'react';
import { buildLocationHash, parseLocationHash, type HashState } from './navigation';
import { planHistoryAction } from './history';

/**
 * P-070: state ⇄ URL history binding.
 *
 * FullViewer used `history.replaceState` for every sync — the browser Back
 * button was dead (no entry was EVER created for lens/session navigation).
 * This hook owns the whole binding so the component only declares WHAT the
 * hash contains:
 *
 *  - state change  → planHistoryAction decides replace/push/none;
 *  - popstate       → parse the URL and hand it to `onRestore`, which
 *                     applies it to app state in one write. The restore's
 *                     own hash sync plans 'none' (echo) or 'replace'
 *                     (sparse-hash normalization) — never 'push', so Redo
 *                     survives a Back.
 *
 * The restore window is closed by BOTH the hash effect (normal path) and a
 * macrotask timeout (safety net when the restored state is identical and
 * React bails out of the render, so the effect never runs).
 */
export const useHashHistory = (
  hashState: HashState,
  onRestore: (hash: HashState) => void,
): void => {
  const firstRef = useRef(true);
  const restoringRef = useRef(false);
  // Keep the latest restore callback without re-binding the listener.
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;

  // URL → state (browser Back/Forward, deep links).
  useEffect(() => {
    const onPop = () => {
      restoringRef.current = true;
      onRestoreRef.current(parseLocationHash());
      window.setTimeout(() => {
        restoringRef.current = false;
      }, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // state → URL.
  useEffect(() => {
    const built = buildLocationHash(hashState);
    const action = planHistoryAction({
      firstSync: firstRef.current,
      restoring: restoringRef.current,
      builtHash: built,
      currentHash: window.location.hash,
    });
    if (action === 'push') window.history.pushState(null, '', built);
    else if (action === 'replace') window.history.replaceState(null, '', built);
    firstRef.current = false;
    restoringRef.current = false;
  }, [hashState]);
};
