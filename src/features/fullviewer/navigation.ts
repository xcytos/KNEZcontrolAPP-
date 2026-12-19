import type { DashboardSubTab, EvolutionView, LayoutMode, LensType } from './types';

export const LENS_ORDER: LensType[] = [
  'dashboard',
  'evolution',
  'combined',
  'explorer',
  'graph',
  'repository',
  'playground',
  'chat',
];

const LAYOUT_KEY = 'knez.fullviewer.layout.v1';

export interface PersistedLayout {
  activeLens?: LensType;
  activeSubTab?: DashboardSubTab;
  layoutMode?: LayoutMode;
}

export interface HashState {
  lens?: LensType;
  sub?: DashboardSubTab;
  sessionId?: string;
  projectId?: string;
  /** P-070: evolution sub-view (omitted while 'timeline' — the default). */
  view?: EvolutionView;
}

const isLens = (v: string | undefined): v is LensType =>
  !!v && (LENS_ORDER as string[]).includes(v);

const isSubTab = (v: string | undefined): v is DashboardSubTab =>
  v === 'hierarchy' || v === 'sessions' || v === 'graph';

const isView = (v: string | undefined): v is EvolutionView =>
  v === 'timeline' || v === 'graph' || v === 'prompts';

const isLayoutMode = (v: string | undefined): v is LayoutMode =>
  v === 'compact' || v === 'full' || v === 'split' || v === 'focus';

export function parseLocationHash(hash = window.location.hash): HashState {
  const out: HashState = {};
  const query = hash.startsWith('#') ? hash.slice(1) : hash;
  for (const part of query.split('&')) {
    const [key, value] = part.split('=');
    if (!value) continue;
    const decoded = decodeURIComponent(value);
    if (key === 'lens' && isLens(decoded)) out.lens = decoded;
    if (key === 'sub' && isSubTab(decoded)) out.sub = decoded;
    if (key === 'session') out.sessionId = decoded;
    if (key === 'project') out.projectId = decoded;
    if (key === 'view' && isView(decoded)) out.view = decoded;
  }
  return out;
}

export function buildLocationHash(state: HashState): string {
  const parts: string[] = [];
  if (state.lens) parts.push(`lens=${state.lens}`);
  if (state.sub) parts.push(`sub=${state.sub}`);
  if (state.sessionId) parts.push(`session=${encodeURIComponent(state.sessionId)}`);
  if (state.projectId) parts.push(`project=${encodeURIComponent(state.projectId)}`);
  // P-070: the default sub-view stays out of the hash (keeps URLs minimal);
  // parseLocationHash restores 'timeline' when the key is absent.
  if (state.view && state.view !== 'timeline') parts.push(`view=${state.view}`);
  return parts.length > 0 ? `#${parts.join('&')}` : '#';
}

export function loadPersistedLayout(): PersistedLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedLayout;
    return {
      ...(isLens(parsed.activeLens) ? { activeLens: parsed.activeLens } : {}),
      ...(isSubTab(parsed.activeSubTab) ? { activeSubTab: parsed.activeSubTab } : {}),
      ...(isLayoutMode(parsed.layoutMode) ? { layoutMode: parsed.layoutMode } : {}),
    };
  } catch {
    return {};
  }
}

export function savePersistedLayout(layout: PersistedLayout): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // storage unavailable (private mode, quota) — layout simply won't persist
  }
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
