import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDocumentContent } from './useDocumentContent';

// ── P-074 — document content: connect the existing full-content fetch ───────
//
// List metadata never carries `content`, so every viewer used to land on
// "Content not loaded". The hook fetches through mcpDocumentBridge.getDocument
// (orm_get_document → normalizeDocument maps content), caches per id, and
// exposes {content, loading, failed}.
//
// NOTE: no waitFor here — the shared setup stubs MutationObserver in a form
// testing-library's waitFor cannot construct (tests/setup.ts). Promises are
// flushed inside act() instead.

const mocks = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock('../../../services/data/McpDocumentBridge', () => ({
  mcpDocumentBridge: { getDocument: mocks.getDocument },
}));

const flush = () =>
  act(async () => {
    await new Promise(r => setTimeout(r, 20));
  });

describe('useDocumentContent', () => {
  it('embedded content wins instantly — no fetch', () => {
    const { result } = renderHook(() => useDocumentContent('D-embedded', '# hello'));
    expect(result.current).toEqual({ content: '# hello', loading: false, failed: false });
    expect(mocks.getDocument).not.toHaveBeenCalled();
  });

  it('fetches when content is missing, then serves the cache on reopen', async () => {
    mocks.getDocument.mockResolvedValueOnce({ content: '# fetched' });

    const first = renderHook(() => useDocumentContent('D-fetch-1'));
    expect(first.result.current.loading).toBe(true);
    expect(first.result.current.content).toBeNull();

    await flush();
    expect(first.result.current).toEqual({ content: '# fetched', loading: false, failed: false });
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);

    // Reopening the same document must hit the module cache — no 2nd fetch.
    const second = renderHook(() => useDocumentContent('D-fetch-1'));
    expect(second.result.current.content).toBe('# fetched');
    expect(second.result.current.loading).toBe(false);
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);
  });

  it('a store response without content marks failed (terminal for the mount)', async () => {
    mocks.getDocument.mockResolvedValueOnce(null);

    const { result } = renderHook(() => useDocumentContent('D-empty-1'));
    expect(result.current.loading).toBe(true);
    await flush();
    expect(result.current).toEqual({ content: null, loading: false, failed: true });
  });

  it('a rejected fetch marks failed instead of hanging on the spinner', async () => {
    mocks.getDocument.mockRejectedValueOnce(new Error('boom'));

    const { result } = renderHook(() => useDocumentContent('D-boom-1'));
    await flush();
    expect(result.current).toEqual({ content: null, loading: false, failed: true });
  });

  it('no document id → empty state, no fetch', () => {
    const { result } = renderHook(() => useDocumentContent(undefined));
    expect(result.current).toEqual({ content: null, loading: false, failed: false });
    expect(mocks.getDocument).not.toHaveBeenCalled();
  });
});
