/**
 * PostgreSQL Connection Manager
 * Centralized utility for managing PostgreSQL connections across the application
 * Follows singleton pattern to ensure single shared connection
 */

import { postgresService } from './DatabaseService';

export interface PostgresConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

// Default Supabase configuration.
// Password MUST stay RAW — Rust `encode_url_component` percent-encodes at URL build time.
// Pre-encoding here causes double-encoding (%2521...) and auth failure (T-004).
// Port 6543 = Supabase dedicated pooler (matches TAQWIN document_manager env).
export const DEFAULT_CONFIG: PostgresConfig = {
  host: 'db.sspsljqdhesqezrmspcj.supabase.co',
  port: 6543,
  database: 'postgres',
  user: 'postgres',
  password: 'TAQWIN!@#777',
};

/**
 * Initialize PostgreSQL connection if not already connected
 * @param config Optional custom configuration (defaults to Supabase)
 * @returns Promise<boolean> - true if connected, false otherwise
 * On failure, read postgresService.getLastError() for the debuggable error.
 */
export async function ensurePostgresConnection(
  config: PostgresConfig = DEFAULT_CONFIG
): Promise<boolean> {
  try {
    // Check if already connected
    if (postgresService.isConnected()) {
      console.log('[PostgresConnectionManager] Already connected');
      return true;
    }

    console.log('[PostgresConnectionManager] Initiating connection...');
    const connected = await postgresService.connect(config);

    if (connected) {
      console.log('[PostgresConnectionManager] Connection established successfully');
      return true;
    } else {
      console.warn(
        '[PostgresConnectionManager] Connection failed:',
        postgresService.getLastError()
      );
      return false;
    }
  } catch (error) {
    console.error('[PostgresConnectionManager] Connection error:', error);
    return false;
  }
}

/**
 * Initialize PostgreSQL connection using SeaORM (typed queries)
 * @param config Optional custom configuration (defaults to Supabase)
 * @returns Promise<boolean> - true if connected, false otherwise
 */
export async function ensurePostgresConnectionOrm(
  config: PostgresConfig = DEFAULT_CONFIG
): Promise<boolean> {
  try {
    console.log('[PostgresConnectionManager] Initiating ORM connection...');
    const connected = await postgresService.connect(config);

    if (connected) {
      console.log('[PostgresConnectionManager] ORM connection established successfully');
      return true;
    } else {
      console.warn('[PostgresConnectionManager] ORM connection failed');
      return false;
    }
  } catch (error) {
    console.error('[PostgresConnectionManager] ORM connection error:', error);
    return false;
  }
}

/**
 * Check if PostgreSQL is currently connected
 * @returns boolean - connection status
 */
export function isPostgresConnected(): boolean {
  return postgresService.isConnected();
}

/**
 * Get the shared PostgreSQL service instance
 * @returns PostgresService singleton instance
 */
export function getPostgresService() {
  return postgresService;
}
