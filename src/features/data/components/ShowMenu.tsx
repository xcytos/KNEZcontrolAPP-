import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckSquare, ChevronDown, AlertTriangle } from 'lucide-react';

/**
 * P-053.4: ONE shared "Show" menu for the full-view header and the
 * relationship-graph header.
 *
 * - a button opens a list of node/entry switches (one toggle per item)
 * - per-item error display: load failures (prop `errors` keyed by item key)
 *   and runtime errors thrown while toggling are shown inline in red
 * - FORWARD LAYER: the popover renders through a React portal into
 *   document.body with a fixed position + z-[120], so it is never clipped
 *   by toolbar overflow/transform ancestors (the old inline dropdown was)
 */
export interface ShowMenuItem {
  key: string;
  label: string;
  /** tailwind text-color class for the item dot, e.g. 'text-teal-400' */
  color: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** inline error for this item (merged with `errors[key]`) */
  error?: string | null;
  /** P-055.1.3: section heading rendered ABOVE this item (non-interactive).
   *  A new heading is emitted whenever the value differs from the previous
   *  item's, so consecutive items sharing a group collapse under one header. */
  groupLabel?: string;
  /** P-055.1.3: indent steps for grouped children (raw prompt → improvised
   *  v1, v2, … are nested under their group heading). */
  indent?: number;
}

interface ShowMenuProps {
  items: ShowMenuItem[];
  /** errors keyed by item key (host load failures) */
  errors?: Record<string, string | undefined>;
  align?: 'left' | 'center' | 'right';
  title?: string;
}

type Pos = { top: number; left: number; right: number } | null;

export const ShowMenu: React.FC<ShowMenuProps> = ({
  items,
  errors,
  align = 'left',
  title = 'Show',
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos>(null);
  const [runtimeErrors, setRuntimeErrors] = useState<Record<string, string>>({});
  const btnRef = useRef<HTMLButtonElement>(null);

  // Anchor the portal popover to the button (recomputed on open so it
  // survives toolbar reflows; re-anchored on scroll/resize while open).
  const reposition = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    setPos({
      top: r.bottom + 8,
      // center align anchors on the button's MIDPOINT (translateX(-50%))
      left: align === 'center' ? r.left + r.width / 2 : r.left,
      right: window.innerWidth - r.right,
    });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    reposition();
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, reposition]);

  const handleToggle = (item: ShowMenuItem) => {
    try {
      item.onChange(!item.checked);
      setRuntimeErrors(prev => {
        if (!(item.key in prev)) return prev;
        const next = { ...prev };
        delete next[item.key];
        return next;
      });
    } catch (err) {
      // "error display if arises" — a toggle that blows up is surfaced
      // inline instead of dying silently in the console.
      setRuntimeErrors(prev => ({
        ...prev,
        [item.key]: err instanceof Error ? err.message : String(err),
      }));
    }
  };

  const itemError = (item: ShowMenuItem): string | null =>
    runtimeErrors[item.key] || item.error || errors?.[item.key] || null;

  const content = (
    <>
      <button
        ref={btnRef}
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-all ${
          open
            ? 'border-blue-600 bg-blue-600/20 text-blue-300'
            : 'border-zinc-700 bg-zinc-800/50 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
        }`}
        title={title}
      >
        <CheckSquare className="w-3.5 h-3.5" />
        <span>{title}</span>
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        pos &&
        createPortal(
          <>
            {/* outside-click backdrop (also a forward layer) */}
            <div
              className="fixed inset-0 z-[119]"
              onClick={() => setOpen(false)}
              aria-hidden
            />
            <div
              role="menu"
              className="fixed z-[120] min-w-44 max-h-[70vh] overflow-y-auto bg-zinc-800 border border-zinc-700 rounded-lg shadow-2xl py-1.5"
              style={{
                top: pos.top,
                left: align === 'right' ? undefined : pos.left,
                right: align === 'right' ? Math.max(8, pos.right) : undefined,
                transform: align === 'center' ? 'translateX(-50%)' : undefined,
              }}
            >
              {items.map((item, idx) => {
                const err = itemError(item);
                // P-055.1.3: emit a section heading when the group changes —
                // the ordered list reads prompt → checkpoint → dev event →
                // document, with raw/improvised children nested under Prompt.
                const prevGroup = idx > 0 ? items[idx - 1].groupLabel : undefined;
                const showGroup =
                  !!item.groupLabel && item.groupLabel !== prevGroup;
                const indent = Math.max(0, item.indent ?? 0);
                return (
                  <div key={item.key} className="px-1">
                    {showGroup && (
                      <div
                        className="px-2.5 pt-2 pb-1 text-[10px] font-mono uppercase tracking-widest text-zinc-500"
                        role="presentation"
                      >
                        {item.groupLabel}
                      </div>
                    )}
                    <button
                      role="menuitemcheckbox"
                      aria-checked={item.checked}
                      onClick={() => handleToggle(item)}
                      style={indent ? { paddingLeft: 10 + indent * 12 } : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors ${
                        item.checked
                          ? 'text-zinc-100 hover:bg-zinc-700'
                          : 'text-zinc-500 hover:bg-zinc-700 hover:text-zinc-300'
                      }`}
                    >
                      {/* switch */}
                      <span
                        className={`w-7 h-4 rounded-full relative flex-shrink-0 transition-colors ${
                          item.checked ? 'bg-teal-500' : 'bg-zinc-600'
                        }`}
                        aria-hidden
                      >
                        <span
                          className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${
                            item.checked ? 'left-3.5' : 'left-0.5'
                          }`}
                        />
                      </span>
                      <span className={`w-1.5 h-1.5 rounded-full ${item.color} flex-shrink-0`} />
                      <span className="truncate">{item.label}</span>
                      {err && <AlertTriangle className="w-3.5 h-3.5 text-red-400 flex-shrink-0 ml-auto" />}
                    </button>
                    {err && (
                      <div className="flex items-start gap-1.5 px-2.5 pb-1.5 pl-10 -mt-0.5">
                        <span className="text-[10px] leading-tight text-red-400 break-words">
                          {err}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>,
          document.body,
        )}
    </>
  );

  return content;
};

export default ShowMenu;
