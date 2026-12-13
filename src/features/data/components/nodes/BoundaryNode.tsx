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
    border: 'rgba(168, 85, 247, 0.55)',
    bg: 'rgba(168, 85, 247, 0.045)',
    text: 'text-purple-300',
    chip: 'bg-purple-500/25 border-purple-400/50 text-purple-200',
  },
  prompt: {
    border: 'rgba(20, 184, 166, 0.6)',
    bg: 'rgba(20, 184, 166, 0.045)',
    text: 'text-teal-300',
    chip: 'bg-teal-500/25 border-teal-400/50 text-teal-100',
  },
  ticket: {
    border: 'rgba(244, 114, 182, 0.6)',
    bg: 'rgba(244, 114, 182, 0.05)',
    text: 'text-pink-300',
    chip: 'bg-pink-500/25 border-pink-400/50 text-pink-100',
  },
  checkpoint: {
    border: 'rgba(245, 158, 11, 0.6)',
    bg: 'rgba(245, 158, 11, 0.045)',
    text: 'text-amber-300',
    chip: 'bg-amber-500/25 border-amber-400/50 text-amber-100',
  },
  devevents: {
    border: 'rgba(251, 146, 60, 0.6)',
    bg: 'rgba(251, 146, 60, 0.05)',
    text: 'text-orange-300',
    chip: 'bg-orange-500/25 border-orange-400/50 text-orange-100',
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
      className={`rounded-xl border-2 border-dashed pointer-events-none select-none overflow-hidden ${st.text}`}
      style={style}
      aria-hidden
    >
      <div className="flex items-center gap-1.5 px-2.5 pt-1.5">
        <span
          className={`text-[9px] font-mono uppercase tracking-widest px-1.5 py-px rounded border ${st.chip}`}
        >
          {data.label || level}
        </span>
        {data.count != null && (
          <span className="text-[9px] font-mono opacity-70">{data.count}</span>
        )}
      </div>
    </div>
  );
});

BoundaryNode.displayName = 'BoundaryNode';

export default BoundaryNode;
