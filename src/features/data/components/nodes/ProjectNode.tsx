import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { CornerDownRight } from 'lucide-react';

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
        className={`graph-card w-[220px] min-h-[170px] flex flex-col bg-zinc-900 border border-purple-500/55 rounded-xl overflow-hidden shadow-lg hover:shadow-purple-600/40 transition-all cursor-pointer ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        } ${data.dimmed ? 'opacity-20 hover:opacity-100 transition-opacity' : ''} ${
          data.located ? 'graph-card-locate' : ''
        }`}
        style={
          data.selected
            ? { boxShadow: '0 0 0 2px #f4f4f5, 0 0 28px rgba(168,85,247,0.45)' }
            : undefined
        }
      >
        {/* P-043: header strip in the node color — project NAME lives here
            (the PROJ badge carried no information) */}
        <div className="flex items-start justify-between gap-2 px-2.5 py-1.5 bg-purple-600">
          <span className="graph-card-title text-[15px] font-bold text-white leading-tight">
            {data.project.project_name}
          </span>
          {/* T-GAP-03: connected-projects cue — mirrors the list's 'N sub' badge */}
          {typeof data.childCount === 'number' && data.childCount > 0 && (
            <span
              className="flex items-center gap-0.5 flex-shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-100"
              title={`${data.childCount} connected sub-project${data.childCount === 1 ? '' : 's'}`}
            >
              <CornerDownRight className="w-3 h-3" />
              {data.childCount}
            </span>
          )}
        </div>

        <div className="flex flex-col flex-1 px-2.5 pt-1.5 pb-2.5 min-h-0">
          <div className="node-detail text-[11px] font-mono text-zinc-400 break-all">
            {data.project.project_id}
          </div>

          {/* P-043: bigger stats cells */}
          <div className="node-detail grid grid-cols-2 gap-1.5 mt-2 pt-2">
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-md py-1.5 flex flex-col items-center">
              <span className="text-sm font-bold font-mono text-purple-300">{data.sessionCount}</span>
              <span className="text-[9px] uppercase tracking-wide text-zinc-500">sess</span>
            </div>
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-md py-1.5 flex flex-col items-center">
              <span className="text-sm font-bold font-mono text-emerald-300">{data.documentCount}</span>
              <span className="text-[9px] uppercase tracking-wide text-zinc-500">docs</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

ProjectNode.displayName = 'ProjectNode';
