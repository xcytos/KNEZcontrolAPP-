import React from 'react';
import { describe, test, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { NodeDetailProvider, useNodeDetail, NodeDetail } from '../NodeDetailContext';
import { NodeDetailPanel } from './NodeDetailPanel';
import type { Document } from '../../data/components/DocumentList';

/**
 * P-066: the global node-detail sidebar.
 *
 * The critical case is the DOCUMENT DRILL: TimelineEventDetail's
 * "View Full Document" used to call setViewingDocument(...) AND onClose().
 * With onClose bound to closeDetail() the whole panel unmounted and the
 * DocumentViewer it had just requested never rendered. The panel now owns a
 * drill-through surface (onViewDocument) so the panel STAYS mounted.
 */
let api: ReturnType<typeof useNodeDetail>;

const Harness: React.FC = () => {
  api = useNodeDetail();
  return <NodeDetailPanel />;
};

const renderPanel = () => render(
  <NodeDetailProvider>
    <Harness />
  </NodeDetailProvider>,
);

// state updates must run inside act() or the assertion beats the re-render
const open = (d: NodeDetail) => act(() => api.openDetail(d));

const panelEl = (container: HTMLElement) => container.querySelector('[data-node-detail-kind]');

const DOC: Document = {
  document_id: 'DOC-1',
  title: 'Spec A',
  doc_type: 'requirement',
  session_id: 'S1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  is_large: false,
  content: '# Hello',
};

const docEvent: NodeDetail = {
  kind: 'document',
  id: 'DOC-1',
  source: 'hierarchy',
  title: 'Spec A',
  event: { type: 'document', timestamp: '2026-01-01T00:00:00Z', data: DOC },
};

describe('NodeDetailPanel', () => {
  test('renders nothing until a detail is opened', () => {
    const { container } = renderPanel();
    expect(panelEl(container)).toBeNull();
  });

  test('event details render the shared TimelineEventDetail body', () => {
    const { container } = renderPanel();
    open({
      kind: 'checkpoint',
      id: 'CP-1',
      source: 'graph',
      title: 'CP-1',
      event: {
        type: 'checkpoint',
        timestamp: '2026-01-01T00:00:00Z',
        data: { checkpoint_id: 'CP-1', title: 'Made a decision' },
      },
    });

    const panel = panelEl(container);
    expect(panel).not.toBeNull();
    expect(panel!.getAttribute('data-node-detail-kind')).toBe('checkpoint');
    expect(panel!.getAttribute('data-node-detail-source')).toBe('graph');
    expect(screen.getAllByText('Made a decision').length).toBeGreaterThan(0);
  });

  test('card details render rows for sessions (with their own close button)', () => {
    const { container } = renderPanel();
    open({
      kind: 'session',
      id: 'session:S1',
      source: 'hierarchy',
      title: 'Session One',
      data: { session: { session_id: 'S1', display_id: 'ses-1', name: 'Session One' } },
    });

    const panel = panelEl(container);
    expect(panel!.getAttribute('data-node-detail-kind')).toBe('session');
    expect(screen.getByText('Session ID')).toBeTruthy();
    expect(screen.getByText('ses-1')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Close detail'));
    expect(panelEl(container)).toBeNull();
  });

  test('ESC closes the panel', () => {
    const { container } = renderPanel();
    open({ kind: 'session', id: 'S1', source: 'dashboard', data: { session: { session_id: 'S1' } } });
    expect(panelEl(container)).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(panelEl(container)).toBeNull();
  });

  test('direct document details render the shared DocumentViewer inline', () => {
    const { container } = renderPanel();
    open({
      kind: 'document',
      id: 'DOC-1',
      source: 'hierarchy',
      title: 'Spec A',
      document: DOC,
    });

    const panel = panelEl(container);
    expect(panel!.getAttribute('data-node-detail-kind')).toBe('document');
    expect(screen.getByText('Spec A')).toBeTruthy();
    // no drill history -> no Back affordance
    expect(screen.queryByText('Back')).toBeNull();
  });

  test('View Full Document drills in WITHOUT unmounting the panel (P-066 pitfall)', () => {
    const { container } = renderPanel();
    open(docEvent);

    // 1) event body is showing
    expect(panelEl(container)).not.toBeNull();
    expect(screen.getByText('View Full Document')).toBeTruthy();

    // 2) drill into the document â€” the panel must SURVIVE this click
    fireEvent.click(screen.getByText('View Full Document'));
    const panel = panelEl(container);
    expect(panel).not.toBeNull();
    expect(panel!.getAttribute('data-node-detail-kind')).toBe('document');
    expect(screen.getByText('Back')).toBeTruthy();
    expect(screen.queryByText('View Full Document')).toBeNull();

    // 3) and we can come back to the event body
    fireEvent.click(screen.getByText('Back'));
    expect(panelEl(container)).not.toBeNull();
    expect(screen.getByText('View Full Document')).toBeTruthy();
  });

  test('a doclist detail lists documents and opens one inline', () => {
    const { container } = renderPanel();
    open({
      kind: 'doclist',
      id: 'doclist-S1',
      source: 'graph',
      title: 'Session documents',
      data: { documents: [DOC] },
    });

    expect(panelEl(container)!.getAttribute('data-node-detail-kind')).toBe('doclist');
    expect(screen.getByText('1 document')).toBeTruthy();

    fireEvent.click(screen.getByText('Spec A'));
    const panel = panelEl(container);
    expect(panel!.getAttribute('data-node-detail-kind')).toBe('document');
    // opened directly (not drilled) -> no Back affordance
    expect(screen.queryByText('Back')).toBeNull();
  });

  test('navigation-only blocks expose an Open action (old View Details path)', () => {
    renderPanel();
    const navigated: string[] = [];
    open({
      kind: 'project',
      id: 'project-P1',
      source: 'hierarchy',
      title: 'Proj One',
      data: {
        project: { project_id: 'P1', project_name: 'Proj One' },
        sessionCount: 2,
        onNavigate: () => navigated.push('go'),
      },
    });

    expect(screen.getByText('Project ID')).toBeTruthy();
    fireEvent.click(screen.getByText('Open Project'));
    expect(navigated).toEqual(['go']);
  });
});
