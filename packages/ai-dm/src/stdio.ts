/**
 * Stdio MCP Entrypoint (`stdio.ts`) for Claude Desktop, Claude Code, Codex, and Antigravity.
 *
 * Usage:
 *   tsx packages/ai-dm/src/stdio.ts --db ./data/table.sqlite
 */

import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SessionHost } from '@table/host';
import { createAiDmMcpServer } from './server';

export function parseAiDmStdioArgs(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): { dbPath: string } {
  let dbPath = env.DB_PATH?.trim() || resolve(process.cwd(), 'data', 'table.sqlite');
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--db' && argv[i + 1]) {
      dbPath = resolve(argv[++i]!);
    } else if (arg?.startsWith('--db=')) {
      dbPath = resolve(arg.slice('--db='.length));
    }
  }
  return { dbPath };
}

async function main(): Promise<void> {
  const { dbPath } = parseAiDmStdioArgs(process.argv.slice(2));
  const host = new SessionHost({ dbPath });
  await host.ready();
  const server = createAiDmMcpServer(host);
  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.on('SIGINT', () => {
    host.close();
    process.exit(0);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
