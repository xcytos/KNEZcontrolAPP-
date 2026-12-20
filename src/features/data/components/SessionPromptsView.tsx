import React, { useEffect, useRef, useState } from 'react';
import { Loader, AlertCircle, Flag, Radio, Ticket, MessageSquare, ChevronRight, ChevronDown } from 'lucide-react';
import { taqwinDataService } from '../../../services/data/TaqwinDataService';
import { formatDateTime } from '../../../utils/datetime';
import { createLoadCache } from '../utils/loadCache';

// P-053.3: prompt-data cache — the Prompts tab REMOUNTS on every view
// switch (timeline <-> graph <-> prompts); hydrate instantly from here
// instead of re-running the IPC + flashing the spinner each time.
const promptDataCache = createLoadCache<any>(60_000);

/** Quote-safe value for a querySelector attribute literal — jsdom has no
 *  CSS.escape (P-068: referencing it crashed the jump callback silently). */
const attrValue = (v: string) => v.replace(/["\\]/g, '\\$&');

/**
 * Prompts & State view (audit items #1 + #2, T-UI-01).
 *
 * Renders the four prompt-lifecycle data domains that had ZERO UI:
 *  1. State      — session_state blob (phase, prompt cycle meter, ticket
 *                  tracker, checkpoint cadence, dev events, last action)
 *  2. Cycles     — cycles table (meter, status, analysis, consolidated meaning)
 *  3. Prompts    — prompts table (P-00N, raw text, type/status badges)
 *  4. Tickets    — tickets table (priority/status/resolution)
 * All reads go through TaqwinDataService.getSessionPromptData (batched
 * sqlite_execute_query — same proven path as the checkpoint aggregate).
 */

interface SessionPromptsViewProps {
  sessionId: string;
  /** P-068: stat-dot jump from the session meta sidebar — show the Prompts
   *  tab and scroll to the resolved row (order-independent via promptId). */
  jumpTo?: { type: string; index: number; promptId?: string; nonce: number } | null;
}

const STATUS_COLORS: Record<string, string> = {
  OPTIMAL_STATE: 'bg-emerald-600/20 border-emerald-600/50 text-emerald-300',
  RESOLVED: 'bg-emerald-600/20 border-emerald-600/50 text-emerald-300',
  FULFILLED: 'bg-emerald-600/20 border-emerald-600/50 text-emerald-300',
  COMPLETED: 'bg-emerald-600/20 border-emerald-600/50 text-emerald-300',
  ANALYZED: 'bg-emerald-600/20 border-emerald-600/50 text-emerald-300',
  OPEN: 'bg-amber-600/20 border-amber-600/50 text-amber-300',
  RAW_STORED: 'bg-amber-600/20 border-amber-600/50 text-amber-300',
  PENDING: 'bg-amber-600/20 border-amber-600/50 text-amber-300',
  ITERATING: 'bg-blue-600/20 border-blue-600/50 text-blue-300',
  IN_PROGRESS: 'bg-blue-600/20 border-blue-600/50 text-blue-300',
  ACTIVE: 'bg-blue-600/20 border-blue-600/50 text-blue-300',
  PROCESSED: 'bg-blue-600/20 border-blue-600/50 text-blue-300',
  RESTRICTED: 'bg-red-600/20 border-red-600/50 text-red-300',
  BLOCKED: 'bg-red-600/20 border-red-600/50 text-red-300',
  FAILED: 'bg-red-600/20 border-red-600/50 text-red-300',
};

const TYPE_COLORS: Record<string, string> = {
  BUG: 'bg-red-600/20 border-red-600/50 text-red-300',
  FEATURE: 'bg-blue-600/20 border-blue-600/50 text-blue-300',
  REQUIREMENT: 'bg-purple-600/20 border-purple-600/50 text-purple-300',
  SECURITY: 'bg-red-600/20 border-red-600/50 text-red-300',
  REFACTOR: 'bg-cyan-600/20 border-cyan-600/50 text-cyan-300',
  NOTE: 'bg-zinc-600/20 border-zinc-500/50 text-zinc-300',
  COMMAND: 'bg-zinc-600/20 border-zinc-500/50 text-zinc-300',
};

const PRIORITY_COLORS: Record<string, string> = {
  urgent: 'bg-red-600/20 border-red-600/50 text-red-300',
  high: 'bg-orange-600/20 border-orange-600/50 text-orange-300',
  medium: 'bg-amber-600/20 border-amber-600/50 text-amber-300',
  low: 'bg-zinc-600/20 border-zinc-500/50 text-zinc-300',
};

const PHASE_LABELS: Record<string, string> = {
  AS01: 'Bootstrap',
  AS02: 'Map',
  AS03: 'Plan',
  AS04: 'Develop',
  AS05: 'Review',
  AS06: 'Complete',
};

const badgeClass = (map: Record<string, string>, key?: string) =>
  (key && map[key]) || 'bg-zinc-700/40 border-zinc-600/50 text-zinc-300';

const Badge: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <span className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border ${className}`}>
    {children}
  </span>
);

const SectionHeader: React.FC<{ icon: React.ReactNode; title: string; count?: number }> = ({ icon, title, count }) => (
  <div className="flex items-center gap-2 mb-3">
    <span className="text-zinc-500">{icon}</span>
    <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">{title}</h4>
    {count !== undefined && (
      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">{count}</span>
    )}
  </div>
);

export const SessionPromptsView: React.FC<SessionPromptsViewProps> = ({ sessionId, jumpTo }) => {
  const [data, setData] = useState<{ prompts: any[]; cycles: any[]; tickets: any[]; state: any | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // P-076: the GLOBAL detail panel is removed from this view — rows expand
  // INLINE instead (the pre-P-066 accordion restored per user): click a
  // cycle/prompt/ticket row to toggle its expanded view right below it.
  const [expandedPrompt, setExpandedPrompt] = useState<string | null>(null);
  const [expandedCycle, setExpandedCycle] = useState<string | null>(null);
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
  // P-045: State is a FIXED section (never a tab); the tabs below it pick
  // which of the CPT lists is focused. One shared asc/desc sort toggle.
  const [activeTab, setActiveTab] = useState<'cycles' | 'prompts' | 'tickets'>('cycles');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  // P-068: the scroll container for stat-dot jumps (root overflow div)
  const scrollRef = useRef<HTMLDivElement>(null);

  // P-068: stat-dot jump — show the Prompts tab and scroll to the exact row
  // the host resolved (data-prompt-id is order-independent, so asc/desc
  // sorts can't misland it). Re-runs when data arrives so a jump issued
  // while the lists were still loading still scrolls once they render.
  useEffect(() => {
    if (!jumpTo || jumpTo.type !== 'prompts') return;
    setActiveTab('prompts');
    const raf = requestAnimationFrame(() => {
      const root = scrollRef.current;
      if (!root) return;
      const sel = jumpTo.promptId
        ? `[data-prompt-id="${attrValue(jumpTo.promptId)}"]`
        : `[data-prompt-ord="${jumpTo.index}"]`;
      (root.querySelector(sel) as HTMLElement | null)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [jumpTo, data]);

  useEffect(() => {
    let cancelled = false;
    // P-053.3: hydrate from cache first — fresh entries skip the network
    // entirely; stale entries render immediately and refresh silently.
    const cached = promptDataCache.get(sessionId);
    if (cached) {
      setData(cached.data);
      setError(null);
      setLoading(false);
      if (promptDataCache.isFresh(cached)) return;
    } else {
      setLoading(true);
      setError(null);
    }
    (async () => {
      try {
        const d = await taqwinDataService.getSessionPromptData(sessionId);
        if (!cancelled) {
          setData(d);
          promptDataCache.set(sessionId, d);
        }
      } catch (err) {
        // a failed refresh keeps the cached view; only a cold failure
        // replaces the screen with the error state
        if (!cancelled && !cached) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <Loader className="w-6 h-6 animate-spin text-blue-400 mx-auto mb-2" />
          <div className="text-sm text-zinc-400">Loading prompts &amp; state…</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <div className="text-sm text-red-300 mb-3">{error}</div>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded text-sm text-zinc-200"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }

  const state = data?.state;
  const prompts = data?.prompts || [];
  const cycles = data?.cycles || [];
  const tickets = data?.tickets || [];

  // T-UI-01: the session_state blob has TWO shapes in the wild — the
  // session-MCP-written form (prompts_this_cycle/current_cycle/tickets_created/
  // events_logged/…) and the on-disk legacy form (in_cycle/cycle/total/
  // fulfilled/files/…). Read BOTH (same dual-shape rule as doc_registry F-012).
  const pt = state?.prompt_tracker;
  const tt = state?.ticket_tracker;
  const ct = state?.checkpoint_tracker;
  const dt = state?.dev_event_tracker;
  const lastAction = state?.last_action;
  const phase = state?.phase as string | undefined;

  const meterFilled = Number(pt?.in_cycle ?? pt?.prompts_this_cycle ?? 0);
  const meterCap = 5;
  const currentCycle = pt?.cycle ?? pt?.current_cycle;
  const totalPrompts = pt?.total_prompts ?? pt?.total ?? 0;
  const ticketsCreated = tt?.total ?? tt?.tickets_created ?? 0;
  const ticketsClosed = tt?.fulfilled ?? tt?.tickets_closed ?? 0;
  const checkpointsCreated = ct?.total ?? ct?.checkpoints_created ?? 0;
  const checkpointCadence = ct?.next_cadence_at ?? null;
  const checkpointLast = ct?.last_at ?? ct?.last_checkpoint_timestamp ?? null;
  const devEvents = dt?.total ?? dt?.events_logged ?? 0;
  const devFiles = dt?.files ?? dt?.files_changed ?? 0;
  const lastAt = lastAction?.at ?? lastAction?.timestamp ?? null;
  const lastStatus = lastAction?.continuity ?? lastAction?.status ?? null;

  const hasAnyData = prompts.length > 0 || cycles.length > 0 || tickets.length > 0 || !!state;

  if (!hasAnyData) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <MessageSquare className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <div className="text-sm font-medium text-zinc-400 mb-1">No prompt data for this session</div>
          <div className="text-xs text-zinc-600">
            Prompts, cycles, tickets and the session state blob appear here once TAQWIN prompt
            processing runs against this session.
          </div>
        </div>
      </div>
    );
  }

  const TABS: { id: typeof activeTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'cycles', label: 'Cycles', icon: <Radio className="w-3.5 h-3.5" />, count: cycles.length },
    { id: 'prompts', label: 'Prompts', icon: <MessageSquare className="w-3.5 h-3.5" />, count: prompts.length },
    { id: 'tickets', label: 'Tickets', icon: <Ticket className="w-3.5 h-3.5" />, count: tickets.length },
  ];

  // P-045: shared sort for the CPT lists — one asc/desc toggle beside the tabs
  const cmpNum = (a: number, b: number) => (sortDir === 'desc' ? b - a : a - b);
  const timeOf = (v: any, fallback = 0) => {
    const t = v ? new Date(v).getTime() : NaN;
    return Number.isFinite(t) ? t : fallback;
  };
  const sortedCycles = [...cycles].sort((a, b) =>
    cmpNum(
      timeOf(a.started_at, Number(a.cycle_number) || 0),
      timeOf(b.started_at, Number(b.cycle_number) || 0),
    ),
  );
  const sortedPrompts = [...prompts].sort((a, b) =>
    cmpNum(
      timeOf(a.created_at, Number(a.prompt_number) || 0),
      timeOf(b.created_at, Number(b.prompt_number) || 0),
    ),
  );
  const sortedTickets = [...tickets].sort((a, b) =>
    cmpNum(timeOf(a.created_at), timeOf(b.created_at)),
  );

  // P-049: per-cycle prompt range badge — "P1-P5" from the prompts that
  // belong to each cycle (p.cycle === cycle_number).
  const cyclePromptRange = new Map<string, string>();
  cycles.forEach((c: any) => {
    const nums = prompts
      .filter((p: any) => Number(p.cycle) === Number(c.cycle_number))
      .map((p: any) => Number(p.prompt_number))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    if (nums.length > 0) {
      const lo = Math.min(...nums);
      const hi = Math.max(...nums);
      cyclePromptRange.set(
        String(c.cycle_key ?? c.cycle_number),
        lo === hi ? `P${lo}` : `P${lo}-P${hi}`,
      );
    }
  });

  // P-049: tickets grouped by the prompt that created them (order follows
  // the sorted ticket list — newest group first under DESC).
  const promptInfoById = new Map<string, { num: number | null; cycle: any }>();
  prompts.forEach((p: any) => {
    promptInfoById.set(String(p.prompt_id), {
      num: Number.isFinite(Number(p.prompt_number)) ? Number(p.prompt_number) : null,
      cycle: p.cycle ?? null,
    });
  });
  const ticketGroups: { id: string; list: any[] }[] = [];
  const groupIndexById = new Map<string, number>();
  sortedTickets.forEach((t: any) => {
    const gid = t.prompt_id ? String(t.prompt_id) : '';
    let gi = groupIndexById.get(gid);
    if (gi === undefined) {
      gi = ticketGroups.length;
      groupIndexById.set(gid, gi);
      ticketGroups.push({ id: gid, list: [] });
    }
    ticketGroups[gi].list.push(t);
  });

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto p-6 text-sm">
      {/* ── 1. STATE (session_state blob) — FIXED, never a tab ────────── */}
      <section>
        {/* P-076: display-only header — the detail-panel toggle is removed
            (no click-to-expand anywhere in this view). */}
        <div className="w-full px-1 -mx-1 py-0.5">
          <SectionHeader icon={<Flag className="w-3.5 h-3.5" />} title="Session State" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Phase</div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-purple-300 font-mono">{phase || '—'}</span>
              {phase && PHASE_LABELS[phase] && (
                <span className="text-[10px] text-zinc-500">{PHASE_LABELS[phase]}</span>
              )}
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3 col-span-2 xl:col-span-1">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Prompt Cycle</div>
            <div className="text-sm font-bold text-blue-300">
              {pt ? `${meterFilled}/${meterCap} this cycle` : '—'}
            </div>
            <div className="mt-1.5 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-full transition-all"
                style={{ width: `${Math.min(100, (meterFilled / meterCap) * 100)}%` }}
              />
            </div>
            <div className="text-[10px] text-zinc-500 mt-1">
              cycle {currentCycle ?? '—'} · {totalPrompts} total prompts
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Tickets</div>
            <div className="text-sm font-bold text-emerald-300">
              {tt ? `${ticketsClosed}/${ticketsCreated}` : '—'}
            </div>
            <div className="text-[10px] text-zinc-500 mt-1">closed / created</div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Checkpoints</div>
            <div className="text-sm font-bold text-amber-300">
              {ct ? checkpointsCreated : '—'}
            </div>
            <div className="text-[10px] text-zinc-500 mt-1">
              {checkpointCadence
                ? `next cadence: ${checkpointCadence}`
                : checkpointLast
                  ? `last: ${formatDateTime(checkpointLast)}`
                  : 'no cadence target'}
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Dev Events</div>
            <div className="text-sm font-bold text-cyan-300">
              {dt ? devEvents : '—'}
            </div>
            <div className="text-[10px] text-zinc-500 mt-1">
              {devFiles} files changed
            </div>
          </div>
        </div>

        {lastAction && (
          <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-zinc-900/60 border border-zinc-800 rounded-lg text-xs text-zinc-400">
            <span className="text-zinc-600">Last action:</span>
            <span className="font-mono text-zinc-300">{lastAction.action}</span>
            <span className="text-zinc-600">via</span>
            <span className="font-mono text-zinc-300">{lastAction.tool}</span>
            <Badge className={badgeClass(STATUS_COLORS, String(lastStatus || '').toUpperCase())}>
              {lastStatus}
            </Badge>
            {lastAt && (
              <span className="text-zinc-600 ml-auto">{formatDateTime(lastAt)}</span>
            )}
          </div>
        )}
      </section>

      {/* P-045: CPT tab selection + single sort toggle (State stays fixed above) */}
      <div className="flex items-center justify-between gap-3 mt-6 mb-5 border-b border-zinc-800 pb-2">
        <div className="flex items-center gap-1" role="tablist">
          {TABS.map(tab => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-t transition-colors ${
                activeTab === tab.id
                  ? 'bg-blue-600/15 text-blue-300 border-b-2 border-blue-500 -mb-[2px]'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span className="text-[10px] px-1 py-0.5 rounded bg-zinc-800 text-zinc-400">{tab.count}</span>
              )}
            </button>
          ))}
        </div>
        <button
          onClick={() => setSortDir(d => (d === 'desc' ? 'asc' : 'desc'))}
          className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-medium rounded border border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500 transition-colors"
          title={
            sortDir === 'desc'
              ? 'Sorted newest first — click for oldest first'
              : 'Sorted oldest first — click for newest first'
          }
          aria-label={`Sort order: ${sortDir === 'desc' ? 'descending' : 'ascending'}`}
        >
          {/* P-045: inline up/down arrows (no icon dependency) — the active
              direction is highlighted */}
          <span className="flex flex-col items-center leading-none" aria-hidden="true">
            <span className={`text-[7px] ${sortDir === 'asc' ? 'text-blue-300' : 'text-zinc-600'}`}>▲</span>
            <span className={`text-[7px] ${sortDir === 'desc' ? 'text-blue-300' : 'text-zinc-600'}`}>▼</span>
          </span>
          {sortDir === 'desc' ? 'DESC' : 'ASC'}
        </button>
      </div>

      <div className="space-y-7">
      {/* ── 2. CYCLES ─────────────────────────────────────────────────── */}
      {activeTab === 'cycles' && sortedCycles.length > 0 && (
        <section>
          <SectionHeader icon={<Radio className="w-3.5 h-3.5" />} title="Cycles" count={cycles.length} />
          <div className="space-y-2">
            {sortedCycles.map((c: any) => {
              const key = String(c.cycle_key ?? c.cycle_number);
              const isOpen = expandedCycle === key;
              const num = Number(c.cycle_number);
              return (
                <div key={key} className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setExpandedCycle(isOpen ? null : key)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-800/60 transition-colors"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                    )}
                    <span className="text-xs font-bold text-blue-300 font-mono flex-shrink-0">
                      Cycle {Number.isNaN(num) ? key : num}
                    </span>
                    {/* P-049: start–end prompt range for this cycle (P1-P5) */}
                    {cyclePromptRange.get(key) && (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-950/60 border border-indigo-800/50 text-indigo-300 flex-shrink-0">
                        {cyclePromptRange.get(key)}
                      </span>
                    )}
                    <span className="text-xs text-zinc-500">{c.prompts_logged ?? 0} prompts</span>
                    <Badge className={badgeClass(STATUS_COLORS, String(c.status || '').toUpperCase())}>
                      {c.status}
                    </Badge>
                    <Badge className={badgeClass(STATUS_COLORS, String(c.analysis_status || '').toUpperCase())}>
                      {c.analysis_status || 'unanalyzed'}
                    </Badge>
                    {c.started_at && (
                      <span className="text-[10px] text-zinc-600 ml-auto flex-shrink-0">
                        {formatDateTime(c.started_at)}
                      </span>
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3 pt-1 border-t border-zinc-800/70 space-y-2">
                      {c.consolidated_meaning ? (
                        <div>
                          <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">
                            Consolidated meaning
                          </div>
                          <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                            {c.consolidated_meaning}
                          </p>
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-600 italic">No consolidated meaning yet.</div>
                      )}
                      <div className="flex flex-wrap gap-3 text-[10px] text-zinc-500">
                        {c.restriction_lifted_at && (
                          <span>restriction lifted: {formatDateTime(c.restriction_lifted_at)}</span>
                        )}
                        {c.iterated_from && <span>iterated from: {c.iterated_from}</span>}
                        {c.completed_at && <span>completed: {formatDateTime(c.completed_at)}</span>}
                        {c.half_event_sent ? <span>half-event sent</span> : null}
                        {c.check_created ? <span>check created</span> : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── 3. PROMPTS ────────────────────────────────────────────────── */}
      {activeTab === 'prompts' && prompts.length > 0 && (
        <section>
          <SectionHeader
            icon={<MessageSquare className="w-3.5 h-3.5" />}
            title="Prompts"
            count={prompts.length}
          />
          <div className="space-y-2">
            {sortedPrompts.map((p: any, i) => {
              const key = String(p.prompt_id);
              const isOpen = expandedPrompt === key;
              const rawText = String(p.raw_text || '');
              // P-044: text longer than ~5 lines gets a View more toggle
              const isLongPrompt = rawText.length > 400 || rawText.split('\n').length > 5;
              return (
                <div
                  key={key}
                  data-prompt-id={key}
                  data-prompt-ord={i}
                  className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden"
                >
                  <button
                    onClick={() => setExpandedPrompt(isOpen ? null : key)}
                    className="w-full flex items-start gap-3 px-4 py-2.5 text-left hover:bg-zinc-800/60 transition-colors"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0 mt-0.5" />
                    )}
                    <span className="text-xs font-bold text-blue-300 font-mono flex-shrink-0">
                      P-{String(p.prompt_number).padStart(3, '0')}
                    </span>
                    <div className="flex-1 min-w-0">
                      {/* P-076: clicking the row expands the FULL raw text
                          inline (the accordion restored — no detail panel) */}
                      <div
                        className={`text-xs text-zinc-300 whitespace-pre-wrap break-words ${
                          isOpen ? '' : 'line-clamp-5'
                        }`}
                      >
                        {rawText}
                      </div>
                      {isLongPrompt && (
                        <span className="inline-block mt-1 text-[10px] font-medium text-blue-400 hover:text-blue-300">
                          {isOpen ? 'View less ↑' : 'View more ↓'}
                        </span>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <Badge className={badgeClass(TYPE_COLORS, String(p.type_class || '').toUpperCase())}>
                          {p.type_class || 'NOTE'}
                        </Badge>
                        <Badge className={badgeClass(STATUS_COLORS, String(p.status || '').toUpperCase())}>
                          {p.status}
                        </Badge>
                        {p.processing_status && (
                          <Badge className={badgeClass(STATUS_COLORS, String(p.processing_status).toUpperCase())}>
                            {p.processing_status}
                          </Badge>
                        )}
                        <span className="text-[10px] text-zinc-600">cycle {p.cycle}</span>
                        {p.range_id && <span className="text-[10px] text-zinc-600">{p.range_id}</span>}
                        {p.force_type && p.force_type !== 'DEFAULT' && (
                          <Badge className="bg-orange-600/20 border-orange-600/50 text-orange-300">
                            {p.force_type}
                          </Badge>
                        )}
                        {p.confidence !== null && p.confidence !== undefined && (
                          <span className="text-[10px] text-zinc-600">
                            conf {Math.round(Number(p.confidence) * 100)}%
                          </span>
                        )}
                      </div>
                    </div>
                    {p.created_at && (
                      <span className="text-[10px] text-zinc-600 flex-shrink-0 mt-0.5">
                        {formatDateTime(p.created_at)}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── 4. TICKETS ────────────────────────────────────────────────── */}
      {activeTab === 'tickets' && tickets.length > 0 && (
        <section>
          <SectionHeader icon={<Ticket className="w-3.5 h-3.5" />} title="Tickets" count={tickets.length} />
          <div className="space-y-4">
            {ticketGroups.map(group => {
              const info = group.id ? promptInfoById.get(group.id) : undefined;
              const promptLabel = group.id
                ? info?.num != null
                  ? `P${info.num}`
                  : `P${group.id.slice(0, 8)}…`
                : 'Unlinked';
              const cycleLabel = group.list[0]?.cycle_number ?? info?.cycle ?? null;
              return (
                <div key={group.id || 'unlinked'} className="space-y-2">
                  {/* P-049: group header — prompt badge (blue) + cycle badge
                      (purple), so tickets from one prompt read as a set */}
                  <div className="flex items-center gap-2 px-1">
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border bg-blue-950/70 border-blue-800/60 text-blue-300">
                      {promptLabel}
                    </span>
                    {cycleLabel !== null && cycleLabel !== undefined && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-purple-950/70 border-purple-800/60 text-purple-300">
                        Cycle {cycleLabel}
                      </span>
                    )}
                    <span className="text-[10px] text-zinc-600">
                      {group.list.length} {group.list.length === 1 ? 'ticket' : 'tickets'}
                    </span>
                  </div>
                  {group.list.map((t: any) => {
                    const key = String(t.ticket_id);
                    const isOpen = expandedTicket === key;
                    return (
                      <div key={key} className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setExpandedTicket(isOpen ? null : key)}
                    className="w-full flex items-start gap-3 px-4 py-2.5 text-left hover:bg-zinc-800/60 transition-colors"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-zinc-300 line-clamp-2">{t.description}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <Badge className={badgeClass(PRIORITY_COLORS, String(t.priority || '').toLowerCase())}>
                          {t.priority || '—'}
                        </Badge>
                        <Badge className={badgeClass(STATUS_COLORS, String(t.status || '').toUpperCase())}>
                          {t.status}
                        </Badge>
                        {t.type && (
                          <Badge className={badgeClass(TYPE_COLORS, String(t.type).toUpperCase())}>
                            {t.type}
                          </Badge>
                        )}
                        {t.cycle_number !== null && t.cycle_number !== undefined && (
                          <span className="text-[10px] text-zinc-600">cycle {t.cycle_number}</span>
                        )}
                      </div>
                      {/* P-044: resolution shown ON the card; full detail is in the global sidebar */}
                      {t.resolution && (
                        <div className="mt-1.5 text-[11px] leading-snug text-emerald-300/90 line-clamp-2">
                          <span className="text-zinc-500 font-medium">Resolution:</span>{' '}
                          {t.resolution}
                        </div>
                      )}
                    </div>
                    {t.created_at && (
                      <span className="text-[10px] text-zinc-600 flex-shrink-0 mt-0.5">
                        {formatDateTime(t.created_at)}
                      </span>
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3 pt-2 border-t border-zinc-800/70 space-y-2">
                      <div className="text-[10px] text-zinc-500 uppercase tracking-wider">Ticket ID</div>
                      <div className="text-xs font-mono text-zinc-400 break-all">{t.ticket_id}</div>
                      {t.resolution ? (
                        <div>
                          <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">
                            Resolution
                          </div>
                          <p className="text-xs text-zinc-300 leading-relaxed">{t.resolution}</p>
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-600 italic">Unresolved.</div>
                      )}
                      <div className="flex flex-wrap gap-3 text-[10px] text-zinc-500">
                        {t.resolved_at && <span>resolved: {formatDateTime(t.resolved_at)}</span>}
                        {t.prompt_id && <span className="font-mono">prompt: {String(t.prompt_id).slice(0, 8)}…</span>}
                        {t.derived_from && <span>derived from: {String(t.derived_from).slice(0, 8)}…</span>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Empty state for a CPT tab with no rows */}
      {(activeTab === 'cycles' ? cycles : activeTab === 'prompts' ? prompts : tickets).length === 0 && (
        <div className="text-center text-zinc-600 text-xs py-10">
          No {activeTab} data for this session
        </div>
      )}
      </div>
    </div>
  );
};

export default SessionPromptsView;
