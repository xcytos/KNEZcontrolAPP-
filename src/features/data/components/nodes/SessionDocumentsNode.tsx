import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { FileText, Plus, Minus } from 'lucide-react';
import { Document } from '../DocumentList';

const MAX_ROWS = 4;

export const SessionDocumentsNode = memo(({ data }: NodeProps) => {
  const documents: Document[] = data.documents || [];
  const expanded = !!data.expanded;
  const visible = expanded ? documents : documents.slice(0, MAX_ROWS);
  const hidden = documents.length - visible.length;
  const canToggle = documents.length > MAX_ROWS;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (typeof data.onToggleExpand === 'function') {
      data.onToggleExpand();
    }
  };

  return (
    <div className="group">
      {/* T-EDGE-01: invisible anchors on every side — edges attach on the
          side facing their counterpart (no more top-center-only). */}
      <Handle type="target" position={Position.Top} id="t-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Right} id="t-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Bottom} id="t-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Left} id="t-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Top} id="s-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Right} id="s-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Bottom} id="s-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Left} id="s-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />

      <div
        className={`graph-card w-[270px] bg-zinc-900 border border-emerald-500/45 rounded-xl shadow-lg transition-all ${
          data.matched ? 'ring-2 ring-yellow-400' : ''
        } ${data.selected ? 'shadow-[0_0_0_2px_#f4f4f5,0_0_28px_rgba(168,85,247,0.45)]' : ''}`}
        title={`${documents.length} document(s) in this session`}
      >
        <div className="node-badge flex items-center justify-between px-2 pt-1.5 pb-1 border-b border-zinc-800">
          <div className="flex items-center gap-1 text-[9px] font-mono text-emerald-300 uppercase tracking-wide">
            <FileText className="w-3 h-3" />
            DOCS
          </div>
          <div className="text-[10px] font-mono text-emerald-300">{documents.length}</div>
        </div>

        <div className="node-detail py-1">
          {visible.map(doc => (
            <button
              key={doc.document_id}
              onClick={(e) => {
                // P-073: single click on a row does NOT open the panel —
                // it only keeps the row click from selecting the parent node.
                e.stopPropagation();
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (data.onOpenDocument) data.onOpenDocument(doc.document_id);
              }}
              className="w-full flex items-start gap-1.5 px-2 py-1 text-left hover:bg-emerald-900/40 transition-colors group/row"
              title={`${doc.title} — double-click to open`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0 mt-1.5" />
              <span className="text-xs leading-5 text-zinc-100 break-words whitespace-normal flex-1">
                {doc.title}
              </span>
              <span className="text-[10px] uppercase text-emerald-300 flex-shrink-0 mt-0.5">
                {doc.doc_type.slice(0, 4)}
              </span>
            </button>
          ))}
          {documents.length === 0 && (
            <div className="px-2 py-1 text-[10px] italic text-emerald-300/80">empty</div>
          )}
        </div>

        {canToggle && (
          <button
            onClick={handleToggle}
            className="w-full flex items-center justify-center gap-1 px-2 py-1 border-t border-zinc-800 text-[10px] text-emerald-300 hover:bg-emerald-900/30 hover:text-emerald-200 transition-colors"
            title={expanded ? 'Collapse documents' : `Show all ${documents.length} documents in this session`}
          >
            {expanded ? (
              <>
                <Minus className="w-3 h-3" />
                Show less
              </>
            ) : (
              <>
                <Plus className="w-3 h-3" />
                {hidden > 0 ? `Show ${hidden} more` : 'Expand'}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
});

SessionDocumentsNode.displayName = 'SessionDocumentsNode';
