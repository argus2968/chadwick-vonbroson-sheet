/**
 * Standalone CLI entrypoint for `@table/host` (`pnpm --filter @table/host start`).
 */

import { resolve } from 'node:path';
import { startHostHttpServer } from './httpServer';
import { SessionHost } from './sessionHost';

async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? 4173);
  const dbPath = process.env.DB_PATH ? resolve(process.env.DB_PATH) : resolve(process.cwd(), 'data', 'table.sqlite');
  const assetsDir = process.env.ASSETS_DIR ? resolve(process.env.ASSETS_DIR) : resolve(process.cwd(), 'assets');
  const staticDir = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined;

  const host = new SessionHost({ dbPath, assetsDir });
  await host.ready();
  const running = await startHostHttpServer(host, { port, assetsDir, staticDir });
  console.log(`[table-host] Listening on ${running.url} (WS: ${running.wsUrl}, DB: ${dbPath})`);

  const shutdown = async () => {
    await running.close();
    host.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
