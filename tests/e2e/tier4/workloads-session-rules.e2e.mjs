import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertVisible,
  gate1UnclippedPosterCards,
  gate6OversizedDiceAndModifiers,
  gate7StandeeVfxAndMissSafety,
  gate10HadesCinemaAndReactionSurge,
  gate11DossiersAndDmParity,
  resolveLocator,
} from '../../../scripts/e2e/aaa-gates.mjs';
import {
  callToolOk,
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  createStdioMcpClient,
  createWsSniffer,
  defineSuite,
  extractSoloBundleFromIndexedDb,
  sleep,
  startServer,
  unwrapCampaign,
  unwrapHero,
  unwrapHits,
  unwrapList,
  unwrapToolJson,
  withBrowser,
  withLiveServer,
  withTempDir,
} from '../../../scripts/e2e/harness.mjs';
import {
  FIXTURE_5ETOOLS_CIRCULAR,
  FIXTURE_5ETOOLS_MULTIHOP,
  FIXTURE_DDB_VALID,
  FIXTURE_FOUNDRY_VALID,
  FIXTURE_HOMEBREW_PACK,
  FIXTURE_LEGACY_VALID,
  FIXTURE_MARKDOWN_VALID,
  FIXTURE_ROLL20_VALID,
  WEIRD_5E_BUILDS,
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
    id: 'tier4-workloads-session-rules',
    tier: 4,
    area: 'Workloads W01-W06',
    title: 'Tier 4 — Real-World Full Application Workloads (W01–W06)',
  },
  [
    {
      id: 'W01',
      area: 'Workload',
      timeoutMs: 180_000,
      name: 'Flagship Tavern Ambush Live Session: DM + 2 Players + Real MCP (stdio & HTTP) NPC scene + 2 combat rounds + reload & SQLite restart',
      features: [5, 6, 7, 8, 10, 11, 12, 16, 17, 19, 21, 28, 29, 31],
      fn: async () => {
        await withTempDir('chadwick-w01-', async (tmpDir) => {
          const dbPath = path.join(tmpDir, 'w01.sqlite');
          let campId;
          let heroAId;
          let expectedHpAfterR2;

          const s1 = await startServer({ dbPath });
          let gmSniffer = null;
          let heroASniffer = null;
          let heroBSniffer = null;
          let httpMcp = null;
          let stdioMcp = null;
          try {
            const session = await createDemoSession(s1, { name: 'W01 Flagship Tavern Ambush', joinHeroCount: 2 });
            campId = session.campaignId;
            const [heroA, heroB] = session.heroIds;
            heroAId = heroA;

            gmSniffer = await createWsSniffer(session.gmWsUrl);
            heroASniffer = await createWsSniffer(session.seats[heroA].wsUrl);
            heroBSniffer = await createWsSniffer(session.seats[heroB].wsUrl);
            httpMcp = await createHttpMcpClient({ baseUrl: s1.baseUrl, mcpToken: session.mcpBearerToken });
            stdioMcp = await createStdioMcpClient({ serverUrl: s1.baseUrl, mcpToken: session.mcpBearerToken, dbPath });

            await withBrowser(async (browser) => {
              const dmPage = await createAuditedPage(browser);
              const pAPage = await createAuditedPage(browser);
              const pBPage = await createAuditedPage(browser);
              try {
                await Promise.all([gmSniffer.waitForStateFull(), heroASniffer.waitForStateFull(), heroBSniffer.waitForStateFull()]);
                await dmPage.page.goto(dmUrl(s1, session), { waitUntil: 'networkidle' });
                await pAPage.page.goto(playerUrl(s1, session, 0), { waitUntil: 'networkidle' });
                await pBPage.page.goto(playerUrl(s1, session, 1), { waitUntil: 'networkidle' });

                // Seed GM secret + hidden assassin + secret roll + Hero B whisper canaries
                await callToolOk(
                  httpMcp,
                  'update_campaign_memory',
                  {
                    kind: 'npc',
                    name: 'Marta the Innkeeper',
                    summary: 'Steady hand behind the oak bar',
                    visibility: 'party',
                    gmNotes: WIRE_CANARIES.GM_NOTES,
                    gmSecrets: [WIRE_CANARIES.WORLD_SECRET],
                  },
                  'W01:seed-gm-secret'
                );
                await callToolOk(
                  httpMcp,
                  'manage_encounter',
                  {
                    action: 'spawn',
                    customMonster: { name: WIRE_CANARIES.HIDDEN_MONSTER, hp: 40, maxHp: 40, ac: 16, hidden: true, hpVisibility: 'hidden', acVisible: false },
                  },
                  'W01:seed-hidden-monster'
                );
                await callToolOk(
                  httpMcp,
                  'roll_secret_check',
                  {
                    kind: 'skill',
                    skill: 'perception',
                    modifier: 5,
                    dc: 14,
                    label: WIRE_CANARIES.SECRET_ROLL,
                  },
                  'W01:seed-secret-roll'
                );

                // NPC Scene via stdio MCP
                await callToolOk(
                  stdioMcp,
                  'manage_scene_and_space',
                  { action: 'set_scene', title: 'Tavern Floor — Crossbow Ambush', mood: 'tense' },
                  'W01:set_scene'
                );
                await callToolOk(
                  stdioMcp,
                  'narrate',
                  {
                    speaker: 'Marta the Innkeeper',
                    mood: 'alarmed',
                    visibility: 'party',
                    text: 'Cutthroats on the balcony! Watch the trapdoor!',
                  },
                  'W01:narrate-party'
                );
                const sinceWhisper = heroBSniffer.mark();
                await callToolOk(
                  httpMcp,
                  'narrate',
                  {
                    speaker: 'Whispering Shadow',
                    visibility: 'whisper',
                    recipientHeroIds: [heroB],
                    text: WIRE_CANARIES.HEROB_WHISPER,
                  },
                  'W01:narrate-whisper'
                );
                await heroBSniffer.waitForFrame((f, raw) => raw.includes(WIRE_CANARIES.HEROB_WHISPER), 6000, sinceWhisper);
                await sleep(300);

                // Round 1: MCP run_gm_batch pushes attack prompt -> Reaction Surge on Hero A -> Player A attacks with 3D dice + VFX
                const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
                  (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
                );
                assert.ok(enemy, 'W01: Expected visible hostile combatant in Tavern Ambush demo');
                await callToolOk(
                  httpMcp,
                  'run_gm_batch',
                  {
                    summaryNarration: 'Round 1: Ambush leader strikes from the railing!',
                    actions: [
                      { tool: 'mutate_combatant', args: { combatantId: heroA, concentration: 'Bless' } },
                      {
                        tool: 'resolve_attack_or_check',
                        args: {
                          mode: 'push_attack_prompt',
                          attackerId: enemy.id,
                          targetIds: [heroA],
                          attackName: 'Crossbow Bolt',
                          toHitBonus: 5,
                          attackRoll: 18,
                          damageFormula: '1d8+3',
                          damageType: 'piercing',
                        },
                      },
                    ],
                  },
                  'W01:round1-batch'
                );
                await sleep(350);
                await gate10HadesCinemaAndReactionSurge(pAPage.page, { checkDialogue: true, checkSceneBanner: false, checkReactionSurge: true });
                await pAPage.page.getByTestId('reaction-surge-card').first().click();
                await sleep(250);

                // Player A launches oversized 3D dice + Standee-to-Standee VFX
                await gate6OversizedDiceAndModifiers(pAPage.page, { triggerClick: true });
                await gate7StandeeVfxAndMissSafety(pAPage.page);

                // Round 2: Concentration hit + DM advances turn + browser reload mid-combat
                await callToolOk(
                  httpMcp,
                  'run_gm_batch',
                  {
                    summaryNarration: 'Round 2: Flankers strike and advance the clock!',
                    actions: [
                      { tool: 'mutate_combatant', args: { combatantId: heroA, damage: { amount: 22, type: 'piercing' } } },
                      { tool: 'manage_encounter', args: { action: 'advance_turn' } },
                    ],
                  },
                  'W01:round2-batch'
                );
                await sleep(300);
                const det = await callToolOk(httpMcp, 'get_combatant_detail', { combatantId: heroA }, 'W01:detail-r2');
                expectedHpAfterR2 = det.json?.hp?.current ?? det.json?.hp ?? det.json?.combatant?.hp;

                // Reload Hero A browser mid-combat
                await pAPage.page.reload({ waitUntil: 'networkidle' });
                await assertVisible(await resolveLocator(pAPage.page, 'player-arena'), 'W01:HeroA-Reloaded');

                // Zero wire leaks across ALL 5 string canaries on Hero A!
                heroASniffer.assertNoCanaries(
                  [
                    WIRE_CANARIES.GM_NOTES,
                    WIRE_CANARIES.WORLD_SECRET,
                    WIRE_CANARIES.HIDDEN_MONSTER,
                    WIRE_CANARIES.SECRET_ROLL,
                    WIRE_CANARIES.HEROB_WHISPER,
                  ],
                  'W01:HeroA'
                );
                dmPage.assertNoErrors('W01:DM');
                pAPage.assertNoErrors('W01:HeroA');
                pBPage.assertNoErrors('W01:HeroB');
              } finally {
                await dmPage.close();
                await pAPage.close();
                await pBPage.close();
              }
            });
          } finally {
            await stdioMcp?.close().catch(() => {});
            await httpMcp?.close().catch(() => {});
            await heroBSniffer?.close().catch(() => {});
            await heroASniffer?.close().catch(() => {});
            await gmSniffer?.close().catch(() => {});
            await s1.stop({ keepDb: true });
          }

          // Restart server against same SQLite DB and prove exact HP survived
          const s2 = await startServer({ dbPath });
          try {
            const exp = await s2.request(`/api/campaigns/${encodeURIComponent(campId)}/export`);
            const camp = unwrapCampaign(exp.json);
            const hpNow = camp.party?.[heroAId]?.hp?.current ?? camp.encounter?.combatants?.[heroAId]?.hp;
            assert.equal(hpNow, expectedHpAfterR2, `W01 SQLite restart HP mismatch (${hpNow} !== ${expectedHpAfterR2})`);
          } finally {
            await s2.stop({ keepDb: false });
          }
        });
      },
    },
    {
      id: 'W02',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Human DM + AI Co-DM Hybrid Session: Review Queue edit -> approve -> reject -> Undo -> Auto-Run -> encounter finish',
      features: [9, 17, 18, 31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { name: 'W02 Co-DM Hybrid', joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const pWs = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const init = await gmWs.waitForStateFull();
            await pWs.waitForStateFull();
            const startHp = init.frame.campaign.party[heroA]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroA]?.hp;

            gmWs.send({ type: 'command', reqId: 'w02-off', command: { name: 'update_settings', args: { aiAutoApprove: false } } });
            await gmWs.waitForFrame((f) => f.reqId === 'w02-off');

            // 1. AI proposes 24 dmg -> DM edits to 14 & approves
            const sinceQ1 = gmWs.mark();
            const call1 = mcp.callTool('mutate_combatant', { combatantId: heroA, damage: { amount: 24, type: 'fire' } });
            const q1 = await gmWs.waitForFrame((f) => f.type === 'co_dm:queue' && f.pending?.length >= 1, 5000, sinceQ1);
            const id1 = q1.frame.pending[0].pendingId ?? q1.frame.pending[0].id;
            assert.ok(id1, `W02 Action 1 missing pendingId: ${JSON.stringify(q1.frame)}`);
            gmWs.send({ type: 'co_dm:decide', pendingId: id1, decision: 'edit', editedArgs: { combatantId: heroA, damage: { amount: 14, type: 'fire' } } });
            const r1 = unwrapToolJson(await call1);
            assert.equal(r1.isError, false, `W02 Action 1 approved call failed: ${r1.text}`);

            // 2. AI proposes overpowering Tarrasque spawn -> DM rejects
            const sinceQ2 = gmWs.mark();
            const call2 = mcp.callTool('manage_encounter', { action: 'spawn', monsterName: 'Tarrasque', count: 1 });
            const q2 = await gmWs.waitForFrame(
              (f) => f.type === 'co_dm:queue' && Array.isArray(f.pending) && f.pending.some((item) => (item.pendingId ?? item.id) !== id1),
              5000,
              sinceQ2
            );
            const item2 = q2.frame.pending.find((item) => (item.pendingId ?? item.id) !== id1);
            const id2 = item2.pendingId ?? item2.id;
            assert.notEqual(id2, id1, `W02 Action 2 matched stale pendingId ${id1}`);
            gmWs.send({ type: 'co_dm:decide', pendingId: id2, decision: 'reject', reason: 'Way too deadly for Lv5 party' });
            const r2 = unwrapToolJson(await call2);
            assert.match(r2.text + JSON.stringify(r2.json ?? {}), /reject|deadly/i);

            // 3. Undo & re-enable Auto-Run -> grant victory loot & end encounter
            gmWs.send({ type: 'command', reqId: 'w02-undo', command: { name: 'undo', args: { steps: 1 } } });
            await gmWs.waitForFrame((f) => f.reqId === 'w02-undo');
            gmWs.send({ type: 'command', reqId: 'w02-on', command: { name: 'update_settings', args: { aiAutoApprove: true } } });
            await gmWs.waitForFrame((f) => f.reqId === 'w02-on');

            const loot = unwrapToolJson(await mcp.callTool('grant_loot_or_xp', { xp: 600, coins: { gp: 100 }, recipientHeroIds: [heroA] }));
            assert.equal(loot.isError, false);
            const end = unwrapToolJson(await mcp.callTool('manage_encounter', { action: 'end' }));
            assert.equal(end.isError, false);

            const finalDet = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroA }, 'W02:final-detail');
            assert.equal(finalDet.json?.hp?.current ?? finalDet.json?.hp ?? finalDet.json?.combatant?.hp, startHp);
          } finally {
            await mcp.close();
            await pWs.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'W03',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Full Hero Lifecycle: Forge Lv4 Barbarian (d12/Unarmored) -> Live Combat -> Short Rest -> Level-Up Lv5 -> Long Rest',
      features: [2, 3, 6, 27, 28, 30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const barbSpec = {
            ...WEIRD_5E_BUILDS.BARBARIAN_L5,
            name: 'W03 Torvald Lv4',
            classes: [{ className: 'Barbarian', subclass: 'Path of the Totem Warrior', level: 4 }],
          };
          const barbRes = await server.request('/api/heroes', {
            method: 'POST',
            body: { builderDraft: barbSpec, ...barbSpec },
          });
          const hero = unwrapHero(barbRes.json);
          assert.ok(hero?.id, `Barbarian creation failed: ${barbRes.text}`);

          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'W03 Lifecycle', party: { [hero.id]: hero } } });
          const campId = unwrapCampaign(campRes.json).id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: roomRes.json.mcpBearerToken });
          try {
            // Take damage in combat, Short Rest, grant Milestone Level-Up, Long Rest
            await callToolOk(mcp, 'mutate_combatant', { combatantId: hero.id, damage: { amount: 15, type: 'slashing' } }, 'W03:damage');
            await callToolOk(mcp, 'mutate_combatant', { combatantId: hero.id, rest: 'short' }, 'W03:short-rest');
            await callToolOk(mcp, 'grant_loot_or_xp', { milestoneLevelUp: true, recipientHeroIds: [hero.id] }, 'W03:milestone');
            await callToolOk(mcp, 'mutate_combatant', { combatantId: hero.id, rest: 'long' }, 'W03:long-rest');

            const det = await callToolOk(mcp, 'get_combatant_detail', { combatantId: hero.id }, 'W03:detail');
            const hp = det.json?.hp?.current ?? det.json?.hp ?? det.json?.combatant?.hp;
            const maxHp = det.json?.hp?.max ?? det.json?.maxHp ?? det.json?.combatant?.maxHp;
            assert.equal(hp, maxHp, 'Long rest did not restore hero to full HP');
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'W04',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Weird 5e Rules & All 5 Import Formats Gauntlet: Tortle, Lv1 VHuman, Cleric3/Wizard3, EK5, Monk + Roll20/DDB/Foundry/Legacy/MD',
      features: [2, 3, 4, 27, 28],
      fn: async () => {
        await withLiveServer(async (server) => {
          const createdHeroes = [];
          for (const spec of [
            WEIRD_5E_BUILDS.TORTLE_PACK_MODE,
            WEIRD_5E_BUILDS.LV1_BONUS_FEATS.variantHuman,
            WEIRD_5E_BUILDS.MULTICLASS_C3_W3,
            WEIRD_5E_BUILDS.THIRD_CASTERS.eldritchKnight,
            WEIRD_5E_BUILDS.MONK_UNARMORED,
          ]) {
            const r = await server.request('/api/heroes', { method: 'POST', body: { builderDraft: spec, ...spec } });
            assert.ok(r.status === 200 || r.status === 201, `Weird build "${spec.name}" failed: ${r.text}`);
            createdHeroes.push(unwrapHero(r.json));
          }

          for (const [label, rawText] of [
            ['Roll20', JSON.stringify(FIXTURE_ROLL20_VALID)],
            ['DDB', JSON.stringify(FIXTURE_DDB_VALID)],
            ['Foundry', JSON.stringify(FIXTURE_FOUNDRY_VALID)],
            ['Legacy', JSON.stringify(FIXTURE_LEGACY_VALID)],
            ['Markdown', FIXTURE_MARKDOWN_VALID],
          ]) {
            const r = await server.request('/api/heroes', { method: 'POST', body: { rawText } });
            assert.ok(r.status === 200 || r.status === 201, `Import ${label} failed: ${r.text}`);
            createdHeroes.push(unwrapHero(r.json));
          }
          assert.equal(createdHeroes.length, 10, 'Expected all 10 gauntlet heroes forged/imported');

          // Mount first hero in live Arena and verify unclipped hand & 0 errors
          const hero = createdHeroes[0];
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'W04 Gauntlet Arena', party: { [hero.id]: hero } } });
          const campId = unwrapCampaign(campRes.json).id;
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: campId } });
          const joinRes = await server.request(`/api/rooms/${roomRes.json.roomCode}/join`, {
            method: 'POST',
            body: { playerName: 'TortlePlayer', heroId: hero.id },
          });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(
                `${server.baseUrl}/play/${roomRes.json.roomCode}?token=${encodeURIComponent(joinRes.json.seatCode)}&heroId=${encodeURIComponent(hero.id)}`,
                { waitUntil: 'networkidle' }
              );
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'W04:arena');
              const acText = await (await resolveLocator(client.page, 'mast-ac-shield')).first().innerText();
              assert.match(acText, /17/, `Tortle Arena mast-ac-shield expected 17, got "${acText}"`);
              client.assertNoErrors('W04');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'W05',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Zero-Token Compendium & Homebrew Session: 5etools multi-hop + circular safety + Homebrew boss & shield + Paper-Doll equip',
      features: [14, 15, 17, 30, 32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const t0 = performance.now();
          const imp1 = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'W05 MultiHop', data: FIXTURE_5ETOOLS_MULTIHOP },
          });
          const imp2 = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'W05 Circular', data: FIXTURE_5ETOOLS_CIRCULAR },
          });
          assert.ok(performance.now() - t0 < 4000);
          assert.ok((imp1.json?.importedCount ?? 0) >= 4);
          assert.ok((imp2.json?.warnings?.length ?? 0) >= 1 && (imp2.json?.importedCount ?? 0) >= 1);

          const session = await createDemoSession(server, { name: 'W05 Homebrew Dungeon', joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await callToolOk(mcp, 'upsert_homebrew', { kind: 'monster', entry: FIXTURE_HOMEBREW_PACK.monsters[0] }, 'W05:hb-monster');
            await callToolOk(mcp, 'upsert_homebrew', { kind: 'item', entry: FIXTURE_HOMEBREW_PACK.items[0] }, 'W05:hb-item');

            await callToolOk(mcp, 'plan_encounter', { targetDifficulty: 'hard' }, 'W05:plan');
            await callToolOk(mcp, 'manage_encounter', { action: 'spawn', monsterName: 'Cinder Wyrmling', count: 1 }, 'W05:spawn');
            await callToolOk(
              mcp,
              'grant_loot_or_xp',
              {
                recipientHeroIds: [heroA],
                items: [FIXTURE_HOMEBREW_PACK.items[0]],
              },
              'W05:grant-loot'
            );

            await withBrowser(async (browser) => {
              const client = await createAuditedPage(browser);
              try {
                await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
                await client.page.keyboard.press('i');
                await gate11DossiersAndDmParity(client.page, { mode: 'paper-doll' });
                assert.match(await client.page.getByTestId('codex-drawer-inventory').first().innerText(), /Bulwark of the Tavern Hearth/i);
                client.assertNoErrors('W05');
              } finally {
                await client.close();
              }
            });
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'W06',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Solo Offline IndexedDB -> Reload Persistence -> Portable .campaign.json -> Host SQLite Multiplayer Join',
      features: [16, 19, 28, 30],
      fn: async () => {
        await withLiveServer(async (server) => {
          // Verify Host SQLite starts with 0 campaigns before Solo browser workflow
          const beforeHost = unwrapList((await server.request('/api/campaigns')).json, ['campaigns', 'items']);
          assert.equal(beforeHost.length, 0, `W06: Expected fresh Host SQLite to start empty, got ${beforeHost.length}`);

          let extracted;
          await withBrowser(async (browser) => {
            const soloClient = await createAuditedPage(browser);
            try {
              await soloClient.page.goto(`${server.baseUrl}/?mode=solo`, { waitUntil: 'networkidle' });
              await (await resolveLocator(soloClient.page, 'launch-tavern-ambush', { role: 'button', name: /tavern ambush/i })).first().click();
              await assertVisible(await resolveLocator(soloClient.page, 'player-arena'), 'W06:solo-arena');
              await gate1UnclippedPosterCards(soloClient.page);

              await soloClient.page.keyboard.press('s');
              await gate11DossiersAndDmParity(soloClient.page, { mode: 'spellbook' });
              await soloClient.page.getByTestId('spellbook-cast-seal').first().click();
              await sleep(250);
              await soloClient.page.keyboard.press('Escape');

              await soloClient.page.reload({ waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(soloClient.page, 'player-arena'), 'W06:solo-reloaded');
              await sleep(250);

              // Confirm Host SQLite is STILL untouched — Solo state lives strictly in IndexedDB!
              const hostDuringSolo = unwrapList((await server.request('/api/campaigns')).json, ['campaigns', 'items']);
              assert.equal(hostDuringSolo.length, 0, 'W06: Solo mode leaked writes to Host SQLite instead of IndexedDB!');

              // Extract the REAL persisted Solo campaign directly from browser IndexedDB (`chadwick_v2_table`)
              extracted = await extractSoloBundleFromIndexedDb(soloClient.page);
              soloClient.assertNoErrors('W06:Solo');
            } finally {
              await soloClient.close();
            }
          });

          // Bridge REAL IndexedDB-originated .campaign.json bundle into Host SQLite multiplayer room
          const imp = await server.request('/api/campaigns/import', { method: 'POST', body: extracted.bundle });
          assert.ok(imp.status === 200 || imp.status === 201, `W06: Host import of Solo IndexedDB bundle failed (${imp.status}): ${imp.text}`);
          const camp = unwrapCampaign(imp.json);
          assert.ok(camp && camp.id && camp.schemaVersion === 4, `W06: Imported campaign invalid: ${imp.text}`);
          assert.equal(camp.name, extracted.idbCampaign.name, 'W06: Imported campaign name drifted from IndexedDB source');

          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: camp.id } });
          assert.ok(roomRes.status === 200 || roomRes.status === 201, `W06: POST /api/rooms failed: ${roomRes.text}`);
          assert.ok(roomRes.json?.roomCode && roomRes.json?.qrSvg, `W06: Missing roomCode/qrSvg: ${roomRes.text}`);

          const firstHeroId = Object.keys(camp.party ?? {})[0];
          assert.ok(firstHeroId, 'W06: Imported solo campaign missing party hero to claim seat');
          const joinRes = await server.request(`/api/rooms/${encodeURIComponent(roomRes.json.roomCode)}/join`, {
            method: 'POST',
            body: { playerName: 'SoloMigratedPlayer', heroId: firstHeroId },
          });
          assert.ok(joinRes.status === 200 || joinRes.status === 201, `W06: Room join failed: ${joinRes.text}`);
          const ws = await createWsSniffer(
            `${server.wsBaseUrl}/ws?room=${encodeURIComponent(roomRes.json.roomCode)}&token=${encodeURIComponent(
              joinRes.json.seatCode ?? joinRes.json.token
            )}&heroId=${encodeURIComponent(firstHeroId)}`
          );
          try {
            const full = await ws.waitForStateFull();
            assert.equal(full.frame.campaign?.id, camp.id, 'W06: Joined WS room did not load migrated Solo campaign');
          } finally {
            await ws.close();
          }

          const hits = unwrapHits((await server.request('/api/compendium/search?query=goblin&limit=3')).json);
          assert.ok(hits.length >= 1);
        });
      },
    },
  ]
);
