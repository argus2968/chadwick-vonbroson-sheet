import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { combatantFromCharacter, createTavernAmbushCampaign, dispatchAction, type Campaign } from '@chadwick/core';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createChadwickServer, type StartedChadwickServer } from '../src/index';

const TEMP_DIRS: string[] = [];
const ACTIVE_SERVERS: StartedChadwickServer[] = [];

function makeTempDir(prefix = 'chadwick-server-test-'): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  TEMP_DIRS.push(dir);
  return dir;
}

function makeTempDbPath(): string {
  return path.join(makeTempDir(), 'table.sqlite');
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function createMockCloudflaredScript(dir: string, pidFile: string): string {
  if (process.platform === 'win32') {
    const jsPath = path.join(dir, 'mock-cloudflared.mjs');
    const cmdPath = path.join(dir, 'mock-cloudflared.cmd');
    writeFileSync(
      jsPath,
      `
import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
console.error('INF | +------------------------------------------------------------+');
console.error('INF |  https://mock-chadwick-table.trycloudflare.com               |');
console.error('INF | +------------------------------------------------------------+');
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
setInterval(() => {}, 1000);
`,
      'utf8',
    );
    writeFileSync(cmdPath, `@echo off\r\n"${process.execPath}" "${jsPath}" %*\r\n`, 'utf8');
    return cmdPath;
  }

  const shPath = path.join(dir, 'mock-cloudflared.sh');
  writeFileSync(
    shPath,
    `#!/usr/bin/env sh
echo $$ > ${JSON.stringify(pidFile)}
echo "INF | https://mock-chadwick-table.trycloudflare.com" >&2
while IFS= read -r _; do :; done
exit 0
`,
    'utf8',
  );
  chmodSync(shPath, 0o755);
  return shPath;
}

async function connectWs(url: string): Promise<{
  ws: WebSocket;
  messages: Array<Record<string, unknown>>;
  waitFor(pred: (m: Record<string, unknown>) => boolean, timeoutMs?: number): Promise<Record<string, unknown>>;
}> {
  const ws = new WebSocket(url);
  const messages: Array<Record<string, unknown>> = [];

  ws.on('message', (buf) => {
    try {
      messages.push(JSON.parse(buf.toString()) as Record<string, unknown>);
    } catch {
      // ignore
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  return {
    ws,
    messages,
    async waitFor(pred, timeoutMs = 6000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const hit = messages.find(pred);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(messages)}`);
    },
  };
}

afterEach(async () => {
  while (ACTIVE_SERVERS.length > 0) {
    const srv = ACTIVE_SERVERS.pop()!;
    await srv.close().catch(() => {});
  }
  while (TEMP_DIRS.length > 0) {
    const dir = TEMP_DIRS.pop()!;
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // ignore Windows SQLite temp lock
    }
  }
});

describe('@chadwick/server live table, MCP HTTP, wire security & tunnel', () => {
  it('boots cleanly on port 0, serves /api/health, SPA routes, and heroes multi-format CRUD', async () => {
    const srv = await createChadwickServer({ port: 0, sqlitePath: makeTempDbPath() });
    ACTIVE_SERVERS.push(srv);

    const healthRes = await fetch(`${srv.url}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as Record<string, unknown>;
    expect(health.ok).toBe(true);
    expect(health.sqliteWal).toBe(true);

    // SPA fallback never 500s
    for (const spaPath of ['/', '/play/ABCD', '/dm/ABCD', '/join/ABCD']) {
      const r = await fetch(`${srv.url}${spaPath}`);
      expect(r.status).toBe(200);
      expect(await r.text()).toContain('<html');
    }

    // Hero from rawText
    const rawHeroRes = await fetch(`${srv.url}/api/heroes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: 'Tharion\nLevel 5 Human Fighter\nSTR 18 DEX 14 CON 16 INT 10 WIS 12 CHA 8\nHP 44/44 AC 18',
      }),
    });
    expect(rawHeroRes.status).toBe(201);
    const rawHero = (await rawHeroRes.json()) as {
      id: string;
      hero: { name: string; hp: { current: number } };
      derived: { ac: { total: { total: number } } };
    };
    expect(rawHero.hero.name).toContain('Tharion');
    expect(rawHero.derived.ac.total.total).toBeGreaterThanOrEqual(10);

    // Hero from builderDraft
    const draftRes = await fetch(`${srv.url}/api/heroes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        builderDraft: {
          name: 'Seraphina',
          classSelections: [{ className: 'Wizard', level: 3 }],
          baseAbilities: { STR: 8, DEX: 14, CON: 14, INT: 16, WIS: 12, CHA: 10 },
        },
      }),
    });
    expect(draftRes.status).toBe(201);
    const draftHero = (await draftRes.json()) as { id: string; hero: { hp: { current: number } } };
    expect(draftHero.id).toBeTruthy();

    // Delete hero
    const delRes = await fetch(`${srv.url}/api/heroes/${encodeURIComponent(rawHero.id)}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);
  });

  it('compendium search computes true total >= 300 and imports 5etools + homebrew packs', async () => {
    const srv = await createChadwickServer({ port: 0, sqlitePath: makeTempDbPath() });
    ACTIVE_SERVERS.push(srv);

    const searchRes = await fetch(`${srv.url}/api/compendium/search?kind=monster&limit=50`);
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as { total: number; items: unknown[] };
    expect(searchJson.total).toBeGreaterThanOrEqual(300);
    expect(searchJson.items.length).toBeLessThanOrEqual(50);

    // Import 5etools pack
    const impRes = await fetch(`${srv.url}/api/compendium/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: '5etools',
        packId: 'test-5e-pack',
        data: {
          monster: [
            {
              name: 'Glass Basilisk',
              source: 'TEST5E',
              size: ['M'],
              type: 'monstrosity',
              ac: [16],
              hp: { average: 52, formula: '8d8+16' },
              speed: { walk: 30 },
              str: 16,
              dex: 10,
              con: 15,
              int: 2,
              wis: 10,
              cha: 8,
              cr: '3',
            },
          ],
        },
      }),
    });
    expect(impRes.status).toBe(201);
    const impCheck = await fetch(`${srv.url}/api/compendium/search?q=Glass+Basilisk&kind=monster`);
    const impCheckJson = (await impCheck.json()) as { items: Array<{ name: string }> };
    expect(impCheckJson.items.some((x) => x.name === 'Glass Basilisk')).toBe(true);

    // Reject empty/invalid pack
    const badImp = await fetch(`${srv.url}/api/compendium/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format: '5etools', data: { monster: [] } }),
    });
    expect(badImp.status).toBe(400);
  });

  it('enforces campaign export/import validation and strict WS + REST wire-security canaries', async () => {
    const srv = await createChadwickServer({ port: 0, sqlitePath: makeTempDbPath() });
    ACTIVE_SERVERS.push(srv);

    const canarySecret = 'CANARY_GM_SECRET_XYZZY_991';
    const hiddenMonsterName = 'CANARY_HIDDEN_MINDFLAYER_882';
    const bloodiedSecretHp = 37;

    let campaign: Campaign = createTavernAmbushCampaign();
    const heroIds = Object.keys(campaign.party);
    const heroId1 = heroIds[0]!;

    // Use real engine dispatch to set gmNotes, start encounter, and spawn hidden + bloodied monsters!
    const scenePatch = dispatchAction(campaign, { role: 'gm' }, {
      type: 'scene:update',
      sceneId: campaign.activeSceneId,
      patch: { gmNotes: canarySecret },
    });
    if (scenePatch.ok) campaign = scenePatch.campaign;

    if (!campaign.encounter) {
      const startOut = dispatchAction(campaign, { role: 'gm' }, {
        type: 'encounter:start',
        name: 'Canary Ambush',
        includeParty: true,
        rollInitiative: false,
      });
      if (startOut.ok) campaign = startOut.campaign;
    }

    const hiddenSpawn = dispatchAction(campaign, { role: 'gm' }, {
      type: 'encounter:spawn',
      statblock: {
        id: 'canary_hidden_stat',
        name: hiddenMonsterName,
        size: 'medium',
        creatureType: 'aberration',
        ac: 15,
        hp: 45,
        hitDice: '7d8+14',
        cr: 4,
        xp: 1100,
        abilities: { STR: 10, DEX: 14, CON: 12, INT: 18, WIS: 16, CHA: 16 },
        speed: { walk: 30 },
        actions: [],
        traits: [],
      },
      count: 1,
      visibility: { hidden: true, hpVisibility: 'hidden', acVisible: false },
      gmNotes: canarySecret,
    });
    if (hiddenSpawn.ok) campaign = hiddenSpawn.campaign;

    const bloodiedSpawn = dispatchAction(campaign, { role: 'gm' }, {
      type: 'encounter:spawn',
      statblock: {
        id: 'canary_bloodied_stat',
        name: 'Bruiser',
        size: 'large',
        creatureType: 'giant',
        ac: 15,
        hp: 80,
        hitDice: '8d10+36',
        cr: 3,
        xp: 700,
        abilities: { STR: 16, DEX: 12, CON: 16, INT: 8, WIS: 10, CHA: 8 },
        speed: { walk: 30 },
        actions: [],
        traits: [],
      },
      count: 1,
      visibility: { hidden: false, hpVisibility: 'bloodied', acVisible: false },
    });
    if (bloodiedSpawn.ok) campaign = bloodiedSpawn.campaign;

    const hiddenId = Object.values(campaign.encounter?.combatants ?? {}).find((c) => c.name.includes(hiddenMonsterName))?.id;
    const bloodiedId = Object.values(campaign.encounter?.combatants ?? {}).find((c) => c.name.includes('Bruiser'))?.id;
    expect(hiddenId).toBeTruthy();
    expect(bloodiedId).toBeTruthy();

    // Mutate Bruiser HP to secret bloodiedSecretHp
    const mutOut = dispatchAction(campaign, { role: 'gm' }, {
      type: 'combatant:mutate',
      combatantId: bloodiedId!,
      setHp: bloodiedSecretHp,
    });
    if (mutOut.ok) campaign = mutOut.campaign;

    // Ensure party hero combatant exists cleanly
    expect(combatantFromCharacter(campaign.party[heroId1]!, { id: 'tmp', characterId: heroId1, side: 'party' }).id).toBe('tmp');
    await srv.repo.saveCampaign(campaign);

    // Corrupt import rejected 400
    const corruptImp = await fetch(`${srv.url}/api/campaigns/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'chadwick.campaign', campaign: { garbage: true } }),
    });
    expect(corruptImp.status).toBe(400);

    // Create room
    const roomRes = await fetch(`${srv.url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId: campaign.id }),
    });
    expect(roomRes.status).toBe(201);
    const roomJson = (await roomRes.json()) as {
      roomCode: string;
      gmToken: string;
      mcpBearerToken: string;
      seatCodes: Record<string, string>;
    };

    // Unauthenticated GET /api/rooms/:code hides secrets!
    const publicRoom = (await (await fetch(`${srv.url}/api/rooms/${roomJson.roomCode}`)).json()) as Record<string, unknown>;
    expect(publicRoom.gmToken).toBeUndefined();
    expect(publicRoom.mcpBearerToken).toBeUndefined();
    expect(publicRoom.seatCodes).toBeUndefined();

    // /api/mcp/config requires GM token (401/403 otherwise)
    expect((await fetch(`${srv.url}/api/mcp/config`)).status).toBe(401);
    expect(
      (await fetch(`${srv.url}/api/mcp/config?token=${encodeURIComponent(roomJson.seatCodes[heroId1]!)}`)).status,
    ).toBe(403);
    const mcpCfgRes = await fetch(`${srv.url}/api/mcp/config`, {
      headers: { Authorization: `Bearer ${roomJson.gmToken}` },
    });
    expect(mcpCfgRes.status).toBe(200);
    const mcpCfg = (await mcpCfgRes.json()) as { bearerToken: string; mcpUrl: string };
    expect(mcpCfg.bearerToken).toBe(roomJson.mcpBearerToken);

    // Bogus WS token closes with 4401 before sending any state
    const badWs = new WebSocket(`${srv.url.replace('http', 'ws')}/ws?room=${roomJson.roomCode}&token=BOGUS`);
    const badWsMsgs: unknown[] = [];
    badWs.on('message', (d) => badWsMsgs.push(d.toString()));
    const badCloseCode = await new Promise<number>((resolve) => {
      badWs.once('close', (code) => resolve(code));
    });
    expect([4001, 4401, 1008]).toContain(badCloseCode);
    expect(badWsMsgs).toHaveLength(0);

    // Connect GM & Player WS
    const wsUrlBase = srv.url.replace('http', 'ws');
    const gmWs = await connectWs(`${wsUrlBase}/ws?room=${roomJson.roomCode}&token=${roomJson.gmToken}`);
    const p1Ws = await connectWs(`${wsUrlBase}/ws?room=${roomJson.roomCode}&token=${roomJson.seatCodes[heroId1]!}`);

    const gmState = await gmWs.waitFor((m) => m.type === 'state:full');
    const p1State = await p1Ws.waitFor((m) => m.type === 'state:full');

    // GM sees secrets & hidden monster; Player sees ZERO secrets, ZERO hidden monster, and bloodied hp===undefined
    expect(JSON.stringify(gmState)).toContain(canarySecret);
    expect(JSON.stringify(gmState)).toContain(hiddenMonsterName);

    const p1StateStr = JSON.stringify(p1State);
    expect(p1StateStr).not.toContain(canarySecret);
    expect(p1StateStr).not.toContain(hiddenMonsterName);
    const p1Enc = (p1State.state as { encounter: { combatants: Record<string, Record<string, unknown>> } }).encounter;
    expect(p1Enc.combatants[hiddenId!]).toBeUndefined();
    expect(p1Enc.combatants[bloodiedId!]?.hp).toBeUndefined();
    expect(p1Enc.combatants[bloodiedId!]?.maxHp).toBeUndefined();

    // Player trying co_dm:decide receives FORBIDDEN error
    p1Ws.ws.send(
      JSON.stringify({
        type: 'co_dm:decide',
        reqId: 'r_forbid',
        pendingId: 'codm_fake',
        decision: 'approve',
      }),
    );
    const forbidErr = await p1Ws.waitFor((m) => m.type === 'error' && m.reqId === 'r_forbid');
    expect(forbidErr.code).toBe('FORBIDDEN');

    // GM bogus co_dm:decide returns NOT_FOUND error idempotently
    gmWs.ws.send(
      JSON.stringify({
        type: 'co_dm:decide',
        reqId: 'r_bogus',
        pendingId: 'codm_nonexistent',
        decision: 'approve',
      }),
    );
    const bogusErr = await gmWs.waitFor((m) => m.type === 'error' && m.reqId === 'r_bogus');
    expect(bogusErr.code).toBe('NOT_FOUND');

    gmWs.ws.close();
    p1Ws.ws.close();
  });

  it('hardens /mcp Streamable HTTP (Origin, Bearer, Accept 406) & bridges live Co-DM edit/reject', async () => {
    const srv = await createChadwickServer({ port: 0, sqlitePath: makeTempDbPath() });
    ACTIVE_SERVERS.push(srv);

    const demoRes = await fetch(`${srv.url}/api/campaigns/demo`, { method: 'POST' });
    // Notice aiAutoApprove starts true on demo campaign unless toggled false; clear it here?
    // Wait: lines below test Co-DM queue when aiAutoApprove is false, so keep initial setup OR toggle via WS!
    const { id: campaignId } = (await demoRes.json()) as { id: string; campaign: Campaign };

    const roomRes = await fetch(`${srv.url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId }),
    });
    const room = (await roomRes.json()) as {
      roomCode: string;
      gmToken: string;
      mcpBearerToken: string;
      seatCodes: Record<string, string>;
    };

    // 1. Disallowed Origin rejected with 403 (DNS rebinding protection)
    const badOriginRes = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil-attacker.example',
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(badOriginRes.status).toBe(403);

    // 2. Missing/bad bearer rejected with 401
    const unauthRes = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(unauthRes.status).toBe(401);

    // 3. Missing text/event-stream in Accept rejected with 406
    const badAcceptRes = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Origin: `http://localhost:${srv.port}`,
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(badAcceptRes.status).toBe(406);

    // 4. Valid MCP Streamable HTTP session + immediate set_scene on demo campaign (`aiAutoApprove: true`) + live Co-DM edit/reject via GM WS
    const initRes = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest-http', version: '1.0.0' },
        },
      }),
    });
    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers.get('mcp-session-id');
    expect(sessionId).toBeTruthy();

    await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'Mcp-Session-Id': sessionId!,
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });

    const wsBase = srv.url.replace('http', 'ws');
    const gmWs = await connectWs(`${wsBase}/ws?room=${room.roomCode}&token=${room.gmToken}`);
    const heroId = Object.keys(room.seatCodes)[0]!;
    const pWs = await connectWs(`${wsBase}/ws?room=${room.roomCode}&token=${room.seatCodes[heroId]!}`);
    await gmWs.waitFor((m) => m.type === 'state:full');
    await pWs.waitFor((m) => m.type === 'state:full');

    // Default demo aiAutoApprove is true -> manage_scene_and_space succeeds immediately without hanging
    const sceneRes = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'Mcp-Session-Id': sessionId!,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'manage_scene_and_space',
          arguments: { action: 'set_scene', title: 'Soot-Stained Hearth', mood: 'tense' },
        },
      }),
    });
    expect(sceneRes.status).toBe(200);
    expect(await sceneRes.text()).toContain('Soot-Stained Hearth');

    // Toggle Co-DM review mode on via GM WS `update_settings` and verify `reqId` + `campaign` on `state:patch`
    gmWs.ws.send(
      JSON.stringify({
        type: 'command',
        reqId: 'codm-toggle-off',
        command: { name: 'update_settings', args: { aiAutoApprove: false } },
      }),
    );
    const togglePatch = await gmWs.waitFor((m) => m.type === 'state:patch' && m.reqId === 'codm-toggle-off');
    expect((togglePatch.campaign as { settings?: { aiAutoApprove?: boolean } })?.settings?.aiAutoApprove).toBe(false);

    // Call narrate over /mcp -> pauses for Co-DM decision
    const pendingCallPromise = fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'Mcp-Session-Id': sessionId!,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'narrate',
          arguments: { speaker: 'GM', text: 'Unapproved draft text' },
        },
      }),
    });

    const queueMsg = await gmWs.waitFor(
      (m) => m.type === 'co_dm:queue' && Array.isArray(m.pending) && m.pending.length >= 1,
    );
    const pendingId = String(queueMsg.pendingId);

    // Player must NEVER receive co_dm:queue
    expect(pWs.messages.some((m) => m.type === 'co_dm:queue')).toBe(false);

    // GM edits and approves
    gmWs.ws.send(
      JSON.stringify({
        type: 'co_dm:decide',
        reqId: 'dec_1',
        pendingId,
        decision: 'edit',
        editedArgs: { speaker: 'GM', text: 'GM-approved narration', mood: 'tense', visibility: 'party' },
      }),
    );

    const [callRes, dialogueFrame] = await Promise.all([
      pendingCallPromise,
      pWs.waitFor((m) => m.type === 'cinema:dialogue' && typeof m.text === 'string' && m.text.includes('GM-approved narration')),
    ]);
    expect(callRes.status).toBe(200);
    const callText = await callRes.text();
    expect(callText).toContain('GM-approved narration');
    expect(dialogueFrame.text).toBe('GM-approved narration');

    // Duplicate co_dm:decide on same pendingId emits NOT_FOUND error
    gmWs.ws.send(
      JSON.stringify({
        type: 'co_dm:decide',
        reqId: 'dec_dup',
        pendingId,
        decision: 'approve',
      }),
    );
    const dupErr = await gmWs.waitFor((m) => m.type === 'error' && m.reqId === 'dec_dup');
    expect(dupErr.code).toBe('NOT_FOUND');

    // DELETE /mcp terminates session cleanly
    const delRes = await fetch(`${srv.url}/mcp`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        'Mcp-Session-Id': sessionId!,
      },
    });
    expect([200, 204]).toContain(delRes.status);

    gmWs.ws.close();
    pWs.ws.close();
  });

  it('degrades gracefully when cloudflared is missing and cleans up mock cloudflared PID with zero orphans', async () => {
    // Missing binary
    const srvMissing = await createChadwickServer({
      port: 0,
      sqlitePath: makeTempDbPath(),
      cloudflaredBin: path.join(os.tmpdir(), 'definitely-missing-cloudflared-bin-xyz'),
    });
    ACTIVE_SERVERS.push(srvMissing);

    const missingStart = (await (
      await fetch(`${srvMissing.url}/api/tunnel/start`, { method: 'POST' })
    ).json()) as { state: string; available: boolean; lanUrls: string[]; installHint: string };
    expect(missingStart.state).toBe('unavailable');
    expect(missingStart.available).toBe(false);
    expect(Array.isArray(missingStart.lanUrls)).toBe(true);
    expect(typeof missingStart.installHint).toBe('string');

    // Mock binary lifecycle + zero-orphan teardown
    const mockDir = makeTempDir('chadwick-mock-cf-');
    const pidFile = path.join(mockDir, 'cf.pid');
    const mockBin = createMockCloudflaredScript(mockDir, pidFile);

    const srvMock = await createChadwickServer({
      port: 0,
      sqlitePath: makeTempDbPath(),
      cloudflaredBin: mockBin,
    });
    ACTIVE_SERVERS.push(srvMock);

    const demo = (await (await fetch(`${srvMock.url}/api/campaigns/demo`, { method: 'POST' })).json()) as { id: string };
    const room = (await (
      await fetch(`${srvMock.url}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: demo.id }),
      })
    ).json()) as { gmToken: string };

    const startRes = (await (
      await fetch(`${srvMock.url}/api/tunnel/start`, { method: 'POST' })
    ).json()) as { state: string; url: string };
    expect(startRes.state).toBe('active');
    expect(startRes.url).toBe('https://mock-chadwick-table.trycloudflare.com');

    // /api/mcp/config reflects active tunnel public URL!
    const cfg = (await (
      await fetch(`${srvMock.url}/api/mcp/config`, {
        headers: { Authorization: `Bearer ${room.gmToken}` },
      })
    ).json()) as { mcpUrl: string };
    expect(cfg.mcpUrl).toBe('https://mock-chadwick-table.trycloudflare.com/mcp');

    const fs = await import('node:fs');
    const childPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    expect(childPid).toBeGreaterThan(0);

    const stopRes = (await (
      await fetch(`${srvMock.url}/api/tunnel/stop`, { method: 'POST' })
    ).json()) as { state: string };
    expect(stopRes.state).toBe('stopped');

    await new Promise((r) => setTimeout(r, 300));
    expect(isPidAlive(childPid)).toBe(false);
  }, 20_000);

  it('supports public room UI aliases, seatCode join, heroId claim, importRawText join, and 403/404/400 guards', async () => {
    const srv = await createChadwickServer({ port: 0, sqlitePath: makeTempDbPath() });
    ACTIVE_SERVERS.push(srv);

    const demoRes = await fetch(`${srv.url}/api/campaigns/demo`, { method: 'POST' });
    expect(demoRes.status).toBe(201);
    const { id: campaignId, campaign } = (await demoRes.json()) as { id: string; campaign: Campaign };
    const heroIds = Object.keys(campaign.party);
    expect(heroIds.length).toBeGreaterThanOrEqual(2);

    const roomRes = await fetch(`${srv.url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId }),
    });
    expect(roomRes.status).toBe(201);
    const room = (await roomRes.json()) as {
      roomCode: string;
      gmToken: string;
      seatCodes: Record<string, string>;
      inviteUrl: string;
      campaignName: string;
      party: Array<{ id: string; name: string; classLabel: string; level: number; claimed: boolean; portrait: string | null }>;
    };

    expect(room.inviteUrl).toContain(`/join/${room.roomCode}`);
    expect(room.campaignName).toBe(campaign.name);
    expect(room.party.length).toBe(heroIds.length);
    expect(room.party.every((p) => p.claimed === false)).toBe(true);

    // Public room payload exposes UI aliases without secrets
    const pubRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}`);
    expect(pubRes.status).toBe(200);
    const pub = (await pubRes.json()) as Record<string, unknown>;
    expect(pub.inviteUrl).toBe(room.inviteUrl);
    expect(pub.campaignName).toBe(campaign.name);
    expect(Array.isArray(pub.party)).toBe(true);
    expect(pub.gmToken).toBeUndefined();
    expect(pub.mcpBearerToken).toBeUndefined();
    expect(pub.seatCodes).toBeUndefined();
    expect(pub.playerSeats).toBeUndefined();
    expect(pub.playerUrls).toBeUndefined();
    expect(pub.gmUrl).toBeUndefined();

    // 1. Join by { playerName, heroId } WITHOUT seatCode
    const hero1 = heroIds[0]!;
    const claimRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Alice', heroId: hero1 }),
    });
    expect(claimRes.status).toBe(200);
    const claimJson = (await claimRes.json()) as {
      ok: boolean;
      role: string;
      heroId: string;
      seatCode: string;
      token: string;
      wsUrl: string;
      campaign: Record<string, unknown>;
    };
    expect(claimJson.ok).toBe(true);
    expect(claimJson.role).toBe('player');
    expect(claimJson.heroId).toBe(hero1);
    expect(claimJson.seatCode).toBe(room.seatCodes[hero1]);
    expect(claimJson.token).toBe(claimJson.seatCode);
    expect(claimJson.wsUrl).toContain(`/ws?room=${room.roomCode}&token=${claimJson.seatCode}`);
    expect(claimJson.campaign).toBeTruthy();

    // Public party shows hero1 claimed
    const pubAfterClaim = (await (await fetch(`${srv.url}/api/rooms/${room.roomCode}`)).json()) as {
      party: Array<{ id: string; claimed: boolean }>;
    };
    expect(pubAfterClaim.party.find((p) => p.id === hero1)?.claimed).toBe(true);

    // 2. Join by existing seatCode still succeeds and updates playerName
    const hero2 = heroIds[1]!;
    const seatJoinRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seatCode: room.seatCodes[hero2], playerName: 'Bob' }),
    });
    expect(seatJoinRes.status).toBe(200);
    const seatJoinJson = (await seatJoinRes.json()) as {
      ok: boolean;
      heroId: string;
      seatCode: string;
      wsUrl: string;
    };
    expect(seatJoinJson.ok).toBe(true);
    expect(seatJoinJson.heroId).toBe(hero2);
    expect(seatJoinJson.seatCode).toBe(room.seatCodes[hero2]);
    expect(seatJoinJson.wsUrl).toContain(`token=${room.seatCodes[hero2]}`);

    const seatsInDb = await srv.repo.listSeats(room.roomCode);
    const hero2Seat = seatsInDb.find((s) => s.heroId === hero2);
    expect(hero2Seat?.playerName).toBe('Bob');
    expect(hero2Seat?.claimedAt).toBeTypeOf('number');

    // 3. Invalid explicit seatCode (and GM token used as seatCode) still return 403
    const badSeatRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seatCode: 'seat_bogus_999' }),
    });
    expect(badSeatRes.status).toBe(403);

    const gmAsSeatRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seatCode: room.gmToken }),
    });
    expect(gmAsSeatRes.status).toBe(403);

    // 4. Unknown heroId returns 404
    const unknownHeroRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Charlie', heroId: 'hero-does-not-exist' }),
    });
    expect(unknownHeroRes.status).toBe(404);

    // 5. Claim remaining unclaimed party heroes by omitting heroId & seatCode, then 400 when none remain
    for (let i = 2; i < heroIds.length; i++) {
      const autoClaimRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName: `Auto ${i}` }),
      });
      expect(autoClaimRes.status).toBe(200);
    }

    const noneLeftRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Latecomer' }),
    });
    expect(noneLeftRes.status).toBe(400);

    // 6. Join with importRawText (without seatCode) adds hero to party & creates a valid WS seat
    const importJoinRes = await fetch(`${srv.url}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'Dana',
        importRawText: 'Lyra\nLevel 5 Elf Ranger\nSTR 10 DEX 18 CON 14 INT 12 WIS 16 CHA 10\nHP 42/42 AC 16',
      }),
    });
    expect(importJoinRes.status).toBe(200);
    const importJoinJson = (await importJoinRes.json()) as {
      ok: boolean;
      heroId: string;
      seatCode: string;
      wsUrl: string;
      campaign: { party: Record<string, { name: string }> };
    };
    expect(importJoinJson.ok).toBe(true);
    expect(importJoinJson.seatCode).toMatch(/^seat_/);
    expect(importJoinJson.campaign.party[importJoinJson.heroId]?.name).toContain('Lyra');

    const importedWs = await connectWs(importJoinJson.wsUrl);
    const importedState = await importedWs.waitFor((m) => m.type === 'state:full');
    expect(importedState.heroId).toBe(importJoinJson.heroId);
    importedWs.ws.close();
  });

  it('routes player WS prompt:respond with responderHeroId, action (pass/reaction), and command payload cleanly', async () => {
    const srv = await createChadwickServer({ port: 0, sqlitePath: makeTempDbPath() });
    ACTIVE_SERVERS.push(srv);

    const demoRes = await fetch(`${srv.url}/api/campaigns/demo`, { method: 'POST' });
    const { id: campaignId, campaign } = (await demoRes.json()) as { id: string; campaign: Campaign };
    const heroIds = Object.keys(campaign.party);
    const heroA = heroIds[0]!;
    const heroB = heroIds[1]!;

    const roomRes = await fetch(`${srv.url}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId }),
    });
    const room = (await roomRes.json()) as {
      roomCode: string;
      gmToken: string;
      mcpBearerToken: string;
      seatCodes: Record<string, string>;
    };

    const wsBase = srv.url.replace('http', 'ws');
    const heroAWs = await connectWs(`${wsBase}/ws?room=${room.roomCode}&token=${room.seatCodes[heroA]!}`);
    const heroBWs = await connectWs(`${wsBase}/ws?room=${room.roomCode}&token=${room.seatCodes[heroB]!}`);
    await heroAWs.waitFor((m) => m.type === 'state:full');
    await heroBWs.waitFor((m) => m.type === 'state:full');

    const initRes = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'prompt-test', version: '1.0.0' },
        },
      }),
    });
    const sid = initRes.headers.get('mcp-session-id')!;
    await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${room.mcpBearerToken}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'Mcp-Session-Id': sid,
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });

    const pushPrompt = async (rpcId: number) => {
      const res = await fetch(`${srv.url}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${room.mcpBearerToken}`,
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
          'Mcp-Session-Id': sid,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: rpcId,
          method: 'tools/call',
          params: {
            name: 'resolve_attack_or_check',
            arguments: {
              mode: 'push_attack_prompt',
              targetId: heroA,
              attackName: 'Crossbow Bolt',
              attackRoll: 16,
              toHitBonus: 4,
              damageFormula: '1d8+2',
            },
          },
        }),
      });
      expect(res.status).toBe(200);
    };

    // 1. Push prompt #1 -> Hero B cannot respond for Hero A, Hero A passes cleanly via tableClient shape (`action: 'pass'`)
    await pushPrompt(2);
    const pushed1 = await heroAWs.waitFor((m) => m.type === 'prompt:push');
    const prompt1Id = (pushed1.prompt as { id: string }).id;

    heroBWs.ws.send(
      JSON.stringify({
        type: 'prompt:respond',
        reqId: 'cross_forbid',
        promptId: prompt1Id,
        responderHeroId: heroA,
        action: 'pass',
      }),
    );
    const crossErr = await heroBWs.waitFor((m) => m.type === 'error' && m.reqId === 'cross_forbid');
    expect(String(crossErr.message).toLowerCase()).toContain('forbidden');

    heroAWs.ws.send(
      JSON.stringify({
        type: 'prompt:respond',
        reqId: 'heroA_pass',
        promptId: prompt1Id,
        responderHeroId: heroA,
        action: 'pass',
      }),
    );
    const passAck = await heroAWs.waitFor((m) => m.type === 'ack' && m.reqId === 'heroA_pass');
    expect(passAck.type).toBe('ack');

    // 2. Push prompt #2 -> matching eligible hero responds using `command` wrapper (`tableClient.svelte.ts` shape)
    await pushPrompt(3);
    const pushed2 = await heroAWs.waitFor((m) => m.type === 'prompt:push' && (m.prompt as { id: string }).id !== prompt1Id);
    const prompt2 = pushed2.prompt as {
      id: string;
      eligibleReactions: Array<{ reactionId: string; heroId?: string }>;
    };
    const elig = prompt2.eligibleReactions[0];
    const responderHero = elig?.heroId && elig.heroId === heroB ? heroB : heroA;
    const responderClient = responderHero === heroB ? heroBWs : heroAWs;

    responderClient.ws.send(
      JSON.stringify({
        type: 'prompt:respond',
        reqId: 'hero_cmd_wrap',
        responderHeroId: responderHero,
        action: elig ? 'reaction' : 'pass',
        command: {
          type: 'prompt:respond',
          promptId: prompt2.id,
          responderHeroId: responderHero,
          action: elig ? 'reaction' : 'pass',
          ...(elig?.reactionId ? { reactionId: elig.reactionId } : {}),
        },
      }),
    );
    const cmdAck = await responderClient.waitFor((m) => m.type === 'ack' && m.reqId === 'hero_cmd_wrap');
    expect(cmdAck.type).toBe('ack');

    heroAWs.ws.close();
    heroBWs.ws.close();
  });
});
