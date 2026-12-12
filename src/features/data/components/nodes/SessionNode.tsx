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

      <div
        className={`graph-card w-[180px] min-h-[135px] flex flex-col bg-zinc-900 border border-indigo-500/40 rounded-xl overflow-hidden shadow-lg hover:shadow-indigo-600/40 transition-all cursor-pointer ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        } ${data.dimmed ? 'opacity-20 hover:opacity-100' : ''} ${
          data.located ? 'graph-card-locate' : ''
        }`}
        style={
          data.selected
            ? { boxShadow: '0 0 0 2px #f4f4f5, 0 0 28px rgba(168,85,247,0.45)' }
            : undefined
        }
      >
        {/* P-043: header strip in the node color — the display id IS the
            identity (the SESS badge carried no information) */}
        <div className="flex items-center px-2.5 py-1.5 bg-indigo-600">
          <span
            className="graph-card-title font-mono font-bold text-[13px] text-white break-all"
            title={data.session.display_id}
          >
            {data.session.display_id}
          </span>
        </div>

        <div className="flex flex-col flex-1 px-2.5 pt-1.5 pb-2 min-h-0">
          <div className="text-xs font-semibold text-zinc-100 leading-snug">
            {data.session.name || 'Unnamed Session'}
          </div>

          <div className="node-detail flex items-center gap-3 mt-2 pt-1.5 border-t border-zinc-800 text-[13px] text-indigo-100">
            <div className="flex items-center gap-1" title={`${data.documentCount} documents`}>
              <FileText className="w-3.5 h-3.5" />
              <span className="font-mono">{data.documentCount}</span>
            </div>
            {/* T-CPSTAT: checkpoints always visible with icon + number */}
            <div
              className="flex items-center gap-1"
              title={`${data.session.checkpoint_count ?? 0} checkpoints`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span className="font-mono">{data.session.checkpoint_count ?? 0}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

SessionNode.displayName = 'SessionNode';
