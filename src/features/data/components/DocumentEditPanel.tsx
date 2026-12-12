import React, { useEffect, useState } from 'react';
import { X, Save, Loader2, AlertCircle, Pencil } from 'lucide-react';
import { postgresService, OrmDocument } from '../../../services/data/DatabaseService';
import { formatDateTime } from '../../../utils/datetime';

interface DocumentEditPanelProps {
  record: OrmDocument;
  onClose: () => void;
  onSaved: (updated: OrmDocument) => void;
}

const KNOWN_TYPES = [
  'requirement',
  'design',
  'note',
  'form',
  'specification',
  'other',
];

const KNOWN_CATEGORIES = ['session', 'shared', 'canonical', 'constitutional', 'none'];

const inputCls =
  'w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900';

const labelCls = 'text-xs text-zinc-400 block mb-1';

export const DocumentEditPanel: React.FC<DocumentEditPanelProps> = ({
  record,
  onClose,
  onSaved,
}) => {
  const [title, setTitle] = useState(record.title ?? '');
  const [docType, setDocType] = useState(record.doc_type ?? 'other');
  const [slug, setSlug] = useState(record.slug ?? '');
  const [category, setCategory] = useState(record.category ?? '');
  const [purpose, setPurpose] = useState(record.purpose ?? '');
  const [projectName, setProjectName] = useState(record.project_name ?? '');
  const [tagsRaw, setTagsRaw] = useState((record.tags ?? []).join(', '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setTitle(record.title ?? '');
    setDocType(record.doc_type ?? 'other');
    setSlug(record.slug ?? '');
    setCategory(record.category ?? '');
    setPurpose(record.purpose ?? '');
    setProjectName(record.project_name ?? '');
    setTagsRaw((record.tags ?? []).join(', '));
  }, [record.document_id]);

  const tags = tagsRaw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  const typeOptions = Array.from(new Set([docType, ...KNOWN_TYPES].filter(Boolean)));
  const categoryOptions = Array.from(
    new Set([category, ...KNOWN_CATEGORIES].filter(Boolean))
  );

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await postgresService.updateDocument(record.document_id, {
        title: title.trim() || record.title,
        doc_type: docType,
        slug: slug.trim() || undefined,
        category: category.trim() || undefined,
        purpose: purpose.trim() || undefined,
        project_name: projectName.trim() || undefined,
        tags,
      });
      setSaved(true);
      onSaved(updated);
      setTimeout(() => setSaved(false), 1500);
    } catch (err: any) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String(err.message)
          : err instanceof Error
            ? err.message
            : String(err);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-96 border-l border-zinc-800 bg-zinc-900/50 flex flex-col">
      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/80">
        <h3 className="font-semibold text-zinc-200 flex items-center gap-2">
          <Pencil className="w-4 h-4 text-blue-400" />
          Edit Document
        </h3>
        <button
          onClick={onClose}
          className="p-1.5 hover:bg-zinc-800 rounded transition-colors"
          title="Close"
        >
          <X className="w-4 h-4 text-zinc-400" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="text-xs text-zinc-500 font-mono break-all">
          {record.document_id}
        </div>

        {error && (
          <div className="p-3 bg-red-900/20 border border-red-800 rounded text-red-300 text-xs flex gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-all">{error}</span>
          </div>
        )}

        <div>
          <label className={labelCls}>Title</label>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Doc Type</label>
            <select value={docType} onChange={(e) => setDocType(e.target.value)} className={inputCls}>
              {typeOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={inputCls}
            >
              <option value="">(none)</option>
              {categoryOptions
                .filter((c) => c !== '')
                .map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div>
          <label className={labelCls}>Slug</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="taqwin-my-doc-slug"
            className={`${inputCls} font-mono`}
          />
        </div>

        <div>
          <label className={labelCls}>Project</label>
          <input type="text" value={projectName} onChange={(e) => setProjectName(e.target.value)} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Purpose</label>
          <textarea
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            rows={2}
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Tags (comma-separated)</label>
          <input type="text" value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} className={inputCls} />
          {tags.length > 0 && (
            <div className="flex gap-1 flex-wrap mt-1.5">
              {tags.map((t, i) => (
                <span key={i} className="text-[10px] px-1.5 py-0.5 bg-zinc-700/50 rounded text-zinc-300">
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="text-[10px] text-zinc-600 font-mono space-y-0.5 pt-2 border-t border-zinc-800">
          <div>created: {record.created_at ? formatDateTime(record.created_at) : '—'}</div>
          <div>updated: {record.updated_at ? formatDateTime(record.updated_at) : '—'}</div>
          <div>v{record.version_number ?? 1}</div>
        </div>
      </div>

      <div className="p-3 border-t border-zinc-800 flex gap-2">
        <button
          onClick={onClose}
          className="flex-1 px-3 py-2 bg-zinc-800 text-zinc-300 rounded hover:bg-zinc-700 text-sm transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 px-3 py-2 bg-blue-900 text-blue-100 rounded hover:bg-blue-800 disabled:opacity-50 text-sm transition-colors flex items-center justify-center gap-2"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : saved ? (
            'Saved ✓'
          ) : (
            <>
              <Save className="w-4 h-4" />
              Save
            </>
          )}
        </button>
      </div>
    </div>
  );
};
