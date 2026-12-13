import { memo, type CSSProperties } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';

/**
 * P-055.2 — TICKET node (the "TICKET BOUNDARY {new node}" children).
 *
 * A compact card carrying the ticket id / type / priority / status, grouped
 * under the prompt that produced it (inside the PROMPT boundary). Pink =
 * work item, distinct from the teal prompt, violet improvisation and amber
 * checkpoint families. Height flows with the description text.
 * Rendered size MUST match nodeSize() in RelationshipGraph.
 */
const PRIORITY_COLOR: Record<string, string> = {
  CRITICAL: 'text-rose-300',
  HIGH: 'text-orange-300',
  MEDIUM: 'text-amber-300',
  LOW: 'text-zinc-400',
};

export const TicketNode = memo(({ data }: NodeProps) => {
  const cardStyle: CSSProperties = {};
  if (data.selected) {
    cardStyle.boxShadow = '0 0 0 2px #f4f4f5, 0 0 28px rgba(244, 114, 182, 0.45)';
  }
  if (data.located) {
    cardStyle.animation = 'locate-blink 0.9s step-end infinite';
  }
  const priority = String(data.priority || '').toUpperCase();
  const status = String(data.status || '').toUpperCase();
  const shortId = String(data.ticketId || data.title || 'TKT')
    .replace(/^T-/, '')
    .slice(0, 8);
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
        className={`graph-card w-[240px] min-h-[54px] bg-zinc-900 border border-pink-500/45 rounded-lg px-2.5 py-2 shadow-lg hover:shadow-pink-600/40 transition-all cursor-pointer ${
          data.matched ? 'ring-2 ring-yellow-400 ring-offset-0' : ''
        }`}
        style={cardStyle}
      >
        <div className="flex items-center gap-1.5 mb-1">
          <span className="node-badge text-[9px] font-mono px-1 py-px rounded bg-pink-500/20 text-pink-200 border border-pink-400/50 flex-shrink-0">
            {shortId}
          </span>
          {priority && (
            <span className={`text-[9px] font-mono ${PRIORITY_COLOR[priority] || 'text-zinc-400'}`}>
              {priority}
            </span>
          )}
          <span className="text-[9px] font-mono text-pink-400/80 ml-auto flex-shrink-0">
            {status || 'TKT'}
          </span>
        </div>
        <div className="graph-card-title text-[11px] leading-[14px] text-pink-100/90 whitespace-pre-wrap break-all">
          {data.text || data.description || 'Ticket'}
        </div>
      </div>
    </div>
  );
});

TicketNode.displayName = 'TicketNode';

export default TicketNode;
