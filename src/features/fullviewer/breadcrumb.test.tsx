import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { buildCrumbs } from './crumbs';
import { Breadcrumb } from './Breadcrumb';

// ── P-070 — "where am I" model + rendering ──────────────────────────────────

describe('buildCrumbs', () => {
  it('builds the up-navigation chain: Project › Session › Lens › detail', () => {
    const crumbs = buildCrumbs({
      lensLabel: 'Evolution',
      projectName: 'KNEZ',
      projectId: 'p1',
      sessionName: 'CA024',
      sessionId: 's1',
      detail: { kind: 'checkpoint', title: 'CP020 — gates green' },
      onProject: vi.fn(),
      onSession: vi.fn(),
    });
    expect(crumbs.map(c => c.label)).toEqual([
      'KNEZ',
      'CA024',
      'Evolution',
      'Checkpoint: CP020 — gates green',
    ]);
    // ancestors clickable, current + leaf not
    expect(crumbs[0].onClick).toBeDefined();
    expect(crumbs[1].onClick).toBeDefined();
    expect(crumbs[2].current).toBe(true);
    expect(crumbs[2].onClick).toBeUndefined();
    expect(crumbs[3].current).toBe(true);
    expect(crumbs[3].onClick).toBeUndefined();
  });

  it('renders the evolution sub-views as switchable crumbs', () => {
    const onView = vi.fn();
    const crumbs = buildCrumbs({
      lensLabel: 'Evolution',
      evolutionView: 'graph',
      showEvolutionViews: true,
      onView,
    });
    expect(crumbs.map(c => c.label)).toEqual(['Evolution', 'Timeline', 'Graph', 'Prompts']);
    const [timeline, graph, prompts] = crumbs.slice(1);
    expect(timeline.onClick).toBeDefined(); // can leave Graph → Timeline
    expect(graph.onClick).toBeUndefined(); // current view is not a button
    expect(prompts.onClick).toBeDefined();
    timeline.onClick!();
    expect(onView).toHaveBeenCalledWith('timeline');
  });

  it('omits ancestors when no project/session context exists', () => {
    const crumbs = buildCrumbs({ lensLabel: 'Dashboard' });
    expect(crumbs.map(c => c.label)).toEqual(['Dashboard']);
  });

  it('formats underscored kinds and falls back to the kind alone', () => {
    const crumbs = buildCrumbs({
      lensLabel: 'Evolution',
      detail: { kind: 'dev_event', title: undefined },
    });
    expect(crumbs[1].label).toBe('Dev Event');
  });

  it('a project without a click handler renders as plain text', () => {
    const crumbs = buildCrumbs({ lensLabel: 'Dashboard', projectName: 'KNEZ' });
    expect(crumbs[0].onClick).toBeUndefined();
  });
});

describe('Breadcrumb (render)', () => {
  it('renders segments and fires ancestor clicks', () => {
    const onSession = vi.fn();
    const crumbs = buildCrumbs({
      lensLabel: 'Graph',
      sessionName: 'CA024',
      sessionId: 's1',
      onSession,
    });
    render(<Breadcrumb crumbs={crumbs} />);
    expect(screen.getByText('CA024')).toBeTruthy();
    expect(screen.getByText('Graph')).toBeTruthy();
    fireEvent.click(screen.getByText('CA024'));
    expect(onSession).toHaveBeenCalledTimes(1);
  });
});
