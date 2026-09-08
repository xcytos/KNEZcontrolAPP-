import { AgentStatus, AgentInstallProgress } from '../../domain/AgentTypes';
import { getAllAgents, getAgentById } from '../../playgrounds/AgentRegistry';
import { logger } from '../utils/LogService';

const isWindows = navigator.userAgent.includes('Windows');

/**
 * Maps raw binary names to Tauri v2 scoped command names defined in capabilities.
 */
function scopeName(bin: string): string {
  const map: Record<string, string> = {
    'cmd.exe': 'cmd',
    'powershell.exe': 'powershell',
    'npm': 'npm',
    'npm.cmd': 'npm-cmd',
    'node': 'node',
    'node.exe': 'node-exe',
    'pip': 'pip',
    'pip.exe': 'pip-exe',
    'python': 'python',
    'python.exe': 'python-exe',
    'where': 'where',
    'which': 'which',
    'taskkill': 'exec',
  };
  return map[bin] || bin;
}

class AgentInstallationService {
  private statusCache: Map<string, AgentStatus> = new Map();
  private scanInProgress = false;

  private async detectViaShell(agentId: string): Promise<boolean> {
    const agent = getAgentById(agentId);
    if (!agent) {
      logger.debug('playground', 'detectViaShell: agent not found in registry', { agentId });
      return false;
    }

    const name = agent.detectionCommand[0];
    logger.debug('playground', 'detectViaShell: starting detection', { agentId, name: agent.name, binary: name });

    try {
      const { Command } = await import('@tauri-apps/plugin-shell');

      // 1. If agent has a known absolute path, check it via shell
      if (agent.detectionPath) {
        logger.debug('playground', 'detectViaShell: tier 1 - checking detectionPath', { agentId, detectionPath: agent.detectionPath });
        try {
          let pathResult;
          if (isWindows) {
            const escapedPath = agent.detectionPath.includes(' ') ? `"${agent.detectionPath}"` : agent.detectionPath;
            pathResult = await Command.create(scopeName('cmd.exe'), ['/c', 'if', 'exist', escapedPath, 'echo', 'found']).execute();
          } else {
            pathResult = await Command.create(scopeName('which'), ['-f', agent.detectionPath]).execute();
          }
          logger.debug('playground', 'detectViaShell: tier 1 result', { agentId, code: pathResult.code, stdout: pathResult.stdout?.trim(), stderr: pathResult.stderr?.trim() });
          if (pathResult.code === 0 && pathResult.stdout?.trim()) {
            logger.debug('playground', 'detectViaShell: detected via detectionPath', { agentId });
            return true;
          }
          logger.debug('playground', 'detectViaShell: tier 1 miss, falling through', { agentId });
        } catch (err) {
          logger.debug('playground', 'detectViaShell: tier 1 threw', { agentId, error: String(err) });
        }
      } else {
        logger.debug('playground', 'detectViaShell: no detectionPath, skipping tier 1', { agentId });
      }

      // 2. Try PATH-based detection via `where` / `which`
      logger.debug('playground', 'detectViaShell: tier 2 - checking PATH', { agentId, name });
      try {
        let result;
        if (isWindows) {
          result = await Command.create(scopeName('cmd.exe'), ['/c', 'where', name]).execute();
        } else {
          result = await Command.create(scopeName('which'), [name]).execute();
        }
        logger.debug('playground', 'detectViaShell: tier 2 result', { agentId, code: result.code, stdout: result.stdout?.trim(), stderr: result.stderr?.trim() });
        if (result.code === 0) {
          logger.debug('playground', 'detectViaShell: detected via PATH', { agentId });
          return true;
        }
        logger.debug('playground', 'detectViaShell: tier 2 miss, falling through', { agentId });
      } catch (err) {
        logger.debug('playground', 'detectViaShell: tier 2 threw', { agentId, error: String(err) });
      }
      
      // 3. Try `where <binary>.cmd` for npm shims on Windows
      if (isWindows && name) {
        const shimName = `${name}.cmd`;
        logger.debug('playground', 'detectViaShell: tier 3 - checking npm shim', { agentId, shimName });
        try {
          const result = await Command.create(scopeName('cmd.exe'), ['/c', 'where', shimName]).execute();
          logger.debug('playground', 'detectViaShell: tier 3 result', { agentId, code: result.code, stdout: result.stdout?.trim(), stderr: result.stderr?.trim() });
          if (result.code === 0) {
            logger.debug('playground', 'detectViaShell: detected via npm shim', { agentId });
            return true;
          }
          logger.debug('playground', 'detectViaShell: tier 3 miss', { agentId });
        } catch (err) {
          logger.debug('playground', 'detectViaShell: tier 3 threw', { agentId, error: String(err) });
        }
      }

      logger.debug('playground', 'detectViaShell: not detected after all tiers', { agentId });
      return false;
    } catch (err) {
      logger.debug('playground', 'detectViaShell: outer catch', { agentId, error: String(err) });
      return false;
    }
  }

  async detectAgent(agentId: string): Promise<boolean> {
    const agent = getAgentById(agentId);
    if (!agent) {
      logger.debug('playground', 'detectAgent: not found in registry', { agentId });
      return false;
    }

    const cached = this.statusCache.get(agentId);
    if (cached && Date.now() - cached.lastCheck < 30000) {
      logger.debug('playground', 'detectAgent: cache HIT', { agentId, age: Date.now() - cached.lastCheck, detected: cached.detected });
      return cached.detected;
    }
    logger.debug('playground', 'detectAgent: cache MISS, running detectViaShell', { agentId });

    const detected = await this.detectViaShell(agentId);

    logger.debug('playground', 'detectAgent: result', { agentId, detected });
    this.statusCache.set(agentId, {
      id: agentId,
      installed: detected,
      detected,
      lastCheck: Date.now(),
    });

    return detected;
  }

  async getAgentStatus(agentId: string): Promise<AgentStatus> {
    await this.detectAgent(agentId);
    const status = this.statusCache.get(agentId);
    logger.debug('playground', 'getAgentStatus', { agentId, status });
    return status || {
      id: agentId,
      installed: false,
      detected: false,
      lastCheck: Date.now(),
    };
  }

  async detectAllAgents(): Promise<Map<string, boolean>> {
    if (this.scanInProgress) {
      logger.debug('playground', 'detectAllAgents: scan already in progress, waiting');
      await new Promise<void>(resolve => {
        const check = () => {
          if (!this.scanInProgress) resolve();
          else setTimeout(check, 100);
        };
        check();
      });
      const results = new Map<string, boolean>();
      for (const agent of getAllAgents()) {
        const status = this.statusCache.get(agent.id);
        results.set(agent.id, status?.detected ?? false);
      }
      logger.debug('playground', 'detectAllAgents: returned cached results', { count: results.size });
      return results;
    }

    this.scanInProgress = true;
    const results = new Map<string, boolean>();
    logger.debug('playground', 'detectAllAgents: scanning', { count: getAllAgents().length });

    const agents = getAllAgents();
    await Promise.allSettled(
      agents.map(async (agent) => {
        const detected = await this.detectAgent(agent.id);
        results.set(agent.id, detected);
      })
    );

    this.scanInProgress = false;
    logger.debug('playground', 'detectAllAgents: scan complete', { results: Object.fromEntries(results) });
    return results;
  }

  async installAgent(
    agentId: string,
    onProgress?: (progress: AgentInstallProgress) => void
  ): Promise<boolean> {
    const agent = getAgentById(agentId);
    if (!agent) throw new Error(`Agent ${agentId} not found`);

    if (agent.installMethod === 'manual' || agent.installCommand.length === 0) {
      onProgress?.({
        agentId,
        phase: 'error',
        progress: 0,
        message: `Manual installation required. Visit ${agent.installUrl || agent.homepage}`,
      });
      return false;
    }

    try {
      onProgress?.({
        agentId,
        phase: 'downloading',
        progress: 10,
        message: `Downloading ${agent.name}...`,
      });

      const { Command } = await import('@tauri-apps/plugin-shell');
      const rawBin = agent.installCommand[0];
      const installBin = isWindows ? `${rawBin}.cmd` : rawBin;
      const installScope = scopeName(installBin);

      logger.debug('playground', 'installAgent: cmd mapped', { agentId, rawBin, installScope });

      onProgress?.({
        agentId,
        phase: 'installing',
        progress: 40,
        message: `Installing ${agent.name}...`,
      });

      const result = await Command.create(installScope, agent.installCommand.slice(1)).execute();

      logger.debug('playground', 'installAgent: result', { agentId, code: result.code, stderr: result.stderr?.trim() });

      if (result.code === 0) {
        onProgress?.({
          agentId,
          phase: 'verifying',
          progress: 80,
          message: 'Verifying installation...',
        });

        const detected = await this.detectAgent(agentId);
        logger.debug('playground', 'installAgent: verification result', { agentId, detected });

        if (detected) {
          onProgress?.({
            agentId,
            phase: 'done',
            progress: 100,
            message: `${agent.name} installed successfully`,
          });
          return true;
        }

        onProgress?.({
          agentId,
          phase: 'error',
          progress: 0,
          message: 'Installation completed but agent not found on PATH. Try restarting the app.',
        });
        return false;
      }

      onProgress?.({
        agentId,
        phase: 'error',
        progress: 0,
        message: result.stderr || `Installation failed with code ${result.code}`,
      });
      return false;
    } catch (error) {
      logger.debug('playground', 'installAgent: caught', { agentId, error: String(error) });
      onProgress?.({
        agentId,
        phase: 'error',
        progress: 0,
        message: (error as Error).message,
      });
      return false;
    }
  }

  async getLaunchCommand(agentId: string): Promise<string[]> {
    const agent = getAgentById(agentId);
    if (!agent) throw new Error(`Agent ${agentId} not found`);
    const cmd = [...agent.launchCommand, ...(agent.launchArgs || [])];
    logger.debug('playground', 'getLaunchCommand', { agentId, cmd: cmd.join(' ') });
    return cmd;
  }

  clearCache(): void {
    logger.debug('playground', 'clearCache', { entries: this.statusCache.size });
    this.statusCache.clear();
  }

  invalidateAgent(agentId: string): void {
    logger.debug('playground', 'invalidateAgent', { agentId });
    this.statusCache.delete(agentId);
  }
}

export const agentInstallationService = new AgentInstallationService();
