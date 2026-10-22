import React, { useRef } from 'react';
import '@xterm/xterm/css/xterm.css';
import { useTerminal } from './useTerminal';
import { PlaygroundSDK } from '../services/playground/PlaygroundSDK';
import { PlaygroundConfig } from '../domain/PlaygroundTypes';

const OPENCODE_CWD_KEY = 'knez_opencode_cwd';

// Resolve the directory OpenCode should launch in. Preference:
// 1) explicit config workspace 2) last cwd persisted across restarts
function resolveOpenCodeCwd(config?: PlaygroundConfig): string {
  const candidates = [
    config?.session?.workspace,
    config?.ui && (config.ui as any).startCwd,
    localStorage.getItem(OPENCODE_CWD_KEY) || undefined,
  ].filter((v): v is string => Boolean(v && v.trim()));
  return candidates[0] || 'C:\\Users\\syedm';
}

interface OpenCodePlaygroundProps {
  sdk: PlaygroundSDK;
  config: PlaygroundConfig;
  isActive?: boolean;
}

const opencodeTheme = {
  background: '#000000',
  foreground: '#ffffff',
  cursor: '#ffffff',
  selectionBackground: '#444444',
  black: '#000000',
  red: '#ff5555',
  green: '#50fa7b',
  yellow: '#f1fa8c',
  blue: '#79d8ff',
  magenta: '#bd93f9',
  cyan: '#8be9fd',
  white: '#bfbfbf',
  brightBlack: '#4d4d4d',
  brightRed: '#ff6e6e',
  brightGreen: '#69ff94',
  brightYellow: '#ffffa5',
  brightBlue: '#b6d7ff',
  brightMagenta: '#d6acff',
  brightCyan: '#69ffff',
  brightWhite: '#ffffff',
};

export const OpenCodePlayground: React.FC<OpenCodePlaygroundProps> = ({
  sdk: _sdk,
  config,
  isActive,
}) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const resolvedCwd = resolveOpenCodeCwd(config);

  const { isConnected } = useTerminal({
    terminalRef,
    sessionIdPrefix: 'opencode-',
    theme: opencodeTheme,
    cursorStyle: 'block',
    isActive,
    createSession: async (manager, cols, rows, sid) => {
      const session = await manager.createOpenCodeTerminal(sid, { cols, rows, cwd: resolvedCwd });
      // Persist last cwd so the next restart launches in the same workspace.
      localStorage.setItem(OPENCODE_CWD_KEY, resolvedCwd);
      return { ptyId: session.ptyId, pid: session.pid };
    },
    deps: [resolvedCwd],
  });

  return (
    <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', backgroundColor: '#000000', position: 'relative' }}>
      <span style={{ position: 'absolute', top: 0, left: 4, fontSize: 8, color: '#ff4444', fontWeight: 'bold', zIndex: 'var(--z-tooltip)' }}>⬤OPENCODE</span>
      <div style={{
        flex: 1,
        overflow: 'hidden',
        backgroundColor: '#000000',
        position: 'relative',
        padding: '4px',
      }}>
        <div
          ref={terminalRef}
          style={{ width: '100%', height: '100%' }}
          className="terminal-container"
        />
      </div>

      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        backgroundColor: '#111111',
        borderTop: '1px solid #333333',
        height: '24px',
        flexShrink: 0,
        fontSize: '11px',
        fontFamily: 'monospace',
        color: '#8b949e',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <span style={{ color: isConnected ? '#3fb950' : '#8b949e' }}>
            {isConnected ? 'PTY CONNECTED' : 'PTY DISCONNECTED'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default OpenCodePlayground;
