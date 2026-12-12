/**
 * High-Signal Host Verification (B1, B2, B7, B11, Autopilot, SQLite WAL+FTS5, Zero-Leak Security).
 */

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { CommandResult, HostMessage, PlaceSummary } from '@table/engine';
import { SessionHost, startHostHttpServer } from '../src';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('@table/host SQLite persistence, B1/B2 frames, B7 places, autopilot, and zero-leak security', () => {
  it('persists campaign state, world memory, and local 5etools import across full DB restart', async () => {
    const workDir = makeTempDir('solo-host-db-');
    const dbPath = join(workDir, 'table.sqlite');
    const fiveEDir = join(workDir, '5etools-sample');
    mkdirSync(join(fiveEDir, 'class'), { recursive: true });
    writeFileSync(
      join(fiveEDir, 'class', 'class-paladin.json'),
      JSON.stringify({
        class: [{ name: 'Paladin', source: 'PHB', hd: { number: 1, faces: 10 }, proficiency: ['wis', 'cha'] }],
        classFeature: [
          {
            name: 'Divine Smite',
            source: 'PHB',
            className: 'Paladin',
            classSource: 'PHB',
            level: 2,
            entries: ['Expend a spell slot to deal extra {@damage 2d8} radiant damage to the target.'],
          },
        ],
      }),
    );

    const host1 = new SessionHost({ dbPath, seedSrd: false });
    expect(host1.db.getJournalMode()).toBe('wal');

    host1.setScene({
      placeId: 'watch-hill',
      title: 'Watch Hill Overlook',
      vibe: 'day',
      narration: 'Warm wind bends the tall ryegrass under the watchtower.',
      zones: [
        { id: 'hill-crest', name: 'Hill Crest', elevation: 15, stand: 'crest' },
        { id: 'road-bend', name: 'Road Bend', elevation: 0, stand: 'road' },
      ],
    });
    host1.upsertMemory({
      id: 'secret-ambush-plan',
      kind: 'secret',
      title: 'Red-Sash Tunnel',
      visibility: 'gm',
      tags: ['tunnel', 'ambush'],
      body: 'XYLOPHONE_SECRET_987 hidden smuggling tunnel beneath Watch Hill.',
      data: {},
    });

    const imp = host1.importFiveEToolsDir(fiveEDir, { packId: 'local-paladin-pack' });
    expect(imp.ok).toBe(true);
    expect(imp.importedCount).toBeGreaterThanOrEqual(1);
    host1.close();

    const host2 = new SessionHost({ dbPath, seedSrd: false });
    const view = host2.getPlayerView();
    expect(view.placeId).toBe('watch-hill');
    expect(view.place).toBe('Watch Hill Overlook');
    expect(view.vibe).toBe('day');

    const hits = host2.searchCompendium({ query: 'Divine Smite', kind: 'class' });
    expect(hits.some((h) => h.name === 'Paladin')).toBe(true);

    expect(host2.searchMemory({ query: 'XYLOPHONE_SECRET_987', includeGmSecrets: false })).toHaveLength(0);
    expect(host2.searchMemory({ query: 'XYLOPHONE_SECRET_987', includeGmSecrets: true })).toHaveLength(1);
    host2.close();
  });

  it('delivers B1/B2 frames once over WS, serves GET /api/places, blocks traversal, and runs seeded autopilot', async () => {
    const workDir = makeTempDir('solo-host-http-');
    const placesDir = join(workDir, 'places');
    mkdirSync(join(placesDir, 'watch-hill'), { recursive: true });
    writeFileSync(
      join(placesDir, 'watch-hill', 'place.json'),
      JSON.stringify({
        id: 'watch-hill',
        title: 'Watch Hill Custom',
        line: 'Breezy ridge.',
        stands: { ridge: { line: [0.2, 0.7, 0.8, 0.7], scale: 1 } },
        vibes: ['day', 'dusk'],
      }),
    );
    writeFileSync(join(workDir, 'outside-secret.txt'), 'TOP_SECRET_FILE');

    const host = new SessionHost({ dbPath: ':memory:', seedSrd: false, userPlacesDir: placesDir });
    host.upsertMemory({
      id: 'gm-only-note',
      kind: 'secret',
      title: 'Private DM Note',
      visibility: 'gm',
      tags: ['secret'],
      body: 'OBSIDIAN_GM_ORACLE_442',
      data: {},
    });

    const server = await startHostHttpServer(host, { port: 0, userPlacesDir: placesDir });

    try {
      // B7: GET /api/places discovers disk manifest + built-ins
      const placesRes = await fetch(`${server.url}/api/places`);
      expect(placesRes.status).toBe(200);
      const places = (await placesRes.json()) as PlaceSummary[];
      const customWatch = places.find((p) => p.id === 'watch-hill');
      expect(customWatch?.title).toBe('Watch Hill Custom');
      expect(customWatch?.stands).toEqual(['ridge']);

      // B11: GET /api/campaigns returns active campaign list
      const campRes = await fetch(`${server.url}/api/campaigns`);
      expect(campRes.status).toBe(200);
      const campJson = (await campRes.json()) as { campaigns: unknown[] };
      expect(campJson.campaigns.length).toBeGreaterThanOrEqual(1);

      // Zero GM leak on /api/state and /api/memory/search
      expect(await (await fetch(`${server.url}/api/state`)).text()).not.toContain('OBSIDIAN_GM_ORACLE_442');
      const memJson = (await (await fetch(`${server.url}/api/memory/search?q=OBSIDIAN_GM_ORACLE_442`)).json()) as { entries: unknown[] };
      expect(memJson.entries).toHaveLength(0);

      // Asset path traversal blocked
      expect((await fetch(`${server.url}/api/assets/watch-hill/place.json`)).status).toBe(200);
      expect((await fetch(`${server.url}/api/assets/..%2Foutside-secret.txt`)).status).toBe(404);

      // B1 & B2: POST /api/command returns ONLY { ok: true, seq }; frames arrive ONCE on WS /ws
      const received: HostMessage[] = [];
      const ws = new WebSocket(server.wsUrl);
      await new Promise<void>((resolveWs, rejectWs) => {
        ws.once('error', rejectWs);
        ws.on('message', async (data) => {
          const msg = JSON.parse(String(data)) as HostMessage;
          received.push(msg);
          if (received.length === 1) {
            const cmdRes = await fetch(`${server.url}/api/command`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ t: 'say_action', text: 'I check the rafters.' }),
            });
            const ack = (await cmdRes.json()) as CommandResult;
            expect(ack.ok).toBe(true);
            if (ack.ok) expect(ack.seq).toBeGreaterThan(0);
            expect('beats' in ack).toBe(false); // B2: no duplicate beats on POST ack!
          } else if (received.length >= 2) {
            resolveWs();
          }
        });
      });
      ws.close();

      expect(received[0]!.type).toBe('snapshot');
      expect(received[1]!.type).toBe('frames');
      if (received[1]!.type === 'frames') {
        expect(received[1]!.frames[0]!.seq).toBeGreaterThan(0);
        expect(received[1]!.frames[0]!.patch).toBeDefined();
      }
      expect(JSON.stringify(received)).not.toContain('OBSIDIAN_GM_ORACLE_442');

      // Seeded autopilot executes non-hero turns cleanly when no MCP AI DM is attached
      const steps = await host.runAutopilot();
      expect(steps).toBeGreaterThanOrEqual(0);
    } finally {
      await server.close();
      host.close();
    }
  });
});
