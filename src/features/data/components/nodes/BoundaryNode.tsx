import { memo, type CSSProperties } from 'react';
import { NodeProps } from 'reactflow';

/**
 * P-055.2 — BOUNDARY layer: a dashed container drawn BEHIND its content.
 *
 * Hierarchy (outer → inner):
 *   CYCLE BOUNDARY
 *     └ PROMPT BOUNDARY {primary}  [raw prompt, improvised v1…]
 *          └ TICKET BOUNDARY {new node}  [n× ticket nodes]
 *   CHECKPOINT BOUNDARY {secondary}
 *     ├ DEV EVENTS BOUNDARY  [n× file-change / dev-event nodes]
 *     └ document (the doc-list is already a boundary — preserved as-is)
 *
 * The rect is the AABB of every descendant + padding, so children ALWAYS
 * stay inside. `pointer-events: none` + `selectable: false` + `zIndex: -1`
 * mean the container never intercepts a click, never joins the collision
 * solver and never paints over a card.
 * Rendered size MUST match nodeSize() in RelationshipGraph (data.w/data.h).
 *
 * P-057 — de-cluttered chrome: 1px dashed border (was 2px), ~0.4 alpha
 * colors (was 0.55–0.6), near-transparent fill, and the chip is now PLAIN
 * dim text with truncation (was a bright pill) so a long checkpoint title
 * can never smear an uppercase strip across the canvas.
 */
export type BoundaryLevel =
  | 'cycle'
  | 'prompt'
  | 'ticket'
  | 'checkpoint'
  | 'devevents';

const LEVEL_STYLE: Record<
  BoundaryLevel,
  { border: string; bg: string; text: string; chip: string }
> = {
  cycle: {
    border: 'rgba(168, 85, 247, 0.38)',
    bg: 'rgba(168, 85, 247, 0.03)',
    text: 'text-purple-300/70',
    chip: 'text-purple-200/70',
  },
  prompt: {
    border: 'rgba(20, 184, 166, 0.4)',
    bg: 'rgba(20, 184, 166, 0.03)',
    text: 'text-teal-300/70',
    chip: 'text-teal-100/70',
  },
  ticket: {
    border: 'rgba(244, 114, 182, 0.4)',
    bg: 'rgba(244, 114, 182, 0.035)',
    text: 'text-pink-300/70',
    chip: 'text-pink-100/70',
  },
  checkpoint: {
    border: 'rgba(245, 158, 11, 0.4)',
    bg: 'rgba(245, 158, 11, 0.03)',
    text: 'text-amber-300/70',
    chip: 'text-amber-100/70',
  },
  devevents: {
    border: 'rgba(251, 146, 60, 0.4)',
    bg: 'rgba(251, 146, 60, 0.035)',
    text: 'text-orange-300/70',
    chip: 'text-orange-100/70',
  },
};

export const BoundaryNode = memo(({ data }: NodeProps) => {
  const level = (data.level || 'cycle') as BoundaryLevel;
  const st = LEVEL_STYLE[level] || LEVEL_STYLE.cycle;
  const style: CSSProperties = {
    width: Number(data.w) || 120,
    height: Number(data.h) || 80,
    borderColor: st.border,
    background: st.bg,
  };
  return (
    <div
      className={`rounded-xl border border-dashed pointer-events-none select-none overflow-hidden ${st.text}`}
      style={style}
      aria-hidden
    >
      <div className="flex items-center gap-1.5 px-2.5 pt-1.5">
        {/* P-057: plain dim label, no pill, truncated — the full text stays
            available on hover via title */}
        <span
          className={`text-[9px] font-mono uppercase tracking-widest truncate max-w-[200px] ${st.chip}`}
          title={String(data.label || level)}
        >
          {data.label || level}
        </span>
        {data.count != null && (
          <span className="text-[9px] font-mono opacity-50">{data.count}</span>
        )}
      </div>
    </div>
  );
});

BoundaryNode.displayName = 'BoundaryNode';

export default BoundaryNode;
