import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Calendar } from 'lucide-react';

/**
 * Checkpoint block (P-031.2) — milestone node on the golden-angle spiral.
 * Chain edges (cp -> next cp) and event edges land on the 8 invisible
 * anchors, same T-EDGE-01 contract as the other node types.
 * Rendered size MUST match nodeSize() in RelationshipGraph (200x110).
 */
export const CheckpointNode = memo(({ data }: NodeProps) => {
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
        className={`graph-card w-[200px] h-[110px] bg-zinc-900 border border-amber-500/50 rounded-xl p-3 shadow-lg hover:shadow-amber-600/40 transition-all cursor-pointer overflow-hidden flex flex-col ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        }`}
        style={
          data.selected
            ? { boxShadow: '0 0 0 2px #f4f4f5, 0 0 28px rgba(168,85,247,0.45)' }
            : undefined
        }
      >
        <div className="flex items-center justify-between mb-1.5 pb-1.5 border-b border-zinc-800">
          <span className="node-badge text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/30">
            CP
          </span>
          <div className="node-badge text-[10px] text-amber-100 font-mono bg-amber-500/15 px-1.5 py-0.5 rounded">
            #{data.index}
          </div>
        </div>

        <div className="graph-card-title text-[13px] font-bold font-mono text-amber-300 line-clamp-2 leading-snug flex-1">
          {data.title || 'Checkpoint'}
        </div>

        <div className="node-detail flex items-center justify-between mt-1 pt-1.5 border-t border-zinc-800 text-[10px] text-zinc-500">
          <span className="font-mono truncate">{data.checkpointId}</span>
          <span className="flex items-center gap-1 flex-shrink-0">
            <Calendar className="w-3 h-3" />
            {data.date}
          </span>
        </div>
      </div>
    </div>
  );
});

CheckpointNode.displayName = 'CheckpointNode';
