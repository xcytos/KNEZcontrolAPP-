import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { X, FileText, Loader } from 'lucide-react';
import { Document } from '../DocumentList';
import { formatDateTime } from '../../../../utils/datetime';
import DocumentMarkdown from '../DocumentMarkdown';
import { useDocumentContent } from '../useDocumentContent';

export const DOCLIST_VIEWER_W = 360;
export const DOCLIST_VIEWER_H = 420;

const getTypeColor = (type: string) => {
  const colors: Record<string, string> = {
    requirement: 'bg-blue-900/30 text-blue-400 border-blue-700',
    design: 'bg-purple-900/30 text-purple-400 border-purple-700',
    note: 'bg-zinc-700/30 text-zinc-400 border-zinc-600',
    form: 'bg-green-900/30 text-green-400 border-green-700',
    specification: 'bg-orange-900/30 text-orange-400 border-orange-700',
    other: 'bg-zinc-700/30 text-zinc-400 border-zinc-600',
  };
  return colors[type] || colors.other;
};

export const DocumentViewerNode = memo(({ data }: NodeProps) => {
  const doc: Document | undefined = data.document;
  // P-074: hooks run BEFORE the early return — the canvas viewer fetches the
  // full content too (list metadata never carries it), same bridge + cache
  // as the sidebar DocumentViewer.
  const { content: fetched, loading } = useDocumentContent(doc?.document_id, doc?.content);
  if (!doc) return null;

  const content = (doc.content || fetched || '').trim();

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
        className={`graph-card bg-zinc-900 border border-pink-500/50 rounded-xl shadow-2xl overflow-hidden flex flex-col rf-no-wheel ${
          data.matched ? 'ring-2 ring-yellow-400' : ''
        }`}
        style={{ width: DOCLIST_VIEWER_W, height: DOCLIST_VIEWER_H }}
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 px-3 py-2 border-b border-zinc-800 bg-pink-950/40 flex-shrink-0">
          <div className="flex items-start gap-2 min-w-0">
            <FileText className="w-4 h-4 text-pink-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[10px] uppercase text-pink-400 tracking-wide">Document Viewer</div>
              <div className="text-sm font-semibold text-zinc-100 break-words leading-snug">
                {doc.title}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className={`text-[10px] px-1.5 py-0.5 rounded border ${getTypeColor(doc.doc_type)}`}>
                  {doc.doc_type}
                </span>
                <span className="text-[10px] text-zinc-500">
                  {doc.created_at ? formatDateTime(doc.created_at) : ''}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (typeof data.onClose === 'function') data.onClose();
            }}
            className="p-1 shrink-0 hover:bg-zinc-800 rounded transition-colors"
            title="Close viewer"
          >
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>

        <div
          className="flex-1 overflow-y-auto px-3 py-2 min-h-0 rf-no-wheel"
          onWheel={(e) => {
            // Keep wheel/trackpad scroll inside the viewer — never zoom the graph
            e.stopPropagation();
          }}
        >
          {content ? (
            <DocumentMarkdown content={content} />
          ) : loading ? (
            <div className="text-xs text-zinc-500 italic flex items-center gap-1.5">
              <Loader className="w-3 h-3 animate-spin text-pink-400" />
              Loading content…
            </div>
          ) : (
            <div className="text-xs text-zinc-500 italic">No content stored for this document.</div>
          )}
        </div>

        {doc.tags && doc.tags.length > 0 && (
          <div className="flex gap-1 flex-wrap px-3 py-1.5 border-t border-zinc-800 flex-shrink-0">
            {doc.tags.slice(0, 6).map((tag, i) => (
              <span key={i} className="text-[10px] px-1.5 py-0.5 bg-zinc-800 rounded text-zinc-300">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

DocumentViewerNode.displayName = 'DocumentViewerNode';
