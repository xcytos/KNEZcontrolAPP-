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
      <Handle
        type="target"
        position={Position.Top}
        className="w-2 h-2 !bg-pink-600"
      />

      <div
        className={`w-[180px] bg-pink-950/50 border border-pink-700 rounded-md shadow-lg transition-all ${
          data.matched ? 'ring-2 ring-yellow-400' : ''
        }`}
        title={`${documents.length} document(s) in this session`}
      >
        <div className="flex items-center justify-between px-2 pt-1.5 pb-1 border-b border-pink-800/70">
          <div className="flex items-center gap-1 text-[10px] text-pink-300 font-semibold uppercase tracking-wide">
            <FileText className="w-3 h-3" />
            Docs
          </div>
          <div className="text-[10px] text-pink-400 font-mono">{documents.length}</div>
        </div>

        <div className="py-1">
          {visible.map(doc => (
            <button
              key={doc.document_id}
              onClick={(e) => {
                e.stopPropagation();
                if (data.onOpenDocument) data.onOpenDocument(doc.document_id);
              }}
              className="w-full flex items-center gap-1.5 px-2 py-0.5 text-left hover:bg-pink-900/60 transition-colors group/row"
              title={doc.title}
            >
              <span className="w-1 h-1 rounded-full bg-pink-500 flex-shrink-0" />
              <span className="text-[10px] leading-4 text-pink-100 truncate flex-1">
                {doc.title}
              </span>
              <span className="text-[8px] uppercase text-pink-400/80 flex-shrink-0">
                {doc.doc_type.slice(0, 4)}
              </span>
            </button>
          ))}
          {hidden > 0 && (
            <div className="px-2 py-0.5 text-[9px] italic text-pink-400/70">
              +{hidden} more…
            </div>
          )}
          {documents.length === 0 && (
            <div className="px-2 py-1 text-[9px] italic text-pink-400/50">empty</div>
          )}
        </div>
      </div>
    </div>
  );
});

SessionDocumentsNode.displayName = 'SessionDocumentsNode';
