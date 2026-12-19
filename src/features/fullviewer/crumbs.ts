import type { EvolutionView } from './types';

/**
 * P-070: breadcrumb model — a pure builder so "where am I / what can I go
 * back up to" lives in ONE testable function instead of JSX conditionals.
 *
 * Hierarchy: Project › Session › Lens › [Timeline|Graph|Prompts] › detail.
 * Every ancestor segment is clickable (up-navigation); the current scope
 * and the leaf detail render as plain text.
 */

export interface Crumb {
  label: string;
  title?: string;
  /** Absent → not clickable (current scope / leaf). */
  onClick?: () => void;
  current?: boolean;
}

export interface CrumbInput {
  lensLabel: string;
  projectName?: string;
  projectId?: string;
  sessionName?: string;
  sessionId?: string;
  /** Current evolution sub-view (rendered as three switchable crumbs). */
  evolutionView?: EvolutionView;
  /** Show the Timeline/Graph/Prompts crumbs (evolution + combined lens). */
  showEvolutionViews?: boolean;
  detail?: { kind: string; title?: string } | null;
  onProject?: () => void;
  onSession?: () => void;
  onView?: (view: EvolutionView) => void;
}

/** 'projectdoclist' → 'Projectdoclist'… good enough for a crumb tail;
 *  underscored kinds read naturally: 'dev_event' → 'Dev Event'. */
const kindLabel = (kind: string): string =>
  kind.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const VIEW_LABELS: Record<EvolutionView, string> = {
  timeline: 'Timeline',
  graph: 'Graph',
  prompts: 'Prompts',
};

export const buildCrumbs = (input: CrumbInput): Crumb[] => {
  const crumbs: Crumb[] = [];

  if (input.projectId || input.projectName) {
    crumbs.push({
      label: input.projectName || 'Project',
      title: input.projectId,
      onClick: input.projectId ? input.onProject : undefined,
    });
  }
  if (input.sessionId || input.sessionName) {
    crumbs.push({
      label: input.sessionName || 'Session',
      title: input.sessionId,
      onClick: input.sessionId ? input.onSession : undefined,
    });
  }

  crumbs.push({ label: input.lensLabel, current: true });

  if (input.showEvolutionViews && input.evolutionView) {
    (Object.keys(VIEW_LABELS) as EvolutionView[]).forEach(v => {
      const isCurrent = v === input.evolutionView;
      crumbs.push({
        label: VIEW_LABELS[v],
        onClick: isCurrent ? undefined : () => input.onView?.(v),
        current: isCurrent,
      });
    });
  }

  if (input.detail) {
    const kind = kindLabel(input.detail.kind);
    crumbs.push({
      label: input.detail.title ? `${kind}: ${input.detail.title}` : kind,
      title: input.detail.title,
      current: true,
    });
  }

  return crumbs;
};
