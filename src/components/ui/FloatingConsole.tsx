import React, { useEffect, useRef, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Command, Child } from "@tauri-apps/plugin-shell";
import { TerminalSquare, Search, X } from "lucide-react";
import { logger, LogEntry, LogLevel } from '../../services/utils/LogService';
import { exportDiagnosticsBundle } from "../../services/analytics/DiagnosticsService";
import { LOG_PAGES, CATEGORY_TO_PAGE, getLogPageFromLens, type LogPage } from '../../config/logCategories';
import { formatTimeOnly } from '../../utils/datetime';

type Tab = "logs" | "mcp" | "terminal";

type TerminalCommandId =
  | "start-local-stack"
  | "start-knez"
  | "start-ollama"
  | "verify-delivery"
  | "stop-python"
  | "powershell";

const COMMANDS: { id: TerminalCommandId; label: string; kind: "spawn" }[] = [
  { id: "start-local-stack", label: "Start Local Stack", kind: "spawn" },
  { id: "start-knez", label: "Start KNEZ", kind: "spawn" },
  { id: "start-ollama", label: "Start Ollama", kind: "spawn" },
  { id: "verify-delivery", label: "Verify Delivery", kind: "spawn" },
  { id: "stop-python", label: "Stop Python (taskkill)", kind: "spawn" },
  { id: "powershell", label: "PowerShell (custom)", kind: "spawn" },
];

const PAGE_LABELS: Record<LogPage, string> = {
  [LOG_PAGES.playground]: "Playground",
  [LOG_PAGES.graph]: "Graph",
  [LOG_PAGES.evolution]: "Evolution",
  [LOG_PAGES.dashboard]: "Dashboard",
  [LOG_PAGES.chat]: "Chat",
  [LOG_PAGES.explorer]: "Explorer",
  [LOG_PAGES.repository]: "Repository",
  [LOG_PAGES.system]: "System",
  [LOG_PAGES.mcp]: "MCP",
};

const LEVEL_OPTIONS: { value: LogLevel | "ALL"; label: string }[] = [
  { value: "ALL", label: "All Levels" },
  { value: LogLevel.ERROR, label: "Errors" },
  { value: LogLevel.WARN, label: "Warnings" },
  { value: LogLevel.INFO, label: "Info" },
  { value: LogLevel.DEBUG, label: "Debug" },
];

/** Try to read the current page from FullViewerContext (graceful fallback if not available) */
function useCurrentPage(): LogPage {
  try {
    // Dynamic import to avoid circular dependency issues
    const { useFullViewer } = require('../../features/fullviewer/FullViewerContext');
    const ctx = useFullViewer();
    return getLogPageFromLens(ctx.activeLens, ctx.navigation?.activeSubTab);
  } catch {
    return LOG_PAGES.system;
  }
}

export const FloatingConsole: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("logs");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [cmd, setCmd] = useState<TerminalCommandId>("start-local-stack");
  const [cmdOutput, setCmdOutput] = useState<string>("");
  const [running, setRunning] = useState(false);
  const [psCommand, setPsCommand] = useState<string>("Get-Date");
  const [badges, setBadges] = useState<{ logs: number; mcp: number; terminal: number }>({ logs: 0, mcp: 0, terminal: 0 });

  // Filter state
  const [pageFilter, setPageFilter] = useState<LogPage | "all">("all");
  const [levelFilter, setLevelFilter] = useState<LogLevel | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [autoDetect, setAutoDetect] = useState(true);

  const currentPage = useCurrentPage();
  const childRef = useRef<Child | null>(null);
  const w = window as any;
  const isTauri = !!w.__TAURI_INTERNALS__ || !!w.__TAURI__ || !!w.__TAURI_IPC__;

  // Auto-detect: when autoDetect is on, follow the current page
  const effectivePageFilter = autoDetect ? currentPage : pageFilter;

  useEffect(() => {
    const onOpen = (e: CustomEvent) => {
      setOpen(true);
      if (e.detail?.tab) setTab(e.detail.tab);
    };
    window.addEventListener("knez-open-console", onOpen as any);
    return () => window.removeEventListener("knez-open-console", onOpen as any);
  }, []);

  useEffect(() => {
    setLogs(logger.getLogs().slice(0, 500));
    const unsub = logger.subscribe((entry) => {
      setLogs((prev) => [entry, ...prev].slice(0, 500));
      if (entry.level === "ERROR" && (!open || tab !== "logs")) {
        setBadges((prev) => ({ ...prev, logs: prev.logs + 1 }));
      }
      if (entry.category === "mcp" && (!open || tab !== "mcp")) {
        setBadges((prev) => ({ ...prev, mcp: prev.mcp + 1 }));
      }
    });
    return unsub;
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    if (tab === "logs") setBadges((prev) => ({ ...prev, logs: 0 }));
    if (tab === "mcp") setBadges((prev) => ({ ...prev, mcp: 0 }));
    if (tab === "terminal") setBadges((prev) => ({ ...prev, terminal: 0 }));
  }, [open, tab]);

  const append = (line: string) => {
    setCmdOutput((prev) => (prev ? prev + "\n" + line : line));
    if ((/^\[(ERROR|STDERR)\]/.test(line) || /\[STDERR\]/.test(line)) && (!open || tab !== "terminal")) {
      setBadges((prev) => ({ ...prev, terminal: prev.terminal + 1 }));
    }
  };

  const stop = async () => {
    try {
      if (childRef.current) {
        await childRef.current.kill();
      }
    } catch {}
    childRef.current = null;
    setRunning(false);
  };

  const run = async () => {
    if (!isTauri) {
      append("[Web Mode] Terminal requires the desktop app.");
      return;
    }
    if (running) return;

    setRunning(true);
    append(`[RUN] ${cmd}`);

    try {
      if (cmd === "powershell") {
        const command = Command.create("powershell", [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          psCommand,
        ]);
        command.on("close", (data) => {
          append(`[EXIT] code=${data.code}`);
          childRef.current = null;
          setRunning(false);
        });
        command.on("error", (error) => {
          append(`[ERROR] ${String(error)}`);
          childRef.current = null;
          setRunning(false);
        });
        command.stdout.on("data", (line) => append(String(line).trimEnd()));
        command.stderr.on("data", (line) => append(`[STDERR] ${String(line).trimEnd()}`));
        childRef.current = await command.spawn();
        return;
      }

      if (cmd === "stop-python") {
        const command = Command.create("exec", ["/F", "/IM", "python.exe"]);
        command.on("close", (data) => {
          append(`[EXIT] code=${data.code}`);
          childRef.current = null;
          setRunning(false);
        });
        command.on("error", (error) => {
          append(`[ERROR] ${String(error)}`);
          childRef.current = null;
          setRunning(false);
        });
        command.stdout.on("data", (line) => append(String(line).trimEnd()));
        command.stderr.on("data", (line) => append(`[STDERR] ${String(line).trimEnd()}`));
        childRef.current = await command.spawn();
        return;
      }

      const command = Command.create(cmd);
      command.on("close", (data) => {
        append(`[EXIT] code=${data.code}`);
        childRef.current = null;
        setRunning(false);
      });
      command.on("error", (error) => {
        append(`[ERROR] ${String(error)}`);
        childRef.current = null;
        setRunning(false);
      });
      command.stdout.on("data", (line) => append(String(line).trimEnd()));
      command.stderr.on("data", (line) => append(`[STDERR] ${String(line).trimEnd()}`));

      childRef.current = await command.spawn();
    } catch (e) {
      append(`[ERROR] ${String(e)}`);
      childRef.current = null;
      setRunning(false);
    }
  };

  // Filtered logs for the Logs tab
  const filteredLogs = useMemo(() => {
    let result = logs;

    // MCP tab: only MCP logs
    if (tab === "mcp") {
      result = result.filter((l) => l.category === "mcp" || CATEGORY_TO_PAGE[l.category] === LOG_PAGES.mcp);
      return result;
    }

    // Page filter
    if (effectivePageFilter !== "all") {
      result = result.filter((l) => {
        // Direct source match
        if (l.source === effectivePageFilter) return true;
        // Category-to-page mapping match
        const page = CATEGORY_TO_PAGE[l.category];
        if (page === effectivePageFilter) return true;
        // System logs are always visible
        if (page === LOG_PAGES.system) return true;
        return false;
      });
    }

    // Level filter
    if (levelFilter !== "ALL") {
      result = result.filter((l) => l.level === levelFilter);
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((l) =>
        l.message.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q)
      );
    }

    return result;
  }, [logs, tab, effectivePageFilter, levelFilter, searchQuery]);

  // Count errors per page for badge
  const pageErrorCount = useMemo(() => {
    if (effectivePageFilter === "all") return logs.filter((l) => l.level === "ERROR").length;
    return logs.filter((l) => {
      if (l.level !== "ERROR") return false;
      if (l.source === effectivePageFilter) return true;
      return CATEGORY_TO_PAGE[l.category] === effectivePageFilter;
    }).length;
  }, [logs, effectivePageFilter]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      {/* Floating button - bottom right */}
      <button
        onClick={() => setOpen(true)}
        className="fixed w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 shadow-lg flex items-center justify-center text-zinc-200 hover:bg-zinc-800 transition-colors relative z-floating-top"
        style={{ right: 16, bottom: 16, left: "auto" }}
        title="System Console"
      >
        <TerminalSquare size={18} />
        {(badges.logs + badges.mcp + badges.terminal + pageErrorCount) > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 border border-zinc-950" />
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end justify-end p-4 z-floating-top"
        >
          <div className="w-[560px] h-[480px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl overflow-hidden flex flex-col">
            {/* Header: Tabs + Actions */}
            <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/40">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setTab("logs")}
                  className={`text-xs px-2 py-1 rounded relative ${
                    tab === "logs" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Logs
                  {badges.logs > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center">
                      {Math.min(99, badges.logs)}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setTab("mcp")}
                  className={`text-xs px-2 py-1 rounded relative ${
                    tab === "mcp" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  MCP
                  {badges.mcp > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center">
                      {Math.min(99, badges.mcp)}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setTab("terminal")}
                  className={`text-xs px-2 py-1 rounded relative ${
                    tab === "terminal" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Terminal
                  {badges.terminal > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center">
                      {Math.min(99, badges.terminal)}
                    </span>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    void (async () => {
                      try {
                        const res = await exportDiagnosticsBundle();
                        logger.info("diagnostics", "Exported diagnostics bundle", res);
                        append(`[DIAGNOSTICS] exported: ${res.location}`);
                      } catch (e) {
                        logger.error("diagnostics", "Failed to export diagnostics bundle", { error: String(e) });
                        append(`[ERROR] diagnostics export failed`);
                      }
                    })();
                  }}
                  className="text-[10px] px-1.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
                >
                  Export
                </button>
                {tab === "terminal" && (
                  <button
                    onClick={() => setCmdOutput("")}
                    className="text-[10px] px-1.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
                  >
                    Clear
                  </button>
                )}
                <button
                  onClick={() => {
                    stop();
                    setOpen(false);
                  }}
                  className="text-[10px] px-1.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Filter bar (Logs tab only) */}
            {tab === "logs" && (
              <div className="px-3 py-1.5 border-b border-zinc-800 flex items-center gap-2 bg-zinc-900/20">
                {/* Auto-detect toggle */}
                <label className="flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoDetect}
                    onChange={(e) => setAutoDetect(e.target.checked)}
                    className="w-3 h-3 rounded border-zinc-600 bg-zinc-800 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                  />
                  Auto
                </label>

                {/* Page filter */}
                <select
                  value={effectivePageFilter}
                  onChange={(e) => {
                    const val = e.target.value as LogPage | "all";
                    setAutoDetect(false);
                    setPageFilter(val);
                  }}
                  className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-[10px] rounded px-1.5 py-1 max-w-[100px]"
                >
                  <option value="all">All Pages</option>
                  {Object.values(LOG_PAGES).map((p) => (
                    <option key={p} value={p}>{PAGE_LABELS[p]}</option>
                  ))}
                </select>

                {/* Level filter */}
                <select
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value as LogLevel | "ALL")}
                  className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-[10px] rounded px-1.5 py-1 max-w-[80px]"
                >
                  {LEVEL_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>

                {/* Search */}
                <div className="flex-1 flex items-center gap-1 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5">
                  <Search size={10} className="text-zinc-500 shrink-0" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search logs..."
                    className="bg-transparent text-zinc-200 text-[10px] w-full outline-none placeholder:text-zinc-600"
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery("")} className="text-zinc-500 hover:text-zinc-300">
                      <X size={10} />
                    </button>
                  )}
                </div>

                {/* Count */}
                <span className="text-[9px] text-zinc-600 whitespace-nowrap">
                  {filteredLogs.length}
                </span>
              </div>
            )}

            {/* Content */}
            {tab === "logs" || tab === "mcp" ? (
              <div className="flex-1 overflow-auto p-2 space-y-1 text-xs font-mono text-zinc-200">
                {filteredLogs.length === 0 ? (
                  <div className="text-zinc-500 text-center py-8">
                    {tab === "mcp" ? "No MCP logs yet." : "No logs match filters."}
                  </div>
                ) : (
                  filteredLogs.map((l, idx) => (
                    <div key={`${l.id}-${l.timestamp}-${idx}`} className="border border-zinc-900/50 rounded px-2 py-1.5 bg-zinc-900/10 hover:bg-zinc-900/30 transition-colors">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[9px] text-zinc-600 shrink-0">
                            {formatTimeOnly(l.timestamp)}
                          </span>
                          <span className="text-[9px] text-zinc-500 truncate max-w-[120px]">
                            {l.category}
                          </span>
                          {l.source && l.source !== CATEGORY_TO_PAGE[l.category] && (
                            <span className="text-[8px] px-1 py-0.5 rounded bg-blue-900/30 text-blue-400 shrink-0">
                              {l.source}
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[9px] font-bold shrink-0 ${
                            l.level === "ERROR"
                              ? "text-red-400"
                              : l.level === "WARN"
                                ? "text-orange-400"
                                : l.level === "DEBUG"
                                  ? "text-blue-400"
                                  : "text-emerald-400"
                          }`}
                        >
                          {l.level}
                        </div>
                      </div>
                      <div className="mt-0.5 text-[11px] whitespace-pre-wrap break-words text-zinc-300">{l.message}</div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                <div className="p-2 border-b border-zinc-800 flex items-center gap-2">
                  <select
                    value={cmd}
                    onChange={(e) => setCmd(e.target.value as TerminalCommandId)}
                    className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs rounded px-2 py-1.5 flex-1"
                    disabled={running}
                  >
                    {COMMANDS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  {cmd === "powershell" && (
                    <input
                      value={psCommand}
                      onChange={(e) => setPsCommand(e.target.value)}
                      placeholder="PowerShell -Command ..."
                      className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs rounded px-2 py-1.5 flex-1"
                      disabled={running}
                    />
                  )}
                  <button
                    onClick={run}
                    disabled={running}
                    className="px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded transition-colors"
                  >
                    Run
                  </button>
                  <button
                    onClick={stop}
                    disabled={!running}
                    className="px-3 py-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 rounded transition-colors"
                  >
                    Stop
                  </button>
                </div>
                <div className="flex-1 overflow-auto p-3 text-[11px] font-mono text-zinc-200 whitespace-pre-wrap">
                  {cmdOutput || "Ready."}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>,
    document.body
  );
};
