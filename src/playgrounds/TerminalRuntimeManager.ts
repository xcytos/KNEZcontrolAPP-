import { PTYHandle, PTYConfig, getPTYService } from './runtime/PTYService';
import { BaseDirectory, readTextFile, writeTextFile, exists, mkdir } from '@tauri-apps/plugin-fs';
import { logger } from '../services/utils/LogService';

export interface TerminalSession {
  id: string;
  ptyId: string;
  pid: number;
  shell: string;
  cwd: string;
  isActive: boolean;
  createdAt: Date;
  lastActivity: Date;
}

export class TerminalRuntimeManager {
  private sessions: Map<string, TerminalSession> = new Map();
  private ptyHandles: Map<string, PTYHandle> = new Map();
  private eventListeners: Map<string, Function[]> = new Map();

  constructor() {
    logger.debug('playground', 'TerminalRuntimeManager initialized');
  }

  // Terminal lifecycle
  async createTerminal(sessionId: string, config: PTYConfig): Promise<TerminalSession> {
    logger.debug('playground', 'Creating terminal session', { sessionId });
    
    const ptyService = getPTYService();
    
    // Try Windows shells in order
    const shells = ['pwsh.exe', 'powershell.exe', 'cmd.exe'];
    let pty: PTYHandle | null = null;
    let selectedShell = '';
    let lastError = null;

    for (const shell of shells) {
      try {
        logger.debug('playground', 'Attempting to spawn shell', { shell });
        // Ensure we have a default TERM variable for TUI support
        const env = {
          TERM: 'xterm-256color',
          COLORTERM: 'truecolor',
          ...(config.env || {})
        };

        pty = await ptyService.createPTY({
          ...config,
          env,
          shell
        });
        selectedShell = shell;
        logger.debug('playground', 'Successfully spawned shell', { shell, pid: pty.processId });
        break;
      } catch (error) {
        lastError = error;
        logger.warn('playground', 'Failed to spawn shell', { shell, error: String(error) });
      }
    }

    if (!pty) {
      const errorMsg = `Failed to spawn any shell. Last error: ${lastError}`;
      logger.error('playground', 'Failed to spawn any shell', { error: errorMsg });
      throw new Error(errorMsg);
    }

    const session: TerminalSession = {
      id: sessionId,
      ptyId: pty.id,
      pid: pty.processId,
      shell: selectedShell,
      cwd: config.cwd || 'C:\\Users\\',
      isActive: true,
      createdAt: new Date(),
      lastActivity: new Date()
    };

    this.sessions.set(sessionId, session);
    this.ptyHandles.set(pty.id, pty);

    this.emit('terminalCreated', { sessionId, session });

    logger.debug('playground', 'Terminal session created', { sessionId, pid: pty.processId });
    return session;
  }

  async createOpenCodeTerminal(sessionId: string, config: PTYConfig): Promise<TerminalSession> {
    logger.debug('playground', 'Creating OpenCode terminal session', { sessionId });
    
    // Ensure MCP servers are synced before spawning
    await this.ensureOpenCodeMcpConfig();
    
    const ptyService = getPTYService();

    // Fix (CA024 T-011): hardcoded path breaks on version updates / machine moves.
    // Try candidates in order: known npm-global exe → npm .cmd shim → bare command (PATH).
    const opencodeCandidates = [
      'C:\\Users\\syedm\\AppData\\Roaming\\npm\\node_modules\\opencode-windows-x64\\bin\\opencode.exe',
      'C:\\Users\\syedm\\AppData\\Roaming\\npm\\opencode.cmd',
      'opencode.exe',
      'opencode',
    ];
    let pty: PTYHandle | null = null;
    let lastError = null;
    let selectedShell = '';

    for (const shell of opencodeCandidates) {
      try {
        logger.debug('playground', 'Attempting to spawn OpenCode', { shell });
        // Ensure we have a default TERM variable for TUI support
        const env = {
          TERM: 'xterm-256color',
          COLORTERM: 'truecolor',
          ...(config.env || {})
        };

        pty = await ptyService.createPTY({
          ...config,
          env,
          shell
        });
        selectedShell = shell;
        logger.debug('playground', 'Successfully spawned OpenCode', { pid: pty.processId });
        break;
      } catch (error) {
        lastError = error;
        logger.warn('playground', 'Failed to spawn OpenCode via shell', { shell, error: String(error) });
      }
    }

    if (!pty) {
      const errorMsg = `Failed to spawn OpenCode. Last error: ${lastError}`;
      logger.error('playground', 'Failed to spawn OpenCode', { error: errorMsg });
      throw new Error(errorMsg);
    }

    const session: TerminalSession = {
      id: sessionId,
      ptyId: pty.id,
      pid: pty.processId,
      shell: selectedShell || 'opencode',
      cwd: config.cwd || 'C:\\Users\\',
      isActive: true,
      createdAt: new Date(),
      lastActivity: new Date()
    };

    this.sessions.set(sessionId, session);
    this.ptyHandles.set(pty.id, pty);

    this.emit('terminalCreated', { sessionId, session });

    logger.debug('playground', 'OpenCode session created', { sessionId, pid: pty.processId });
    return session;
  }

  async destroyTerminal(sessionId: string): Promise<void> {
    logger.debug('playground', 'Destroying terminal session', { sessionId });
    
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Terminal session ${sessionId} not found`);
    }

    const pty = this.ptyHandles.get(session.ptyId);
    if (pty) {
      try {
        await pty.destroy();
        this.ptyHandles.delete(session.ptyId);
        logger.debug('playground', 'PTY destroyed', { ptyId: session.ptyId });
      } catch (error) {
        logger.error('playground', 'Failed to destroy PTY', { ptyId: session.ptyId, error: String(error) });
      }
    }

    this.sessions.delete(sessionId);
    this.emit('terminalDestroyed', { sessionId });

    logger.debug('playground', 'Terminal session destroyed', { sessionId });
  }

  getTerminal(sessionId: string): TerminalSession | undefined {
    return this.sessions.get(sessionId);
  }

  getAllTerminals(): TerminalSession[] {
    return Array.from(this.sessions.values());
  }

  getActiveTerminals(): TerminalSession[] {
    return Array.from(this.sessions.values()).filter(session => session.isActive);
  }

  // PTY operations
  getPTY(ptyId: string): PTYHandle | undefined {
    return this.ptyHandles.get(ptyId);
  }

  async resizeTerminal(sessionId: string, cols: number, rows: number): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Terminal session ${sessionId} not found`);
    }

    const pty = this.ptyHandles.get(session.ptyId);
    if (!pty) {
      throw new Error(`PTY ${session.ptyId} not found`);
    }

    try {
      await pty.resize(cols, rows);
      session.lastActivity = new Date();
      this.emit('terminalResized', { sessionId, cols, rows });
      logger.debug('playground', 'Terminal resized', { sessionId, cols, rows });
    } catch (error) {
      logger.error('playground', 'Failed to resize terminal', { sessionId, error: String(error) });
      throw error;
    }
  }

  async writeToTerminal(sessionId: string, data: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Terminal session ${sessionId} not found`);
    }

    const pty = this.ptyHandles.get(session.ptyId);
    if (!pty) {
      throw new Error(`PTY ${session.ptyId} not found`);
    }

    try {
      await pty.write(data);
      session.lastActivity = new Date();
      logger.debug('playground', 'Data written to terminal', { sessionId, bytes: data.length });
    } catch (error) {
      logger.error('playground', 'Failed to write to terminal', { sessionId, error: String(error) });
      throw error;
    }
  }

  // Health and status
  getTerminalCount(): number {
    return this.sessions.size;
  }

  getActiveTerminalCount(): number {
    return this.getActiveTerminals().length;
  }

  isTerminalActive(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    return session?.isActive || false;
  }

  // Event handling
  on(event: string, listener: Function): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event)!.push(listener);
  }

  off(event: string, listener: Function): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      const index = listeners.indexOf(listener);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  private emit(event: string, data: any): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          listener(data);
        } catch (error) {
          logger.error('playground', 'Error in TerminalRuntimeManager event listener', { event, error: String(error) });
        }
      });
    }
  }

  async createAgentTerminal(sessionId: string, config: PTYConfig & { agentLaunchCommand: string[] }): Promise<TerminalSession> {
    logger.debug('playground', 'Creating agent terminal session', { sessionId });

    const ptyService = getPTYService();
    const [rawShell, ...rawArgs] = config.agentLaunchCommand;

    // Fix (CA024 T-014): npm installs CLI agents as .cmd/.ps1 shims which CreateProcessW
    // cannot execute directly (os error 193 "not a valid Win32 application"). Try the raw
    // command first (real .exe installs), then retry wrapped through cmd.exe.
    const attempts: Array<{ shell: string; args: string[] }> = [
      { shell: rawShell, args: rawArgs },
      { shell: 'cmd.exe', args: ['/d', '/s', '/c', rawShell, ...rawArgs] },
      { shell: 'powershell.exe', args: ['-NoProfile', '-Command', `${rawShell} ${rawArgs.join(' ')}`.trim()] },
    ];

    let pty: PTYHandle | null = null;
    let lastError = null;

    for (const attempt of attempts) {
      try {
        logger.debug('playground', 'Attempting to spawn agent via', { shell: attempt.shell, args: attempt.args.join(' ') });
        const env = {
          TERM: 'xterm-256color',
          COLORTERM: 'truecolor',
          ...(config.env || {})
        };

        pty = await ptyService.createPTY({
          ...config,
          env,
          shell: attempt.shell,
          args: attempt.args,
        });
        logger.debug('playground', 'Successfully spawned agent', { pid: pty.processId });
        break;
      } catch (error) {
        lastError = error;
        logger.warn('playground', 'Failed to spawn agent via shell', { shell: attempt.shell, error: String(error) });
      }
    }

    if (!pty) {
      const errorMsg = `Failed to spawn agent. Last error: ${lastError}`;
      logger.error('playground', 'Failed to spawn agent', { error: errorMsg });
      throw new Error(errorMsg);
    }

    const session: TerminalSession = {
      id: sessionId,
      ptyId: pty.id,
      pid: pty.processId,
      shell: config.agentLaunchCommand[0] || 'agent',
      cwd: config.cwd || 'C:\\Users\\',
      isActive: true,
      createdAt: new Date(),
      lastActivity: new Date()
    };

    this.sessions.set(sessionId, session);
    this.ptyHandles.set(pty.id, pty);

    this.emit('terminalCreated', { sessionId, session });

    logger.debug('playground', 'Agent session created', { sessionId, pid: pty.processId });
    return session;
  }

  // Cleanup
  async shutdown(): Promise<void> {
    logger.debug('playground', 'Shutting down all terminals');
    
    const destroyPromises = Array.from(this.sessions.keys()).map(sessionId => 
      this.destroyTerminal(sessionId).catch(error => 
        logger.error('playground', 'Failed to destroy terminal', { sessionId, error: String(error) })
      )
    );

    await Promise.all(destroyPromises);
    
    this.sessions.clear();
    this.ptyHandles.clear();
    this.eventListeners.clear();
    
    logger.debug('playground', 'Shutdown complete');
  }

  /**
   * Synchronizes the Knez Control App's MCP registry to OpenCode's configuration.
   * This ensures OpenCode has access to the same tools as the main app.
   */
  private async ensureOpenCodeMcpConfig() {
    try {
      logger.debug('playground', 'Synchronizing MCP config to OpenCode');
      
      // 1. Load app's mcp config
      let appConfigRaw = '';
      try {
        appConfigRaw = await readTextFile('mcp.config.json', { baseDir: BaseDirectory.AppLocalData });
      } catch (e) {
        logger.warn('playground', 'No app mcp.config.json found to sync');
        return;
      }
      
      const appConfig = JSON.parse(appConfigRaw);
      const appServers = appConfig.mcpServers || {};
      
      // 2. Prepare opencode.json path
      const opencodeConfigDir = '.config/opencode';
      const opencodeConfigFile = `${opencodeConfigDir}/opencode.json`;
      
      // Ensure dir exists
      try {
        if (!(await exists(opencodeConfigDir, { baseDir: BaseDirectory.Home }))) {
          await mkdir(opencodeConfigDir, { baseDir: BaseDirectory.Home, recursive: true });
        }
      } catch (e) {
        logger.error('playground', 'Failed to ensure opencode config dir', { error: String(e) });
      }
      
      // 3. Read existing opencode config
      let opencodeConfig: any = { 
        "$schema": "https://opencode.ai/config.json",
        "agent": {}, 
        "mode": {}, 
        "plugin": [], 
        "command": {}, 
        "username": "syedm", 
        "mcp": {} 
      };
      try {
        const raw = await readTextFile(opencodeConfigFile, { baseDir: BaseDirectory.Home });
        opencodeConfig = JSON.parse(raw);
      } catch (e) {
        logger.debug('playground', 'Creating new opencode.json');
      }
      
      if (!opencodeConfig.mcp) opencodeConfig.mcp = {};
      
      // 4. Sync servers
      let changed = false;
      for (const [id, server] of Object.entries<any>(appServers)) {
        // Only sync if enabled or if it's the core taqwin server
        if (!server.enabled && id !== 'taqwin') continue; 
        
        const mapped: any = {
          type: 'local', // OpenCode uses 'local' for stdio-based servers
          command: [server.command, ...(server.args || [])],
          environment: server.env || {},
          enabled: true
        };
        
        // Overwrite/Update
        opencodeConfig.mcp[id] = mapped;
        changed = true;
      }
      
      if (changed) {
        await writeTextFile(opencodeConfigFile, JSON.stringify(opencodeConfig, null, 2), { baseDir: BaseDirectory.Home });
        logger.debug('playground', 'OpenCode MCP config synchronized successfully');
      } else {
        logger.debug('playground', 'No changes to sync to OpenCode');
      }
    } catch (error) {
      logger.error('playground', 'Failed to sync OpenCode MCP config', { error: String(error) });
    }
  }
}

// Singleton instance
let globalTerminalManager: TerminalRuntimeManager | null = null;

export function getTerminalManager(): TerminalRuntimeManager {
  if (!globalTerminalManager) {
    globalTerminalManager = new TerminalRuntimeManager();
  }
  return globalTerminalManager;
}
