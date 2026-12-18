import React, { useEffect, useState } from 'react';
import { X, ArrowLeft, FileText } from 'lucide-react';
import { useNodeDetail, NodeDetail, NodeDetailKind } from '../NodeDetailContext';
import { TimelineEventDetail } from '../../data/components/TimelineEventDetail';
import { DocumentViewer } from '../../data/components/DocumentViewer';
import type { Document } from '../../data/components/DocumentList';
import { formatDateTime } from '../../../utils/datetime';

/**
 * P-066: the GLOBAL node-detail sidebar.
 *
 * One LEFT-docked panel (attached to the nav sidebar) renders whatever block
 * was clicked, anywhere:
 *  - checkpoint / event / prompt / cycle / state / decision… → the shared
 *    TimelineEventDetail body (header + close included — same component the
 *    graph popup's "View Details" and the timeline bottom sheet used);
 *  - document → the shared DocumentViewer in inline mode;
 *  - session / project / ticket / improvised → compact card bodies;
 *  - anything else → a raw JSON fallback (never a dead end).
 *
 * Mounted ONCE in MainLayout (NodeDetailProvider wraps the whole layout) so
 * the detail persists across lens switches and shows for every view.
 */
const KIND_LABELS: Partial<Record<NodeDetailKind, string>> = {
  checkpoint: 'Checkpoint',
  event: 'Event',
  dev_event: 'Dev Event',
  decision: 'Decision',
  insight: 'Insight',
  pattern: 'Pattern',
  file: 'File',
  document: 'Document',
  prompt: 'Prompt',
  cycle: 'Cycle',
  ticket: 'Ticket',
  state: 'Session State',
  session: 'Session',
  project: 'Project',
  improvised: 'Improvised',
  doclist: 'Documents',
  projectdoclist: 'Project documents',
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex justify-between gap-3 py-1 text-sm">
    <span className="text-zinc-400 flex-shrink-0">{label}</span>
    <span className="text-zinc-200 text-right min-w-0 break-words">{children}</span>
  </div>
);

const CardBody: React.FC<{ detail: NodeDetail; openDetail: (d: NodeDetail) => void }> = ({
  detail,
  openDetail,
}) => {
  const d = detail.data || {};
  switch (detail.kind) {
    case 'session': {
      const s = d.session || d;
      return (
        <div className="space-y-1">
          <Row label="Session ID">
            <span className="font-mono break-all" title={s.session_id || s.id}>
              {s.session_id || s.id || '—'}
            </span>
          </Row>
          {s.display_id && <Row label="Display ID"><span className="font-mono">{s.display_id}</span></Row>}
          {s.project_id && (
            <Row label="Project">
              <span className="font-mono break-all">{s.project_id}</span>
            </Row>
          )}
          {s.created_at && <Row label="Created">{formatDateTime(s.created_at)}</Row>}
          {s.status && <Row label="Status">{s.status}</Row>}
          {d.documentCount !== undefined && <Row label="Documents">{d.documentCount}</Row>}
          {d.checkpointCount !== undefined && <Row label="Checkpoints">{d.checkpointCount}</Row>}
          {s.name && detail.title !== s.name && <Row label="Name">{s.name}</Row>}
        </div>
      );
    }
    case 'project': {
      const p = d.project || d;
      return (
        <div className="space-y-1">
          <Row label="Project ID">
            <span className="font-mono break-all" title={p.project_id}>
              {p.project_id || '—'}
            </span>
          </Row>
          {d.sessionCount !== undefined && <Row label="Sessions">{d.sessionCount}</Row>}
          {d.documentCount !== undefined && <Row label="Documents">{d.documentCount}</Row>}
          {p.parent_project_id && (
            <Row label="Parent">
              <span className="font-mono break-all">{p.parent_project_id}</span>
            </Row>
          )}
          {p.project_path && (
            <div className="pt-2 text-xs text-zinc-500 font-mono break-all">{p.project_path}</div>
          )}
        </div>
      );
    }
    case 'ticket': {
      const t = d.ticket || d;
      const tid = t.ticket_id || t.title;
      return (
        <div className="space-y-2">
          {tid && (
            <Row label="Ticket ID">
              <span className="font-mono break-all" title={tid}>
                {tid}
              </span>
            </Row>
          )}
          <div className="flex flex-wrap gap-1.5">
            {t.status && (
              <span className="px-2 py-0.5 text-[10px] uppercase tracking-wide rounded border border-zinc-700 bg-zinc-800 text-zinc-300">
                {t.status}
              </span>
            )}
            {t.priority && (
              <span className="px-2 py-0.5 text-[10px] uppercase tracking-wide rounded border border-zinc-700 bg-zinc-800 text-zinc-300">
                {t.priority}
              </span>
            )}
            {t.category || t.type ? (
              <span className="px-2 py-0.5 text-[10px] uppercase tracking-wide rounded border border-zinc-700 bg-zinc-800 text-zinc-300">
                {t.category || t.type}
              </span>
            ) : null}
          </div>
          {(t.description || t.text) && (
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
              {t.description || t.text}
            </p>
          )}
          {t.resolution ? (
            <div>
              <div className="text-[10px] text-zinc-500 uppercase tracking-wide mb-1">Resolution</div>
              <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                {t.resolution}
              </p>
            </div>
          ) : (
            <div className="text-xs text-zinc-600 italic">Unresolved.</div>
          )}
          {t.root_cause && (
            <div className="text-xs text-zinc-500 leading-relaxed break-words">
              <span className="uppercase tracking-wide">Root cause: </span>
              {t.root_cause}
            </div>
          )}
          {(t.prompt_id || t.promptId) && (
            <Row label="Prompt">
              <span className="font-mono break-all">{t.prompt_id || t.promptId}</span>
            </Row>
          )}
          {(t.resolved_at || t.timestamp || t.created_at) && (
            <Row label="Updated">
              {formatDateTime(t.resolved_at || t.timestamp || t.created_at)}
            </Row>
          )}
        </div>
      );
    }
    case 'improvised': {
      // Graph nodes carry `version` (display) + `title` (prompt label);
      // audit blocks carry `iterationNo` + `promptId`. Accept both.
      const version =
        d.version ?? (d.iterationNo !== undefined ? Number(d.iterationNo) + 1 : undefined);
      const label = d.promptId || d.title;
      return (
        <div className="space-y-2">
          {version !== undefined && <Row label="Version">v{version}</Row>}
          {label && (
            <Row label="Prompt">
              <span className="font-mono break-all">{label}</span>
            </Row>
          )}
          {d.timestamp && <Row label="Time">{formatDateTime(d.timestamp)}</Row>}
          {(d.text || d.improvised_text) && (
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
              {d.text || d.improvised_text}
            </p>
          )}
        </div>
      );
    }
    case 'doclist':
    case 'projectdoclist': {
      const docs: any[] = Array.isArray(d.documents) ? d.documents : [];
      return (
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wide text-zinc-500">
            {docs.length} document{docs.length === 1 ? '' : 's'}
          </div>
          {docs.length === 0 && (
            <div className="text-xs text-zinc-600 italic">No documents yet.</div>
          )}
          {docs.slice(0, 300).map((doc, i) => (
            <button
              key={doc.document_id || i}
              onClick={() =>
                openDetail({
                  kind: 'document',
                  id: String(doc.document_id || doc.title || `doc-${i}`),
                  source: detail.source,
                  title: doc.title,
                  document: doc,
                })
              }
              className="w-full flex items-start gap-2 text-left px-2.5 py-2 rounded border border-zinc-800 bg-zinc-800/40 hover:border-zinc-600 hover:bg-zinc-800 transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-pink-400 flex-shrink-0 mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-zinc-200 truncate">
                  {doc.title || doc.document_id}
                </span>
                <span className="block text-[10px] text-zinc-500 font-mono truncate">
                  {doc.doc_type || ''}
                </span>
              </span>
            </button>
          ))}
        </div>
      );
    }
    default:
      return (
        <pre className="text-xs text-zinc-400 whitespace-pre-wrap break-words">
          {JSON.stringify(d, null, 2)}
        </pre>
      );
  }
};

export const NodeDetailPanel: React.FC = () => {
  const { detail, openDetail, closeDetail } = useNodeDetail();
  // P-066: document DRILL-THROUGH — "View Full Document" inside an event body
  // swaps this panel to the shared DocumentViewer instead of unmounting it.
  // Keyed by owner id so switching details never leaks a stale drill.
  const [drill, setDrill] = useState<{ owner: string; doc: Document } | null>(null);

  // ESC closes the global detail (viewers keep their own ESC semantics for
  // everything else — this only fires while the panel is open).
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detail, closeDetail]);

  if (!detail) return null;

  const label = KIND_LABELS[detail.kind] || detail.kind;
  const drilled = drill && drill.owner === detail.id ? drill.doc : null;
  const activeDoc = drilled || detail.document || null;
  // Session/project/doclist nodes carry an onNavigate (double-click in the
  // graph) — surface it so the panel keeps the old "View Details → go there"
  // affordance for navigation-only blocks.
  const navigate = detail.data && typeof detail.data.onNavigate === 'function'
    ? detail.data.onNavigate
    : null;

  return (
    <div
      className="relative z-[60] shrink-0 h-full min-h-0 w-[440px] max-w-[92vw] bg-zinc-900 border-r border-zinc-800 shadow-2xl flex flex-col"
      data-node-detail-kind={detail.kind}
      data-node-detail-source={detail.source}
      role="complementary"
      aria-label={`${label} detail`}
    >
      {activeDoc ? (
        <div className="flex flex-col min-h-0 flex-1">
          {drilled && (
            <div className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800 bg-zinc-900 flex-shrink-0">
              <button
                onClick={() => setDrill(null)}
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-zinc-300 hover:bg-zinc-800 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <span className="truncate text-[11px] text-zinc-500">{label}</span>
            </div>
          )}
          <DocumentViewer
            document={activeDoc}
            onClose={closeDetail}
            showMetadataByDefault
            inline
          />
        </div>
      ) : detail.event ? (
        /* Shared timeline body — brings its own header + close (the exact UI
           the graph popup's "View Details" used to open). */
        <TimelineEventDetail
          event={detail.event}
          onClose={closeDetail}
          onViewDocument={doc => setDrill({ owner: detail.id, doc })}
        />
      ) : (
        <>
          <div className="flex items-start justify-between p-4 border-b border-zinc-800 flex-shrink-0">
            <div className="min-w-0 pr-3">
              <div className="text-xs text-zinc-500 uppercase">{label}</div>
              <div className="text-sm font-semibold text-zinc-100 mt-1 truncate">
                {detail.title || detail.id}
              </div>
              <div className="text-[10px] text-zinc-600 mt-0.5">via {detail.source}</div>
            </div>
            <button
              onClick={closeDetail}
              className="p-1 hover:bg-zinc-800 rounded transition-colors flex-shrink-0"
              aria-label="Close detail"
            >
              <X className="w-4 h-4 text-zinc-400" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-4">
            <CardBody detail={detail} openDetail={openDetail} />
            {navigate && (
              <button
                onClick={() => navigate()}
                className="w-full mt-4 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm font-medium transition-colors"
              >
                Open {label}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default NodeDetailPanel;
