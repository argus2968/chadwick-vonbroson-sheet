/**
 * Localhost Streamable HTTP MCP Handler (`http.ts`) mounted on `packages/host` at `/mcp`.
 */

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { McpHttpHandler, SessionHost } from '@table/host';
import { createAiDmMcpServer } from './server';

interface ActiveMcpSession {
  transport: StreamableHTTPServerTransport;
  close(): Promise<void>;
}

export function createAiDmHttpHandler(host: SessionHost): {
  handler: McpHttpHandler;
  closeAll(): Promise<void>;
} {
  const sessions = new Map<string, ActiveMcpSession>();

  const handler: McpHttpHandler = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const sidHeader = req.headers['mcp-session-id'];
    const sessionId = typeof sidHeader === 'string' ? sidHeader : undefined;

    if (sessionId && sessions.has(sessionId)) {
      const existing = sessions.get(sessionId)!;
      await existing.transport.handleRequest(req, res);
      return true;
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        sessions.set(sid, {
          transport,
          close: async () => {
            await transport.close();
          },
        });
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
      }
    };

    const server = createAiDmMcpServer(host);
    await server.connect(transport);
    await transport.handleRequest(req, res);
    return true;
  };

  return {
    handler,
    async closeAll() {
      for (const s of sessions.values()) {
        try {
          await s.close();
        } catch {
          // ignore
        }
      }
      sessions.clear();
    },
  };
}
