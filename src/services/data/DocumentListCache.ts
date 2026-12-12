import type { OrmDocument } from './DatabaseService';

export interface DocumentListSnapshot {
  at: number;
  documents: OrmDocument[];
  docTypes: string[];
  source: 'list' | 'search';
  query?: string;
}

const CACHE_TTL_MS = 60000;

let snapshot: DocumentListSnapshot | null = null;

/** Derive unique doc_type values from rows (fetched, not hardcoded). */
export function deriveDocTypes(documents: OrmDocument[]): string[] {
  const seen = new Set<string>();
  for (const doc of documents) {
    const t = (doc.doc_type || '').trim();
    if (t) seen.add(t);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export function isDocumentCacheFresh(): boolean {
  return !!snapshot && Date.now() - snapshot.at < CACHE_TTL_MS;
}

export function getDocumentSnapshot(): DocumentListSnapshot | null {
  return snapshot;
}

export function setDocumentSnapshot(
  documents: OrmDocument[],
  source: DocumentListSnapshot['source'] = 'list',
  query?: string
): DocumentListSnapshot {
  snapshot = {
    at: Date.now(),
    documents,
    docTypes: deriveDocTypes(documents),
    source,
    query,
  };
  return snapshot;
}

export function invalidateDocumentCache(): void {
  snapshot = null;
}

/** Merge cached types with freshly derived ones so new types appear after refresh. */
export function mergeDocTypes(...typeLists: string[][]): string[] {
  const seen = new Set<string>();
  for (const list of typeLists) {
    for (const t of list) {
      const v = (t || '').trim();
      if (v) seen.add(v);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}
