import { COMPENDIUM_PACKAGE_VERSION } from '@chadwick/compendium';
import type { Character } from '@chadwick/core';
import { SQLITE_BACKEND_KIND } from '@chadwick/storage/sqlite';
import { MCP_PACKAGE_VERSION, MCP_TOOL_COUNT } from './types';

export * from './types';
export * from './schemas';
export * from './executor';
export * from './server';
export * from './localBackend';
export * from './adapters';
export { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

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
