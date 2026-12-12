/**
 * Localhost HTTP + WebSocket + Asset Server (`httpServer.ts`).
 *
 * Implements B1, B2, B7, B11:
 * - `POST /api/command` returns ONLY `CommandResult = { ok: true, seq } | { ok: false, error }` (B2)
 * - `WS /ws` is the single ordered `HostMessage` delivery stream (`snapshot` | `frames` | `ai_status`)
 * - `GET /api/places` returns `PlaceSummary[]` (B7)
 * - `GET /api/campaigns`, `POST /api/campaigns`, `GET/POST /api/heroes`, `POST /api/heroes/import` (B11)
 * - Strictly zero GM secrets over player HTTP / WS
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, normalize, resolve } from 'node:path';
import type { CompendiumKind } from '@table/compendium';
import type { PlayerCommand } from '@table/engine';
import { WebSocketServer, type WebSocket } from 'ws';
import type { SessionHost } from './sessionHost';

export type McpHttpHandler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean> | boolean;

export interface HostHttpServerOptions {
  port?: number;
  host?: string;
  assetsDir?: string;
  userPlacesDir?: string;
  staticDir?: string;
  mcpHandler?: McpHttpHandler;
}

export interface RunningHostServer {
  readonly server: Server;
  readonly wss: WebSocketServer;
  readonly url: string;
  readonly wsUrl: string;
  readonly port: number;
  close(): Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

const MAX_BODY_BYTES = 25 * 1024 * 1024;

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Mcp-Session-Id',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body exceeds 25 MB limit'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err instanceof Error ? err.message : String(err)}`));
      }
    });
    req.on('error', reject);
  });
}

function serveSafeFile(res: ServerResponse, baseDirs: Array<string | undefined>, relPath: string): boolean {
  const cleanRel = normalize(decodeURIComponent(relPath)).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^[/\\]+/, '');
  if (!cleanRel || cleanRel.includes('..')) return false;

  for (const dir of baseDirs) {
    if (!dir) continue;
    const absRoot = resolve(dir);
    const full = resolve(absRoot, cleanRel);
    if (!full.startsWith(absRoot)) continue;
    if (existsSync(full) && statSync(full).isFile()) {
      const mime = MIME_TYPES[extname(full).toLowerCase()] ?? 'application/octet-stream';
      const bytes = readFileSync(full);
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': bytes.length,
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(bytes);
      return true;
    }
  }
  return false;
}

export async function startHostHttpServer(
  host: SessionHost,
  opts: HostHttpServerOptions = {},
): Promise<RunningHostServer> {
  const bindHost = opts.host ?? '127.0.0.1';
  const bindPort = opts.port ?? 4173;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${bindHost}`);
      const path = url.pathname;
      const method = (req.method ?? 'GET').toUpperCase();

      if (method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Content-Type, Mcp-Session-Id',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        });
        res.end();
        return;
      }

      if (path === '/mcp' && opts.mcpHandler) {
        const handled = await opts.mcpHandler(req, res);
        if (handled) return;
      }

      if (method === 'GET' && path === '/api/health') {
        const view = host.getPlayerView();
        sendJson(res, 200, {
          ok: true,
          seq: view.seq,
          placeId: view.placeId,
          heroId: view.hero.id,
          aiStatus: view.aiStatus,
          packs: host.db.listCompendiumPacks().length,
        });
        return;
      }

      if (method === 'GET' && path === '/api/state') {
        sendJson(res, 200, host.getPlayerView());
        return;
      }

      // B7: Places manifest discovery
      if (method === 'GET' && path === '/api/places') {
        sendJson(res, 200, host.listPlaces());
        return;
      }

      // B2: Command POST returns clean CommandResult ack ({ ok, seq } | { ok: false, error }); frames go over WS once!
      if (method === 'POST' && path === '/api/command') {
        const body = (await readJsonBody(req)) as PlayerCommand;
        if (!body || typeof body.t !== 'string') {
          sendJson(res, 400, { ok: false, error: 'Missing PlayerCommand.t' });
          return;
        }
        const ack = host.dispatchPlayerCommand(body);
        sendJson(res, ack.ok ? 200 : 400, ack);
        return;
      }

      // B11: Session Start — Campaigns & Heroes
      if (method === 'GET' && path === '/api/campaigns') {
        sendJson(res, 200, { activeCampaignId: host.getCampaign().id, campaigns: host.db.listCampaigns() });
        return;
      }

      if (method === 'POST' && path === '/api/campaigns') {
        const body = (await readJsonBody(req)) as { campaignId?: string; name?: string };
        if (body.campaignId) {
          const out = host.switchCampaign(body.campaignId);
          sendJson(res, out.ok ? 200 : 404, out);
          return;
        }
        const view = host.resetToDemoCampaign({ name: body.name });
        sendJson(res, 200, { ok: true, campaignId: host.getCampaign().id, view });
        return;
      }

      if (method === 'GET' && path === '/api/heroes') {
        sendJson(res, 200, { activeHeroId: host.getActiveHeroId(), heroes: host.db.listHeroes() });
        return;
      }

      if (method === 'POST' && path === '/api/heroes') {
        const body = (await readJsonBody(req)) as { id?: string; character?: unknown };
        const id = body.id || `hero-${Date.now()}`;
        const out = host.saveHero(id, body.character ?? body);
        sendJson(res, out.ok ? 200 : 400, { ...out, id });
        return;
      }

      if (method === 'POST' && path === '/api/heroes/import') {
        const body = (await readJsonBody(req)) as { text?: string; id?: string };
        if (!body.text) {
          sendJson(res, 400, { ok: false, error: 'Missing hero text/JSON to import' });
          return;
        }
        const out = host.importHeroText(body.text, body.id);
        sendJson(res, out.ok ? 200 : 400, out);
        return;
      }

      if (method === 'POST' && path.startsWith('/api/heroes/') && path.endsWith('/activate')) {
        const heroId = decodeURIComponent(path.slice('/api/heroes/'.length, -'/activate'.length));
        const out = host.activateHero(heroId);
        sendJson(res, out.ok ? 200 : 404, out);
        return;
      }

      if (method === 'POST' && path === '/api/campaign/reset-demo') {
        sendJson(res, 200, { ok: true, view: host.resetToDemoCampaign() });
        return;
      }

      if (method === 'GET' && path === '/api/campaign/export') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(host.exportCampaignJson());
        return;
      }

      if (method === 'POST' && path === '/api/campaign/import') {
        const body = await readJsonBody(req);
        const out = host.importCampaignJson(body);
        sendJson(res, out.ok ? 200 : 400, out);
        return;
      }

      // Player-safe World Bible memory search (STRICTLY visibility='party' — ZERO GM secret leaks!)
      if (method === 'GET' && path === '/api/memory/search') {
        const q = url.searchParams.get('q') ?? undefined;
        const kind = url.searchParams.get('kind') ?? undefined;
        const limit = Number(url.searchParams.get('limit') ?? '20');
        const entries = host.searchMemory({ query: q, kind, includeGmSecrets: false, limit });
        sendJson(res, 200, { entries });
        return;
      }

      if (method === 'GET' && path === '/api/compendium/packs') {
        sendJson(res, 200, { packs: host.db.listCompendiumPacks() });
        return;
      }

      if (method === 'GET' && path === '/api/compendium/search') {
        const q = url.searchParams.get('q') ?? undefined;
        const kind = (url.searchParams.get('kind') ?? undefined) as CompendiumKind | undefined;
        const limit = Number(url.searchParams.get('limit') ?? '25');
        const hits = host.searchCompendium({ query: q, kind, limit });
        sendJson(res, 200, { hits });
        return;
      }

      if (method === 'GET' && path.startsWith('/api/compendium/entry/')) {
        const parts = path.slice('/api/compendium/entry/'.length).split('/');
        const kind = decodeURIComponent(parts[0] ?? '') as CompendiumKind;
        const id = decodeURIComponent(parts.slice(1).join('/'));
        const entry = host.getCompendiumEntry(kind, id);
        if (!entry) {
          sendJson(res, 404, { ok: false, error: `Entry not found: ${kind}/${id}` });
          return;
        }
        sendJson(res, 200, { entry });
        return;
      }

      if (method === 'POST' && path === '/api/compendium/import') {
        const body = (await readJsonBody(req)) as {
          dirPath?: string;
          payload?: unknown;
          format?: '5etools' | 'homebrew' | 'auto';
          packId?: string;
          packName?: string;
        };
        const out = body.dirPath
          ? host.importFiveEToolsDir(body.dirPath, { packId: body.packId, packName: body.packName })
          : host.importCompendiumJson(body.payload ?? body, {
              format: body.format,
              packId: body.packId,
              packName: body.packName,
            });
        sendJson(res, out.ok ? 200 : 400, out);
        return;
      }

      if (method === 'GET' && path.startsWith('/api/assets/')) {
        const rel = path.slice('/api/assets/'.length);
        if (serveSafeFile(res, [opts.userPlacesDir, opts.assetsDir], rel)) return;
        sendJson(res, 404, { ok: false, error: 'Asset not found' });
        return;
      }

      if (method === 'GET' && opts.staticDir) {
        const rel = path === '/' ? 'index.html' : path.slice(1);
        if (serveSafeFile(res, [opts.staticDir], rel)) return;
        if (!path.startsWith('/api/') && serveSafeFile(res, [opts.staticDir], 'index.html')) return;
      }

      sendJson(res, 404, { ok: false, error: `Not found: ${method} ${path}` });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  const sockets = new Set<WebSocket>();

  const unsubscribe = host.subscribe((msg) => {
    const encoded = JSON.stringify(msg);
    for (const ws of sockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(encoded);
      }
    }
  });

  wss.on('connection', (ws) => {
    sockets.add(ws);
    // B2: Connect / reconnect always receives a clean snapshot, never a replay
    ws.send(JSON.stringify({ type: 'snapshot', view: host.getPlayerView() }));

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as PlayerCommand;
        if (parsed && typeof parsed.t === 'string') {
          host.dispatchPlayerCommand(parsed);
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      sockets.delete(ws);
    });
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(bindPort, bindHost, () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : bindPort;
  const url = `http://${bindHost}:${actualPort}`;
  const wsUrl = `ws://${bindHost}:${actualPort}/ws`;

  return {
    server,
    wss,
    url,
    wsUrl,
    port: actualPort,
    async close() {
      unsubscribe();
      for (const ws of sockets) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      sockets.clear();
      await new Promise<void>((r) => wss.close(() => r()));
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
