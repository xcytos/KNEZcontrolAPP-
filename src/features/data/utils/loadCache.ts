/**
 * P-053.3: tiny per-key TTL cache for the session loaders.
 *
 * Switching sessions (or remounting the full view / prompts tab) used to
 * re-run every IPC fetch and flash the spinner each time. Loaders now write
 * their result here and hydrate INSTANTLY on the next visit:
 *
 *  - fresh entry  (< ttlMs)  -> hydrate + return, zero network
 *  - stale entry  (>= ttlMs) -> hydrate + silent background refresh
 *                               (no spinner, no "restart" flash)
 *
 * Entries also carry the partial-load error map (documents/prompts/files
 * failures don't fail the whole load) so the Show menus can surface them
 * after a cache hit too.
 */
export interface CacheEntry<T> {
  data: T;
  at: number;
  errors?: Record<string, string>;
}

export interface LoadCache<T> {
  get: (key: string) => CacheEntry<T> | null;
  isFresh: (entry: CacheEntry<T> | null) => boolean;
  set: (key: string, data: T, errors?: Record<string, string>) => void;
  clear: (key?: string) => void;
}

export const createLoadCache = <T>(ttlMs = 60_000): LoadCache<T> => {
  const map = new Map<string, CacheEntry<T>>();
  return {
    get: key => map.get(key) ?? null,
    isFresh: entry => !!entry && Date.now() - entry.at < ttlMs,
    set: (key, data, errors) => map.set(key, { data, at: Date.now(), errors }),
    clear: key => {
      if (key) map.delete(key);
      else map.clear();
    },
  };
};
