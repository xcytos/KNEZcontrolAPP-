import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { FolderOpen, Plus, Minus } from 'lucide-react';
import { Document } from '../DocumentList';

const MAX_ROWS = 4;

/**
 * Project-level DOCS — global knowledge records for the whole project
 * (project_id / project_name), distinct from session-scoped emerald DOCS.
 * Violet theme so it reads as the project shelf, not a session box.
 */
export const ProjectDocumentsNode = memo(({ data }: NodeProps) => {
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
      <Handle type="target" position={Position.Top} id="t-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Right} id="t-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Bottom} id="t-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="target" position={Position.Left} id="t-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Top} id="s-top" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Right} id="s-right" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Bottom} id="s-bottom" className="!bg-transparent !border-transparent w-1.5 h-1.5" />
      <Handle type="source" position={Position.Left} id="s-left" className="!bg-transparent !border-transparent w-1.5 h-1.5" />

      <div
        className={`graph-card w-[270px] bg-zinc-900 border border-purple-500/50 rounded-xl shadow-lg transition-all ${
          data.matched ? 'ring-2 ring-yellow-400' : ''
        } ${data.selected ? 'shadow-[0_0_0_2px_#f4f4f5,0_0_28px_rgba(168,85,247,0.45)]' : ''}`}
        title={`${documents.length} project-level document(s) — global knowledge records`}
      >
        <div className="node-badge flex items-center justify-between px-2 pt-1.5 pb-1 border-b border-zinc-800 bg-purple-950/30">
          <div className="flex items-center gap-1 text-[9px] font-mono text-purple-300 uppercase tracking-wide">
            <FolderOpen className="w-3 h-3" />
            Project Docs
          </div>
          <div className="text-[10px] font-mono text-purple-300">{documents.length}</div>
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
              className="w-full flex items-start gap-1.5 px-2 py-1 text-left hover:bg-purple-900/40 transition-colors group/row"
              title={`${doc.title} — double-click to open`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 flex-shrink-0 mt-1.5" />
              <span className="text-xs leading-5 text-zinc-100 break-words whitespace-normal flex-1">
                {doc.title}
              </span>
              <span className="text-[10px] uppercase text-purple-300 flex-shrink-0 mt-0.5">
                {doc.doc_type.slice(0, 4)}
              </span>
            </button>
          ))}
          {documents.length === 0 && (
            <div className="px-2 py-1 text-[10px] italic text-purple-300/80">empty</div>
          )}
        </div>

        {canToggle && (
          <button
            onClick={handleToggle}
            className="w-full flex items-center justify-center gap-1 px-2 py-1 border-t border-zinc-800 text-[10px] text-purple-300 hover:bg-purple-900/30 hover:text-purple-200 transition-colors"
            title={expanded ? 'Collapse project documents' : `Show all ${documents.length} project documents`}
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

ProjectDocumentsNode.displayName = 'ProjectDocumentsNode';
