import { COMPENDIUM_PACKAGE_VERSION } from '@chadwick/compendium';
import type { Character } from '@chadwick/core';
import { getMcpRuntimeInfo } from '@chadwick/mcp';
import { DEFAULT_SQLITE_PATH } from '@chadwick/storage/sqlite';

export {
  CoDmQueueManager,
  type CoDmBroadcastCallbacks,
  type CoDmQueueItemPayload,
} from './codm';
export {
  formatHeroResponse,
  normalizeHeroInput,
  type FormattedHeroResponse,
  type NormalizedHeroPayload,
} from './heroes';
export {
  createChadwickServer,
  DEFAULT_SERVER_PORT,
  SERVER_PACKAGE_VERSION,
  type CreateServerOptions,
  type StartedChadwickServer,
} from './server';
export {
  CloudflaredTunnelController,
  getLanUrls,
  resolveCloudflaredBinary,
  type TunnelControllerOptions,
  type TunnelState,
  type TunnelStatus,
} from './tunnel';

export interface ServerConfig {
  host: string;
  port: number;
  sqlitePath: string;
  compendiumVersion: string;
  mcpToolCount: number;
}

export function defaultServerConfig(port = 4173, host = '127.0.0.1'): ServerConfig {
  const mcpInfo = getMcpRuntimeInfo();
  return {
    host,
    port,
    sqlitePath: process.env.DB_PATH ?? process.env.SQLITE_PATH ?? DEFAULT_SQLITE_PATH,
    compendiumVersion: COMPENDIUM_PACKAGE_VERSION,
    mcpToolCount: mcpInfo.toolCount,
  };
}

export interface ServerHealthSnapshot {
  ok: true;
  version: string;
  sqlitePath: string;
  heroCount: number;
  previewHeroName?: string;
}

export function buildHealthSnapshot(
  config: ServerConfig,
  heroes: readonly Character[] = [],
): ServerHealthSnapshot {
  return {
    ok: true,
    version: '2.0.0',
    sqlitePath: config.sqlitePath,
    heroCount: heroes.length,
    previewHeroName: heroes[0]?.identity.name,
  };
}
