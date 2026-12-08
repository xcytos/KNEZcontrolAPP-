import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Database, FileText, CornerDownRight } from 'lucide-react';

export const ProjectNode = memo(({ data }: NodeProps) => {
  return (
    <div className="group">
      {/* T-EDGE-01: connection anchors on EVERY side (invisible) — the graph
          picks the side facing the counterpart so lines never cross the block.
          Old behavior: only top(target)/bottom(source) center — removed. */}
      <Handle type="target" position={Position.Top} id="t-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Right} id="t-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Bottom} id="t-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Left} id="t-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Top} id="s-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Right} id="s-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Bottom} id="s-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Left} id="s-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />

      <div
        className={`w-[220px] bg-purple-900/40 border-2 border-purple-600 rounded-lg p-4 shadow-lg hover:shadow-purple-600/50 transition-all transition-opacity cursor-pointer ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        } ${data.dimmed ? 'opacity-25 hover:opacity-100' : ''}`}
      >
        <div className="flex items-start justify-between mb-2 gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-xs text-purple-200 font-semibold mb-1 tracking-wide">PROJECT</div>
            <div className="text-[15px] font-bold text-purple-50 line-clamp-2 leading-snug">
              {data.project.project_name}
            </div>
          </div>
          {/* T-GAP-03: connected-projects cue — mirrors the list's 'N sub' badge */}
          {typeof data.childCount === 'number' && data.childCount > 0 && (
            <span
              className="flex items-center gap-0.5 flex-shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-600/50 text-amber-200"
              title={`${data.childCount} connected sub-project${data.childCount === 1 ? '' : 's'}`}
            >
              <CornerDownRight className="w-3 h-3" />
              {data.childCount}
            </span>
          )}
        </div>

        <div className="text-xs text-purple-200 font-mono mt-2 truncate">
          {data.project.project_id}
        </div>

        <div className="flex items-center gap-3 mt-3 pt-3 border-t border-purple-700/50">
          <div className="flex items-center gap-1 text-[13px] text-purple-100">
            <Database className="w-3.5 h-3.5" />
            <span>{data.sessionCount} sessions</span>
          </div>
          <div className="flex items-center gap-1 text-[13px] text-purple-100">
            <FileText className="w-3.5 h-3.5" />
            <span>{data.documentCount} docs</span>
          </div>
        </div>
      </div>
    </div>
  );
});

ProjectNode.displayName = 'ProjectNode';
