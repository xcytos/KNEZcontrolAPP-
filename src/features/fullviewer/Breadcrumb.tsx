import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { Crumb } from './crumbs';

/**
 * P-070: presentational breadcrumb — renders the model built by
 * buildCrumbs(). Clickable segments are buttons (up-navigation), the
 * current scope and leaf detail are plain text; everything truncates so a
 * long document title can never blow up the Toolbar row.
 */
interface BreadcrumbProps {
  crumbs: Crumb[];
}

export const Breadcrumb: React.FC<BreadcrumbProps> = ({ crumbs }) => (
  <nav aria-label="Location" className="flex items-center gap-1.5 min-w-0">
    {crumbs.map((crumb, i) => (
      <React.Fragment key={`${crumb.label}-${i}`}>
        {i > 0 && <ChevronRight className="w-3 h-3 flex-shrink-0 text-zinc-600" aria-hidden />}
        {crumb.onClick ? (
          <button
            type="button"
            onClick={crumb.onClick}
            title={crumb.title ?? crumb.label}
            className="max-w-[160px] truncate text-xs text-zinc-400 hover:text-zinc-100 hover:underline transition-colors"
          >
            {crumb.label}
          </button>
        ) : (
          <span
            title={crumb.title ?? crumb.label}
            className={`max-w-[220px] truncate text-xs ${
              crumb.current ? 'font-medium text-zinc-100' : 'text-zinc-500'
            }`}
          >
            {crumb.label}
          </span>
        )}
      </React.Fragment>
    ))}
  </nav>
);
