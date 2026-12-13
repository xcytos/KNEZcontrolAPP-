import { TAQWIN_DB_PATH } from '../../config/taqwinConfig';
import { invoke } from '@tauri-apps/api/core';
// postgresService removed - using MCP bridge instead

interface DatabaseResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface SessionRecord {
  session_id: string;
  display_id: string;
  name: string;
  status: string;
  session_type?: string;
  project_id?: string;
  project_name?: string;
  project_path?: string;
  created_at: string;
  updated_at?: string;
  tags?: string;
  checkpoint_count?: number;
  type?: string;
}

export interface SessionHierarchy {
  session: SessionRecord;
  checkpoints: Record<string, any>[];
  events: Record<string, any>[];
  decisions: Record<string, any>[];
  insights: Record<string, any>[];
  patterns: Record<string, any>[];
  files: Record<string, any>[];
  memories: Record<string, any>[];
  documents?: Document[];  // Session documents from Document Manager MCP
}

export interface SessionListItem {
  id: string;
  session_id: string;  // Full UUID session ID
  display_id: string;  // Human-readable ID (CA009, DA003)
  name: string;
  session_type: string;
  tags?: string;
  status: string;
  created_at: string;
  updated_at: string;
  checkpoint_count?: number;
  event_count?: number;
  document_count?: number;
  project_id?: string;
  project_path?: string;
  
  // NEW: DA003 Session Lifecycle Fields
  summary?: string;  // AI-generated session summary
  file_count?: number;  // Number of files modified
  last_heartbeat_at?: string;  // Last activity timestamp
  heartbeat_timeout_seconds?: number;  // Connection timeout (default 120)
  client_metadata?: string;  // JSON string with client info
  
  // COMPUTED: Connection state
  connection_state?: 'active' | 'idle' | 'disconnected';  // Derived from last_heartbeat_at
  idle_duration_minutes?: number;  // Minutes since last heartbeat
}

export interface Document {
  document_id: string;
  title: string;
  doc_type: 'requirement' | 'design' | 'specification' | 'note' | 'form' | 'other';
  content: string;
  session_id?: string;
  project_name?: string;
  checkpoint_id?: string;
  created_at: string;
  updated_at: string;
  is_large: boolean;
  file_path?: string;
}

export interface SessionDocuments {
  documents: Document[];
  storage_summary: {
    psql_documents: Array<{ id: string; title: string }>;
    filesystem_documents: Array<{ id: string; title: string; path: string }>;
  };
}

export interface Project {
  project_id: string;
  project_name: string;
  project_path: string;
  description?: string;
  git_remote?: string;
  created_at: string;
  last_accessed: string;
  metadata?: Record<string, any>;
  parent_project_id?: string | null;
  type?: 'standalone' | 'parent' | 'child';
  sessions?: SessionListItem[];
  children?: Project[];  // Child projects
}

export interface DataIntegrityIssues {
  sessionsWithoutProjects: number;
  checkpointsWithoutSessions: number;
  eventsWithoutSessions: number;
  emptyCheckpoints: number;
  emptyEvents: number;
  orphanedDocuments: number;
}

export interface GitStats {
  total_commits: number;
  total_files_changed: number;
  total_insertions: number;
  total_deletions: number;
  branch: string;
  is_valid_repo: boolean;
}

/**
 * T-VAL-01: per-session document count from TAQWIN's own session_state
 * doc_registry stamp — the local fallback while Postgres (the primary
 * document source, same getSessionDocuments logic the FullViewer/timeline
 * use) is unreachable. Handles BOTH registry shapes per F-012:
 * dict {documents_created/updated:[{doc_id}]} and legacy list [{doc_id,...}].
 */
function docRegistryCount(sessionState: unknown): number | undefined {
  if (typeof sessionState !== 'string' || !sessionState) return undefined;
  try {
    const parsed = JSON.parse(sessionState);
    const reg = parsed?.doc_registry;
    if (!reg) return undefined;
    const ids = new Set<string>();
    const collect = (arr: unknown) => {
      if (!Array.isArray(arr)) return;
      for (const entry of arr) {
        const id = entry && typeof entry === 'object' ? (entry as { doc_id?: string }).doc_id : undefined;
        if (id) ids.add(id);
      }
    };
    if (Array.isArray(reg)) {
      collect(reg); // legacy list shape
    } else if (typeof reg === 'object') {
      collect((reg as { documents_created?: unknown }).documents_created);
      collect((reg as { documents_updated?: unknown }).documents_updated);
    }
    return ids.size;
  } catch {
    return undefined;
  }
}

export class TaqwinDataService {
  private static instance: TaqwinDataService;
  private dbPath: string = TAQWIN_DB_PATH;
  private hierarchyCache = new Map<string, { data: SessionHierarchy; expiry: number }>();
  private CACHE_TTL = 2000; // 2 seconds — covers concurrent calls within same render cycle

  private constructor() {}

  public static getInstance(): TaqwinDataService {
    if (!TaqwinDataService.instance) {
      TaqwinDataService.instance = new TaqwinDataService();
    }
    return TaqwinDataService.instance;
  }

  setDatabasePath(path: string): void {
    this.dbPath = path;
  }

  getDatabasePath(): string {
    return this.dbPath;
  }

  /**
   * Get all sessions with basic metadata
   * Uses SeaORM for typed queries instead of generic sqlite_query_table
   */
  async listSessions(limit: number = 100): Promise<SessionListItem[]> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    try {
      const response = await invoke<DatabaseResponse<any[]>>('orm_list_sessions', {
        dbPath: this.dbPath,
        limit,
      });

      if (response.success && response.data) {
        // T-CPSTAT: the sessions table has NO checkpoint_count column — pull
        // real per-session counts from the checkpoints table in ONE aggregate
        // so every list row can show its own checkpoint stat.
        const checkpointCounts = new Map<string, number>();
        let cpQueryOk = false;
        try {
          const cpResponse = await invoke<DatabaseResponse<any[]>>('sqlite_execute_query', {
            dbPath: this.dbPath,
            query:
              'SELECT session_id, COUNT(*) AS cnt FROM checkpoints GROUP BY session_id',
          });
          if (cpResponse.success && Array.isArray(cpResponse.data)) {
            cpResponse.data.forEach((row: any) =>
              checkpointCounts.set(row.session_id, Number(row.cnt) || 0),
            );
            cpQueryOk = true;
          }
        } catch (error) {
          console.warn('[TaqwinDataService] Checkpoint count aggregate failed:', error);
        }

        // Enrich sessions with computed connection state
        return response.data.map((session: any) => {
          const sessionId = session.session_id || session.id;
          const enriched: SessionListItem = {
            id: sessionId,
            session_id: sessionId,
            display_id: session.display_id,
            name: session.name,
            session_type: session.type || session.session_type,
            tags: session.tags,
            status: session.status,
            created_at: session.created_at,
            updated_at: session.updated_at,
            project_id: session.project_id,
            project_path: session.project_path,
            summary: session.summary,
            file_count: session.file_count,
            event_count: session.event_count,
            // Sessions absent from the GROUP BY genuinely have zero checkpoints;
            // left undefined only when the aggregate query itself failed.
            checkpoint_count: cpQueryOk ? checkpointCounts.get(sessionId) ?? 0 : undefined,
            // T-VAL-01: local doc-registry fallback (Postgres is the primary
            // source and unreachable right now — same values FullView/timeline
            // get from getSessionDocuments when PG is up).
            document_count: docRegistryCount(session.session_state),
            last_heartbeat_at: session.last_heartbeat_at,
            heartbeat_timeout_seconds: session.heartbeat_timeout_seconds,
            client_metadata: session.client_metadata,
          };
          
          // Compute connection state from last_heartbeat_at
          if (session.last_heartbeat_at) {
            const lastHeartbeat = new Date(session.last_heartbeat_at);
            const now = new Date();
            const idleMs = now.getTime() - lastHeartbeat.getTime();
            const idleMinutes = Math.floor(idleMs / 60000);
            const timeoutSeconds = session.heartbeat_timeout_seconds || 120;
            
            enriched.idle_duration_minutes = idleMinutes;
            
            if (idleMs < 60000) {
              enriched.connection_state = 'active';
            } else if (idleMs < timeoutSeconds * 1000) {
              enriched.connection_state = 'idle';
            } else {
              enriched.connection_state = 'disconnected';
            }
          }
          
          return enriched;
        });
      } else {
        throw new Error(response.error || 'Failed to list sessions');
      }
    } catch (error) {
      console.error('[TaqwinDataService] List sessions error:', error);
      throw error;
    }
  }

  /**
   * Resolve and validate a TAQWIN session reference (full UUID OR human display id like CA024).
   * Returns the canonical UUID + live metadata so callers never store dangling references.
   */
  async validateSessionId(input: string): Promise<{
    valid: boolean;
    resolvedId?: string;
    session?: SessionListItem;
    error?: string;
  }> {
    const trimmed = (input || '').trim();
    if (!trimmed) return { valid: false, error: 'Session ID is empty' };

    const sessions = await this.listSessions(1000);
    const needle = trimmed.toLowerCase();
    const match = sessions.find(
      s =>
        s.session_id?.toLowerCase() === needle ||
        s.display_id?.toLowerCase() === needle,
    );

    if (!match) {
      return { valid: false, error: `No TAQWIN session found for "${trimmed}"` };
    }
    return { valid: true, resolvedId: match.session_id, session: match };
  }

  /**
   * Get complete session hierarchy with all related data
   * Includes: checkpoints, events, decisions, insights, patterns, files, memories
   */
  async getSessionHierarchy(sessionId: string): Promise<SessionHierarchy> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    // Check in-memory cache — multiple callers in same render cycle share one result
    const cached = this.hierarchyCache.get(sessionId);
    if (cached && Date.now() < cached.expiry) {
      return cached.data;
    }

    try {
      const response = await invoke<DatabaseResponse<SessionHierarchy>>(
        'orm_get_session_hierarchy',
        {
          dbPath: this.dbPath,
          sessionId,
        }
      );

      if (response.success && response.data) {
        this.hierarchyCache.set(sessionId, { data: response.data, expiry: Date.now() + this.CACHE_TTL });
        return response.data;
      } else {
        throw new Error(response.error || 'Failed to get session hierarchy');
      }
    } catch (error) {
      console.error('[TaqwinDataService] Get session hierarchy error:', error);
      throw error;
    }
  }

  /**
   * Get counts for all related tables for a session
   */
  async getSessionCounts(sessionId: string): Promise<Record<string, number>> {
    const hierarchy = await this.getSessionHierarchy(sessionId);

    // Documents live in PostgreSQL, not the SQLite hierarchy (T-DASH-02)
    let documents = 0;
    try {
      documents = (await this.getSessionDocuments(sessionId)).length;
    } catch {
      documents = 0;
    }

    return {
      checkpoints: hierarchy.checkpoints.length,
      events: hierarchy.events.length,
      decisions: hierarchy.decisions.length,
      insights: hierarchy.insights.length,
      patterns: hierarchy.patterns.length,
      files: hierarchy.files.length,
      memories: hierarchy.memories.length,
      documents,
    };
  }

  /**
   * Get chronological timeline of events for a session
   * INCLUDES documents from PostgreSQL database (with fallback if connection fails)
   */
  async getSessionTimeline(sessionId: string): Promise<any[]> {
    const hierarchy = await this.getSessionHierarchy(sessionId);
    
    // Combine all timestamped events into a single timeline, sorted by created_at
    const timeline: any[] = [];

    // Add checkpoints
    hierarchy.checkpoints.forEach((cp) => {
      timeline.push({
        type: 'checkpoint',
        timestamp: cp.created_at,
        data: cp,
      });
    });

    // Add events (distinguish dev_events)
    hierarchy.events.forEach((evt) => {
      timeline.push({
        type: evt.event_type === 'dev_event' ? 'dev_event' : 'event',
        timestamp: evt.created_at || evt.timestamp,
        data: evt,
      });
    });

    // Add decisions
    hierarchy.decisions.forEach((dec) => {
      timeline.push({
        type: 'decision',
        timestamp: dec.created_at || dec.timestamp,
        data: dec,
      });
    });

    // Add insights
    hierarchy.insights.forEach((ins) => {
      timeline.push({
        type: 'insight',
        timestamp: ins.created_at || ins.timestamp,
        data: ins,
      });
    });

    // Add patterns
    hierarchy.patterns.forEach((pat) => {
      timeline.push({
        type: 'pattern',
        timestamp: pat.created_at || pat.timestamp,
        data: pat,
      });
    });

    // Add file changes
    hierarchy.files.forEach((file) => {
      timeline.push({
        type: 'file',
        timestamp: file.created_at || file.timestamp,
        data: file,
      });
    });

    // Add documents from PostgreSQL (with error handling)
    try {
      const documents = await this.getSessionDocuments(sessionId);
      if (documents && documents.length > 0) {
        documents.forEach((doc) => {
          timeline.push({
            type: 'document',
            timestamp: doc.created_at,
            data: doc,
          });
        });
      }
    } catch (error) {
      console.warn('[TaqwinDataService] PostgreSQL connection unavailable, skipping documents in timeline:', error);
      // Continue without documents - timeline will work with SQLite data only
    }

    // Sort by timestamp (oldest to newest for chronological order)
    timeline.sort((a, b) => {
      const timeA = new Date(a.timestamp).getTime();
      const timeB = new Date(b.timestamp).getTime();
      return timeA - timeB; // Oldest first (chronological)
    });

    return timeline;
  }

  /**
   * Get documents linked to a session from PostgreSQL
   * @param sessionId - Session ID to filter by, or empty string for all documents
   * @returns Promise<any[]> - Array of documents (empty array if connection fails)
   */
  /**
   * Get documents for a session using PostgreSQL bridge
   * @param sessionId - Session UUID (or empty for all documents)
   * @returns Promise<any[]> - Array of documents (never fails, returns empty array on error)
   */
  async getSessionDocuments(sessionId: string): Promise<any[]> {
    try {
      console.log('[TaqwinDataService] Getting session documents for:', sessionId || 'all');
      
      // Use PostgreSQL Document Bridge (reuses existing Tauri connection)
      const { mcpDocumentBridge } = await import('./McpDocumentBridge');
      
      // If sessionId is empty, get all documents
      if (!sessionId) {
        const allDocs = await mcpDocumentBridge.listAllDocuments();
        console.log(`[TaqwinDataService] Loaded ${allDocs.length} documents via PostgreSQL`);
        return allDocs;
      }

      // Get documents for specific session
      const response = await mcpDocumentBridge.getSessionDocuments(sessionId);
      console.log(`[TaqwinDataService] Session ${sessionId}: ${response.total_documents} documents`);
      
      return response.documents || [];
    } catch (error) {
      console.error('[TaqwinDataService] Error getting documents:', error);
      return [];
    }
  }

  /**
   * Get all tables in the database
   */
  async listTables(): Promise<string[]> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    try {
      const response = await invoke<DatabaseResponse<string[]>>('sqlite_list_tables', {
        dbPath: this.dbPath,
      });

      if (response.success && response.data) {
        return response.data;
      } else {
        throw new Error(response.error || 'Failed to list tables');
      }
    } catch (error) {
      console.error('[TaqwinDataService] List tables error:', error);
      throw error;
    }
  }

  /**
   * Get all projects from the database
   */
  async listProjects(): Promise<Project[]> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    try {
      const response = await invoke<DatabaseResponse<any[]>>('sqlite_query_table', {
        dbPath: this.dbPath,
        tableName: 'projects',
        limit: 100,
      });

      if (response.success && response.data) {
        return response.data as Project[];
      } else {
        throw new Error(response.error || 'Failed to list projects');
      }
    } catch (error) {
      console.error('[TaqwinDataService] List projects error:', error);
      throw error;
    }
  }

  /**
   * T-UI-01: one call feeding the Prompts & State view — prompts, cycles,
   * tickets and the parsed session_state blob for a session.
   * Uses the proven sqlite_execute_query command (same path the graph's
   * checkpoint aggregate uses).
   */
  async getSessionPromptData(sessionId: string): Promise<{
    prompts: any[];
    cycles: any[];
    tickets: any[];
    state: any | null;
    /** P-055: improvised prompt versions (iteration_no 0 = "v1") grouped
     *  under their raw prompt — the graph renders them inside the PROMPT
     *  boundary alongside the raw text. */
    improvised: any[];
  }> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }
    const esc = (s: string) => s.replace(/'/g, "''");
    const sid = esc(sessionId);
    const query = async (sql: string): Promise<any[]> => {
      try {
        const response = await invoke<DatabaseResponse<any[]>>('sqlite_execute_query', {
          dbPath: this.dbPath,
          query: sql,
        });
        return response.success && Array.isArray(response.data) ? response.data : [];
      } catch (error) {
        console.warn('[TaqwinDataService] prompt-data query failed:', error);
        return [];
      }
    };

    const [prompts, cycles, tickets, stateRows, improvised] = await Promise.all([
      query(`SELECT * FROM prompts WHERE session_id = '${sid}' ORDER BY prompt_number ASC`),
      query(`SELECT * FROM cycles WHERE session_id = '${sid}' ORDER BY cycle_number ASC`),
      query(`SELECT * FROM tickets WHERE session_id = '${sid}' ORDER BY created_at ASC`),
      query(`SELECT session_state FROM sessions WHERE session_id = '${sid}'`),
      // P-055: iteration_no 0 is "improvised v1" (i0), 1 = v2, …
      query(
        `SELECT * FROM improvised_prompts WHERE session_id = '${sid}' ` +
          `ORDER BY prompt_id ASC, iteration_no ASC`,
      ),
    ]);

    let state: any = null;
    const rawState = stateRows[0]?.session_state;
    if (typeof rawState === 'string' && rawState) {
      try {
        state = JSON.parse(rawState);
      } catch {
        state = null;
      }
    }
    return { prompts, cycles, tickets, state, improvised };
  }

  /**
   * T-UI-02: per-session file change log for timeline entries —
   * mirrors the stats' changedFiles but with timestamps + change details.
   */
  async getSessionFileChanges(sessionId: string, limit: number = 500): Promise<any[]> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }
    const esc = (s: string) => s.replace(/'/g, "''");
    try {
      const response = await invoke<DatabaseResponse<any[]>>('sqlite_execute_query', {
        dbPath: this.dbPath,
        query:
          `SELECT file_path, change_type, change_description, reason, created_at FROM files ` +
          `WHERE session_id = '${esc(sessionId)}' ORDER BY created_at DESC LIMIT ${Math.max(1, Math.min(2000, limit))}`,
      });
      return response.success && Array.isArray(response.data) ? response.data : [];
    } catch (error) {
      console.warn('[TaqwinDataService] file-changes query failed:', error);
      return [];
    }
  }

  /**
   * Build hierarchical project tree with parent-child relationships
   * Returns only top-level (root) projects with their children nested
   */
  async getProjectHierarchy(): Promise<Project[]> {
    const allProjects = await this.listProjects();
    
    // Build hierarchy map for quick lookup
    const projectMap = new Map<string, Project>();
    allProjects.forEach(project => {
      projectMap.set(project.project_id, { ...project, children: [] });
    });

    // Build tree structure
    const rootProjects: Project[] = [];
    
    projectMap.forEach(project => {
      if (project.parent_project_id && projectMap.has(project.parent_project_id)) {
        // This is a child project, add to parent's children array
        const parent = projectMap.get(project.parent_project_id)!;
        parent.children = parent.children || [];
        parent.children.push(project);
        
        // Update parent type if it has children
        if (parent.type === 'standalone') {
          parent.type = 'parent';
        }
      } else {
        // This is a root project (no parent or parent doesn't exist)
        rootProjects.push(project);
      }
    });

    return rootProjects;
  }

  /**
   * Get all child projects for a specific parent project
   */
  async getChildProjects(parentProjectId: string): Promise<Project[]> {
    const allProjects = await this.listProjects();
    return allProjects.filter(p => p.parent_project_id === parentProjectId);
  }

  /**
   * Get sessions for a specific project
   */
  async getProjectSessions(projectId: string): Promise<SessionListItem[]> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    try {
      // Get all sessions and filter by project_id
      const allSessions = await this.listSessions(1000);
      return allSessions.filter((s: any) => s.project_id === projectId);
    } catch (error) {
      console.error('[TaqwinDataService] Get project sessions error:', error);
      throw error;
    }
  }

  /**
   * Get project details with sessions and counts
   */
  async getProjectDetails(projectId: string): Promise<Project> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    try {
      // Get project details
      const projects = await this.listProjects();
      const project = projects.find((p) => p.project_id === projectId);
      
      if (!project) {
        throw new Error(`Project ${projectId} not found`);
      }

      // Get all sessions for this project
      const sessions = await this.getProjectSessions(projectId);
      
      // Enhance sessions with counts
      const enhancedSessions = await Promise.all(
        sessions.map(async (session: any) => {
          try {
            const counts = await this.getSessionCounts(session.session_id);
            return {
              ...session,
              checkpoint_count: counts.checkpoints,
              event_count: counts.events,
              // T-CPSTAT: documents were missing here while the sibling counts
              // were set — getSessionCounts().documents exists (Postgres).
              document_count: counts.documents,
            };
          } catch (error) {
            console.warn(`[TaqwinDataService] Failed to get counts for session ${session.session_id}:`, error);
            return session;
          }
        })
      );

      return {
        ...project,
        sessions: enhancedSessions,
      };
    } catch (error) {
      console.error('[TaqwinDataService] Get project hierarchy error:', error);
      throw error;
    }
  }

  /**
   * Analyze data integrity issues
   */
  async getDataIntegrityIssues(): Promise<DataIntegrityIssues> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    try {
      // Get all sessions
      const allSessions = await this.listSessions(10000);
      
      // Count sessions without projects
      const sessionsWithoutProjects = allSessions.filter((s: any) => !s.project_id).length;

      // Get all checkpoints and count orphaned ones
      const checkpointsResponse = await invoke<DatabaseResponse<any[]>>('sqlite_query_table', {
        dbPath: this.dbPath,
        tableName: 'checkpoints',
        limit: 10000,
      });
      const allCheckpoints = checkpointsResponse.success && checkpointsResponse.data ? checkpointsResponse.data : [];
      const sessionIds = new Set(allSessions.map((s: any) => s.session_id));
      const checkpointsWithoutSessions = allCheckpoints.filter((cp: any) => !sessionIds.has(cp.session_id)).length;
      const emptyCheckpoints = allCheckpoints.filter((cp: any) => 
        !cp.learned_memories || 
        (typeof cp.learned_memories === 'string' && JSON.parse(cp.learned_memories).length === 0)
      ).length;

      // Get all events and count orphaned/empty ones
      const eventsResponse = await invoke<DatabaseResponse<any[]>>('sqlite_query_table', {
        dbPath: this.dbPath,
        tableName: 'events',
        limit: 10000,
      });
      const allEvents = eventsResponse.success && eventsResponse.data ? eventsResponse.data : [];
      const eventsWithoutSessions = allEvents.filter((evt: any) => !sessionIds.has(evt.session_id)).length;
      
      // Count events with no file changes (dev_event type with empty or no files array)
      const emptyEvents = allEvents.filter((evt: any) => {
        if (evt.event_type !== 'dev_event') return false;
        
        if (!evt.content) return true;
        
        try {
          let contentObj = evt.content;
          if (typeof contentObj === 'string') {
            contentObj = JSON.parse(contentObj);
          }
          
          // Check if data.files exists and has content
          if (!contentObj.data || !contentObj.data.files || !Array.isArray(contentObj.data.files) || contentObj.data.files.length === 0) {
            return true;
          }
          
          return false;
        } catch (err) {
          return true;
        }
      }).length;

      return {
        sessionsWithoutProjects,
        checkpointsWithoutSessions,
        eventsWithoutSessions,
        emptyCheckpoints,
        emptyEvents,
        orphanedDocuments: 0, // Would need PostgreSQL query
      };
    } catch (error) {
      console.error('[TaqwinDataService] Get data integrity issues error:', error);
      throw error;
    }
  }

  /**
   * Get Git statistics for a project repository
   */
  async getProjectGitStats(projectPath: string, limit: number = 50): Promise<GitStats | null> {
    try {
      const response = await invoke<any>('get_git_stats', {
        repoPath: projectPath,
        limit,
      });

      if (response && response.stats) {
        return {
          ...response.stats,
          is_valid_repo: true,
        };
      }
      return null;
    } catch (error) {
      console.error('[TaqwinDataService] Get git stats error:', error);
      return {
        total_commits: 0,
        total_files_changed: 0,
        total_insertions: 0,
        total_deletions: 0,
        branch: 'unknown',
        is_valid_repo: false,
      };
    }
  }

  async updateSessionStatus(sessionId: string, newStatus: string): Promise<boolean> {
    if (!this.dbPath) return false;
    try {
      const response = await invoke<{ success: boolean; data?: boolean; error?: string }>('orm_update_session_status', {
        dbPath: this.dbPath,
        sessionId,
        newStatus,
      });
      if (response.success && response.data !== undefined) {
        return response.data;
      }
      return false;
    } catch (error) {
      console.error('[TaqwinDataService] Update session status error:', error);
      return false;
    }
  }
}

export const taqwinDataService = TaqwinDataService.getInstance();
