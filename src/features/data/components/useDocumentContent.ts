import { useEffect, useState } from 'react';
import { mcpDocumentBridge } from '../../../services/data/McpDocumentBridge';

/**
 * P-074: connect the EXISTING full-content fetch to every document surface.
 *
 * `mcpDocumentBridge.getDocument()` ("Get single document with full content"
 * → orm_get_document → normalizeDocument maps `content`) had ZERO UI
 * callers: every viewer rendered `document.content` straight from LIST
 * metadata — which never carries content — so documents always landed on
 * "Content not loaded" (the user report: "documents content isnt view and
 * .md viewer … may not be connected").
 *
 * Contract:
 *  - embedded content wins instantly (no fetch — list rows that DO carry
 *    content, and the test fixtures, never hit the network);
 *  - otherwise ONE fetch per document_id, cached module-wide so closing /
 *    reopening a document re-renders instantly;
 *  - `{content, loading, failed}` so each surface renders its own states.
 *
 * Stale-guard: the effect only writes while mounted for the SAME id (an
 * in-flight fetch for a document the user navigated away from is dropped).
 */
const contentCache = new Map<string, string>();

export interface DocumentContentState {
  /** Full markdown/text content, or null when not available yet. */
  content: string | null;
  /** Fetch in flight (and nothing to show yet). */
  loading: boolean;
  /** The store returned no content for this id (terminal for this mount). */
  failed: boolean;
}

export const useDocumentContent = (
  documentId: string | undefined,
  embedded?: string,
): DocumentContentState => {
  // Bump forces a re-render after the async cache write (content itself is
  // always DERIVED from embedded/cache — never state — so a document switch
  // can never flash the previous document's text).
  const [, bump] = useState(0);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  const embeddedHas = typeof embedded === 'string' && embedded.trim().length > 0;
  const content: string | null = embeddedHas
    ? embedded!
    : documentId
      ? contentCache.get(documentId) ?? null
      : null;
  const loading = !!documentId && !embeddedHas && !content && failedFor !== documentId;
  const failed = !!documentId && failedFor === documentId;

  useEffect(() => {
    if (!documentId || embeddedHas) return;
    if (contentCache.has(documentId)) return;
    let alive = true;
    mcpDocumentBridge
      .getDocument(documentId)
      .then(full => {
        if (!alive) return;
        const text = typeof full?.content === 'string' ? full.content : '';
        if (text) {
          contentCache.set(documentId, text);
          bump(n => n + 1);
        } else {
          setFailedFor(documentId);
        }
      })
      .catch(() => {
        if (alive) setFailedFor(documentId);
      });
    return () => {
      alive = false;
    };
  }, [documentId, embeddedHas]);

  return { content, loading, failed };
};
