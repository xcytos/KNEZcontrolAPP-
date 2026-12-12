import { useCallback, useMemo, useState } from 'react';

export interface UsePaginationOptions {
  totalItems: number;
  pageSize?: number;
  initialPage?: number;
}

export interface UsePaginationReturn {
  page: number;
  pageSize: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  canPrev: boolean;
  canNext: boolean;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  next: () => void;
  prev: () => void;
  first: () => void;
  last: () => void;
  slice: <T>(items: T[]) => T[];
}

function clampPage(page: number, totalPages: number): number {
  if (totalPages <= 1) return 1;
  return Math.min(Math.max(1, page), totalPages);
}

/**
 * Shared client-side pagination for data lenses (Postgres docs, SQL browser, etc.).
 * Pure logic — pair with components/ui/core/Pagination for the controls UI.
 */
export const usePagination = ({
  totalItems,
  pageSize: initialPageSize = 25,
  initialPage = 1,
}: UsePaginationOptions): UsePaginationReturn => {
  const [page, setPageState] = useState(initialPage);
  const [pageSize, setPageSizeState] = useState(initialPageSize);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(totalItems / pageSize)),
    [totalItems, pageSize]
  );

  const safePage = clampPage(page, totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const setPage = useCallback(
    (next: number) => setPageState(clampPage(next, totalPages)),
    [totalPages]
  );

  const setPageSize = useCallback((size: number) => {
    const clamped = Math.max(1, size);
    setPageSizeState(clamped);
    setPageState(1);
  }, []);

  const next = useCallback(() => setPageState((p) => clampPage(p + 1, totalPages)), [totalPages]);
  const prev = useCallback(() => setPageState((p) => clampPage(p - 1, totalPages)), [totalPages]);
  const first = useCallback(() => setPageState(1), []);
  const last = useCallback(() => setPageState(totalPages), [totalPages]);

  const slice = useCallback(
    <T,>(items: T[]): T[] => items.slice(startIndex, endIndex),
    [startIndex, endIndex]
  );

  return {
    page: safePage,
    pageSize,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    canPrev: safePage > 1,
    canNext: safePage < totalPages,
    setPage,
    setPageSize,
    next,
    prev,
    first,
    last,
    slice,
  };
};
