import { COMPENDIUM_PACKAGE_VERSION } from '@chadwick/compendium';
import type { Character } from '@chadwick/core';
import { getMcpRuntimeInfo } from '@chadwick/mcp';
import { DEFAULT_SQLITE_PATH } from '@chadwick/storage/sqlite';

export const SERVER_PACKAGE_VERSION = '2.0.0' as const;
export const DEFAULT_SERVER_PORT = 4173 as const;

export interface ServerConfig {
  port: number;
  sqlitePath: string;
  compendiumVersion: string;
  mcpToolCount: number;
}

export function defaultServerConfig(port: number = DEFAULT_SERVER_PORT): ServerConfig {
  const mcp = getMcpRuntimeInfo();
  return {
    port,
    sqlitePath: DEFAULT_SQLITE_PATH,
    compendiumVersion: COMPENDIUM_PACKAGE_VERSION,
    mcpToolCount: mcp.toolCount,
  };
}

export type ServerHeroRef = Pick<Character, 'identity'>;
