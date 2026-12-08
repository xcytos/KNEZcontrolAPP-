import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { CheckCircle, Calendar } from 'lucide-react';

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

      <div className="w-[200px] h-[110px] bg-amber-900/40 border-2 border-amber-600 rounded-lg p-2.5 shadow-lg hover:shadow-amber-600/50 transition-all cursor-pointer overflow-hidden flex flex-col">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5 text-[10px] text-amber-200 font-semibold tracking-wide uppercase">
            <CheckCircle className="w-3.5 h-3.5" />
            Checkpoint
          </div>
          <div className="text-[10px] text-amber-100 font-mono bg-amber-950/60 px-1.5 py-0.5 rounded">
            #{data.index}
          </div>
        </div>

        <div className="text-[13px] font-semibold text-amber-50 line-clamp-2 leading-snug flex-1">
          {data.title || 'Checkpoint'}
        </div>

        <div className="flex items-center justify-between mt-1 pt-1.5 border-t border-amber-700/50 text-[10px] text-amber-200/90">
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
