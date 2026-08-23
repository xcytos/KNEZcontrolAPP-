/**
 * Central TAQWIN runtime configuration — single source of truth.
 * Previously the memory-db path was hardcoded in 5+ components, which broke
 * on any machine whose username was not "syedm".
 *
 * Override via Vite env: VITE_TAQWIN_DB_PATH (e.g. in .env.local)
 */
const DEFAULT_TAQWIN_DB_PATH = 'C:\\Users\\syedm\\taqwin_memory.db';

export const TAQWIN_DB_PATH: string =
  (import.meta.env?.VITE_TAQWIN_DB_PATH as string | undefined) || DEFAULT_TAQWIN_DB_PATH;
