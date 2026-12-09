import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { SQLITE_BACKEND_KIND } from '@chadwick/storage/sqlite';
import { GmToolExecutor } from './executor';
import { LocalSqliteGmBackend } from './localBackend';
import { createChadwickMcpServer } from './server';
import { MCP_PACKAGE_VERSION, MCP_TOOL_COUNT } from './types';

export function describeStdioEntrypoint(): string {
  return `@chadwick/mcp v${MCP_PACKAGE_VERSION} (${MCP_TOOL_COUNT} tools, backend=${SQLITE_BACKEND_KIND})`;
}

export interface StdioCliOptions {
  serverUrl?: string;
  token?: string;
  dbPath?: string;
}

export function parseStdioArgs(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): StdioCliOptions {
  let serverUrl = env.CHADWICK_SERVER_URL?.trim() || undefined;
  let token = env.CHADWICK_MCP_TOKEN?.trim() || undefined;
  let dbPath = env.DB_PATH?.trim() || env.SQLITE_PATH?.trim() || undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--server-url' && argv[i + 1]) {
      serverUrl = argv[++i]!.trim();
    } else if (arg?.startsWith('--server-url=')) {
      serverUrl = arg.slice('--server-url='.length).trim();
    } else if (arg === '--token' && argv[i + 1]) {
      token = argv[++i]!.trim();
    } else if (arg?.startsWith('--token=')) {
      token = arg.slice('--token='.length).trim();
    } else if (arg === '--db' && argv[i + 1]) {
      dbPath = argv[++i]!.trim();
    } else if (arg?.startsWith('--db=')) {
      dbPath = arg.slice('--db='.length).trim();
    }
  }

  return { serverUrl, token, dbPath };
}

function parseSseJsonRpc(sseText: string, targetId?: unknown): JSONRPCMessage | null {
  const messages: JSONRPCMessage[] = [];
  const events = sseText.split(/\r?\n\r?\n/);
  for (const ev of events) {
    const dataLines = ev
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) continue;
    try {
      messages.push(JSON.parse(dataLines.join('\n')) as JSONRPCMessage);
    } catch {
      // ignore non-JSON heartbeat/comments
    }
  }
  if (targetId !== undefined) {
    const found = messages.find((m) => 'id' in m && m.id === targetId);
    if (found) return found;
  }
  return messages[messages.length - 1] ?? null;
}

async function runProxyStdio(serverUrl: string, token?: string): Promise<void> {
  const endpoint = `${serverUrl.replace(/\/+$/, '')}/mcp`;
  const transport = new StdioServerTransport();
  let sessionId: string | null = null;
  let protocolVersion = '2025-03-26';
  let closed = false;

  const shutdown = async () => {
    if (closed) return;
    closed = true;
    if (sessionId) {
      await fetch(endpoint, {
        method: 'DELETE',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Mcp-Session-Id': sessionId,
          'Mcp-Protocol-Version': protocolVersion,
        },
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
      sessionId = null;
    }
    await transport.close().catch(() => {});
    process.exit(0);
  };

  transport.onmessage = async (message: JSONRPCMessage) => {
    const reqId = 'id' in message ? message.id : undefined;
    const isNotification = reqId === undefined;
    try {
      if ('method' in message && message.method === 'initialize') {
        const pv = (message.params as { protocolVersion?: string } | undefined)?.protocolVersion;
        if (pv) protocolVersion = pv;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
        ...(protocolVersion ? { 'Mcp-Protocol-Version': protocolVersion } : {}),
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(message),
      });

      const sid = res.headers.get('mcp-session-id');
      if (sid) sessionId = sid;

      if (isNotification) return;

      const contentType = res.headers.get('content-type') || '';
      const text = await res.text();
      let reply: JSONRPCMessage | null = null;
      if (contentType.includes('text/event-stream')) {
        reply = parseSseJsonRpc(text, reqId);
      } else if (text.trim()) {
        reply = JSON.parse(text) as JSONRPCMessage;
      }

      if (reply) {
        if ('result' in reply && reply.result && typeof reply.result === 'object' && 'protocolVersion' in reply.result) {
          const pv = (reply.result as { protocolVersion?: string }).protocolVersion;
          if (pv) protocolVersion = pv;
        }
        await transport.send(reply);
      } else {
        await transport.send({
          jsonrpc: '2.0',
          id: reqId,
          error: {
            code: -32603,
            message: `Upstream /mcp HTTP ${res.status}: ${text || 'Empty response'}`,
          },
        } as JSONRPCMessage);
      }
    } catch (err) {
      process.stderr.write(
        `[chadwick-mcp:stdio] Proxy error: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      if (!isNotification) {
        await transport.send({
          jsonrpc: '2.0',
          id: reqId,
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err),
          },
        } as JSONRPCMessage);
      }
    }
  };

  transport.onerror = (err) => {
    process.stderr.write(`[chadwick-mcp:stdio] Transport error: ${err.message}\n`);
  };
  transport.onclose = () => {
    void shutdown();
  };

  process.stdin.on('end', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  process.on('SIGBREAK', () => void shutdown());

  await transport.start();
}

async function runDirectStdio(dbPath?: string): Promise<void> {
  const backend = new LocalSqliteGmBackend({ dbPath });
  const executor = new GmToolExecutor(backend);
  const server = createChadwickMcpServer(executor);
  const transport = new StdioServerTransport();
  let closed = false;

  const shutdown = async () => {
    if (closed) return;
    closed = true;
    await server.close().catch(() => {});
    backend.close();
    process.exit(0);
  };

  process.stdin.on('end', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  process.on('SIGBREAK', () => void shutdown());

  await server.connect(transport);
}

export async function startStdioCli(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const opts = parseStdioArgs(argv, process.env);
  if (opts.serverUrl) {
    await runProxyStdio(opts.serverUrl, opts.token);
  } else {
    await runDirectStdio(opts.dbPath);
  }
}

function isExecutedAsMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const resolvedEntry = pathToFileURL(realpathSync(entry)).href;
    const resolvedSelf = pathToFileURL(realpathSync(new URL(import.meta.url))).href;
    return resolvedEntry === resolvedSelf;
  } catch {
    return false;
  }
}

if (isExecutedAsMain()) {
  startStdioCli().catch((err) => {
    process.stderr.write(`[chadwick-mcp:stdio] Fatal error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
    process.exit(1);
  });
}
