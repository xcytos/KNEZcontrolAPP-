import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { FileText, GitBranch } from 'lucide-react';

export const SessionNode = memo(({ data }: NodeProps) => {
  return (
    <div className="group">
      {/* T-EDGE-01: invisible anchors on every side — edges attach on the
          side facing their counterpart (no more top/bottom-center-only). */}
      <Handle type="target" position={Position.Top} id="t-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Right} id="t-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Bottom} id="t-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Left} id="t-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Top} id="s-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Right} id="s-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Bottom} id="s-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Left} id="s-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />

      <div className={`w-[180px] bg-blue-900/40 border-2 border-blue-600 rounded-lg p-3 shadow-lg hover:shadow-blue-600/50 transition-all cursor-pointer ${data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''}`}>
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs text-blue-200 font-semibold tracking-wide">SESSION</div>
          <div className="text-xs text-blue-100 font-mono bg-blue-950/50 px-1.5 py-0.5 rounded">
            {data.session.display_id}
          </div>
        </div>

        <div className="text-sm font-semibold text-blue-50 line-clamp-2 min-h-[32px] leading-snug">
          {data.session.name || 'Unnamed Session'}
        </div>

        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-blue-700/50">
          <div className="flex items-center gap-1 text-[13px] text-blue-100" title={`${data.documentCount} documents`}>
            <FileText className="w-3.5 h-3.5" />
            <span>{data.documentCount}</span>
          </div>
          {/* T-CPSTAT: checkpoints always visible with icon + number */}
          <div
            className="flex items-center gap-1 text-[13px] text-blue-100"
            title={`${data.session.checkpoint_count ?? 0} checkpoints`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>{data.session.checkpoint_count ?? 0}</span>
          </div>
        </div>
      </div>
    </div>
  );
});

SessionNode.displayName = 'SessionNode';
