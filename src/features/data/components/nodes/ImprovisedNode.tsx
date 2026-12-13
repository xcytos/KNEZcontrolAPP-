import { memo, type CSSProperties } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';

/**
 * P-055.2 — IMPROVISED prompt version (i0 = "v1", i1 = "v2", …).
 *
 * Sits inside the PROMPT boundary next to its RAW prompt, sharing the same
 * fixed width so the column stays aligned; the height flows with the text
 * exactly like PromptNode. Violet = "derived / improvised", distinct from the
 * teal raw prompt, amber checkpoints and orange events.
 * Rendered size MUST match nodeSize() in RelationshipGraph.
 */
export const ImprovisedNode = memo(({ data }: NodeProps) => {
  const cardStyle: CSSProperties = {};
  if (data.selected) {
    cardStyle.boxShadow = '0 0 0 2px #f4f4f5, 0 0 28px rgba(139, 92, 246, 0.45)';
  }
  if (data.located) {
    // same hard blink the raw prompt uses — Locate lights EVERY prompt form
    cardStyle.animation = 'locate-blink 0.9s step-end infinite';
  }
  const v = data.version != null ? String(data.version) : '';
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
        className={`graph-card w-[240px] min-h-[58px] bg-zinc-900 border border-violet-500/45 rounded-lg px-2.5 py-2 shadow-lg hover:shadow-violet-600/40 transition-all cursor-pointer ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        }`}
        style={cardStyle}
      >
        <div className="flex items-center gap-1.5 mb-1">
          <span className="node-badge text-[9px] font-mono px-1 py-px rounded bg-violet-500/20 text-violet-200 border border-violet-400/50 flex-shrink-0">
            {data.title || 'Prompt'}
          </span>
          <span className="w-1.5 h-1.5 rounded-full bg-violet-400 flex-shrink-0" />
          <span className="text-[9px] font-mono text-violet-400/80 ml-auto flex-shrink-0">
            {v ? `V${v}` : 'IMP'}
          </span>
        </div>
        <div className="graph-card-title text-[11px] leading-[14px] text-violet-100/90 whitespace-pre-wrap break-all">
          {data.text || 'Improvised prompt'}
        </div>
      </div>
    </div>
  );
});

ImprovisedNode.displayName = 'ImprovisedNode';

export default ImprovisedNode;
