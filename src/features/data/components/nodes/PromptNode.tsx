import { memo, type CSSProperties } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';

/**
 * P-051 prompt block — a PRIMARY evolution-lens element (actionable/quality
 * signal of the whole session activity). Unlike the pill event card this is
 * a flexible RECTANGLE: fixed width for layout (PROMPT_W in RelationshipGraph)
 * but the height grows with the wrapped text (estimatePromptHeight) and long
 * words break anywhere (break-all) — nothing is ever trimmed. Teal = prompt,
 * distinct from orange events / amber checkpoints.
 * Rendered size MUST match nodeSize() in RelationshipGraph.
 */
export const PromptNode = memo(({ data }: NodeProps) => {
  // P-045 pattern: selection glow + optional breathing glow for the LATEST prompt
  const cardStyle: CSSProperties = {};
  if (data.selected) {
    cardStyle.boxShadow = '0 0 0 2px #f4f4f5, 0 0 28px rgba(20,184,166,0.45)';
  }
  if (data.latest) {
    (cardStyle as Record<string, string>)['--latest-glow'] = '20, 184, 166';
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
        className={`graph-card w-[240px] min-h-[58px] bg-zinc-900 border border-teal-500/40 rounded-lg px-2.5 py-2 shadow-lg hover:shadow-teal-600/40 transition-all cursor-pointer ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        } ${data.latest ? 'graph-card-latest' : ''} ${
          // P-053.1: located prompts BLINK (hard teal flash) — the slow
          // cyan breathe stays on non-prompt nodes.
          data.located ? 'graph-card-locate-blink' : ''
        }`}
        style={cardStyle}
      >
        <div className="flex items-center gap-1.5 mb-1">
          <span className="node-badge text-[9px] font-mono px-1 py-px rounded bg-teal-500/20 text-teal-300 border border-teal-500/40 flex-shrink-0">
            {data.title || 'Prompt'}
          </span>
          <span className="w-1.5 h-1.5 rounded-full bg-teal-400 flex-shrink-0" />
          <span className="text-[9px] font-mono text-teal-500/70 ml-auto flex-shrink-0">PR</span>
        </div>
        {/* Flexible rectangle body: wraps every long word (break-all) and
            grows the card height — never trimmed, never ellipsized here
            (full raw text lives in the detail overlay). */}
        <div className="graph-card-title text-[11px] leading-[14px] text-teal-100/90 whitespace-pre-wrap break-all">
          {data.text || 'Prompt'}
        </div>
      </div>
    </div>
  );
});

PromptNode.displayName = 'PromptNode';
