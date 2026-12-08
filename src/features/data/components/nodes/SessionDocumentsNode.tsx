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
        className={`w-[180px] bg-pink-950/50 border border-pink-700 rounded-md shadow-lg transition-all ${
          data.matched ? 'ring-2 ring-yellow-400' : ''
        }`}
        title={`${documents.length} document(s) in this session`}
      >
        <div className="flex items-center justify-between px-2 pt-1.5 pb-1 border-b border-pink-800/70">
          <div className="flex items-center gap-1 text-xs text-pink-200 font-semibold uppercase tracking-wide">
            <FileText className="w-3.5 h-3.5" />
            Docs
          </div>
          <div className="text-xs text-pink-200 font-mono">{documents.length}</div>
        </div>

        <div className="py-1">
          {visible.map(doc => (
            <button
              key={doc.document_id}
              onClick={(e) => {
                e.stopPropagation();
                if (data.onOpenDocument) data.onOpenDocument(doc.document_id);
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1 text-left hover:bg-pink-900/60 transition-colors group/row"
              title={doc.title}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-pink-400 flex-shrink-0" />
              <span className="text-xs leading-5 text-pink-50 truncate flex-1">
                {doc.title}
              </span>
              <span className="text-[10px] uppercase text-pink-300 flex-shrink-0">
                {doc.doc_type.slice(0, 4)}
              </span>
            </button>
          ))}
          {hidden > 0 && (
            <div className="px-2 py-0.5 text-[10px] italic text-pink-300">
              +{hidden} more…
            </div>
          )}
          {documents.length === 0 && (
            <div className="px-2 py-1 text-[10px] italic text-pink-300/80">empty</div>
          )}
        </div>
      </div>
    </div>
  );
});

SessionDocumentsNode.displayName = 'SessionDocumentsNode';
