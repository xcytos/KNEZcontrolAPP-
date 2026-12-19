import { useEffect, useRef } from 'react';
import { isEditableTarget, LENS_ORDER } from './navigation';
import type { LensType } from './types';

/**
 * P-070: global keyboard navigation — ONE window listener for every
 * app-wide shortcut (extracted from FullViewer so the shell stays
 * declarative and the keymap is testable/reviewable in one place).
 *
 *  1-8     switch lens (unchanged)
 *  R       refresh all views (unchanged)
 *  ?       toggle the shortcuts panel (unchanged)
 *  Esc     close the shortcuts panel (unchanged; the detail sidebar has
 *          its own Esc handler in NodeDetailPanel)
 *  /       focus the active lens's search box — dispatches
 *          'knez:focus-search' for lens listeners and addresses the graph's
 *          input by id as the reference implementation
 *  g then  mnemonic lens jump: gd dashboard, ge evolution, gb combined,
 *  <letter> gx explorer, gg graph, gr repository, gp playground, gc chat.
 *          The chord CONSUMES its second key so a bare-letter command
 *          (R refresh) can never double-fire after e.g. g-r.
 *
 * Browser Back/Forward (Alt+← / Alt+→) is native — no binding needed.
 */

const CHORDS: Record<string, LensType> = {
  d: 'dashboard',
  e: 'evolution',
  b: 'combined',
  x: 'explorer',
  g: 'graph',
  r: 'repository',
  p: 'playground',
  c: 'chat',
};
const CHORD_MS = 900;

interface KeyboardNavDeps {
  onLens: (lens: LensType) => void;
  onRefresh: () => void;
  onToggleHelp: () => void;
  helpOpen: boolean;
}

export const useKeyboardNav = ({ onLens, onRefresh, onToggleHelp, helpOpen }: KeyboardNavDeps): void => {
  // Latest-closure pattern: the listener binds ONCE (effect deps []) while
  // the callbacks stay fresh — same identity discipline as the context
  // setters (FullViewerContext.test.tsx).
  const depsRef = useRef({ onLens, onRefresh, onToggleHelp, helpOpen });
  depsRef.current = { onLens, onRefresh, onToggleHelp, helpOpen };
  const chordAtRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const key = e.key;

      // '/' → focus search (never while typing — isEditableTarget above).
      if (key === '/') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('knez:focus-search'));
        document.getElementById('knez-graph-search')?.focus();
        return;
      }

      const now = Date.now();
      // Second key of a g-chord — consume it even when it maps to nothing,
      // so 'g' followed by a command letter never runs the bare command.
      if (now - chordAtRef.current < CHORD_MS) {
        chordAtRef.current = 0;
        const target = CHORDS[key.toLowerCase()];
        if (target) {
          depsRef.current.onLens(target);
          return;
        }
      }
      if (key.toLowerCase() === 'g' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        chordAtRef.current = now;
        return;
      }
      chordAtRef.current = 0;

      if (key >= '1' && key <= String(LENS_ORDER.length)) {
        depsRef.current.onLens(LENS_ORDER[Number(key) - 1]);
      } else if (key === 'r' || key === 'R') {
        depsRef.current.onRefresh();
      } else if (key === '?') {
        depsRef.current.onToggleHelp();
      } else if (key === 'Escape' && depsRef.current.helpOpen) {
        depsRef.current.onToggleHelp();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
};
