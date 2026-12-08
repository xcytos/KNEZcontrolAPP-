import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Zap } from 'lucide-react';

/**
 * Event block (P-031.2) — small node connected to the checkpoint it
 * happened before (dashed purple edge). Rendered size MUST match
 * nodeSize() in RelationshipGraph (170x64).
 */
export const EventNode = memo(({ data }: NodeProps) => {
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

      <div className="w-[170px] h-16 bg-purple-900/40 border border-purple-600/80 rounded-lg px-2.5 py-1.5 shadow-lg hover:shadow-purple-600/40 transition-all cursor-pointer overflow-hidden flex flex-col justify-center">
        <div className="flex items-center gap-1.5 text-[9px] text-purple-300 font-semibold tracking-wide uppercase">
          <Zap className="w-3 h-3" />
          Event
        </div>
        <div className="text-[11px] font-medium text-purple-50 truncate leading-tight mt-0.5">
          {data.title || 'Event'}
        </div>
      </div>
    </div>
  );
});

EventNode.displayName = 'EventNode';
