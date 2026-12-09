import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { FileText } from 'lucide-react';
import { Document } from '../DocumentList';

const MAX_ROWS = 4;

export const SessionDocumentsNode = memo(({ data }: NodeProps) => {
  const documents: Document[] = data.documents || [];
  const visible = documents.slice(0, MAX_ROWS);
  const hidden = documents.length - visible.length;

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
        className={`graph-card w-[180px] bg-zinc-900 border border-emerald-500/45 rounded-xl shadow-lg transition-all ${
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
                e.stopPropagation();
                if (data.onOpenDocument) data.onOpenDocument(doc.document_id);
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1 text-left hover:bg-emerald-900/40 transition-colors group/row"
              title={doc.title}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
              <span className="text-xs leading-5 text-zinc-100 truncate flex-1">
                {doc.title}
              </span>
              <span className="text-[10px] uppercase text-emerald-300 flex-shrink-0">
                {doc.doc_type.slice(0, 4)}
              </span>
            </button>
          ))}
          {hidden > 0 && (
            <div className="px-2 py-0.5 text-[10px] italic text-emerald-300">
              +{hidden} more…
            </div>
          )}
          {documents.length === 0 && (
            <div className="px-2 py-1 text-[10px] italic text-emerald-300/80">empty</div>
          )}
        </div>
      </div>
    </div>
  );
});

SessionDocumentsNode.displayName = 'SessionDocumentsNode';
