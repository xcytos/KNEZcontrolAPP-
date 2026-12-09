import { memo, type CSSProperties } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Calendar } from 'lucide-react';

/**
 * Checkpoint block (P-031.2) — milestone node on the golden-angle spiral.
 * Chain edges (cp -> next cp) and event edges land on the 8 invisible
 * anchors, same T-EDGE-01 contract as the other node types.
 * Rendered size MUST match nodeSize() in RelationshipGraph (200x110).
 */
export const CheckpointNode = memo(({ data }: NodeProps) => {
  // P-045: selection glow + optional breathing glow for the LATEST checkpoint
  const cardStyle: CSSProperties = {};
  if (data.selected) {
    cardStyle.boxShadow = '0 0 0 2px #f4f4f5, 0 0 28px rgba(168,85,247,0.45)';
  }
  if (data.latest) {
    (cardStyle as Record<string, string>)['--latest-glow'] = '245, 158, 11';
  }
  return (
    <div className="group">
      <Handle type="target" position={Position.Top} id="t-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Right} id="t-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Bottom} id="t-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Left} id="t-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Top} id="s-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Right} id="s-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Bottom} id="s-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Left} id="s-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />

      <div
        className={`graph-card w-[200px] h-[110px] bg-zinc-900 border border-amber-500/50 rounded-xl overflow-hidden shadow-lg hover:shadow-amber-600/40 transition-all cursor-pointer flex flex-col ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        } ${data.latest ? 'graph-card-latest' : ''}`}
        style={cardStyle}
      >
        {/* P-043: header strip in the node color — checkpoint id only (the id
            already carries the number, so CP / #index badges were redundant) */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-amber-500">
          <span
            className="graph-card-title font-mono font-bold text-[12px] text-zinc-900 truncate"
            title={data.checkpointId}
          >
            {data.checkpointId}
          </span>
          <span className="flex items-center gap-1 flex-shrink-0 text-[10px] font-mono text-amber-950">
            <Calendar className="w-3 h-3" />
            {data.date}
          </span>
        </div>

        {/* P-043: the FULL checkpoint name gets the whole body — the old
            header + footer squeeze clipped titles inside the block */}
        <div className="flex-1 px-2.5 py-2 min-h-0 overflow-hidden">
          <div
            className="text-[14px] font-semibold text-zinc-100 leading-snug"
            style={{
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {data.title || 'Checkpoint'}
          </div>
        </div>
      </div>
    </div>
  );
});

CheckpointNode.displayName = 'CheckpointNode';
