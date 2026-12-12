import { memo, type CSSProperties } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';

/**
 * Event block (P-031.2) — small node connected to the checkpoint it
 * happened before (dashed purple edge). Rendered size MUST match
 * nodeSize() in RelationshipGraph (170x64).
 */
export const EventNode = memo(({ data }: NodeProps) => {
  // P-045: selection glow + optional breathing glow for the LATEST event
  const cardStyle: CSSProperties = {};
  if (data.selected) {
    cardStyle.boxShadow = '0 0 0 2px #f4f4f5, 0 0 28px rgba(168,85,247,0.45)';
  }
  if (data.latest) {
    (cardStyle as Record<string, string>)['--latest-glow'] = '251, 146, 60';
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
        className={`graph-card w-[170px] min-h-16 bg-zinc-900 border border-orange-500/40 rounded-full px-3 py-2 shadow-lg hover:shadow-orange-600/40 transition-all cursor-pointer overflow-hidden flex items-center gap-2 ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        } ${data.latest ? 'graph-card-latest' : ''} ${
          data.located ? 'graph-card-locate' : ''
        }`}
        style={cardStyle}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-orange-400 flex-shrink-0" />
        <span className="graph-card-title flex-1 min-w-0 text-[11px] font-medium text-orange-200">
          {data.title || 'Event'}
        </span>
        <span className="node-badge text-[9px] font-mono text-orange-400/80 flex-shrink-0">EV</span>
      </div>
    </div>
  );
});

EventNode.displayName = 'EventNode';
