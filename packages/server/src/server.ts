import { createReadStream, existsSync, statSync } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ALL_COMPENDIUM_KINDS,
  compendiumSearchQuerySchema,
  importFiveEToolsJson,
  importHomebrewPack,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumSearchQuery,
} from '@chadwick/compendium';
import {
  createCampaign,
  createTavernAmbushCampaign,
  dispatchAction,
  parseCampaign,
  projectCampaignForViewer,
  projectDomainEventForViewer,
  type ActionActor,
  type Campaign,
  type CampaignCommand,
  type CampaignDomainEvent,
  type CampaignView,
  type Character,
  type DispatchOutcome,
  type ReactionId,
  type ViewerRole,
} from '@chadwick/core';
import {
  GmToolExecutor,
  StreamableHTTPServerTransport,
  createChadwickMcpServer,
  type GmToolBackend,
} from '@chadwick/mcp';
import {
  exportCampaignBundle,
  importCampaignBundle,
  type RoomRecord,
} from '@chadwick/storage';
import {
  DEFAULT_SQLITE_PATH,
  SqliteCampaignRepository,
} from '@chadwick/storage/sqlite';
import QRCode from 'qrcode';
import { WebSocketServer, WebSocket } from 'ws';
import { CoDmQueueManager } from './codm';
import { formatHeroResponse, normalizeHeroInput } from './heroes';
import { CloudflaredTunnelController, getLanUrls } from './tunnel';

export const SERVER_PACKAGE_VERSION = '2.0.0' as const;
export const DEFAULT_SERVER_PORT = 4173 as const;

export interface CreateServerOptions {
  host?: string;
  port?: number;
  sqlitePath?: string;
  repo?: SqliteCampaignRepository;
  publicBaseUrl?: string;
  cloudflaredBin?: string;
  staticDir?: string;
  version?: string;
  seedCompendium?: boolean;
}

export interface StartedChadwickServer {
  port: number;
  host: string;
  url: string;
  localUrl: string;
  repo: SqliteCampaignRepository;
  tunnel: CloudflaredTunnelController;
  httpServer: http.Server;
  close(): Promise<void>;
}

interface WsClientSession {
  ws: WebSocket;
  roomCode: string;
  campaignId: string;
  viewer: ViewerRole;
  actor: ActionActor;
}

interface McpHttpSession {
  sessionId: string;
  roomCode: string;
  campaignId: string;
  token: string;
  transport: StreamableHTTPServerTransport;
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
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const FALLBACK_SPA_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Chadwick Tabletop v2</title>
</head>
<body>
  <div id="root">Chadwick Tabletop v2 Server Online</div>
</body>
</html>`;

function resolveDefaultStaticDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '../../../apps/web/dist');
}

function sendJson(res: ServerResponse, status: number, payload: unknown, extraHeaders?: Record<string, string>): void {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, x-gm-token',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
    ...(extraHeaders ?? {}),
  });
  res.end(body);
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  if (res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(html);
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 10 * 1024 * 1024,
): Promise<{ ok: true; body: unknown } | { ok: false; status: number; error: string }> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      return { ok: false, status: 413, error: 'Request payload exceeds limit' };
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return { ok: true, body: {} };
  }
  try {
    return { ok: true, body: JSON.parse(raw) };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body' };
  }
}

function getHeader(req: IncomingMessage, name: string): string | undefined {
  const val = req.headers[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) return val[0];
  return undefined;
}

function extractBearerToken(req: IncomingMessage): string | undefined {
  const auth = getHeader(req, 'authorization');
  if (!auth) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim();
}

function extractGmToken(req: IncomingMessage, url: URL): string | undefined {
  return (
    extractBearerToken(req) ??
    getHeader(req, 'x-gm-token')?.trim() ??
    url.searchParams.get('gmToken')?.trim() ??
    url.searchParams.get('token')?.trim() ??
    undefined
  );
}

function toWireView(view: CampaignView): Record<string, unknown> {
  const partyOut: Record<string, unknown> = {};
  for (const [heroId, hero] of Object.entries(view.party)) {
    partyOut[heroId] = {
      ...hero,
      id: heroId,
      name: hero.identity.name,
      hp: {
        current: hero.vitals.hp,
        max: hero.vitals.maxHp,
        temp: hero.vitals.temp,
      },
      deathSaves: {
        ...hero.vitals.deathSaves,
      },
    };
  }

  let encounterOut: Record<string, unknown> | undefined;
  if (view.encounter) {
    const combatantsOut: Record<string, unknown> = {};
    for (const [cid, c] of Object.entries(view.encounter.combatants)) {
      const base: Record<string, unknown> = { ...c };
      if (base.ac === null || base.ac === undefined) {
        delete base.ac;
      }
      if (c.hpView.mode === 'exact') {
        base.hp = c.hpView.cur;
        base.maxHp = c.hpView.max;
        base.tempHp = c.hpView.temp;
      } else {
        delete base.hp;
        delete base.maxHp;
        delete base.tempHp;
      }
      combatantsOut[cid] = base;
    }
    encounterOut = {
      ...view.encounter,
      turnOrder: view.encounter.order,
      combatants: combatantsOut,
    };
  }

  return {
    ...view,
    pendingPrompts: view.pendingPrompts.filter((p) => p.status === 'open'),
    party: partyOut,
    ...(encounterOut ? { encounter: encounterOut } : {}),
  };
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : undefined;
}

function slugifySimple(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'custom';
}

function sanitizeSpatialForPublicExport(
  spatial: Campaign['scenes'][string]['spatial'],
  hiddenIds: ReadonlySet<string>,
): Campaign['scenes'][string]['spatial'] {
  const sanitizePreserved = (
    preserved: NonNullable<Extract<Campaign['scenes'][string]['spatial'], { mode: 'theater' }>['preservedZones']>,
  ) => {
    const strippedZones = new Set<string>();
    const zones: typeof preserved.zones = {};
    for (const [zid, zone] of Object.entries(preserved.zones)) {
      if (zone.visibility === 'gm') {
        strippedZones.add(zid);
        continue;
      }
      const { gmNotes: _ignoredZoneNotes, ...restZone } = zone;
      zones[zid] = restZone;
    }
    const edges = preserved.edges
      .filter((e) => !e.hidden && !strippedZones.has(e.fromZoneId) && !strippedZones.has(e.toZoneId))
      .map(({ gmNotes: _ignoredEdgeNotes, ...restEdge }) => restEdge);
    const combatantZones: Record<string, string> = {};
    for (const [cid, zid] of Object.entries(preserved.combatantZones)) {
      if (!hiddenIds.has(cid) && !strippedZones.has(zid)) {
        combatantZones[cid] = zid;
      }
    }
    return { zones, edges, combatantZones };
  };

  if (spatial.mode === 'theater') {
    const bands: typeof spatial.bands = {};
    const positions: typeof spatial.positions = {};
    for (const [cid, band] of Object.entries(spatial.bands)) {
      if (!hiddenIds.has(cid)) bands[cid] = band;
    }
    for (const [cid, pos] of Object.entries(spatial.positions)) {
      if (hiddenIds.has(cid)) continue;
      positions[cid] = {
        ...pos,
        engagedWith: pos.engagedWith.filter((id) => !hiddenIds.has(id)),
      };
    }
    return {
      ...spatial,
      bands,
      positions,
      ...(spatial.preservedZones ? { preservedZones: sanitizePreserved(spatial.preservedZones) } : {}),
    };
  }

  if (spatial.mode === 'zones') {
    const strippedZones = new Set<string>();
    const zones: typeof spatial.zones = {};
    for (const [zid, zone] of Object.entries(spatial.zones)) {
      if (zone.visibility === 'gm') {
        strippedZones.add(zid);
        continue;
      }
      const { gmNotes: _ignoredZoneNotes, ...restZone } = zone;
      zones[zid] = restZone;
    }
    const edges = spatial.edges
      .filter((e) => !e.hidden && !strippedZones.has(e.fromZoneId) && !strippedZones.has(e.toZoneId))
      .map(({ gmNotes: _ignoredEdgeNotes, ...restEdge }) => restEdge);
    const placements: typeof spatial.placements = {};
    for (const [cid, pl] of Object.entries(spatial.placements)) {
      if (hiddenIds.has(cid) || strippedZones.has(pl.zoneId)) continue;
      placements[cid] = {
        ...pl,
        engagedWith: pl.engagedWith.filter((id) => !hiddenIds.has(id)),
      };
    }
    return { ...spatial, zones, edges, placements };
  }

  const placements: typeof spatial.placements = {};
  for (const [cid, pl] of Object.entries(spatial.placements)) {
    if (hiddenIds.has(cid)) continue;
    placements[cid] = {
      ...pl,
      ...(pl.engagedWith ? { engagedWith: pl.engagedWith.filter((id) => !hiddenIds.has(id)) } : {}),
    };
  }
  return {
    ...spatial,
    placements,
    ...(spatial.preservedZones ? { preservedZones: sanitizePreserved(spatial.preservedZones) } : {}),
  };
}

function sanitizeCampaignForPublicExport(campaign: Campaign): Campaign {
  const hiddenIds = new Set<string>();
  const hiddenNames: string[] = [];
  if (campaign.encounter) {
    for (const [cid, c] of Object.entries(campaign.encounter.combatants)) {
      if (c.visibility.hidden) {
        hiddenIds.add(cid);
        if (c.name) hiddenNames.push(c.name);
      }
    }
  }

  const strippedZoneIds = new Set<string>();
  const strippedSceneIds = new Set<string>();
  for (const [sid, sc] of Object.entries(campaign.scenes)) {
    if (sc.visibility === 'gm' && sid !== campaign.activeSceneId) {
      strippedSceneIds.add(sid);
    }
    if (sc.spatial.mode === 'zones') {
      for (const [zid, z] of Object.entries(sc.spatial.zones)) {
        if (z.visibility === 'gm') strippedZoneIds.add(zid);
      }
    } else if (sc.spatial.preservedZones) {
      for (const [zid, z] of Object.entries(sc.spatial.preservedZones.zones)) {
        if (z.visibility === 'gm') strippedZoneIds.add(zid);
      }
    }
  }

  const safeScenes: Campaign['scenes'] = {};
  for (const [sid, sc] of Object.entries(campaign.scenes)) {
    if (sc.visibility === 'gm' && sid !== campaign.activeSceneId) continue;
    const { gmNotes: _ignored, ...restScene } = sc;
    safeScenes[sid] = {
      ...restScene,
      spatial: sanitizeSpatialForPublicExport(restScene.spatial, hiddenIds),
    };
  }

  let safeEncounter = campaign.encounter;
  if (safeEncounter) {
    const safeCombatants: typeof safeEncounter.combatants = {};
    const keptIds = new Set<string>();
    for (const [cid, c] of Object.entries(safeEncounter.combatants)) {
      if (c.visibility.hidden) continue;
      keptIds.add(cid);
      const { gmNotes: _ignored, ...restCombatant } = c;
      safeCombatants[cid] = restCombatant;
    }
    const { gmNotes: _ignoredEncNotes, ...restEncounter } = safeEncounter;
    safeEncounter = {
      ...restEncounter,
      combatants: safeCombatants,
      order: safeEncounter.order.filter((e) => e.isLairAction || keptIds.has(e.combatantId)),
      timedEffects: safeEncounter.timedEffects.filter((eff) => eff.visibility !== 'gm'),
    };
  }

  const strippedMemoryIds = new Set<string>();
  for (const map of [
    campaign.worldMemory.npcs,
    campaign.worldMemory.factions,
    campaign.worldMemory.locations,
    campaign.worldMemory.quests,
    campaign.worldMemory.recaps,
    campaign.worldMemory.rulings,
  ]) {
    for (const [k, v] of Object.entries(map)) {
      if (v.visibility === 'gm') strippedMemoryIds.add(k);
    }
  }

  const filterMemoryMap = <T extends { visibility: string; gmSecrets?: string; gmNotes?: string }>(
    rec: Record<string, T>,
    transform?: (item: T) => T,
  ): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (v.visibility === 'gm') continue;
      const { gmSecrets: _ignoredSecrets, gmNotes: _ignoredNotes, ...rest } = v;
      const cleaned = rest as T;
      out[k] = transform ? transform(cleaned) : cleaned;
    }
    return out;
  };

  const hasSensitiveCommandPayload = (node: unknown, depth = 0): boolean => {
    if (depth > 12 || node === null || node === undefined || typeof node !== 'object') return false;
    if (Array.isArray(node)) {
      return node.some((item) => hasSensitiveCommandPayload(item, depth + 1));
    }
    const rec = node as Record<string, unknown>;
    if (
      (rec.gmNotes !== undefined && rec.gmNotes !== null && rec.gmNotes !== '') ||
      (rec.gmSecrets !== undefined && rec.gmSecrets !== null && rec.gmSecrets !== '') ||
      rec.visibility === 'gm' ||
      rec.visibility === 'whisper' ||
      rec.hidden === true
    ) {
      return true;
    }
    for (const idField of ['combatantId', 'attackerId', 'targetId', 'sourceId'] as const) {
      if (typeof rec[idField] === 'string' && hiddenIds.has(rec[idField] as string)) return true;
    }
    if (Array.isArray(rec.targetIds) && rec.targetIds.some((id) => typeof id === 'string' && hiddenIds.has(id))) {
      return true;
    }
    for (const zoneField of ['zoneId', 'fromZoneId', 'toZoneId'] as const) {
      if (typeof rec[zoneField] === 'string' && strippedZoneIds.has(rec[zoneField] as string)) return true;
    }
    for (const memField of ['npcId', 'locationId', 'factionId'] as const) {
      if (typeof rec[memField] === 'string' && strippedMemoryIds.has(rec[memField] as string)) return true;
    }
    if (typeof rec.sceneId === 'string' && strippedSceneIds.has(rec.sceneId)) return true;
    for (const val of Object.values(rec)) {
      if (val && typeof val === 'object' && hasSensitiveCommandPayload(val, depth + 1)) return true;
    }
    return false;
  };

  const safeEventLog: Campaign['eventLog'] = [];
  for (const ev of campaign.eventLog) {
    if (ev.visibility !== 'party') continue;
    const cmdType = ev.command.type;
    if (
      cmdType.startsWith('memory:') ||
      cmdType.startsWith('homebrew:') ||
      cmdType.startsWith('co_dm:') ||
      cmdType === 'combat:roll_secret_check' ||
      cmdType === 'encounter:set_visibility'
    ) {
      continue;
    }
    if (ev.emittedEvents.length > 0 && ev.emittedEvents.every((e) => e.visibility !== 'party')) continue;
    if (hasSensitiveCommandPayload(ev.command)) continue;

    const projectedEmitted = ev.emittedEvents
      .filter((e) => e.visibility === 'party')
      .map((e) => projectDomainEventForViewer(e, { role: 'player' }, campaign))
      .filter((e): e is CampaignDomainEvent => e !== null);
    if (ev.emittedEvents.length > 0 && projectedEmitted.length === 0) continue;

    let safeSummary = ev.publicSummary ?? cmdType;
    if (hiddenNames.some((n) => n && safeSummary.includes(n))) {
      safeSummary = cmdType;
    }
    safeEventLog.push({
      id: ev.id,
      seq: ev.seq,
      at: ev.at,
      actor: ev.actor.role === 'player' ? ev.actor : { role: ev.actor.role },
      visibility: 'party',
      summary: safeSummary,
      ...(ev.publicSummary !== undefined && safeSummary === ev.publicSummary ? { publicSummary: safeSummary } : {}),
      command: { type: 'chronicle:narrate', visibility: 'party', text: safeSummary },
      emittedEvents: projectedEmitted,
      forwardPatches: [],
      inversePatches: [],
    });
  }

  return {
    ...campaign,
    scenes: safeScenes,
    encounter: safeEncounter,
    pendingPrompts: campaign.pendingPrompts.filter((p) => p.visibility !== 'gm'),
    pendingAiActions: [],
    chronicle: campaign.chronicle.filter((ch) => ch.visibility === 'party'),
    worldMemory: {
      npcs: filterMemoryMap(campaign.worldMemory.npcs, (npc) => ({
        ...npc,
        ...(npc.factionIds ? { factionIds: npc.factionIds.filter((fid) => !strippedMemoryIds.has(fid)) } : {}),
        ...(npc.locationId !== undefined
          ? { locationId: npc.locationId && !strippedMemoryIds.has(npc.locationId) ? npc.locationId : null }
          : {}),
        ...(npc.combatantId !== undefined
          ? { combatantId: npc.combatantId && !hiddenIds.has(npc.combatantId) ? npc.combatantId : null }
          : {}),
      })),
      factions: filterMemoryMap(campaign.worldMemory.factions),
      locations: filterMemoryMap(campaign.worldMemory.locations),
      quests: filterMemoryMap(campaign.worldMemory.quests, (q) => ({
        ...q,
        objectives: q.objectives.filter((o) => o.visibility !== 'gm').map((o) => ({ ...o })),
      })),
      recaps: filterMemoryMap(campaign.worldMemory.recaps),
      rulings: filterMemoryMap(campaign.worldMemory.rulings),
      relationships: campaign.worldMemory.relationships
        .filter(
          (r) => r.visibility !== 'gm' && !strippedMemoryIds.has(r.fromId) && !strippedMemoryIds.has(r.toId),
        )
        .map(({ gmNotes: _ignoredRelNotes, ...r }) => r),
    },
    eventLog: safeEventLog,
    undoCursor: 0,
  };
}

function normalizeClientCommand(rawCommand: unknown): {
  command?: CampaignCommand;
  rng?: () => number;
  error?: string;
} {
  const obj = asRecord(rawCommand);
  if (!obj) {
    return { error: 'Command must be an object.' };
  }

  if (typeof obj.type === 'string' && obj.type.includes(':')) {
    return { command: obj as unknown as CampaignCommand };
  }

  const name = typeof obj.name === 'string' ? obj.name : typeof obj.type === 'string' ? obj.type : undefined;
  const args = asRecord(obj.args) ?? obj;
  if (!name) {
    return { error: 'Command must include name or type.' };
  }

  switch (name) {
    case 'update_settings': {
      const patch = asRecord(args.patch) ?? args;
      return {
        command: {
          type: 'campaign:update_settings',
          patch,
        } as CampaignCommand,
      };
    }
    case 'undo':
    case 'undo_last_action': {
      return {
        command: {
          type: 'campaign:undo',
        },
      };
    }
    case 'redo': {
      return {
        command: {
          type: 'campaign:redo',
        },
      };
    }
    case 'record_death_save': {
      const combatantId =
        typeof args.combatantId === 'string'
          ? args.combatantId
          : typeof args.heroId === 'string'
            ? args.heroId
            : '';
      const roll = typeof args.roll === 'number' && Number.isFinite(args.roll) ? args.roll : undefined;
      const rng =
        roll !== undefined
          ? () => Math.max(0, Math.min(0.9999, (roll - 0.5) / 20))
          : undefined;
      return {
        command: {
          type: 'combat:resolve_check',
          combatantId,
          checkKind: 'death_save',
        } as unknown as CampaignCommand,
        rng,
      };
    }
    case 'move_combatant': {
      const combatantId = typeof args.combatantId === 'string' ? args.combatantId : '';
      const rawKind = typeof args.moveKind === 'string' ? args.moveKind : undefined;
      const moveKind =
        rawKind === 'enter_zone' || rawKind === 'move_to_zone'
          ? 'move_to_zone'
          : rawKind === 'move_toward' ||
              rawKind === 'engage' ||
              rawKind === 'disengage' ||
              rawKind === 'set_cover' ||
              rawKind === 'set_elevation' ||
              rawKind === 'set_band' ||
              rawKind === 'set_grid_pos'
            ? rawKind
            : args.zoneId
              ? 'move_to_zone'
              : args.targetCombatantId
                ? 'engage'
                : 'move_to_zone';
      return {
        command: {
          type: 'spatial:move_combatant',
          ...(typeof args.sceneId === 'string' ? { sceneId: args.sceneId } : {}),
          move: {
            combatantId,
            kind: moveKind,
            ...(typeof args.zoneId === 'string' ? { zoneId: args.zoneId } : {}),
            ...(typeof args.targetCombatantId === 'string' ? { targetCombatantId: args.targetCombatantId } : {}),
            ...(typeof args.elevation === 'number'
              ? { elevation: args.elevation }
              : typeof args.elevationFt === 'number'
                ? { elevation: args.elevationFt }
                : {}),
            ...(typeof args.override === 'boolean' ? { override: args.override } : {}),
          },
        } as unknown as CampaignCommand,
      };
    }
    case 'mutate_combatant': {
      const combatantId = typeof args.combatantId === 'string' ? args.combatantId : '';
      if (!combatantId) {
        return { error: 'mutate_combatant requires combatantId.' };
      }
      const rawDamage = asRecord(args.damage);
      const allowOverride = Boolean(args.allowOverride ?? args.override);
      return {
        command: {
          type: 'combatant:mutate',
          combatantId,
          ...(rawDamage && typeof rawDamage.amount === 'number'
            ? {
                damage: {
                  amount: Number(rawDamage.amount),
                  damageType: String(rawDamage.damageType ?? rawDamage.type ?? 'bludgeoning'),
                  ...(typeof rawDamage.isMagical === 'boolean' ? { isMagical: rawDamage.isMagical } : {}),
                  ...(typeof rawDamage.isSilvered === 'boolean' ? { isSilvered: rawDamage.isSilvered } : {}),
                  ...(typeof rawDamage.isAdamantine === 'boolean' ? { isAdamantine: rawDamage.isAdamantine } : {}),
                  ...(typeof rawDamage.isCrit === 'boolean' ? { isCrit: rawDamage.isCrit } : {}),
                  ...(typeof rawDamage.nonLethal === 'boolean' ? { nonLethal: rawDamage.nonLethal } : {}),
                },
              }
            : {}),
          ...(typeof args.heal === 'number' ? { heal: args.heal } : {}),
          ...(typeof args.tempHp === 'number' ? { tempHp: args.tempHp } : {}),
          ...(typeof args.replaceTempHp === 'boolean' ? { replaceTempHp: args.replaceTempHp } : {}),
          ...(typeof args.setHp === 'number' ? { setHp: args.setHp } : {}),
          ...(typeof args.setMaxHp === 'number' ? { setMaxHp: args.setMaxHp } : {}),
          ...(Array.isArray(args.addConditions) ? { addConditions: args.addConditions } : {}),
          ...(Array.isArray(args.removeConditions) ? { removeConditions: args.removeConditions } : {}),
          ...(typeof args.cover === 'string' ? { cover: args.cover } : {}),
          ...(typeof args.exhaustion === 'number' ? { exhaustion: args.exhaustion } : {}),
          ...(args.concentration !== undefined ? { concentration: args.concentration } : {}),
          ...(args.rest === 'short' || args.rest === 'long' ? { rest: args.rest } : {}),
          ...(asRecord(args.slotAdjust) ? { slotAdjust: args.slotAdjust } : {}),
          ...(typeof args.spendLegendary === 'string' ? { spendLegendary: args.spendLegendary } : {}),
          ...(typeof args.spendRecharge === 'string' ? { spendRecharge: args.spendRecharge } : {}),
          ...(typeof args.restoreRecharge === 'string' ? { restoreRecharge: args.restoreRecharge } : {}),
          ...(args.gmNotes !== undefined ? { gmNotes: args.gmNotes } : {}),
          ...(allowOverride ? { allowOverride: true } : {}),
        } as unknown as CampaignCommand,
      };
    }
    case 'manage_encounter': {
      const op =
        typeof args.action === 'string'
          ? args.action
          : typeof args.operation === 'string'
            ? args.operation
            : 'next_turn';
      if (op === 'start') {
        return {
          command: {
            type: 'encounter:start',
            name: typeof args.name === 'string' ? args.name : 'Encounter',
          },
        };
      }
      if (op === 'spawn') {
        return {
          command: {
            type: 'encounter:spawn',
            statblock: asRecord(args.statblock) ?? asRecord(args.customMonster) ?? {
              id: slugifySimple(String(args.monsterName ?? 'monster')),
              name: String(args.monsterName ?? 'Monster'),
              size: 'medium',
              creatureType: 'monstrosity',
              ac: 12,
              hp: 10,
              hitDice: '2d8',
              cr: 1,
              xp: 200,
              abilities: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 },
              speed: { walk: 30 },
              actions: [],
              traits: [],
            },
            count: typeof args.count === 'number' ? args.count : 1,
          } as unknown as CampaignCommand,
        };
      }
      if (op === 'next_turn' || op === 'advance_turn') return { command: { type: 'encounter:advance_turn' } };
      if (op === 'end' || op === 'end_encounter') return { command: { type: 'encounter:end' } };
      if (op === 'roll_initiative') return { command: { type: 'encounter:roll_initiative' } };
      return { command: { type: 'encounter:advance_turn' } };
    }
    case 'narrate': {
      return {
        command: {
          type: 'chronicle:narrate',
          text: typeof args.text === 'string' ? args.text : '',
          ...(typeof args.speaker === 'string' ? { speaker: args.speaker } : {}),
        } as unknown as CampaignCommand,
      };
    }
    default: {
      return { error: `Unknown WS command '${name}'.` };
    }
  }
}

export async function createChadwickServer(options: CreateServerOptions = {}): Promise<StartedChadwickServer> {
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const requestedPort = options.port ?? Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
  const sqlitePath =
    options.sqlitePath ??
    process.env.DB_PATH ??
    process.env.SQLITE_PATH ??
    DEFAULT_SQLITE_PATH;
  const ownsRepo = !options.repo;
  const repo = options.repo ?? new SqliteCampaignRepository(sqlitePath);
  const version = options.version ?? SERVER_PACKAGE_VERSION;
  const staticDir = options.staticDir ?? resolveDefaultStaticDir();

  if (options.seedCompendium !== false) {
    await repo.seedCoreCompendium();
  }

  let boundPort = requestedPort;
  let localUrl = `http://${host}:${boundPort}`;

  const tunnel = new CloudflaredTunnelController({
    cloudflaredBin: options.cloudflaredBin,
    getPort: () => boundPort,
  });

  const wsClients = new Set<WsClientSession>();
  const mcpSessions = new Map<string, McpHttpSession>();
  const sockets = new Set<Socket>();

  const getPublicBaseUrl = (): string => {
    const tunnelStatus = tunnel.getStatus();
    const envUrl = process.env.CHADWICK_PUBLIC_URL ?? process.env.PUBLIC_BASE_URL;
    const chosen =
      (tunnelStatus.state === 'active' && tunnelStatus.url ? tunnelStatus.url : undefined) ??
      (envUrl && envUrl.trim() ? envUrl.trim() : undefined) ??
      (options.publicBaseUrl && options.publicBaseUrl.trim() ? options.publicBaseUrl.trim() : undefined) ??
      localUrl;
    return chosen.replace(/\/+$/, '');
  };

  const emitToGm = (campaignId: string, frame: Record<string, unknown>): void => {
    const raw = JSON.stringify(frame);
    for (const client of wsClients) {
      if (client.campaignId === campaignId && client.viewer.role === 'gm' && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(raw);
      }
    }
  };

  const broadcastCampaignOutcome = (
    prevCampaign: Campaign,
    campaign: Campaign,
    events: CampaignDomainEvent[],
    reqId?: string,
    warnings: DispatchOutcome['warnings'] = [],
  ): void => {
    const prevChronicleLen = prevCampaign.chronicle.length;
    const newChronicleEntries = campaign.chronicle.slice(prevChronicleLen);
    const newChronicleIds = new Set(newChronicleEntries.map((c) => c.id));
    const allGmOnly = events.length > 0 && events.every((e) => e.visibility === 'gm');
    const sceneChanged =
      prevCampaign.activeSceneId !== campaign.activeSceneId ||
      prevCampaign.scenes[prevCampaign.activeSceneId]?.title !== campaign.scenes[campaign.activeSceneId]?.title ||
      prevCampaign.scenes[prevCampaign.activeSceneId]?.mood !== campaign.scenes[campaign.activeSceneId]?.mood ||
      events.some((e) => e.kind.startsWith('scene:'));

    for (const client of wsClients) {
      if (client.campaignId !== campaign.id || client.ws.readyState !== WebSocket.OPEN) continue;

      if (allGmOnly && client.viewer.role !== 'gm') {
        // Strictly withhold GM-only actions (secret checks, GM-only notes, etc.) from player sockets!
        continue;
      }

      const projectedView = projectCampaignForViewer(campaign, client.viewer);
      const wireState = toWireView(projectedView);
      client.ws.send(
        JSON.stringify({
          type: 'state:patch',
          ...(reqId ? { reqId } : {}),
          campaign: wireState,
          state: wireState,
          patch: wireState,
          warnings,
          seq: campaign.updatedAt,
        }),
      );

      if (sceneChanged) {
        const activeScene = projectedView.scenes[projectedView.activeSceneId];
        if (activeScene) {
          client.ws.send(
            JSON.stringify({
              type: 'cinema:scene',
              title: activeScene.title,
              subtitle: activeScene.subtitle ?? '',
              mood: activeScene.mood,
              lightingTemp: activeScene.lightingTemp,
              scene: activeScene,
            }),
          );
        }
      }

      for (const ch of projectedView.chronicle) {
        if (!newChronicleIds.has(ch.id)) continue;
        const baseCinema = {
          text: ch.text,
          speaker: ch.speaker,
          mood: ch.mood,
          visibility: ch.visibility,
          entry: ch,
          payload: ch,
        };
        if (ch.visibility === 'whisper') {
          client.ws.send(JSON.stringify({ type: 'cinema:whisper', ...baseCinema }));
        } else if (ch.speaker) {
          client.ws.send(JSON.stringify({ type: 'cinema:dialogue', ...baseCinema }));
        } else {
          client.ws.send(JSON.stringify({ type: 'cinema:scene', ...baseCinema }));
        }
      }

      for (const ev of events) {
        const projectedEvent = projectDomainEventForViewer(ev, client.viewer, campaign);
        if (!projectedEvent) continue;

        if (projectedEvent.kind === 'prompt:pushed') {
          const prompt = projectedView.pendingPrompts.find((p) => p.id === projectedEvent.promptId);
          if (prompt) {
            client.ws.send(
              JSON.stringify({
                type: 'prompt:push',
                prompt,
                eligibleReactions: prompt.eligibleReactions ?? [],
              }),
            );
          }
        } else if (projectedEvent.kind === 'combat:secret_check') {
          if (client.viewer.role === 'gm') {
            client.ws.send(JSON.stringify({ type: 'dice:broadcast', event: projectedEvent, payload: projectedEvent }));
          }
        } else if (
          projectedEvent.kind === 'combat:check' ||
          projectedEvent.kind === 'combat:attack' ||
          projectedEvent.kind === 'combat:damage'
        ) {
          client.ws.send(JSON.stringify({ type: 'dice:broadcast', event: projectedEvent, payload: projectedEvent }));
        }
      }
    }
  };

  const dispatchAndPersist = async (
    campaignId: string,
    command: CampaignCommand,
    actor: ActionActor = { role: 'gm' },
    rng?: () => number,
    reqId?: string,
  ): Promise<DispatchOutcome> => {
    const current = await repo.getCampaign(campaignId);
    if (!current) {
      const dummy = createTavernAmbushCampaign();
      return {
        ok: false,
        campaign: dummy,
        events: [],
        summary: 'Campaign not found',
        warnings: [],
        error: `Campaign '${campaignId}' not found`,
      };
    }

    const outcome = dispatchAction(current, actor, command, rng);
    if (outcome.ok) {
      await repo.saveCampaign(outcome.campaign);
      const effectiveWarnings = [...outcome.warnings];
      if (
        effectiveWarnings.length === 0 &&
        'allowOverride' in command &&
        (command as { allowOverride?: boolean }).allowOverride
      ) {
        effectiveWarnings.push({
          code: 'gm-override',
          text: 'GM override applied.',
          severity: 'warning',
        });
      }
      broadcastCampaignOutcome(current, outcome.campaign, outcome.events, reqId, effectiveWarnings);
    }
    return outcome;
  };

  const codm = new CoDmQueueManager({
    getCampaign: (campaignId) => repo.getCampaign(campaignId),
    dispatchAndPersist: (campaignId, command, actor) => dispatchAndPersist(campaignId, command, actor),
    emitToGm,
  });

  const createMcpBackendForCampaign = (campaignId: string): GmToolBackend => ({
    async getCampaign() {
      return repo.getCampaign(campaignId);
    },
    async dispatchCommand(command, actor) {
      return dispatchAndPersist(campaignId, command, actor ?? { role: 'gm' });
    },
    async searchCompendium(query: CompendiumSearchQuery) {
      return repo.searchCompendium(query);
    },
    async getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string) {
      return repo.getCompendiumEntry(kind, id, packId);
    },
    async getCompendiumEntriesByIds(refs) {
      return repo.getCompendiumEntriesByIds(refs);
    },
    async saveHomebrewPackEntry(cid, packId, entry) {
      await repo.upsertCompendiumEntry(
        {
          id: packId,
          name: `${cid} Homebrew`,
          sourceFormat: 'homebrew',
          campaignId: cid,
          version: '1.0.0',
        },
        entry,
      );
    },
    async searchCampaignMemory(cid, query) {
      return repo.searchCampaignMemory(cid, query);
    },
    async requestCoDmApproval(req) {
      return codm.requestApproval(campaignId, req);
    },
  });

  const findRoomByMcpToken = async (token: string | undefined): Promise<RoomRecord | null> => {
    if (!token) return null;
    const row = repo.db
      .prepare('SELECT room_code FROM rooms WHERE mcp_bearer_token = ? LIMIT 1')
      .get(token) as { room_code: string } | undefined;
    if (!row) return null;
    return repo.getRoom(row.room_code);
  };

  const findRoomByGmToken = async (token: string | undefined, roomCodeHint?: string): Promise<RoomRecord | null> => {
    if (!token) return null;
    if (roomCodeHint) {
      const room = await repo.getRoom(roomCodeHint);
      return room && room.gmToken === token ? room : null;
    }
    const row = repo.db
      .prepare('SELECT room_code FROM rooms WHERE gm_token = ? LIMIT 1')
      .get(token) as { room_code: string } | undefined;
    if (!row) return null;
    return repo.getRoom(row.room_code);
  };

  const resolveRoomViewer = async (
    roomCode: string,
    token: string,
  ): Promise<{ room: RoomRecord; viewer: ViewerRole; actor: ActionActor } | null> => {
    const room = await repo.getRoom(roomCode);
    if (!room) return null;
    if (room.gmToken === token) {
      return { room, viewer: { role: 'gm' }, actor: { role: 'gm' } };
    }
    const seats = await repo.listSeats(roomCode);
    for (const seat of seats) {
      if (seat.seatCode === token && seat.role === 'player' && seat.heroId) {
        return {
          room,
          viewer: { role: 'player', heroId: seat.heroId },
          actor: { role: 'player', heroId: seat.heroId },
        };
      }
    }
    return null;
  };

  const buildRoomPublicOrGmPayload = async (room: RoomRecord, includeSecrets: boolean) => {
    const baseUrl = getPublicBaseUrl();
    const joinUrl = `${baseUrl}/join/${encodeURIComponent(room.roomCode)}`;
    const qrSvg = await QRCode.toString(joinUrl, { type: 'svg' });
    const campaign = await repo.getCampaign(room.campaignId);
    const seats = await repo.listSeats(room.roomCode);
    const claimedHeroIds = new Set(
      seats
        .filter((s) => s.role === 'player' && s.heroId && s.claimedAt != null)
        .map((s) => s.heroId!),
    );
    const partyHeroes = campaign
      ? Object.entries(campaign.party).map(([heroId, h]) => ({ heroId, name: h.identity.name }))
      : [];
    const party = campaign
      ? Object.entries(campaign.party).map(([id, h]) => ({
          id,
          name: h.identity.name,
          classLabel:
            h.identity.classLabel ||
            (h.classes?.length ? h.classes.map((c) => `${c.name} ${c.level}`).join(' / ') : 'Adventurer'),
          level: h.level,
          claimed: claimedHeroIds.has(id),
          portrait: h.identity.portrait ?? null,
        }))
      : [];

    const baseInfo = {
      roomCode: room.roomCode,
      campaignId: room.campaignId,
      campaignName: campaign?.name,
      createdAt: room.createdAt,
      joinUrl,
      inviteUrl: joinUrl,
      qrSvg,
      lanUrls: getLanUrls(boundPort).map((u) => `${u}/join/${encodeURIComponent(room.roomCode)}`),
      tunnelUrl: tunnel.getStatus().url,
      partyHeroes,
      party,
    };

    if (!includeSecrets) {
      return baseInfo;
    }

    const seatCodes: Record<string, string> = {};
    const playerUrls: Record<string, string> = {};
    for (const seat of seats) {
      if (seat.role === 'player' && seat.heroId) {
        seatCodes[seat.heroId] = seat.seatCode;
        playerUrls[seat.heroId] = `${baseUrl}/play/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(seat.seatCode)}`;
      }
    }

    return {
      ...baseInfo,
      gmToken: room.gmToken,
      mcpBearerToken: room.mcpBearerToken,
      seatCodes,
      playerSeats: seatCodes,
      playerUrls,
      gmUrl: `${baseUrl}/dm/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(room.gmToken)}`,
    };
  };

  const countCompendiumMatches = (q: CompendiumSearchQuery): number => {
    const clauses: string[] = [];
    const args: Array<string | number> = [];

    if (q.kind) {
      clauses.push('e.kind = ?');
      args.push(q.kind);
    }
    if (q.source) {
      clauses.push('e.source = ?');
      args.push(q.source);
    }
    if (q.crMin !== undefined) {
      clauses.push('e.cr >= ?');
      args.push(q.crMin);
    }
    if (q.crMax !== undefined) {
      clauses.push('e.cr <= ?');
      args.push(q.crMax);
    }
    if (q.spellLevel !== undefined) {
      clauses.push('e.spell_level = ?');
      args.push(q.spellLevel);
    }
    if (q.school) {
      clauses.push('LOWER(e.school) = LOWER(?)');
      args.push(q.school);
    }
    if (q.classTag) {
      clauses.push('LOWER(e.class_tags) LIKE ?');
      args.push(`%,${q.classTag.toLowerCase()},%`);
    }
    if (q.query && q.query.trim()) {
      const ftsTokens = q.query
        .trim()
        .replace(/[^a-zA-Z0-9_\-\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map((t: string) => `"${t}"*`);
      if (ftsTokens.length > 0) {
        clauses.push("(e.kind || ':' || e.id || ':' || e.pack_id) IN (SELECT entry_key FROM compendium_fts WHERE compendium_fts MATCH ?)");
        args.push(ftsTokens.join(' '));
      }
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql =
      q.collapseReprints !== false
        ? `SELECT COUNT(*) AS cnt FROM (SELECT 1 FROM compendium_entries e ${whereSql} GROUP BY e.kind, e.canonical_slug)`
        : `SELECT COUNT(*) AS cnt FROM compendium_entries e ${whereSql}`;
    const row = repo.db.prepare(sql).get(...args) as { cnt: number } | undefined;
    return row?.cnt ?? 0;
  };

  const isAllowedMcpOrigin = (originHeader: string | undefined): boolean => {
    if (!originHeader) return true; // Allow absent Origin (CLI / native MCP clients)
    let parsed: URL;
    try {
      parsed = new URL(originHeader);
    } catch {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]'
    ) {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    const publicBase = getPublicBaseUrl();
    try {
      const publicOrigin = new URL(publicBase).origin.toLowerCase();
      if (parsed.origin.toLowerCase() === publicOrigin) {
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  };

  const handleMcpHttp = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const originHeader = getHeader(req, 'origin');
    if (!isAllowedMcpOrigin(originHeader)) {
      sendJson(res, 403, {
        jsonrpc: '2.0',
        error: { code: -32003, message: 'Forbidden: disallowed Origin header on /mcp.' },
        id: null,
      });
      return;
    }

    const token = extractBearerToken(req);
    const room = await findRoomByMcpToken(token);
    if (!room) {
      sendJson(res, 401, {
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: invalid or missing MCP bearer token.' },
        id: null,
      });
      return;
    }

    const method = (req.method ?? 'GET').toUpperCase();

    if (method === 'POST') {
      const accept = (getHeader(req, 'accept') ?? '').toLowerCase();
      if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
        sendJson(res, 406, {
          jsonrpc: '2.0',
          error: {
            code: -32000,
            message: 'Not Acceptable: Accept header must include both application/json and text/event-stream.',
          },
          id: null,
        });
        return;
      }

      const bodyRead = await readJsonBody(req);
      if (!bodyRead.ok) {
        sendJson(res, bodyRead.status, {
          jsonrpc: '2.0',
          error: { code: -32700, message: bodyRead.error },
          id: null,
        });
        return;
      }

      const sessionIdHeader = getHeader(req, 'mcp-session-id');
      if (sessionIdHeader) {
        const existing = mcpSessions.get(sessionIdHeader);
        if (!existing) {
          sendJson(res, 404, {
            jsonrpc: '2.0',
            error: { code: -32004, message: 'MCP session not found.' },
            id: null,
          });
          return;
        }
        if (existing.token !== token) {
          sendJson(res, 403, {
            jsonrpc: '2.0',
            error: { code: -32003, message: 'Forbidden: session does not belong to token.' },
            id: null,
          });
          return;
        }
        await existing.transport.handleRequest(req, res, bodyRead.body);
        return;
      }

      const backend = createMcpBackendForCampaign(room.campaignId);
      const executor = new GmToolExecutor(backend);
      const mcpServer = createChadwickMcpServer(executor);
      const sessionId = randomUUID();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => sessionId,
        onsessioninitialized: (sid: string) => {
          mcpSessions.set(sid, {
            sessionId: sid,
            roomCode: room.roomCode,
            campaignId: room.campaignId,
            token: room.mcpBearerToken,
            transport,
            close: async () => {
              mcpSessions.delete(sid);
              await mcpServer.close().catch(() => {});
              await transport.close().catch(() => {});
            },
          });
        },
        onsessionclosed: (sid: string) => {
          mcpSessions.delete(sid);
        },
      });

      transport.onclose = () => {
        mcpSessions.delete(sessionId);
      };

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, bodyRead.body);
      return;
    }

    if (method === 'GET' || method === 'DELETE') {
      const sessionIdHeader = getHeader(req, 'mcp-session-id');
      if (!sessionIdHeader) {
        sendJson(res, 400, {
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Mcp-Session-Id header is required.' },
          id: null,
        });
        return;
      }
      const existing = mcpSessions.get(sessionIdHeader);
      if (!existing) {
        sendJson(res, 404, {
          jsonrpc: '2.0',
          error: { code: -32004, message: 'MCP session not found.' },
          id: null,
        });
        return;
      }
      if (existing.token !== token) {
        sendJson(res, 403, {
          jsonrpc: '2.0',
          error: { code: -32003, message: 'Forbidden.' },
          id: null,
        });
        return;
      }
      await existing.transport.handleRequest(req, res);
      if (method === 'DELETE') {
        await existing.close();
      }
      return;
    }

    sendJson(res, 405, { error: 'Method Not Allowed' });
  };

  const serveStaticOrSpa = (pathname: string, res: ServerResponse): void => {
    const cleanPath = pathname === '/' ? '/index.html' : pathname;
    const rel = cleanPath.replace(/^\/+/, '');
    const candidate = path.resolve(staticDir, rel);

    if (candidate.startsWith(path.resolve(staticDir)) && existsSync(candidate)) {
      const st = statSync(candidate);
      if (st.isFile()) {
        const ext = path.extname(candidate).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
          'Content-Length': st.size,
        });
        createReadStream(candidate).pipe(res);
        return;
      }
    }

    const indexPath = path.join(staticDir, 'index.html');
    if (existsSync(indexPath)) {
      const st = statSync(indexPath);
      if (st.isFile()) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': st.size,
        });
        createReadStream(indexPath).pipe(res);
        return;
      }
    }

    sendHtml(res, 200, FALLBACK_SPA_HTML);
  };

  const handleHttpRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', localUrl);
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, x-gm-token',
        'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
      });
      res.end();
      return;
    }

    if (pathname === '/mcp') {
      await handleMcpHttp(req, res);
      return;
    }

    if (method === 'GET' && pathname === '/api/health') {
      const tunnelStatus = tunnel.getStatus();
      const journalMode = repo.getJournalMode().toLowerCase();
      sendJson(res, 200, {
        ok: true,
        version,
        sqliteWal: journalMode === 'wal',
        cloudflaredAvailable: tunnelStatus.available,
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/tunnel/status') {
      sendJson(res, 200, { ok: true, ...tunnel.getStatus() });
      return;
    }
    if (method === 'POST' && pathname === '/api/tunnel/start') {
      const status = await tunnel.start();
      sendJson(res, 200, { ok: true, ...status });
      return;
    }
    if (method === 'POST' && pathname === '/api/tunnel/stop') {
      const status = await tunnel.stop();
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    if (method === 'GET' && pathname === '/api/mcp/config') {
      const token = extractGmToken(req, url);
      if (!token) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: GM token required.' });
        return;
      }
      const roomHint = url.searchParams.get('roomCode') ?? url.searchParams.get('room') ?? undefined;
      const room = await findRoomByGmToken(token, roomHint);
      if (!room) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: invalid GM token.' });
        return;
      }

      const baseUrl = getPublicBaseUrl();
      const mcpUrl = `${baseUrl}/mcp`;
      const httpBlock = {
        type: 'streamable-http',
        url: mcpUrl,
        headers: {
          Authorization: `Bearer ${room.mcpBearerToken}`,
        },
      };
      const stdioBlock = {
        command: 'chadwick-mcp',
        args: ['--server-url', localUrl, '--token', room.mcpBearerToken],
        env: {
          CHADWICK_SERVER_URL: localUrl,
          CHADWICK_MCP_TOKEN: room.mcpBearerToken,
        },
      };
      const remoteEntry = {
        url: mcpUrl,
        headers: {
          Authorization: `Bearer ${room.mcpBearerToken}`,
        },
      };
      sendJson(res, 200, {
        ok: true,
        roomCode: room.roomCode,
        campaignId: room.campaignId,
        baseUrl,
        localUrl,
        mcpUrl,
        bearerToken: room.mcpBearerToken,
        stdioCommand: 'chadwick-mcp',
        stdioArgs: ['--server-url', localUrl, '--token', room.mcpBearerToken],
        stdio: stdioBlock,
        http: httpBlock,
        clients: {
          claudeDesktop: { mcpServers: { 'chadwick-table': stdioBlock } },
          claudeCode: {
            command: `claude mcp add --transport http chadwick-table ${mcpUrl} --header "Authorization: Bearer ${room.mcpBearerToken}"`,
            mcpServers: { 'chadwick-table': httpBlock },
          },
          chatgptCodex: {
            url: mcpUrl,
            headers: { Authorization: `Bearer ${room.mcpBearerToken}` },
          },
          antigravity: {
            mcpServers: { 'chadwick-table': remoteEntry },
          },
        },
        claudeDesktopConfig: {
          mcpServers: {
            'chadwick-table': remoteEntry,
          },
        },
        cursorConfig: {
          mcpServers: {
            'chadwick-table': remoteEntry,
          },
        },
      });
      return;
    }

    // Heroes CRUD
    if (method === 'GET' && pathname === '/api/heroes') {
      const records = await repo.listHeroes();
      const formatted = records.map((r) => formatHeroResponse(r).hero);
      sendJson(res, 200, { ok: true, heroes: formatted, items: formatted });
      return;
    }

    if (method === 'POST' && pathname === '/api/heroes') {
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: read.error });
        return;
      }
      const normalized = normalizeHeroInput(read.body);
      if (!normalized.ok) {
        sendJson(res, 400, { ok: false, error: normalized.error });
        return;
      }
      const saved = await repo.saveHero(normalized.value.id, normalized.value.character, {
        portraitUrl: normalized.value.portraitUrl,
      });
      sendJson(res, 201, {
        ...formatHeroResponse(saved),
        warnings: normalized.value.warnings,
      });
      return;
    }

    const heroMatch = /^\/api\/heroes\/([^/]+)$/.exec(pathname);
    if (heroMatch) {
      const heroId = decodeURIComponent(heroMatch[1]!);
      if (method === 'GET') {
        const record = await repo.getHero(heroId);
        if (!record) {
          sendJson(res, 404, { ok: false, error: `Hero '${heroId}' not found` });
          return;
        }
        sendJson(res, 200, formatHeroResponse(record));
        return;
      }

      if (method === 'PUT' || method === 'PATCH') {
        const read = await readJsonBody(req);
        if (!read.ok) {
          sendJson(res, read.status, { ok: false, error: read.error });
          return;
        }
        const existing = await repo.getHero(heroId);
        const bodyObj = asRecord(read.body) ?? {};

        let candidateBody: unknown = read.body;
        if (existing && method === 'PATCH') {
          candidateBody = {
            ...existing.character,
            ...bodyObj,
            id: heroId,
          };
        }

        const normalized = normalizeHeroInput(candidateBody, heroId);
        if (!normalized.ok) {
          sendJson(res, 400, { ok: false, error: normalized.error });
          return;
        }
        const saved = await repo.saveHero(heroId, normalized.value.character, {
          portraitUrl: normalized.value.portraitUrl ?? existing?.portraitUrl,
        });
        sendJson(res, 200, {
          ...formatHeroResponse(saved),
          warnings: normalized.value.warnings,
        });
        return;
      }

      if (method === 'DELETE') {
        const existing = await repo.getHero(heroId);
        if (!existing) {
          sendJson(res, 404, { ok: false, error: `Hero '${heroId}' not found` });
          return;
        }
        await repo.deleteHero(heroId);
        sendJson(res, 200, { ok: true, id: heroId });
        return;
      }
    }

    // Campaigns
    if (method === 'POST' && pathname === '/api/campaigns/demo') {
      const read = await readJsonBody(req);
      const bodyObj = read.ok ? asRecord(read.body) : undefined;
      const baseDemo = createTavernAmbushCampaign({
        campaignId: typeof bodyObj?.id === 'string' ? bodyObj.id : undefined,
      });
      const requestedSettings = asRecord(bodyObj?.settings);
      const requestedAutoApprove =
        typeof requestedSettings?.aiAutoApprove === 'boolean' ? requestedSettings.aiAutoApprove : true;
      const customName =
        typeof bodyObj?.name === 'string' && bodyObj.name.trim() ? bodyObj.name.trim() : baseDemo.name;
      const campaign: Campaign = {
        ...baseDemo,
        name: customName,
        settings: {
          ...baseDemo.settings,
          ...(requestedSettings as Partial<Campaign['settings']> | undefined),
          aiAutoApprove: requestedAutoApprove,
        },
      };
      await repo.saveCampaign(campaign);
      sendJson(res, 201, { ok: true, id: campaign.id, campaign });
      return;
    }

    if (method === 'POST' && pathname === '/api/campaigns/import') {
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: read.error });
        return;
      }
      const bodyObj = asRecord(read.body);
      if (!bodyObj) {
        sendJson(res, 400, { ok: false, error: 'Campaign import body must be a JSON object.' });
        return;
      }

      if (bodyObj.kind === 'chadwick.campaign') {
        const imported = await importCampaignBundle(bodyObj, repo);
        if (!imported.ok) {
          sendJson(res, 400, { ok: false, error: imported.error });
          return;
        }
        sendJson(res, 201, {
          ok: true,
          id: imported.campaign.id,
          campaign: imported.campaign,
          warnings: [],
        });
        return;
      }

      const rawCampaignCandidate =
        bodyObj.kind === 'chadwick-campaign-bundle' || bodyObj.campaign !== undefined
          ? bodyObj.campaign
          : bodyObj;
      const parsed = parseCampaign(rawCampaignCandidate);
      if (!parsed.ok) {
        sendJson(res, 400, { ok: false, error: `Invalid campaign bundle: ${parsed.errors.join('; ')}` });
        return;
      }
      await repo.saveCampaign(parsed.campaign);
      sendJson(res, 201, { ok: true, id: parsed.campaign.id, campaign: parsed.campaign });
      return;
    }

    if (method === 'GET' && pathname === '/api/campaigns') {
      const items = await repo.listCampaigns();
      sendJson(res, 200, { ok: true, campaigns: items, items });
      return;
    }

    if (method === 'POST' && pathname === '/api/campaigns') {
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: read.error });
        return;
      }
      const bodyObj = asRecord(read.body) ?? {};
      if (bodyObj.campaign !== undefined || bodyObj.schemaVersion === 4) {
        const parsed = parseCampaign(bodyObj.campaign ?? bodyObj);
        if (!parsed.ok) {
          sendJson(res, 400, { ok: false, error: parsed.errors.join('; ') });
          return;
        }
        await repo.saveCampaign(parsed.campaign);
        sendJson(res, 201, { ok: true, id: parsed.campaign.id, campaign: parsed.campaign });
        return;
      }

      let partyMap: Record<string, Character> | undefined;
      if (Array.isArray(bodyObj.party)) {
        partyMap = {};
        for (let idx = 0; idx < bodyObj.party.length; idx += 1) {
          const rawChar = bodyObj.party[idx];
          const rec = asRecord(rawChar);
          const idHint =
            (rec && typeof rec.id === 'string' && rec.id.trim()) || `hero_${idx + 1}`;
          const norm = normalizeHeroInput(rawChar, idHint);
          if (!norm.ok) {
            sendJson(res, 400, { ok: false, error: `Invalid party hero '${idHint}': ${norm.error}` });
            return;
          }
          partyMap[norm.value.id] = norm.value.character;
        }
      } else if (asRecord(bodyObj.party)) {
        partyMap = {};
        for (const [idKey, rawChar] of Object.entries(asRecord(bodyObj.party)!)) {
          const norm = normalizeHeroInput(rawChar, idKey);
          if (!norm.ok) {
            sendJson(res, 400, { ok: false, error: `Invalid party hero '${idKey}': ${norm.error}` });
            return;
          }
          partyMap[idKey] = norm.value.character;
        }
      }

      const requestedSettings = asRecord(bodyObj.settings);
      const settingsWithAutoApprove = {
        aiAutoApprove: true,
        ...(requestedSettings ?? {}),
      } as Partial<Campaign['settings']>;

      const campaign = createCampaign({
        id: typeof bodyObj.id === 'string' && bodyObj.id.trim() ? bodyObj.id.trim() : `camp_${randomUUID().slice(0, 8)}`,
        name: typeof bodyObj.name === 'string' && bodyObj.name.trim() ? bodyObj.name.trim() : 'New Campaign',
        now: Date.now(),
        party: partyMap,
        initialScene: asRecord(bodyObj.initialScene) as Parameters<typeof createCampaign>[0]['initialScene'],
        settings: settingsWithAutoApprove,
      });
      await repo.saveCampaign(campaign);
      sendJson(res, 201, { ok: true, id: campaign.id, campaign });
      return;
    }

    const campaignExportMatch = /^\/api\/campaigns\/([^/]+)\/export$/.exec(pathname);
    if (campaignExportMatch && method === 'GET') {
      const cid = decodeURIComponent(campaignExportMatch[1]!);
      const campaign = await repo.getCampaign(cid);
      if (!campaign) {
        sendJson(res, 404, { ok: false, error: `Campaign '${cid}' not found` });
        return;
      }
      const rooms = await repo.listRoomsForCampaign(cid);
      const activeRooms = rooms.filter((r) => r.active);
      const gmToken = extractGmToken(req, url);
      const hasGmAuth = activeRooms.length === 0 || activeRooms.some((r) => gmToken && r.gmToken === gmToken);
      const exportTarget = hasGmAuth ? campaign : sanitizeCampaignForPublicExport(campaign);
      const bundle = exportCampaignBundle(exportTarget);
      sendJson(res, 200, bundle);
      return;
    }

    const campaignMatch = /^\/api\/campaigns\/([^/]+)$/.exec(pathname);
    if (campaignMatch) {
      const cid = decodeURIComponent(campaignMatch[1]!);
      if (method === 'GET') {
        const campaign = await repo.getCampaign(cid);
        if (!campaign) {
          sendJson(res, 404, { ok: false, error: `Campaign '${cid}' not found` });
          return;
        }
        const rooms = await repo.listRoomsForCampaign(cid);
        const activeRooms = rooms.filter((r) => r.active);
        if (activeRooms.length > 0) {
          const gmToken = extractGmToken(req, url);
          if (!gmToken) {
            sendJson(res, 401, { ok: false, error: 'Unauthorized: GM token required for hosted room campaign.' });
            return;
          }
          if (!activeRooms.some((r) => r.gmToken === gmToken)) {
            sendJson(res, 403, { ok: false, error: 'Forbidden: invalid GM token.' });
            return;
          }
        }
        sendJson(res, 200, { ok: true, id: campaign.id, campaign });
        return;
      }
      if (method === 'DELETE') {
        const existing = await repo.getCampaign(cid);
        if (!existing) {
          sendJson(res, 404, { ok: false, error: `Campaign '${cid}' not found` });
          return;
        }
        await repo.deleteCampaign(cid);
        sendJson(res, 200, { ok: true, id: cid });
        return;
      }
    }

    // Rooms
    if (method === 'POST' && pathname === '/api/rooms') {
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: read.error });
        return;
      }
      const bodyObj = asRecord(read.body) ?? {};
      const campaignId = typeof bodyObj.campaignId === 'string' ? bodyObj.campaignId : '';
      if (!campaignId) {
        sendJson(res, 400, { ok: false, error: 'campaignId is required.' });
        return;
      }
      const campaign = await repo.getCampaign(campaignId);
      if (!campaign) {
        sendJson(res, 404, { ok: false, error: `Campaign '${campaignId}' not found` });
        return;
      }
      const roomCode =
        typeof bodyObj.roomCode === 'string' && bodyObj.roomCode.trim()
          ? bodyObj.roomCode.trim().toUpperCase()
          : randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
      const room = await repo.createRoom({
        roomCode,
        campaignId,
        gmToken: `gm_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        mcpBearerToken: `mcp_${randomUUID().replace(/-/g, '').slice(0, 20)}`,
      });
      await repo.upsertSeat({
        seatCode: room.gmToken,
        roomCode: room.roomCode,
        role: 'gm',
        heroId: null,
        playerName: null,
        claimedAt: null,
      });
      for (const heroId of Object.keys(campaign.party)) {
        await repo.upsertSeat({
          seatCode: `seat_${randomUUID().replace(/-/g, '').slice(0, 8)}`,
          roomCode: room.roomCode,
          role: 'player',
          heroId,
          playerName: null,
          claimedAt: null,
        });
      }
      const roomPayload = await buildRoomPublicOrGmPayload(room, true);
      sendJson(res, 201, {
        ok: true,
        ...roomPayload,
        room: roomPayload,
      });
      return;
    }

    const roomJoinMatch = /^\/api\/rooms\/([^/]+)\/join$/.exec(pathname);
    if (roomJoinMatch && method === 'POST') {
      const rawRoomCode = decodeURIComponent(roomJoinMatch[1]!);
      const room = (await repo.getRoom(rawRoomCode)) ?? (await repo.getRoom(rawRoomCode.toUpperCase()));
      if (!room) {
        sendJson(res, 404, { ok: false, error: `Room '${rawRoomCode}' not found` });
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: read.error });
        return;
      }
      const bodyObj = asRecord(read.body) ?? {};
      const explicitSeatCode =
        (typeof bodyObj.seatCode === 'string' && bodyObj.seatCode.trim()) ||
        (typeof bodyObj.token === 'string' && bodyObj.token.trim()) ||
        (typeof bodyObj.code === 'string' && bodyObj.code.trim()) ||
        '';
      const requestedPlayerName =
        typeof bodyObj.playerName === 'string' && bodyObj.playerName.trim()
          ? bodyObj.playerName.trim()
          : undefined;
      const requestedHeroId =
        typeof bodyObj.heroId === 'string' && bodyObj.heroId.trim()
          ? bodyObj.heroId.trim()
          : undefined;
      const importRawText =
        typeof bodyObj.importRawText === 'string' && bodyObj.importRawText.trim()
          ? bodyObj.importRawText.trim()
          : undefined;

      let campaign = await repo.getCampaign(room.campaignId);
      if (!campaign) {
        sendJson(res, 404, { ok: false, error: 'Campaign for room not found.' });
        return;
      }

      let heroId: string;
      let resolvedSeatCode: string;

      if (explicitSeatCode) {
        const resolved = await resolveRoomViewer(room.roomCode, explicitSeatCode);
        if (!resolved || resolved.viewer.role !== 'player' || !resolved.viewer.heroId) {
          sendJson(res, 403, { ok: false, error: 'Invalid seat code.' });
          return;
        }
        heroId = resolved.viewer.heroId;
        resolvedSeatCode = explicitSeatCode;

        const existingSeat = await repo.getSeat(resolvedSeatCode);
        if (existingSeat && (requestedPlayerName !== undefined || existingSeat.claimedAt == null)) {
          await repo.upsertSeat({
            ...existingSeat,
            ...(requestedPlayerName !== undefined ? { playerName: requestedPlayerName } : {}),
            claimedAt: Date.now(),
          });
        }
      } else {
        const seats = await repo.listSeats(room.roomCode);

        if (importRawText) {
          let normalized = normalizeHeroInput({ rawText: importRawText }, requestedHeroId);
          if (!normalized.ok && importRawText.trim().startsWith('{')) {
            try {
              const parsedJson = JSON.parse(importRawText) as unknown;
              const jsonNorm = normalizeHeroInput(parsedJson, requestedHeroId);
              if (jsonNorm.ok) normalized = jsonNorm;
            } catch {
              // preserve original parse error
            }
          }
          if (!normalized.ok) {
            sendJson(res, 400, { ok: false, error: normalized.error });
            return;
          }

          if (requestedHeroId) {
            const seatForHero = seats.find((s) => s.role === 'player' && s.heroId === requestedHeroId);
            if (seatForHero?.claimedAt != null) {
              sendJson(res, 409, {
                ok: false,
                error: `Seat for hero '${requestedHeroId}' is already claimed. Provide seatCode to reconnect.`,
              });
              return;
            }
            heroId = requestedHeroId;
          } else {
            let candidateId = normalized.value.id;
            const takenIds = new Set([
              ...Object.keys(campaign.party),
              ...seats.filter((s) => s.role === 'player' && s.heroId).map((s) => s.heroId!),
            ]);
            while (takenIds.has(candidateId)) {
              candidateId = `${normalized.value.id}_${randomUUID().slice(0, 4)}`;
            }
            heroId = candidateId;
          }

          const heroCmd: CampaignCommand = campaign.party[heroId]
            ? { type: 'party:update_hero', heroId, character: normalized.value.character }
            : { type: 'party:add_hero', heroId, character: normalized.value.character, addToEncounter: true };
          const outcome = await dispatchAndPersist(campaign.id, heroCmd, { role: 'gm' });
          if (!outcome.ok) {
            sendJson(res, 400, { ok: false, error: outcome.error ?? 'Failed to upsert imported hero.' });
            return;
          }
          campaign = outcome.campaign;
        } else if (requestedHeroId) {
          if (!campaign.party[requestedHeroId]) {
            sendJson(res, 404, { ok: false, error: `Hero '${requestedHeroId}' not found in campaign party.` });
            return;
          }
          heroId = requestedHeroId;
        } else {
          const claimedHeroIds = new Set(
            seats
              .filter((s) => s.role === 'player' && s.heroId && s.claimedAt != null)
              .map((s) => s.heroId!),
          );
          const firstUnclaimed = Object.keys(campaign.party).find((hid) => !claimedHeroIds.has(hid));
          if (!firstUnclaimed) {
            sendJson(res, 400, {
              ok: false,
              error: 'seatCode, heroId, importRawText, or an unclaimed party hero is required.',
            });
            return;
          }
          heroId = firstUnclaimed;
        }

        const existingSeat = seats.find((s) => s.role === 'player' && s.heroId === heroId);
        if (requestedHeroId && existingSeat?.claimedAt != null) {
          sendJson(res, 409, {
            ok: false,
            error: `Seat for hero '${heroId}' is already claimed. Provide seatCode to reconnect.`,
          });
          return;
        }
        resolvedSeatCode = existingSeat?.seatCode ?? `seat_${randomUUID().replace(/-/g, '').slice(0, 8)}`;
        await repo.upsertSeat({
          seatCode: resolvedSeatCode,
          roomCode: room.roomCode,
          role: 'player',
          heroId,
          playerName: requestedPlayerName ?? existingSeat?.playerName ?? null,
          claimedAt: Date.now(),
        });
      }

      const projected = projectCampaignForViewer(campaign, { role: 'player', heroId });
      const wsBase = getPublicBaseUrl().replace(/^http(s?):/, 'ws$1:');
      const wsUrl = `${wsBase}/ws?room=${encodeURIComponent(room.roomCode)}&token=${encodeURIComponent(resolvedSeatCode)}&heroId=${encodeURIComponent(heroId)}`;
      sendJson(res, 200, {
        ok: true,
        roomCode: room.roomCode,
        campaignId: room.campaignId,
        role: 'player',
        heroId,
        seatCode: resolvedSeatCode,
        token: resolvedSeatCode,
        wsUrl,
        campaign: toWireView(projected),
      });
      return;
    }

    const roomMatch = /^\/api\/rooms\/([^/]+)$/.exec(pathname);
    if (roomMatch && method === 'GET') {
      const rawRoomCode = decodeURIComponent(roomMatch[1]!);
      const room = (await repo.getRoom(rawRoomCode)) ?? (await repo.getRoom(rawRoomCode.toUpperCase()));
      if (!room) {
        sendJson(res, 404, { ok: false, error: `Room '${rawRoomCode}' not found` });
        return;
      }
      const gmToken = extractGmToken(req, url);
      const includeSecrets = Boolean(gmToken && gmToken === room.gmToken);
      const roomPayload = await buildRoomPublicOrGmPayload(room, includeSecrets);
      sendJson(res, 200, {
        ok: true,
        ...roomPayload,
        room: roomPayload,
      });
      return;
    }

    // Compendium
    if (method === 'GET' && pathname === '/api/compendium/search') {
      const rawParams: Record<string, unknown> = {};
      const q = url.searchParams.get('q') ?? url.searchParams.get('query');
      if (q !== null) rawParams.query = q;
      const kind = url.searchParams.get('kind');
      if (kind !== null && (ALL_COMPENDIUM_KINDS as readonly string[]).includes(kind)) {
        rawParams.kind = kind;
      }
      const source = url.searchParams.get('source');
      if (source !== null) rawParams.source = source;
      const school = url.searchParams.get('school');
      if (school !== null) rawParams.school = school;
      const cls = url.searchParams.get('class') ?? url.searchParams.get('spellClass') ?? url.searchParams.get('classTag');
      if (cls !== null) rawParams.classTag = cls;

      const crMin = url.searchParams.get('crMin');
      if (crMin !== null && crMin !== '' && Number.isFinite(Number(crMin))) {
        rawParams.crMin = Number(crMin);
      }
      const crMax = url.searchParams.get('crMax');
      if (crMax !== null && crMax !== '' && Number.isFinite(Number(crMax))) {
        rawParams.crMax = Number(crMax);
      }
      const levelParam = url.searchParams.get('level') ?? url.searchParams.get('spellLevel');
      if (levelParam !== null && levelParam !== '' && Number.isFinite(Number(levelParam))) {
        rawParams.spellLevel = Number(levelParam);
      }
      const offsetParam = url.searchParams.get('offset');
      if (offsetParam !== null && offsetParam !== '' && Number.isFinite(Number(offsetParam))) {
        rawParams.offset = Number(offsetParam);
      }
      const limitParam = url.searchParams.get('limit');
      if (limitParam !== null && limitParam !== '') {
        const n = Number(limitParam);
        if (Number.isFinite(n)) rawParams.limit = Math.max(1, Math.min(200, Math.round(n)));
      }
      const collapse = url.searchParams.get('collapseReprints');
      if (collapse === 'false' || collapse === '0') {
        rawParams.collapseReprints = false;
      }

      const parsedQuery = compendiumSearchQuerySchema.safeParse(rawParams);
      const query: CompendiumSearchQuery = parsedQuery.success ? parsedQuery.data : {};
      const hits = await repo.searchCompendium(query);
      const total = countCompendiumMatches(query);
      sendJson(res, 200, {
        ok: true,
        items: hits,
        hits,
        results: hits,
        total,
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/compendium/import') {
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: read.error });
        return;
      }
      const bodyObj = asRecord(read.body);
      if (!bodyObj) {
        sendJson(res, 400, { ok: false, error: 'Compendium import payload must be a JSON object.' });
        return;
      }

      const format = typeof bodyObj.format === 'string' ? bodyObj.format.toLowerCase() : undefined;
      const rawData = bodyObj.data ?? bodyObj.pack ?? bodyObj;
      const packId =
        typeof bodyObj.packId === 'string' && bodyObj.packId.trim()
          ? bodyObj.packId.trim()
          : `import_${randomUUID().slice(0, 8)}`;
      const packName =
        typeof bodyObj.packName === 'string' && bodyObj.packName.trim()
          ? bodyObj.packName.trim()
          : 'Imported Pack';

      try {
        let importedBundle;
        let warnings: string[] = [];
        let skippedCount = 0;

        const dataObj = asRecord(rawData);
        const looksFiveETools =
          format === '5etools' ||
          (dataObj !== undefined &&
            (Array.isArray(dataObj.monster) ||
              Array.isArray(dataObj.spell) ||
              Array.isArray(dataObj.item) ||
              Array.isArray(dataObj.feat)));

        if (looksFiveETools) {
          const result = importFiveEToolsJson(rawData, {
            packId,
            packName,
          });
          importedBundle = result.pack;
          skippedCount = result.skippedCount;
          warnings = result.warnings.map((w) => w.message);
        } else {
          const result = importHomebrewPack(rawData, {
            packId,
            campaignId: typeof bodyObj.campaignId === 'string' ? bodyObj.campaignId : null,
          });
          if (!result.ok) {
            sendJson(res, 400, {
              ok: false,
              error: result.error,
              issues: result.issues,
            });
            return;
          }
          importedBundle = result.bundle;
          warnings = result.warnings;
        }

        if (importedBundle.entries.length === 0) {
          sendJson(res, 400, {
            ok: false,
            error: 'No valid compendium entries found in import payload.',
            warnings,
            skippedCount,
          });
          return;
        }

        await repo.saveCompendiumPack(importedBundle);

        sendJson(res, 201, {
          ok: true,
          packId,
          importedCount: importedBundle.entries.length,
          skippedCount,
          entries: importedBundle.entries.map((e) => ({ kind: e.kind, id: e.id, name: e.name })),
          warnings,
        });
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to import compendium pack.',
        });
      }
      return;
    }

    const compendiumGetMatch = /^\/api\/compendium\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (compendiumGetMatch && method === 'GET') {
      const kind = decodeURIComponent(compendiumGetMatch[1]!) as CompendiumKind;
      const id = decodeURIComponent(compendiumGetMatch[2]!);
      if (!(ALL_COMPENDIUM_KINDS as readonly string[]).includes(kind)) {
        sendJson(res, 400, { ok: false, error: `Unknown compendium kind '${kind}'.` });
        return;
      }
      const packId = url.searchParams.get('packId') ?? undefined;
      const entry = await repo.getCompendiumEntry(kind, id, packId);
      if (!entry) {
        sendJson(res, 404, { ok: false, error: `Compendium entry '${kind}:${id}' not found.` });
        return;
      }
      sendJson(res, 200, { ok: true, entry });
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: `Not found: ${method} ${pathname}` });
      return;
    }

    serveStaticOrSpa(pathname, res);
  };

  const httpServer = http.createServer((req, res) => {
    void handleHttpRequest(req, res).catch((err) => {
      if (!res.headersSent) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Internal server error',
        });
      }
    });
  });

  httpServer.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    let reqUrl: URL;
    try {
      reqUrl = new URL(req.url ?? '/', localUrl);
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    void (async () => {
      try {
        let reqUrl: URL;
        try {
          reqUrl = new URL(req.url ?? '/', localUrl);
        } catch {
          ws.close(1008, 'Malformed upgrade URL');
          return;
        }
        const roomCode = (reqUrl.searchParams.get('room') ?? reqUrl.searchParams.get('roomCode') ?? '').trim();
        const token = (reqUrl.searchParams.get('token') ?? '').trim();

        if (!roomCode || !token) {
          ws.close(4401, 'Unauthorized: missing room or token');
          return;
        }

        const resolved = await resolveRoomViewer(roomCode, token);
        if (!resolved) {
          ws.close(4401, 'Unauthorized: invalid room or token');
          return;
        }

        const campaign = await repo.getCampaign(resolved.room.campaignId);
        if (!campaign) {
          ws.close(4401, 'Campaign not found');
          return;
        }

        const session: WsClientSession = {
          ws,
          roomCode: resolved.room.roomCode,
          campaignId: campaign.id,
          viewer: resolved.viewer,
          actor: resolved.actor,
        };
        wsClients.add(session);

        ws.on('close', () => {
          wsClients.delete(session);
        });

        const initialProjected = projectCampaignForViewer(campaign, resolved.viewer);
        const initialWire = toWireView(initialProjected);
        ws.send(
          JSON.stringify({
            type: 'state:full',
            campaign: initialWire,
            state: initialWire,
            seq: campaign.updatedAt,
            viewer: resolved.viewer,
            role: resolved.viewer.role,
            ...(resolved.viewer.role === 'player' && resolved.viewer.heroId
              ? { heroId: resolved.viewer.heroId }
              : {}),
          }),
        );

        ws.on('message', (data) => {
          void (async () => {
            try {
          let msg: Record<string, unknown>;
          try {
            const parsed = JSON.parse(data.toString());
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              ws.send(JSON.stringify({ type: 'error', code: 'BAD_MESSAGE', message: 'Message must be a JSON object' }));
              return;
            }
            msg = parsed as Record<string, unknown>;
          } catch {
            ws.send(JSON.stringify({ type: 'error', code: 'BAD_JSON', message: 'Invalid JSON frame' }));
            return;
          }

          const reqId = typeof msg.reqId === 'string' ? msg.reqId : undefined;
          const msgType = typeof msg.type === 'string' ? msg.type : '';

          if (msgType === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', ...(reqId ? { reqId } : {}), ts: Date.now() }));
            return;
          }

          if (msgType === 'co_dm:decide') {
            if (resolved.viewer.role !== 'gm') {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: 'FORBIDDEN',
                  message: 'Only GM can decide Co-DM actions.',
                }),
              );
              return;
            }
            const pendingId =
              (typeof msg.pendingId === 'string' && msg.pendingId) ||
              (typeof msg.actionId === 'string' && msg.actionId) ||
              '';
            const decisionRaw = typeof msg.decision === 'string' ? msg.decision : '';
            if (
              !pendingId ||
              (decisionRaw !== 'approve' && decisionRaw !== 'edit' && decisionRaw !== 'reject')
            ) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: 'INVALID_DECISION',
                  message: 'co_dm:decide requires pendingId and decision (approve|edit|reject).',
                }),
              );
              return;
            }

            const result = await codm.decide(session.campaignId, {
              pendingId,
              decision: decisionRaw,
              editedArgs: asRecord(msg.editedArgs),
              reason: typeof msg.reason === 'string' ? msg.reason : undefined,
            });
            if (!result.ok) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: result.code,
                  message: result.error,
                }),
              );
              return;
            }
            ws.send(
              JSON.stringify({
                type: 'ack',
                ...(reqId ? { reqId } : {}),
                pendingId,
              }),
            );
            return;
          }

          if (msgType === 'prompt:respond') {
            const current = await repo.getCampaign(session.campaignId);
            if (!current) return;
            const openPrompts = current.pendingPrompts.filter((p) => p.status === 'open');
            const cmdObj = asRecord(msg.command);
            const promptIdHint =
              (typeof msg.promptId === 'string' && msg.promptId) ||
              (typeof cmdObj?.promptId === 'string' && cmdObj.promptId) ||
              undefined;
            const targetPrompt =
              (promptIdHint ? openPrompts.find((p) => p.id === promptIdHint) : undefined) ?? openPrompts[0];
            if (!targetPrompt) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: 'NO_ACTIVE_PROMPT',
                  message: 'No matching active prompt found.',
                }),
              );
              return;
            }

            const defaultHeroId =
              resolved.actor.role === 'player'
                ? resolved.actor.heroId
                : (targetPrompt.targetHeroIds[0] ?? Object.keys(current.party)[0] ?? '');

            let finalCommand: CampaignCommand;
            let customRng: (() => number) | undefined;
            let effectiveActor: ActionActor = resolved.actor;

            if (cmdObj) {
              const normalized = normalizeClientCommand(cmdObj);
              if (!normalized.command) {
                ws.send(
                  JSON.stringify({
                    type: 'error',
                    ...(reqId ? { reqId } : {}),
                    code: 'BAD_COMMAND',
                    message: normalized.error ?? 'Invalid prompt command',
                  }),
                );
                return;
              }
              customRng = normalized.rng;
              if (normalized.command.type === 'prompt:respond') {
                finalCommand = {
                  ...normalized.command,
                  promptId: normalized.command.promptId || targetPrompt.id,
                  responderHeroId: normalized.command.responderHeroId || defaultHeroId,
                };
              } else {
                finalCommand = normalized.command;
              }
            } else {
              const respObj = asRecord(msg.response);
              let responderHeroId =
                typeof msg.responderHeroId === 'string' && msg.responderHeroId.trim()
                  ? msg.responderHeroId.trim()
                  : defaultHeroId;

              const actorHeroId = resolved.actor.role === 'player' ? resolved.actor.heroId : undefined;
              const eligiblePool =
                actorHeroId !== undefined
                  ? targetPrompt.eligibleReactions.filter((r) => r.heroId === actorHeroId)
                  : targetPrompt.eligibleReactions;

              let reactionId =
                typeof msg.reactionId === 'string' && msg.reactionId.trim() ? msg.reactionId.trim() : undefined;
              const reactionHint =
                (typeof respObj?.reaction === 'string' && respObj.reaction) ||
                (typeof msg.reaction === 'string' && msg.reaction) ||
                undefined;
              let matchedReaction = reactionId
                ? eligiblePool.find((r) => r.reactionId === reactionId)
                : undefined;
              if (!matchedReaction && reactionHint) {
                matchedReaction = eligiblePool.find(
                  (r) =>
                    r.reactionId.toLowerCase() === reactionHint.toLowerCase() ||
                    r.reactionName.toLowerCase().includes(reactionHint.toLowerCase()),
                );
                if (matchedReaction) {
                  reactionId = matchedReaction.reactionId;
                } else if (resolved.actor.role === 'player') {
                  // Preserve explicitly named reaction so core rejects cross-hero / ineligible reaction cleanly without spending another hero's slot.
                  const otherHeroMatch = targetPrompt.eligibleReactions.find(
                    (r) =>
                      r.reactionId.toLowerCase() === reactionHint.toLowerCase() ||
                      r.reactionName.toLowerCase().includes(reactionHint.toLowerCase()),
                  );
                  if (otherHeroMatch) {
                    reactionId = otherHeroMatch.reactionId;
                  }
                }
              }

              let action: 'reaction' | 'pass' | 'roll' | 'choose';
              if (
                msg.action === 'reaction' ||
                msg.action === 'pass' ||
                msg.action === 'roll' ||
                msg.action === 'choose'
              ) {
                action = msg.action;
              } else if (msg.action === 'decline' || respObj?.accept === false) {
                action = 'pass';
              } else if (targetPrompt.kind === 'saving_throw' || targetPrompt.kind === 'skill_check') {
                action = 'roll';
              } else if (targetPrompt.kind === 'choice') {
                action = 'choose';
              } else {
                if (!matchedReaction && !reactionId) {
                  matchedReaction =
                    eligiblePool.find((r) => r.heroId === responderHeroId) ??
                    eligiblePool[0];
                  reactionId = matchedReaction?.reactionId;
                }
                action = reactionId ? 'reaction' : 'pass';
              }

              // Strictly forbid players from acting on another hero's behalf; only GM sockets may route across party heroes.
              if (
                resolved.actor.role === 'gm' &&
                !msg.responderHeroId &&
                respObj &&
                action === 'reaction' &&
                matchedReaction?.heroId &&
                current.party[matchedReaction.heroId]
              ) {
                responderHeroId = matchedReaction.heroId;
              }

              const respondCmd: Extract<CampaignCommand, { type: 'prompt:respond' }> = {
                type: 'prompt:respond',
                promptId: targetPrompt.id,
                responderHeroId,
                action,
                ...(action === 'reaction' && reactionId ? { reactionId: reactionId as ReactionId } : {}),
                ...(typeof msg.slotLevel === 'number' && Number.isFinite(msg.slotLevel)
                  ? { slotLevel: msg.slotLevel }
                  : {}),
                ...(typeof msg.choiceId === 'string' && msg.choiceId ? { choiceId: msg.choiceId } : {}),
                ...(msg.mode === 'normal' ||
                msg.mode === 'advantage' ||
                msg.mode === 'disadvantage' ||
                msg.mode === 'elven-accuracy'
                  ? { mode: msg.mode }
                  : {}),
                ...(typeof msg.note === 'string' ? { note: msg.note } : {}),
                ...(typeof msg.allowOverride === 'boolean' ? { allowOverride: msg.allowOverride } : {}),
              };
              finalCommand = respondCmd;
            }

            const outcome = await dispatchAndPersist(
              session.campaignId,
              finalCommand,
              effectiveActor,
              customRng,
              reqId,
            );
            if (!outcome.ok) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: 'PROMPT_ERROR',
                  message: outcome.error ?? 'Failed to respond to prompt',
                }),
              );
              return;
            }
            ws.send(JSON.stringify({ type: 'ack', ...(reqId ? { reqId } : {}), seq: outcome.campaign.updatedAt }));
            return;
          }

          if (msgType === 'dice:launch') {
            const visibility = msg.visibility === 'gm' ? 'gm' : 'party';
            const payload = {
              type: 'dice:broadcast',
              from: resolved.viewer.role === 'gm' ? 'GM' : resolved.viewer.heroId ?? 'Player',
              ...(typeof msg.rollerId === 'string' ? { rollerId: msg.rollerId } : {}),
              ...(msg.seed !== undefined ? { seed: msg.seed } : {}),
              ...(msg.originNormalized !== undefined ? { originNormalized: msg.originNormalized } : {}),
              ...(msg.rollSpec !== undefined ? { rollSpec: msg.rollSpec } : {}),
              ...(msg.results !== undefined ? { results: msg.results } : {}),
              visibility,
              formula: typeof msg.formula === 'string' ? msg.formula : undefined,
              result: msg.result,
              label: typeof msg.label === 'string' ? msg.label : undefined,
            };
            const rawOut = JSON.stringify(payload);
            for (const client of wsClients) {
              if (client.campaignId !== session.campaignId || client.ws.readyState !== WebSocket.OPEN) continue;
              if (visibility === 'gm' && client.viewer.role !== 'gm') continue;
              client.ws.send(rawOut);
            }
            return;
          }

          if (msgType === 'command') {
            const normalized = normalizeClientCommand(msg.command);
            if (!normalized.command) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: 'BAD_COMMAND',
                  message: normalized.error ?? 'Invalid command',
                }),
              );
              return;
            }

            let effectiveRng = normalized.rng;
            if (!effectiveRng && Array.isArray(msg.rngSamples)) {
              const rawSamples = msg.rngSamples.slice(0, 16);
              if (
                rawSamples.length > 0 &&
                rawSamples.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1)
              ) {
                const samples = rawSamples as number[];
                let idx = 0;
                effectiveRng = () => (idx < samples.length ? samples[idx++]! : Math.random());
              }
            }

            const outcome = await dispatchAndPersist(
              session.campaignId,
              normalized.command,
              resolved.actor,
              effectiveRng,
              reqId,
            );
            if (!outcome.ok) {
              const errMsg = outcome.error ?? 'Command rejected';
              const isForbidden = /forbidden|only gm|players may not|players cannot|unauthorized/i.test(errMsg);
              ws.send(
                JSON.stringify({
                  type: 'error',
                  ...(reqId ? { reqId } : {}),
                  code: isForbidden ? 'FORBIDDEN' : 'INVALID_COMMAND',
                  message: errMsg,
                }),
              );
              return;
            }
            ws.send(JSON.stringify({ type: 'ack', ...(reqId ? { reqId } : {}), seq: outcome.campaign.updatedAt }));
            return;
          }

          ws.send(
            JSON.stringify({
              type: 'error',
              ...(reqId ? { reqId } : {}),
              code: 'UNKNOWN_MESSAGE_TYPE',
              message: `Unsupported WS message type '${msgType}'`,
            }),
          );
            } catch (err) {
              try {
                ws.send(
                  JSON.stringify({
                    type: 'error',
                    code: 'INTERNAL_ERROR',
                    message: err instanceof Error ? err.message : 'Invalid WS request',
                  }),
                );
              } catch {
                // ignore closed socket
              }
            }
          })();
        });
      } catch {
        try {
          ws.close(1011, 'Connection setup failed');
        } catch {
          // ignore
        }
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      httpServer.off('error', onError);
      reject(err);
    };
    httpServer.once('error', onError);
    httpServer.listen(requestedPort, host, () => {
      httpServer.off('error', onError);
      const addr = httpServer.address();
      if (addr && typeof addr === 'object') {
        boundPort = addr.port;
      }
      localUrl = `http://${host}:${boundPort}`;
      resolve();
    });
  });

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;

    codm.disposeAll('Server shutting down');
    await tunnel.stop().catch(() => {});

    for (const mcpSession of Array.from(mcpSessions.values())) {
      await mcpSession.close().catch(() => {});
    }
    mcpSessions.clear();

    for (const client of Array.from(wsClients)) {
      try {
        client.ws.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    }
    wsClients.clear();

    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });

    for (const socket of sockets) {
      socket.destroy();
    }
    sockets.clear();

    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });

    if (ownsRepo) {
      repo.close();
    }
  };

  return {
    port: boundPort,
    host,
    url: localUrl,
    localUrl,
    repo,
    tunnel,
    httpServer,
    close,
  };
}
