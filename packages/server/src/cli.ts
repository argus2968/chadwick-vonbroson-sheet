import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createChadwickServer, defaultServerConfig, type ServerConfig, type StartedChadwickServer } from './index';

export function resolveCliConfig(argv: readonly string[] = process.argv.slice(2)): ServerConfig {
  const envPort = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : undefined;
  let port = envPort !== undefined && Number.isFinite(envPort) ? envPort : undefined;
  let host = process.env.HOST && process.env.HOST.trim() ? process.env.HOST.trim() : '127.0.0.1';
  let sqlitePath = process.env.DB_PATH ?? process.env.SQLITE_PATH;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p') && argv[i + 1] !== undefined) {
      const p = Number(argv[i + 1]);
      if (Number.isFinite(p)) port = p;
      i += 1;
    } else if (arg?.startsWith('--port=')) {
      const p = Number(arg.slice('--port='.length));
      if (Number.isFinite(p)) port = p;
    } else if ((arg === '--host' || arg === '-H') && argv[i + 1] !== undefined) {
      host = argv[i + 1]!;
      i += 1;
    } else if (arg?.startsWith('--host=')) {
      host = arg.slice('--host='.length);
    } else if ((arg === '--db' || arg === '--sqlite') && argv[i + 1] !== undefined) {
      sqlitePath = argv[i + 1]!;
      i += 1;
    } else if (arg?.startsWith('--db=')) {
      sqlitePath = arg.slice('--db='.length);
    }
  }

  const base = defaultServerConfig(port, host);
  if (sqlitePath) {
    base.sqlitePath = sqlitePath;
  }
  return base;
}

export async function runCli(argv: readonly string[] = process.argv.slice(2)): Promise<StartedChadwickServer> {
  const config = resolveCliConfig(argv);
  const started = await createChadwickServer({
    host: config.host,
    port: config.port,
    sqlitePath: config.sqlitePath,
  });

  // Print bound URL so E2E harnesses and users can discover actual ephemeral PORT=0 immediately.
  process.stdout.write(`${started.localUrl}\n`);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stderr.write(`[chadwick-server] received ${signal}, shutting down...\n`);
    void started.close().finally(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGBREAK', () => shutdown('SIGBREAK'));

  return started;
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const resolvedEntryUrl = pathToFileURL(path.resolve(entry)).href;
    if (import.meta.url === resolvedEntryUrl) return true;
    // Also handle bin symlink or tsx runner where extension matches cli.(ts|js|mjs)
    const base = path.basename(entry).toLowerCase();
    return base === 'cli.ts' || base === 'cli.js' || base === 'cli.mjs' || base === 'chadwick-server';
  } catch {
    return false;
  }
}

if (isMainModule() && !process.env.VITEST) {
  runCli().catch((err) => {
    process.stderr.write(`[chadwick-server] fatal startup error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
    process.exit(1);
  });
}
