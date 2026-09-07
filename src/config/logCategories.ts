/**
 * Standardized log categories mapped to dashboard pages/lenses.
 * Components should use these categories so the FloatingConsole
 * can filter logs by the currently visible page.
 */

export const LOG_PAGES = {
  playground: 'playground',
  graph: 'graph',
  evolution: 'evolution',
  dashboard: 'dashboard',
  chat: 'chat',
  explorer: 'explorer',
  repository: 'repository',
  system: 'system',
  mcp: 'mcp',
} as const;

export type LogPage = typeof LOG_PAGES[keyof typeof LOG_PAGES];

/**
 * Category → Page mapping.
 * The FloatingConsole uses this to filter logs by the active page.
 * Keys are the category strings used in logger.*() calls.
 */
export const CATEGORY_TO_PAGE: Record<string, LogPage> = {
  // Playground
  playground: LOG_PAGES.playground,
  pty: LOG_PAGES.playground,
  terminal_session: LOG_PAGES.playground,

  // Graph
  graph: LOG_PAGES.graph,
  relationship: LOG_PAGES.graph,
  graph_state: LOG_PAGES.graph,

  // Evolution
  evolution: LOG_PAGES.evolution,
  checkpoint: LOG_PAGES.evolution,
  session_timeline: LOG_PAGES.evolution,
  session_evolution: LOG_PAGES.evolution,

  // Dashboard
  dashboard: LOG_PAGES.dashboard,
  hierarchy: LOG_PAGES.dashboard,
  activity_panel: LOG_PAGES.dashboard,
  session: LOG_PAGES.dashboard,

  // Chat
  chat: LOG_PAGES.chat,
  assistant: LOG_PAGES.chat,
  mcp_loop: LOG_PAGES.chat,
  mcp_model: LOG_PAGES.chat,
  chat_service: LOG_PAGES.chat,
  memory_retrieval: LOG_PAGES.chat,

  // Explorer
  explorer: LOG_PAGES.explorer,
  sqlite: LOG_PAGES.explorer,
  postgres: LOG_PAGES.explorer,
  git: LOG_PAGES.explorer,
  database: LOG_PAGES.explorer,

  // Repository
  repository: LOG_PAGES.repository,
  file_tree: LOG_PAGES.repository,
  file: LOG_PAGES.repository,

  // System (always visible)
  runtime: LOG_PAGES.system,
  system_readiness: LOG_PAGES.system,
  error_boundary: LOG_PAGES.system,
  diagnostics: LOG_PAGES.system,
  startup: LOG_PAGES.system,

  // MCP (special tab)
  mcp: LOG_PAGES.mcp,
  mcp_audit: LOG_PAGES.mcp,
};

/**
 * Get the page for a given log category.
 * Falls back to 'system' for unknown categories.
 */
export function getPageForCategory(category: string): LogPage {
  return CATEGORY_TO_PAGE[category] ?? LOG_PAGES.system;
}

/**
 * Map activeLens (FullViewerContext) to LogPage.
 */
export function getLogPageFromLens(lens: string, subTab?: string): LogPage {
  if (lens === 'dashboard') {
    if (subTab === 'graph') return LOG_PAGES.graph;
    if (subTab === 'sessions') return LOG_PAGES.dashboard;
    return LOG_PAGES.dashboard;
  }
  if (lens === 'playground') return LOG_PAGES.playground;
  if (lens === 'evolution') return LOG_PAGES.evolution;
  if (lens === 'graph') return LOG_PAGES.graph;
  if (lens === 'explorer') return LOG_PAGES.explorer;
  if (lens === 'repository') return LOG_PAGES.repository;
  if (lens === 'chat') return LOG_PAGES.chat;
  if (lens === 'combined') return LOG_PAGES.evolution;
  return LOG_PAGES.system;
}
