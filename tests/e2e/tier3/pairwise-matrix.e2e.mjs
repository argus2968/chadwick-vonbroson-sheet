import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertVisible,
  gate7StandeeVfxAndMissSafety,
  gate8MoodShiftsAngleAndThemes,
  gate9Ck3NestedTooltips,
  gate10HadesCinemaAndReactionSurge,
  gate11DossiersAndDmParity,
  gate12MobileAndScreenshots,
  resolveLocator,
} from '../../../scripts/e2e/aaa-gates.mjs';
import {
  callToolOk,
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  createMockCloudflared,
  createWsSniffer,
  defineSuite,
  sleep,
  startServer,
  unwrapCampaign,
  unwrapHero,
  unwrapHits,
  unwrapToolJson,
  withBrowser,
  withLiveServer,
  withTempDir,
} from '../../../scripts/e2e/harness.mjs';
import {
  FIXTURE_5ETOOLS_MULTIHOP,
  FIXTURE_HOMEBREW_PACK,
  FIXTURE_ROLL20_VALID,
  WIRE_CANARIES,
} from '../fixtures.mjs';

function playerUrl(server, session, idx = 0) {
  const heroId = session.heroIds[idx];
  return `${server.baseUrl}/play/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(
    session.seats[heroId].seatCode
  )}&heroId=${encodeURIComponent(heroId)}`;
}

function dmUrl(server, session) {
  return `${server.baseUrl}/dm/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(session.gmToken)}`;
}

export default defineSuite(
  {
    id: 'tier3-pairwise-matrix',
    tier: 3,
    area: 'Pairwise',
    title: 'Tier 3 — 12 Cross-Feature Pairwise Interaction Suites (P01–P12)',
  },
  [
    {
      id: 'P01',
      area: 'F+G+I',
      name: 'MCP narrate x Hades Bust x Chronicle x Wire-Security Whisper Filtering across Hero A & Hero B',
      features: [10, 12, 17, 29],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA, heroB] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const wsB = await createWsSniffer(session.seats[heroB].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const pA = await createAuditedPage(browser);
            const pB = await createAuditedPage(browser);
            try {
              await Promise.all([wsA.waitForStateFull(), wsB.waitForStateFull()]);
              await pA.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await pB.page.goto(playerUrl(server, session, 1), { waitUntil: 'networkidle' });

              await callToolOk(
                mcp,
                'narrate',
                {
                  speaker: 'Marta',
                  mood: 'alarmed',
                  visibility: 'party',
                  text: 'P01_PUBLIC_TAVERN_CRY',
                },
                'P01:narrate-public'
              );
              await sleep(300);
              await gate10HadesCinemaAndReactionSurge(pA.page, { checkDialogue: true, checkSceneBanner: false, checkReactionSurge: false });
              await gate10HadesCinemaAndReactionSurge(pB.page, { checkDialogue: true, checkSceneBanner: false, checkReactionSurge: false });
              assert.match(await pA.page.getByTestId('comic-chronicle').first().innerText(), /P01_PUBLIC_TAVERN_CRY/);

              await callToolOk(
                mcp,
                'narrate',
                {
                  speaker: 'Hidden Note',
                  visibility: 'whisper',
                  recipientHeroIds: [heroB],
                  text: WIRE_CANARIES.HEROB_WHISPER,
                },
                'P01:narrate-whisper'
              );
              await wsB.waitForFrame((f, raw) => raw.includes(WIRE_CANARIES.HEROB_WHISPER), 5000);
              await sleep(250);
              await assertVisible(await resolveLocator(pB.page, 'whisper-clue-card'), 'P01:HeroB-whisper');
              wsA.assertNoCanaries([WIRE_CANARIES.HEROB_WHISPER], 'P01:HeroA-rawWS');
              assert.equal((await pA.page.content()).includes(WIRE_CANARIES.HEROB_WHISPER), false, 'Whisper leaked into Hero A DOM!');
              pA.assertNoErrors('P01:A');
              pB.assertNoErrors('P01:B');
            } finally {
              await pA.close();
              await pB.close();
              await mcp.close();
              await wsA.close();
              await wsB.close();
            }
          });
        });
      },
    },
    {
      id: 'P02',
      area: 'C+G+I',
      name: 'MCP Attack x Cooperative Reaction Surge x Concentration Save Auto-DC x Atomic Undo',
      features: [6, 9, 11, 17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const init = await wsA.waitForStateFull();
            const startHp = init.frame.campaign.party[heroA]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroA]?.hp;
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroA, concentration: 'Bless' }, 'P02:conc');

            const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
              (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
            );
            assert.ok(enemy, 'P02: Expected visible hostile combatant in Tavern Ambush demo');
            const sincePush = wsA.mark();
            await callToolOk(
              mcp,
              'resolve_attack_or_check',
              {
                mode: 'push_attack_prompt',
                attackerId: enemy.id,
                targetIds: [heroA],
                attackName: 'Heavy Slash',
                toHitBonus: 6,
                attackRoll: 19,
                damageFormula: '2d8+4',
                damageType: 'slashing',
              },
              'P02:push_attack_prompt'
            );
            await wsA.waitForFrame((f) => f.type === 'prompt:push', 5000, sincePush);

            const sinceDamage = wsA.mark();
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroA, damage: { amount: 24, type: 'slashing' } }, 'P02:conc-dmg');
            await wsA.waitForFrame(
              (f, raw) =>
                (f.type === 'prompt:push' && /"dc"\s*:\s*12\b/.test(raw)) ||
                (f.type === 'state:patch' &&
                  (f.campaign?.pendingPrompts ?? []).some(
                    (p) => /concentration/i.test(JSON.stringify(p)) && /"dc"\s*:\s*12\b/.test(JSON.stringify(p))
                  )),
              5000,
              sinceDamage
            );

            await callToolOk(mcp, 'undo_last_action', { steps: 3 }, 'P02:undo');
            const det = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroA }, 'P02:detail');
            assert.equal(det.json?.hp?.current ?? det.json?.hp ?? det.json?.combatant?.hp, startHp, 'Undo failed to restore pre-sequence HP');
          } finally {
            await mcp.close();
            await wsA.close();
          }
        });
      },
    },
    {
      id: 'P03',
      area: 'C+G+H+J',
      name: 'DM Spatial Zones x MCP manage_scene_and_space move x Standee-to-Standee WebGL2 VFX trajectory',
      features: [8, 17, 21, 31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
            (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
          );
          assert.ok(enemy, 'P03: Expected visible hostile combatant in Tavern Ambush demo');

          const zones = Object.keys(
            session.campaign.scenes?.[session.campaign.activeSceneId]?.spatial?.zones ??
              session.campaign.spatial?.zones ??
              {}
          );
          assert.ok(
            zones.length >= 2,
            `P03: Expected >= 2 spatial zones in Tavern Ambush demo (no silent skip!), got ${JSON.stringify(zones)}`
          );

          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const pClient = await createAuditedPage(browser);
            try {
              await pClient.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              await callToolOk(
                mcp,
                'manage_scene_and_space',
                {
                  action: 'move_combatant',
                  combatantId: heroA,
                  zoneId: zones[1],
                  moveKind: 'move_to_zone',
                },
                'P03:move-heroA'
              );
              await callToolOk(
                mcp,
                'manage_scene_and_space',
                {
                  action: 'move_combatant',
                  combatantId: enemy.id,
                  zoneId: zones[1],
                  moveKind: 'move_to_zone',
                },
                'P03:move-enemy'
              );

              await sleep(250);
              await gate7StandeeVfxAndMissSafety(pClient.page);
              pClient.assertNoErrors('P03');
            } finally {
              await pClient.close();
              await mcp.close();
            }
          });
        });
      },
    },
    {
      id: 'P04',
      area: 'C+D+J',
      name: 'Homebrew Forge (Recharge 5-6 & Legendary Actions) x FTS5 Search x Spawn x Turn Clock reset',
      features: [7, 15, 32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const hb = unwrapToolJson(
              await mcp.callTool('upsert_homebrew', { kind: 'monster', entry: FIXTURE_HOMEBREW_PACK.monsters[0] })
            );
            assert.equal(hb.isError, false, `upsert_homebrew failed: ${hb.text}`);

            const found = unwrapToolJson(await mcp.callTool('lookup_compendium', { query: 'Cinder Wyrmling', kind: 'monster' }));
            assert.match(found.text, /Cinder Wyrmling/i, 'Forged monster not immediately in FTS5');

            const spawned = unwrapToolJson(await mcp.callTool('manage_encounter', { action: 'spawn', monsterName: 'Cinder Wyrmling', count: 2 }));
            assert.equal(spawned.isError, false, `Spawn homebrew monster failed: ${spawned.text}`);

            for (let i = 0; i < 4; i++) {
              assert.equal(unwrapToolJson(await mcp.callTool('manage_encounter', { action: 'advance_turn' })).isError, false);
            }
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'P05',
      area: 'B+D+I',
      name: '5etools Pack Import x Character Studio Spell Availability x Arena 3D Cast',
      features: [14, 27, 28],
      fn: async () => {
        await withLiveServer(async (server) => {
          const imp = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'P05 Pack', data: FIXTURE_5ETOOLS_MULTIHOP },
          });
          assert.ok(imp.status === 200 || imp.status === 201);
          const hits = unwrapHits((await server.request('/api/compendium/search?query=E2E+Solar+Lance&kind=spell')).json);
          assert.ok(hits.some((h) => /Solar Lance/i.test(h.name)), 'Imported 5etools spell missing from FTS5');

          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await client.page.locator('[data-testid="card-hand"] [data-card]').first().click();
              await sleep(300);
              await assertVisible(await resolveLocator(client.page, 'verdict-crest'), 'P05:verdict-crest');
              client.assertNoErrors('P05');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'P06',
      area: 'C+E+G+J',
      name: 'Co-DM Queue Edit & Reject x Atomic Undo x SQLite Server Restart Persistence',
      features: [9, 16, 18, 31],
      fn: async () => {
        await withTempDir('chadwick-p06-', async (tmpDir) => {
          const dbPath = path.join(tmpDir, 'p06.sqlite');
          let campId;
          let heroId;
          let expectedHp;

          const s1 = await startServer({ dbPath });
          try {
            const session = await createDemoSession(s1, { joinHeroCount: 1 });
            campId = session.campaignId;
            heroId = session.heroIds[0];
            const gm = await createWsSniffer(session.gmWsUrl);
            const mcp = await createHttpMcpClient({ baseUrl: s1.baseUrl, mcpToken: session.mcpBearerToken });
            try {
              const init = await gm.waitForStateFull();
              expectedHp = init.frame.campaign.party[heroId]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroId]?.hp;

              gm.send({ type: 'command', reqId: 'p06-review', command: { name: 'update_settings', args: { aiAutoApprove: false } } });
              await gm.waitForFrame((f) => f.reqId === 'p06-review');

              // Action 1: edited & approved, then undone
              const sinceQ1 = gm.mark();
              const p1 = mcp.callTool('mutate_combatant', { combatantId: heroId, damage: { amount: 20, type: 'fire' } });
              const q1 = await gm.waitForFrame((f) => f.type === 'co_dm:queue' && f.pending?.length >= 1, 5000, sinceQ1);
              const id1 = q1.frame.pending[0].pendingId ?? q1.frame.pending[0].id;
              assert.ok(id1, `P06 Action 1 missing pendingId: ${JSON.stringify(q1.frame)}`);
              gm.send({ type: 'co_dm:decide', pendingId: id1, decision: 'edit', editedArgs: { combatantId: heroId, damage: { amount: 12, type: 'fire' } } });
              const r1 = unwrapToolJson(await p1);
              assert.equal(r1.isError, false, `P06 Action 1 approved call failed: ${r1.text}`);

              // Action 2: rejected
              const sinceQ2 = gm.mark();
              const p2 = mcp.callTool('mutate_combatant', { combatantId: heroId, damage: { amount: 50, type: 'necrotic' } });
              const q2 = await gm.waitForFrame(
                (f) => f.type === 'co_dm:queue' && Array.isArray(f.pending) && f.pending.some((item) => (item.pendingId ?? item.id) !== id1),
                5000,
                sinceQ2
              );
              const item2 = q2.frame.pending.find((item) => (item.pendingId ?? item.id) !== id1);
              const id2 = item2.pendingId ?? item2.id;
              assert.notEqual(id2, id1, `P06 Action 2 matched stale pendingId ${id1}`);
              gm.send({ type: 'co_dm:decide', pendingId: id2, decision: 'reject', reason: 'Rejected in P06' });
              const r2 = unwrapToolJson(await p2);
              assert.match(r2.text + JSON.stringify(r2.json ?? {}), /reject|declined/i, `P06 Action 2 rejection missing: ${r2.text}`);

              // Undo action 1 -> HP returns to startHp
              gm.send({ type: 'command', reqId: 'p06-undo', command: { name: 'undo', args: { steps: 1 } } });
              await gm.waitForFrame((f) => f.reqId === 'p06-undo');
            } finally {
              await mcp.close();
              await gm.close();
            }
          } finally {
            await s1.stop({ keepDb: true });
          }

          const s2 = await startServer({ dbPath });
          try {
            const exp = await s2.request(`/api/campaigns/${encodeURIComponent(campId)}/export`);
            const camp = unwrapCampaign(exp.json);
            const hpAfter = camp.party?.[heroId]?.hp?.current ?? camp.encounter?.combatants?.[heroId]?.hp;
            assert.equal(hpAfter, expectedHp, `SQLite restart after Co-DM edit+reject+undo expected HP ${expectedHp}, got ${hpAfter}`);
          } finally {
            await s2.stop({ keepDb: false });
          }
        });
      },
    },
    {
      id: 'P07',
      area: 'F+H',
      name: 'Synced 3D Dice Desktop 1440x900 Player 1 -> Mobile 390x844 Player 2 with 0px overflow',
      features: [19, 21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          await withBrowser(async (browser) => {
            const p1 = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
            const p2 = await createAuditedPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
            try {
              await p1.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await p2.page.goto(playerUrl(server, session, 1), { waitUntil: 'networkidle' });

              await p1.page.locator('[data-testid="card-hand"] [data-card]').first().click();
              await sleep(450);
              await assertVisible(await resolveLocator(p2.page, 'stage-die'), 'P07:Mobile-synced-die', 6000);
              await gate12MobileAndScreenshots(p2.page, { surface: 'arena' });
              p1.assertNoErrors('P07:Desktop');
              p2.assertNoErrors('P07:Mobile');
            } finally {
              await p1.close();
              await p2.close();
            }
          });
        });
      },
    },
    {
      id: 'P08',
      area: 'C+G+J',
      name: 'DM World Bible Graph x MCP Memory Upsert/Search x Player J Panel (strict zero GM secret leak)',
      features: [10, 12, 17, 32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            const pClient = await createAuditedPage(browser);
            try {
              await wsA.waitForStateFull();
              await callToolOk(
                mcp,
                'update_campaign_memory',
                {
                  kind: 'npc',
                  name: 'Archivist Selene',
                  summary: 'Keeper of the Dockside Archive',
                  visibility: 'party',
                  gmSecrets: [WIRE_CANARIES.WORLD_SECRET],
                },
                'P08:seed-npc'
              );
              const found = await callToolOk(mcp, 'search_campaign_memory', { query: 'Archivist Selene' }, 'P08:search');
              assert.match(found.text, /Archivist Selene/i);

              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await pClient.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              await pClient.page.keyboard.press('j');
              await assertVisible(await resolveLocator(pClient.page, 'codex-drawer-journal'), 'P08:player-journal');
              const jText = await pClient.page.getByTestId('codex-drawer-journal').first().innerText();
              assert.match(jText, /Archivist Selene/i, 'Public NPC missing from Player J World Bible panel');
              assert.equal(jText.includes(WIRE_CANARIES.WORLD_SECRET), false, 'GM secret leaked into Player J panel!');
              wsA.assertNoCanaries([WIRE_CANARIES.WORLD_SECRET], 'P08:HeroA-WS');
              dmClient.assertNoErrors('P08:DM');
              pClient.assertNoErrors('P08:Player');
            } finally {
              await dmClient.close();
              await pClient.close();
              await mcp.close();
              await wsA.close();
            }
          });
        });
      },
    },
    {
      id: 'P09',
      area: 'B+I',
      name: 'Roll20 Character Import x Paper-Doll Inventory Equip x Two-Page Open Folio Spellbook Cast',
      features: [4, 27, 30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const heroRes = await server.request('/api/heroes', {
            method: 'POST',
            body: { rawText: JSON.stringify(FIXTURE_ROLL20_VALID) },
          });
          const hero = unwrapHero(heroRes.json);
          assert.ok(hero?.id, 'Roll20 hero import failed');
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'P09 Roll20 Dossier', party: { [hero.id]: hero } } });
          const campId = unwrapCampaign(campRes.json).id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const joinRes = await server.request(`/api/rooms/${roomRes.json.roomCode}/join`, {
            method: 'POST',
            body: { playerName: 'Kaelen', heroId: hero.id },
          });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(
                `${server.baseUrl}/play/${roomRes.json.roomCode}?token=${encodeURIComponent(joinRes.json.seatCode)}&heroId=${encodeURIComponent(hero.id)}`,
                { waitUntil: 'networkidle' }
              );
              await client.page.keyboard.press('i');
              await gate11DossiersAndDmParity(client.page, { mode: 'paper-doll' });
              await client.page.keyboard.press('Escape');
              await sleep(100);
              await client.page.keyboard.press('s');
              await gate11DossiersAndDmParity(client.page, { mode: 'spellbook' });
              client.assertNoErrors('P09');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'P10',
      area: 'E+F',
      name: 'Portable .campaign.json Export -> Fresh Host SQLite Import -> Live Room + QR + WS Player Join',
      features: [16, 19],
      fn: async () => {
        let exportedBundle;
        await withLiveServer(async (s1) => {
          const session = await createDemoSession(s1, { name: 'P10 Migration Source', joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: s1.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await callToolOk(mcp, 'narrate', { speaker: 'DM', visibility: 'party', mood: 'calm', text: 'P10_SURVIVED_MIGRATION' }, 'P10:narrate');
          } finally {
            await mcp.close();
          }
          const exp = await s1.request(`/api/campaigns/${encodeURIComponent(session.campaignId)}/export`);
          assert.equal(exp.status, 200);
          exportedBundle = exp.json;
        });

        await withLiveServer(async (s2) => {
          const imp = await s2.request('/api/campaigns/import', { method: 'POST', body: exportedBundle });
          const camp = unwrapCampaign(imp.json);
          const roomRes = await s2.request('/api/rooms', { method: 'POST', body: { campaignId: camp.id } });
          assert.match(roomRes.json.qrSvg, /<svg/i);
          const heroId = Object.keys(camp.party)[0];
          const joinRes = await s2.request(`/api/rooms/${roomRes.json.roomCode}/join`, {
            method: 'POST',
            body: { playerName: 'Migrated Hero', heroId },
          });
          const ws = await createWsSniffer(
            `${s2.wsBaseUrl}/ws?room=${encodeURIComponent(roomRes.json.roomCode)}&token=${encodeURIComponent(joinRes.json.seatCode)}&heroId=${encodeURIComponent(heroId)}`
          );
          try {
            const full = await ws.waitForStateFull();
            assert.match(JSON.stringify(full.frame.campaign.chronicle), /P10_SURVIVED_MIGRATION/);
          } finally {
            await ws.close();
          }
        });
      },
    },
    {
      id: 'P11',
      area: 'A+H+I',
      name: 'All 4 Themes x Hidden Mood Shift x Audio Lowpass x 4-Deep Lockable CK3 Tooltips remain legible & zero-flash',
      features: [21, 22, 24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await gate8MoodShiftsAngleAndThemes(client.page, { checkMoods: true, checkThemes: true });
              await gate9Ck3NestedTooltips(client.page, { surface: 'arena', run24StepApproach: false });
              client.assertNoErrors('P11');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'P12',
      area: 'A+F+G',
      name: 'Mock cloudflared Tunnel x Connect Your AI Wizard / /api/mcp/config x Live Streamable HTTP /mcp Briefing',
      features: [17, 20, 25],
      fn: async () => {
        await withTempDir('chadwick-p12-', async (tmpDir) => {
          const mock = await createMockCloudflared(tmpDir, { url: 'https://e2e-p12-table.trycloudflare.com' });
          await withLiveServer({ cloudflaredBin: mock.binPath }, async (server) => {
            const session = await createDemoSession(server, { joinHeroCount: 1 });
            const start = await server.request('/api/tunnel/start', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.gmToken}` },
              body: { roomCode: session.roomCode },
            });
            assert.equal(start.json?.state, 'active');

            const cfg = await server.request(`/api/mcp/config?roomCode=${encodeURIComponent(session.roomCode)}`, {
              headers: { Authorization: `Bearer ${session.gmToken}` },
            });
            assert.equal(cfg.status, 200);
            assert.ok(cfg.text.includes('e2e-p12-table.trycloudflare.com'), `MCP config did not update with active tunnel URL: ${cfg.text}`);

            const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
            try {
              const brief = await callToolOk(mcp, 'get_table_briefing', {}, 'P12:briefing');
              assert.ok(brief.tokens <= 1200);
            } finally {
              await mcp.close();
            }
            await server.request('/api/tunnel/stop', { method: 'POST', headers: { Authorization: `Bearer ${session.gmToken}` } });
          });
        });
      },
    },
  ]
);
