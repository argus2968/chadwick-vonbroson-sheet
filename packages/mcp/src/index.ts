import { COMPENDIUM_PACKAGE_VERSION } from '@chadwick/compendium';
import type { Character } from '@chadwick/core';
import { SQLITE_BACKEND_KIND } from '@chadwick/storage/sqlite';

export const MCP_PACKAGE_VERSION = '2.0.0' as const;
export const MCP_TOOL_COUNT = 17 as const;

export interface McpRuntimeInfo {
  version: typeof MCP_PACKAGE_VERSION;
  toolCount: typeof MCP_TOOL_COUNT;
  compendiumVersion: typeof COMPENDIUM_PACKAGE_VERSION;
  storageBackend: typeof SQLITE_BACKEND_KIND;
}

export function getMcpRuntimeInfo(): McpRuntimeInfo {
  return {
    version: MCP_PACKAGE_VERSION,
    toolCount: MCP_TOOL_COUNT,
    compendiumVersion: COMPENDIUM_PACKAGE_VERSION,
    storageBackend: SQLITE_BACKEND_KIND,
  };
}

export type McpHeroRef = Pick<Character, 'identity'>;
