/**
 * Combined Solo Host + 9-Tool MCP Streamable HTTP Backend (`backend.ts`).
 *
 * Used identically by:
 * - Electron 45 Main Process (`main.ts`) on PC/Mac
 * - Standalone `pnpm start` localhost runtime during browser development
 */

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createAiDmHttpHandler } from '@table/ai-dm';
import { SessionHost, startHostHttpServer, type RunningHostServer } from '@table/host';

export interface DesktopBackendOptions {
  dataDir: string;
  port?: number;
  assetsDir?: string;
  staticDir?: string;
}

export interface RunningDesktopBackend {
  host: SessionHost;
  server: RunningHostServer;
  dbPath: string;
  userPlacesDir: string;
  mcpUrl: string;
  close(): Promise<void>;
}

export async function startDesktopBackend(opts: DesktopBackendOptions): Promise<RunningDesktopBackend> {
  const dataDir = resolve(opts.dataDir);
  const dbPath = join(dataDir, 'table.sqlite');
  const userPlacesDir = join(dataDir, 'places');
  mkdirSync(userPlacesDir, { recursive: true });

  const assetsDir = opts.assetsDir ?? resolve(process.cwd(), 'assets');
  const host = new SessionHost({ dbPath, assetsDir, userPlacesDir });
  await host.ready();
  const mcp = createAiDmHttpHandler(host);

  const server = await startHostHttpServer(host, {
    port: opts.port ?? 4173,
    assetsDir,
    userPlacesDir,
    staticDir: opts.staticDir,
    mcpHandler: mcp.handler,
  });

  return {
    host,
    server,
    dbPath,
    userPlacesDir,
    mcpUrl: `${server.url}/mcp`,
    async close() {
      await mcp.closeAll();
      await server.close();
      host.close();
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 4173);
  const dataDir = process.env.DATA_DIR ?? resolve(process.cwd(), 'data');
  const staticDir = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined;
  void startDesktopBackend({ dataDir, port, staticDir }).then((running) => {
    console.log(`[solo-tabletop] Ready at ${running.server.url}`);
    console.log(`[solo-tabletop] WebSocket: ${running.server.wsUrl}`);
    console.log(`[solo-tabletop] AI-DM MCP: ${running.mcpUrl}`);
    console.log(`[solo-tabletop] SQLite DB: ${running.dbPath}`);
    const stop = async () => {
      await running.close();
      process.exit(0);
    };
    process.on('SIGINT', () => void stop());
    process.on('SIGTERM', () => void stop());
  });
}
