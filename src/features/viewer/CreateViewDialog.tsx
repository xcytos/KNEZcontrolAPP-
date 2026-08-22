import React, { useState, useCallback } from 'react';
import { Loader, CheckCircle, XCircle } from 'lucide-react';

export interface SessionValidationResult {
  valid: boolean;
  resolvedId?: string;
  displayId?: string;
  sessionName?: string;
  sessionStatus?: string;
  projectId?: string;
  error?: string;
}

interface CreateViewDialogProps {
  defaultName: string;
  onSave: (
    name: string,
    sessionId?: string,
    projectId?: string,
    meta?: { sessionDisplayId?: string; sessionNameSnapshot?: string },
  ) => void;
  onClose: () => void;
  /** When set, dialog requires a TAQWIN session reference (UUID or display id) validated before save. */
  requireSessionId?: boolean;
  /** Pre-fill for the "Use current" chip (live FullViewer sessionContext). */
  currentSessionId?: string;
  /** Async resolver — accepts UUID or display id, returns canonical id + metadata. */
  validateSessionId?: (input: string) => Promise<SessionValidationResult>;
}

export const CreateViewDialog: React.FC<CreateViewDialogProps> = ({
  defaultName,
  onSave,
  onClose,
  requireSessionId = false,
  currentSessionId,
  validateSessionId,
}) => {
  const [name, setName] = useState(defaultName);
  const [sessionIdInput, setSessionIdInput] = useState('');
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<SessionValidationResult | null>(null);

  const runValidation = useCallback(async (raw: string) => {
    if (!validateSessionId || !raw.trim()) {
      setValidation(null);
      return;
    }
    setValidating(true);
    try {
      setValidation(await validateSessionId(raw));
    } catch (err) {
      setValidation({ valid: false, error: (err as Error).message || 'Validation failed' });
    } finally {
      setValidating(false);
    }
  }, [validateSessionId]);

  const handleSave = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (requireSessionId) {
      if (!validation?.valid || !validation.resolvedId) return;
      onSave(trimmed, validation.resolvedId, validation.projectId, {
        sessionDisplayId: validation.displayId,
        sessionNameSnapshot: validation.sessionName,
      });
      return;
    }
    onSave(trimmed);
  }, [name, onSave, requireSessionId, validation]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSave();
    if (e.key === 'Escape') onClose();
  }, [handleSave, onClose]);

  const saveDisabled = !name.trim() || (requireSessionId && (!validation?.valid || validating));

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-50" onClick={onClose} />
      <div className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none">
        <div
          className="bg-zinc-900 border border-zinc-700 rounded-lg shadow-2xl w-80 pointer-events-auto"
          onKeyDown={handleKeyDown}
        >
          <div className="px-4 py-3 border-b border-zinc-800">
            <h3 className="text-sm font-medium text-zinc-200">Save View</h3>
          </div>
          <div className="px-4 py-3 space-y-3">
            <input
              autoFocus
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="View name..."
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-blue-500 transition-colors"
            />

            {requireSessionId && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1">
                  <input
                    value={sessionIdInput}
                    onChange={e => {
                      setSessionIdInput(e.target.value);
                      setValidation(null);
                    }}
                    onBlur={() => runValidation(sessionIdInput)}
                    placeholder="TAQWIN session ID or display ID (e.g. CA024)"
                    className="flex-1 min-w-0 bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-blue-500 transition-colors font-mono"
                  />
                  {currentSessionId && (
                    <button
                      onClick={() => {
                        setSessionIdInput(currentSessionId);
                        runValidation(currentSessionId);
                      }}
                      title={`Use current session (${currentSessionId.slice(0, 8)}...)`}
                      className="px-2 py-1.5 text-[10px] whitespace-nowrap bg-blue-900/40 text-blue-300 hover:bg-blue-900/60 rounded border border-blue-800 transition-colors flex-shrink-0"
                    >
                      Use current
                    </button>
                  )}
                </div>

                {/* Validation status line */}
                {validating && (
                  <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                    <Loader className="w-3 h-3 animate-spin" /> Verifying session...
                  </div>
                )}
                {!validating && validation && (
                  validation.valid ? (
                    <div className="flex items-center gap-1 text-[10px] text-green-400">
                      <CheckCircle className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate">
                        {validation.sessionName || 'Session'} verified{validation.sessionStatus ? ` · ${validation.sessionStatus}` : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-[10px] text-red-400">
                      <XCircle className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate">{validation.error}</span>
                    </div>
                  )
                )}
                {!validating && !validation && sessionIdInput.trim() && (
                  <div className="text-[10px] text-zinc-500">Click away / press Enter to verify</div>
                )}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 px-4 py-3 border-t border-zinc-800">
            <button
              onClick={onClose}
              className="px-3 py-1 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saveDisabled}
              className="px-3 py-1 text-xs bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-700 disabled:text-zinc-500 text-white rounded transition-colors"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
