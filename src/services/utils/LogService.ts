
import { writeTextFile, BaseDirectory, readTextFile, create } from '@tauri-apps/plugin-fs';
import { redactAny, redactString } from "../../utils/redact";
import { SLICE_LIMITS } from "../../config/features";

interface ServerLogEntry {
  timestamp: string;
  level: LogLevel;
  category: string;
  message: string;
  details?: any;
}

export enum LogLevel {
  DEBUG = "DEBUG",
  INFO = "INFO",
  WARN = "WARN",
  ERROR = "ERROR",
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  category: string;
  message: string;
  details?: any;
  /** Page/component that generated this log (e.g. 'playground', 'graph') */
  source?: string;
}

class LogService {
  private logs: LogEntry[] = [];
  private listeners: ((log: LogEntry) => void)[] = [];
  private maxLogs = 1000;
  private logFile = "app-runtime.log";
  private lastLogByKey = new Map<string, number>();
  private errorHandler: ((event: ErrorEvent) => void) | null = null;
  private rejectionHandler: ((event: PromiseRejectionEvent) => void) | null = null;
  private consoleMirror = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };
  private serverLogCache = new Map<string, ServerLogEntry[]>();
  private mcpLogDir = "logs/mcp";

  constructor() {
    // Capture unhandled errors
    this.errorHandler = (event) => {
      // P-057.2: benign browser noise — the ResizeObserver loop messages fire
      // whenever an observer callback itself changes layout (ReactFlow does
      // this constantly). It is delivery timing, not an application error,
      // so it must never surface as an unhandled exception.
      const msg = event.message || "";
      if (
        msg.includes("ResizeObserver loop completed with undelivered notifications") ||
        msg.includes("ResizeObserver loop limit exceeded")
      ) {
        return;
      }
      this.error("runtime", "Unhandled Exception", {
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error?.stack,
      });
    };
    window.addEventListener("error", this.errorHandler);

    this.rejectionHandler = (event) => {
      this.error("runtime", "Unhandled Promise Rejection", {
        reason: event.reason,
      });
    };
    window.addEventListener("unhandledrejection", this.rejectionHandler);

    this.hydrate();
  }

  private async hydrate() {
    try {
       // Read last N lines? 
       // For now, let's just ensure the file exists.
       // Reading the whole file might be large.
       // We skip full hydration for performance in this MVP, but we ensure the file is created.
       // To truly satisfy "persist across restarts" VISIBLY, we should read it.
       // Let's try to read it.
       const content = await import('@tauri-apps/plugin-fs').then(fs => 
         fs.readTextFile(this.logFile, { baseDir: BaseDirectory.AppLocalData })
       );
       
       if (content && typeof content === 'string') {
         const lines = content.split('\n').filter(Boolean).slice(-SLICE_LIMITS.LOG_LINES);
         const seenIds = new Set<string>();
         for (const line of lines) {
           try {
             const parsed = JSON.parse(line) as Partial<LogEntry>;
             if (!parsed || typeof parsed !== "object") continue;
             const baseId = typeof parsed.id === "string" && parsed.id ? parsed.id : null;
             let id = baseId;
             if (!id || seenIds.has(id)) {
               try {
                 id = crypto.randomUUID();
               } catch {
                 id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
               }
             }
             seenIds.add(id);
             const entry: LogEntry = {
               id,
               timestamp: typeof parsed.timestamp === "string" ? parsed.timestamp : new Date().toISOString(),
               level: (parsed.level as any) ?? LogLevel.INFO,
               category: typeof parsed.category === "string" ? parsed.category : "runtime",
               message: typeof parsed.message === "string" ? parsed.message : "",
               details: parsed.details,
             };
             this.logs.push(entry);
           } catch {}
         }
       }
    } catch (e) {
       // File might not exist
    }
  }

  private async persistLog(entry: LogEntry) {
     try {
       const line = JSON.stringify(entry) + "\n";
       // Emulate append: Read -> Concat -> Write
    // Note: This is not atomic and race-prone, but sufficient for single-user desktop log.
    let current = "";
    try {
      const content = await readTextFile(this.logFile, { baseDir: BaseDirectory.AppLocalData });
      if (typeof content === 'string') {
        current = content;
      }
    } catch {
      // File missing, empty
    }
    
    // Limit file size (approx 1MB)
    if (typeof current === 'string' && current.length > 1024 * 1024) {
      current = current.substring(current.length - 512 * 1024); // Keep last half
    }

    await writeTextFile(this.logFile, current + line, { baseDir: BaseDirectory.AppLocalData });
     } catch (e) {
       // Silent fail
     }
  }

  private add(level: LogLevel, category: string, message: string, details?: any, source?: string) {
    let id: string;
    try {
      id = crypto.randomUUID();
    } catch {
      id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    }

    const safeMessage = redactString(message);
    const safeDetails = details === undefined ? undefined : redactAny(details);

    const entry: LogEntry = {
      id,
      timestamp: new Date().toISOString(),
      level,
      category,
      message: safeMessage,
      details: safeDetails,
      ...(source ? { source } : {}),
    };

    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.pop();
    }

    // Console mirror
    const style =
      level === LogLevel.ERROR
        ? "color: red"
        : level === LogLevel.WARN
        ? "color: orange"
        : "color: cyan";
    this.consoleMirror.log(`%c[${category}] ${safeMessage}`, style, safeDetails || "");

    this.notify(entry);
    this.persistLog(entry);
  }

  debug(category: string, message: string, details?: any, source?: string) {
    this.add(LogLevel.DEBUG, category, message, details, source);
  }

  debugThrottled(key: string, throttleMs: number, category: string, message: string, details?: any, source?: string) {
    this.addThrottled(key, throttleMs, LogLevel.DEBUG, category, message, details, source);
  }

  info(category: string, message: string, details?: any, source?: string) {
    this.add(LogLevel.INFO, category, message, details, source);
  }

  infoThrottled(key: string, throttleMs: number, category: string, message: string, details?: any, source?: string) {
    this.addThrottled(key, throttleMs, LogLevel.INFO, category, message, details, source);
  }

  warn(category: string, message: string, details?: any, source?: string) {
    this.add(LogLevel.WARN, category, message, details, source);
  }

  warnThrottled(key: string, throttleMs: number, category: string, message: string, details?: any, source?: string) {
    this.addThrottled(key, throttleMs, LogLevel.WARN, category, message, details, source);
  }

  error(category: string, message: string, details?: any, source?: string) {
    this.add(LogLevel.ERROR, category, message, details, source);
  }

  errorThrottled(key: string, throttleMs: number, category: string, message: string, details?: any, source?: string) {
    this.addThrottled(key, throttleMs, LogLevel.ERROR, category, message, details, source);
  }

  getLogs(): LogEntry[] {
    return this.logs;
  }

  /** Get logs filtered by source page */
  getLogsBySource(source: string): LogEntry[] {
    return this.logs.filter((l) => l.source === source);
  }

  /** Get logs filtered by category */
  getLogsByCategory(category: string): LogEntry[] {
    return this.logs.filter((l) => l.category === category);
  }

  /** Get logs filtered by level */
  getLogsByLevel(level: LogLevel): LogEntry[] {
    return this.logs.filter((l) => l.level === level);
  }

  /** Get logs matching a set of categories */
  getLogsByCategories(categories: Set<string>): LogEntry[] {
    return this.logs.filter((l) => categories.has(l.category));
  }

  subscribe(callback: (log: LogEntry) => void): () => void {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  cleanup(): void {
    if (this.errorHandler) {
      window.removeEventListener("error", this.errorHandler);
      this.errorHandler = null;
    }
    if (this.rejectionHandler) {
      window.removeEventListener("unhandledrejection", this.rejectionHandler);
      this.rejectionHandler = null;
    }
  }

  private notify(log: LogEntry) {
    this.listeners.forEach((l) => l(log));
  }

  private addThrottled(
    key: string,
    throttleMs: number,
    level: LogLevel,
    category: string,
    message: string,
    details?: any,
    source?: string
  ) {
    const now = Date.now();
    const last = this.lastLogByKey.get(key) ?? 0;
    if (now - last < Math.max(0, throttleMs)) return;
    this.lastLogByKey.set(key, now);
    this.add(level, category, message, details, source);
  }

  // Per-server MCP logging methods
  private async ensureMcpLogDir(): Promise<void> {
    try {
      await create(this.mcpLogDir, { baseDir: BaseDirectory.AppLocalData });
    } catch (e) {
      // Directory might already exist, ignore error
    }
  }

  async writeServerLog(
    serverId: string,
    level: LogLevel,
    category: string,
    message: string,
    details?: any
  ): Promise<void> {
    try {
      await this.ensureMcpLogDir();

      const timestamp = new Date().toISOString();
      const safeMessage = redactString(message);
      const safeDetails = details === undefined ? undefined : redactAny(details);

      const entry: ServerLogEntry = {
        timestamp,
        level,
        category,
        message: safeMessage,
        details: safeDetails,
      };

      // Cache in memory for fast retrieval
      if (!this.serverLogCache.has(serverId)) {
        this.serverLogCache.set(serverId, []);
      }
      const cache = this.serverLogCache.get(serverId)!;
      cache.push(entry);
      if (cache.length > 500) {
        cache.shift(); // Keep last 500 entries
      }

      // Write to file
      const logFile = `${this.mcpLogDir}/${serverId}.log`;
      const formatted = `${timestamp} | [${level}] ${category}: ${safeMessage}\n`;
      const detailsStr = safeDetails ? `${JSON.stringify(safeDetails, null, 2)}\n` : "";
      const line = formatted + detailsStr;

      let current = "";
      try {
        const content = await readTextFile(logFile, { baseDir: BaseDirectory.AppLocalData });
        if (typeof content === 'string') {
          current = content;
        }
      } catch {
        // File missing, empty
      }

      // Limit file size (approx 500KB per server)
      if (typeof current === 'string' && current.length > 512 * 1024) {
        current = current.substring(current.length - 256 * 1024); // Keep last half
      }

      await writeTextFile(logFile, current + line, { baseDir: BaseDirectory.AppLocalData });
    } catch (e) {
      // Silent fail - don't break MCP if logging fails
      console.error('Failed to write server log:', e);
    }
  }

  getServerLogs(serverId: string): ServerLogEntry[] {
    return this.serverLogCache.get(serverId) ?? [];
  }

  getAllServerLogs(): Map<string, ServerLogEntry[]> {
    return new Map(this.serverLogCache);
  }

  clearServerLogs(serverId: string): void {
    this.serverLogCache.delete(serverId);
  }
}

export const logger = new LogService();
