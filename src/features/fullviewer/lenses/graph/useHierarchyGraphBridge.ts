import { useState, useMemo, useCallback } from 'react';
import {
  computeGraphScope,
  type GraphFocus,
  type GraphScope,
  type ScopeProject,
} from '../../../data/utils/graphScope';

/**
 * Interaction/bridge layer for the Graph lens (T-GRAPH-03).
 *
 * Owns the two-tier focus state confirmed in the plan:
 *  - hover  = temporary preview (cleared on mouse-leave)
 *  - click  = locked scope (persists until another click / Clear)
 *  - effective focus = hover ?? locked
 *
 * and derives the narrowed graph scope (focused + connected only, or the
 * visible list as project blocks) + a stable scopeKey used by the graph's
 * animated fitView. The graph itself stays a dumb base layer.
 */
export function useHierarchyGraphBridge(
  allProjects: ScopeProject[],
  visibleProjects: ScopeProject[],
  allSessions: any[],
  sessionMode: 'single' | 'multi' = 'single',
) {
  const [lockedFocus, setLockedFocusState] = useState<GraphFocus | null>(null);
  const [hoverFocus, setHoverFocus] = useState<GraphFocus | null>(null);

  const effectiveFocus: GraphFocus | null = hoverFocus ?? lockedFocus;

  const scope: GraphScope = useMemo(
    () => computeGraphScope(allProjects, visibleProjects, allSessions, effectiveFocus, sessionMode),
    [allProjects, visibleProjects, allSessions, effectiveFocus, sessionMode],
  );

  const setLockedFocus = useCallback((focus: GraphFocus | null) => {
    setLockedFocusState(focus);
  }, []);

  /** Click on the already-locked row unlocks it (toggle). */
  const toggleLockedFocus = useCallback(
    (focus: GraphFocus) => {
      setLockedFocusState(prev =>
        prev && prev.type === focus.type && prev.id === focus.id ? null : focus,
      );
    },
    [],
  );

  const clearFocus = useCallback(() => {
    setLockedFocusState(null);
    setHoverFocus(null);
  }, []);

  return {
    lockedFocus,
    hoverFocus,
    effectiveFocus,
    setHoverFocus,
    setLockedFocus,
    toggleLockedFocus,
    clearFocus,
    scope,
  };
}
