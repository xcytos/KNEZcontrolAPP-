import React from 'react';
import { describe, test, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { SessionProvider, useSession } from '../../contexts/SessionContext';
import { FullViewerProvider, useFullViewer } from './FullViewerContext';

/**
 * Regression: "Maximum update depth exceeded" crash of the Dashboard lens.
 *
 * Loop that used to exist:
 *   TaqwinHierarchicalView context-notify effect
 *     -> DashboardLens.handleActivityContextChange
 *     -> FullViewerContext setters with useCallback([session])
 *     -> `session` is the SessionProvider VALUE, which gets a new identity on
 *        every write (unmemoized inline object + lastUpdated: Date.now())
 *     -> setters + handleActivityContextChange recreated
 *     -> notify effect dep changed -> re-fires -> session write -> ... infinite.
 *
 * The setters must keep a STABLE identity across SessionProvider writes.
 */
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SessionProvider>
    <FullViewerProvider>{children}</FullViewerProvider>
  </SessionProvider>
);

describe('FullViewerContext setter identity (update-depth loop regression)', () => {
  test('session context VALUE changes identity on write (the loop premise)', () => {
    const { result } = renderHook(() => useSession(), { wrapper: SessionProvider });
    const before = result.current;
    act(() => {
      result.current.setSession('s1', 'Session 1', 'p1', 'Project 1');
    });
    // Premise: the value identity churns on every write...
    expect(result.current).not.toBe(before);
    // ...but the underlying functions stay stable.
    expect(result.current.setSession).toBe(before.setSession);
    expect(result.current.setProject).toBe(before.setProject);
  });

  test('setSessionContext / setSelected* keep identity across a session write', () => {
    const { result } = renderHook(
      () => ({ fv: useFullViewer(), session: useSession() }),
      { wrapper },
    );

    const beforeSession = result.current.session;
    const beforeSetters = {
      setSessionContext: result.current.fv.setSessionContext,
      setSelectedSessionId: result.current.fv.setSelectedSessionId,
      setSelectedProjectId: result.current.fv.setSelectedProjectId,
    };

    // One write that goes through SessionProvider (setSession inside).
    act(() => {
      result.current.fv.setSessionContext({
        sessionId: 's1',
        sessionName: 'Session 1',
        projectId: 'p1',
        projectName: 'Project 1',
      });
    });

    // Premise still holds: session value identity changed...
    expect(result.current.session).not.toBe(beforeSession);

    // ...yet the FullViewer setters must NOT have been recreated. If any of
    // these fails, DashboardLens.handleActivityContextChange busts and
    // TaqwinHierarchicalView's notify effect loops forever.
    expect(result.current.fv.setSessionContext).toBe(beforeSetters.setSessionContext);
    expect(result.current.fv.setSelectedSessionId).toBe(beforeSetters.setSelectedSessionId);
    expect(result.current.fv.setSelectedProjectId).toBe(beforeSetters.setSelectedProjectId);
  });
});
