import React from 'react';
import { describe, test, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { NodeDetailProvider, useNodeDetail, NodeDetail } from './NodeDetailContext';

/**
 * P-066: global node-detail state.
 *
 * Regression guard (same class of bug as FullViewerContext.test.tsx): the
 * setters must keep a STABLE identity across renders — consumers wire them
 * into memos/effects in every viewer, and unstable identities previously
 * caused "Maximum update depth exceeded" loops.
 */
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NodeDetailProvider>{children}</NodeDetailProvider>
);

const cp = (id: string): NodeDetail => ({
  kind: 'checkpoint',
  id,
  source: 'graph',
  title: id,
  event: { type: 'checkpoint', timestamp: '2026-01-01T00:00:00Z', data: { checkpoint_id: id } },
});

describe('NodeDetailContext', () => {
  test('setters keep identity across open/close (update-depth loop guard)', () => {
    const { result } = renderHook(() => useNodeDetail(), { wrapper });
    const before = result.current;
    expect(before.detail).toBeNull();

    act(() => result.current.openDetail(cp('CA052-CP001')));
    act(() => result.current.closeDetail());

    expect(result.current.detail).toBeNull();
    expect(result.current.openDetail).toBe(before.openDetail);
    expect(result.current.closeDetail).toBe(before.closeDetail);
    expect(result.current.toggleDetail).toBe(before.toggleDetail);
  });

  test('openDetail stores the detail; a different node swaps content', () => {
    const { result } = renderHook(() => useNodeDetail(), { wrapper });

    act(() => result.current.openDetail(cp('A')));
    expect(result.current.detail?.id).toBe('A');
    expect(result.current.detail?.kind).toBe('checkpoint');

    act(() => result.current.openDetail({ kind: 'session', id: 'S1', source: 'list' }));
    expect(result.current.detail?.id).toBe('S1');
    expect(result.current.detail?.kind).toBe('session');
  });

  test('toggleDetail: same node closes, different node opens', () => {
    const { result } = renderHook(() => useNodeDetail(), { wrapper });

    act(() => result.current.toggleDetail(cp('A')));
    expect(result.current.detail?.id).toBe('A');

    // Same node re-clicked → closed (mirrors the old popup toggle).
    act(() => result.current.toggleDetail(cp('A')));
    expect(result.current.detail).toBeNull();

    // Different node → opens (swap).
    act(() => result.current.toggleDetail(cp('B')));
    expect(result.current.detail?.id).toBe('B');
  });

  test('detail persists across consumer re-renders (state maintenance)', () => {
    const { result, rerender } = renderHook(() => useNodeDetail(), { wrapper });
    act(() => result.current.openDetail(cp('KEEP')));
    rerender();
    expect(result.current.detail?.id).toBe('KEEP');
  });

  test('hook outside provider degrades to no-ops (no crash)', () => {
    const { result } = renderHook(() => useNodeDetail());
    expect(result.current.detail).toBeNull();
    expect(() => result.current.openDetail(cp('X'))).not.toThrow();
    expect(() => result.current.closeDetail()).not.toThrow();
  });
});
