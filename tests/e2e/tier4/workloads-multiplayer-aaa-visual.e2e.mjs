import assert from 'node:assert/strict';
import {
  assertVisible,
  captureScreenshot,
  gate1UnclippedPosterCards,
  gate2SingleCommandMast,
  gate3ChromeBudgetAndPhysicalTokens,
  gate4FullBleedLivingStage,
  gate5ZeroOverflowClipping,
  gate6OversizedDiceAndModifiers,
  gate7StandeeVfxAndMissSafety,
  gate8MoodShiftsAngleAndThemes,
  gate9Ck3NestedTooltips,
  gate10HadesCinemaAndReactionSurge,
  gate11DossiersAndDmParity,
  gate12MobileAndScreenshots,
  pickAttackCard,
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
  isPidAlive,
  joinHeroSeat,
  sleep,
  unwrapToolJson,
  withBrowser,
  withLiveServer,
  withTempDir,
} from '../../../scripts/e2e/harness.mjs';
import { FIXTURE_ROLL20_VALID, WIRE_CANARIES } from '../fixtures.mjs';

function playerUrl(server, session, idx = 0) {
  const heroId = session.heroIds[idx];
  return `${server.baseUrl}/play/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(
    session.seats[heroId].seatCode
  )}&heroId=${encodeURIComponent(heroId)}`;
}

function dmUrl(server, session) {
  return `${server.baseUrl}/dm/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(session.gmToken)}`;
}

async function setTheme(page, theme) {
  const opt = page.getByTestId(`theme-option-${theme}`);
  if ((await opt.count()) === 0 || !(await opt.first().isVisible())) {
    const sw = await resolveLocator(page, 'theme-switcher', { role: 'group', name: /theme/i });
    if ((await sw.count()) > 0 && (await sw.first().isVisible())) {
      await sw.first().click().catch(() => {});
      await sleep(80);
    }
  }
  await assertVisible(opt, `W-setTheme:${theme}`);
  await opt.first().click();
  await sleep(110);
  const actual = await page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(actual, theme, `Theme failed to apply "${theme}" (got "${actual}")`);
}

export default defineSuite(
  {
    id: 'tier4-workloads-multiplayer-aaa-visual',
    tier: 4,
    area: 'Workloads W07-W12',
    title: 'Tier 4 — Multiplayer Onboarding, BG3 Dossiers, Session #50 Scale, Full 12-Gate AAA 4-Theme Desktop/Mobile Visual Matrix & Chaos Audit (W07–W12)',
  },
  [
    {
      id: 'W07',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Zero-Install Friend Onboarding: Mock cloudflared Tunnel + QR + Desktop Friend 1 seat claim + Mobile Friend 2 Roll20 import',
      features: [4, 19, 20, 21, 29],
      fn: async () => {
        await withTempDir('chadwick-w07-', async (tmpDir) => {
          const mock = await createMockCloudflared(tmpDir, { url: 'https://e2e-w07-friends.trycloudflare.com' });
          await withLiveServer({ cloudflaredBin: mock.binPath }, async (server) => {
            const session = await createDemoSession(server, { name: 'W07 Friend Onboarding', joinHeroCount: 0 });
            const start = await server.request('/api/tunnel/start', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.gmToken}` },
              body: { roomCode: session.roomCode },
            });
            assert.equal(start.json?.state, 'active');
            const meta = await mock.readMeta();

            const seat1 = await joinHeroSeat(server, session.roomCode, {
              playerName: 'Desktop Friend',
              heroId: session.heroIds[0],
            });
            const seat2 = await joinHeroSeat(server, session.roomCode, {
              playerName: 'Mobile Roll20 Friend',
              importRawText: JSON.stringify(FIXTURE_ROLL20_VALID),
            });
            assert.ok(seat2.heroId, 'Mobile Roll20 import join did not assign heroId');

            const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
            await withBrowser(async (browser) => {
              const desk = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
              const mob = await createAuditedPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
              try {
                await desk.page.goto(
                  `${server.baseUrl}/play/${session.roomCode}?token=${encodeURIComponent(seat1.seatCode)}&heroId=${encodeURIComponent(seat1.heroId)}`,
                  { waitUntil: 'networkidle' }
                );
                await mob.page.goto(
                  `${server.baseUrl}/play/${session.roomCode}?token=${encodeURIComponent(seat2.seatCode)}&heroId=${encodeURIComponent(seat2.heroId)}`,
                  { waitUntil: 'networkidle' }
                );
                await callToolOk(
                  mcp,
                  'narrate',
                  { speaker: 'Innkeeper', mood: 'welcoming', visibility: 'party', text: 'Welcome to the live table, travelers!' },
                  'W07:narrate'
                );
                await sleep(300);
                await assertVisible(await resolveLocator(desk.page, 'hades-dialogue-bust'), 'W07:desk-bust');
                await assertVisible(await resolveLocator(mob.page, 'hades-dialogue-bust'), 'W07:mob-bust');
                await gate12MobileAndScreenshots(mob.page, { surface: 'arena' });
                desk.assertNoErrors('W07:Desktop');
                mob.assertNoErrors('W07:Mobile');
              } finally {
                await desk.close();
                await mob.close();
                await mcp.close();
              }
            });

            await server.request('/api/tunnel/stop', { method: 'POST', headers: { Authorization: `Bearer ${session.gmToken}` } });
            await sleep(400);
            assert.equal(isPidAlive(meta.pid), false, 'W07 tunnel mock child leaked after stop');
          });
        });
      },
    },
    {
      id: 'W08',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Complete BG3 Dossiers & Codex Walkthrough: Paper-Doll Inventory, Two-Page Open Folio Spellbook, Explore/Social, Split Sheet & Codex',
      features: [30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              // Paper-Doll Inventory across dark & grimoire
              await client.page.keyboard.press('i');
              await gate11DossiersAndDmParity(client.page, { mode: 'paper-doll' });
              await captureScreenshot(client.page, 'tier4', 'dossier_paper_doll_dark.png');
              await setTheme(client.page, 'grimoire');
              await captureScreenshot(client.page, 'tier4', 'dossier_paper_doll_grimoire.png');
              await client.page.keyboard.press('Escape');
              await sleep(100);

              // Two-Page Open Folio Spellbook across dark & vellum
              await setTheme(client.page, 'dark');
              await client.page.keyboard.press('s');
              await gate11DossiersAndDmParity(client.page, { mode: 'spellbook' });
              await captureScreenshot(client.page, 'tier4', 'dossier_spellbook_folio_dark.png');
              await setTheme(client.page, 'vellum');
              await captureScreenshot(client.page, 'tier4', 'dossier_spellbook_folio_vellum.png');
              await client.page.keyboard.press('Escape');
              await sleep(100);

              // Explore [2], Social [3], Split Sheet, remaining Codex drawers (F/J/L/C)
              await (await resolveLocator(client.page, 'explore-tab')).first().click();
              await (await resolveLocator(client.page, 'social-tab')).first().click();
              await (await resolveLocator(client.page, 'combat-tab')).first().click();
              await (await resolveLocator(client.page, 'split-sheet-toggle')).first().click();
              await sleep(150);
              await (await resolveLocator(client.page, 'split-sheet-toggle')).first().click();

              for (const [key, shortcut] of [['features', 'f'], ['journal', 'j'], ['levels', 'l'], ['sheet', 'c']]) {
                await client.page.keyboard.press(shortcut);
                await assertVisible(await resolveLocator(client.page, `codex-drawer-${key}`), `W08:drawer-${key}`);
                await client.page.keyboard.press('Escape');
                await sleep(100);
              }
              client.assertNoErrors('W08');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'W09',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Session #50 Scale & Context-Budget Stress: 50 recaps, 30 NPCs w/ GM secrets, World Bible Graph & zero wire leaks',
      features: [10, 12, 16, 17, 32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { name: 'W09 Session 50 Scale', joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await wsA.waitForStateFull();
            for (let i = 1; i <= 50; i++) {
              await callToolOk(
                mcp,
                'update_campaign_memory',
                {
                  kind: 'recap',
                  name: `Session #${i}`,
                  summary: `Chronicle recap ${i} referencing ${i === 37 ? 'Obsidian Crown Vault' : 'Harbor Watch'}.`,
                  visibility: 'party',
                },
                `W09:recap-${i}`
              );
            }
            for (let j = 1; j <= 30; j++) {
              await callToolOk(
                mcp,
                'update_campaign_memory',
                {
                  kind: 'npc',
                  name: `Guild Contact #${j}`,
                  summary: `Public merchant #${j}`,
                  visibility: 'party',
                  gmSecrets: [j === 15 ? WIRE_CANARIES.WORLD_SECRET : `Secret note ${j}`],
                },
                `W09:npc-${j}`
              );
            }

            const brief = await callToolOk(mcp, 'get_table_briefing', {}, 'W09:briefing');
            assert.ok(brief.tokens <= 1200, `Session #50 briefing blew budget: ${brief.tokens} > 1200`);

            const t0 = performance.now();
            const search = await callToolOk(mcp, 'search_campaign_memory', { query: 'Obsidian Crown' }, 'W09:search');
            assert.ok(performance.now() - t0 < 100);
            assert.match(search.text, /Obsidian Crown/i);
            assert.ok(search.tokens <= 500);

            wsA.assertNoCanaries([WIRE_CANARIES.WORLD_SECRET], 'W09:HeroA-WS');

            await withBrowser(async (browser) => {
              const dm = await createAuditedPage(browser);
              try {
                await dm.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
                const wbDrawer = dm.page.getByTestId('dm-world-bible-drawer');
                if ((await wbDrawer.count()) === 0 || !(await wbDrawer.first().isVisible())) {
                  await dm.page.getByRole('button', { name: /world bible|lore|memory/i }).first().click();
                }
                await assertVisible(await resolveLocator(dm.page, 'dm-world-bible-graph'), 'W09:world-bible-graph');
                dm.assertNoErrors('W09:DM');
              } finally {
                await dm.close();
              }
            });
          } finally {
            await mcp.close();
            await wsA.close();
          }
        });
      },
    },
    {
      id: 'W10',
      area: 'Workload',
      timeoutMs: 240_000,
      name: '12-Point Master AAA Hostile Desktop Audit (ALL 4 Themes x 1280x720/1440x900/2560x1440) + Full High-Res Screenshot Matrix',
      features: [21, 23, 24, 25, 27, 28, 29, 30, 31, 34, 35],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { name: 'W10 AAA Master Visual Matrix', joinHeroCount: 1 });
          const [heroA] = session.heroIds;
          const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
            (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
          );
          assert.ok(enemy, 'W10: Expected visible hostile combatant in Tavern Ambush demo');
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
            const dmClient = await createAuditedPage(browser, { viewport: { width: 1440, height: 900 } });
            try {
              // 1. Lobby x 4 themes @ 1440x900
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'lobby-screen'), 'W10:lobby');
              for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
                await setTheme(client.page, theme);
                await captureScreenshot(client.page, 'tier4', `lobby_${theme}.png`);
              }

              // 2. Character Studio (Guided Grimoire + Expert Dark & Paper)
              await (await resolveLocator(client.page, 'lobby-creator', { role: 'button', name: /character studio|create hero/i })).first().click();
              await assertVisible(await resolveLocator(client.page, 'character-studio'), 'W10:studio');
              await setTheme(client.page, 'grimoire');
              await (await resolveLocator(client.page, 'studio-mode-guided')).first().click();
              await sleep(120);
              await gate5ZeroOverflowClipping(client.page);
              await captureScreenshot(client.page, 'tier4', 'studio_guided_grimoire.png');

              await (await resolveLocator(client.page, 'studio-mode-expert')).first().click();
              await setTheme(client.page, 'dark');
              await captureScreenshot(client.page, 'tier4', 'studio_expert_dark.png');
              await setTheme(client.page, 'paper');
              await captureScreenshot(client.page, 'tier4', 'studio_expert_paper.png');

              // 3. Player Arena x 4 themes @ 1440x900 + 1280x720 + 2560x1440
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
                await setTheme(client.page, theme);
                await gate1UnclippedPosterCards(client.page, { checkHoverLift: theme === 'dark' });
                await gate2SingleCommandMast(client.page, { surface: 'arena' });
                await gate3ChromeBudgetAndPhysicalTokens(client.page);
                await gate4FullBleedLivingStage(client.page);
                await gate5ZeroOverflowClipping(client.page);
                await captureScreenshot(client.page, 'tier4', `arena_${theme}_1440.png`);
              }
              await setTheme(client.page, 'dark');

              await client.page.setViewportSize({ width: 1280, height: 720 });
              await sleep(120);
              await gate1UnclippedPosterCards(client.page);
              await gate5ZeroOverflowClipping(client.page);
              await captureScreenshot(client.page, 'tier4', 'arena_dark_1280x720.png');

              await client.page.setViewportSize({ width: 2560, height: 1440 });
              await sleep(120);
              await gate1UnclippedPosterCards(client.page);
              await gate4FullBleedLivingStage(client.page);
              await captureScreenshot(client.page, 'tier4', 'arena_dark_2560x1440.png');

              await client.page.setViewportSize({ width: 1440, height: 900 });
              await sleep(120);

              // 4. Active BG3 3D Dice + Standee-to-Standee VFX (dark & grimoire)
              await gate6OversizedDiceAndModifiers(client.page, { triggerClick: true });
              await captureScreenshot(client.page, 'tier4', 'arena_dice_vfx_dark.png');
              await gate7StandeeVfxAndMissSafety(client.page);
              await setTheme(client.page, 'grimoire');
              const grimCard = await pickAttackCard(client.page);
              await assertVisible(grimCard, 'W10:grimoire-attack-card');
              await grimCard.click();
              await sleep(300);
              await captureScreenshot(client.page, 'tier4', 'arena_dice_vfx_grimoire.png');
              await setTheme(client.page, 'dark');

              // 5. Hades Dialogue Bust + Scene Banner + Reaction Surge + Whisper
              await callToolOk(
                mcp,
                'manage_scene_and_space',
                { action: 'set_scene', title: 'Tavern Ambush — Final Stand', mood: 'combat' },
                'W10:set_scene'
              );
              await callToolOk(
                mcp,
                'narrate',
                { speaker: 'Marta the Innkeeper', mood: 'fierce', visibility: 'party', text: 'Stand your ground by the hearth!' },
                'W10:narrate-party'
              );
              await sleep(250);
              await captureScreenshot(client.page, 'tier4', 'arena_hades_dialogue_dark.png');

              await callToolOk(
                mcp,
                'narrate',
                { speaker: 'Marta (Whisper)', visibility: 'whisper', recipientHeroIds: [heroA], text: 'Spare healing tonic under the floorboards.' },
                'W10:narrate-whisper'
              );
              await sleep(200);
              await captureScreenshot(client.page, 'tier4', 'arena_whisper_dark.png');

              await callToolOk(
                mcp,
                'resolve_attack_or_check',
                {
                  mode: 'push_attack_prompt',
                  attackerId: enemy.id,
                  targetIds: [heroA],
                  attackName: 'Scimitar',
                  toHitBonus: 5,
                  attackRoll: 18,
                  damageFormula: '1d6+3',
                  damageType: 'slashing',
                },
                'W10:push_attack_prompt'
              );
              await sleep(300);
              await gate10HadesCinemaAndReactionSurge(client.page, { checkDialogue: true, checkSceneBanner: false, checkReactionSurge: true });
              await captureScreenshot(client.page, 'tier4', 'arena_reaction_surge_dark.png');
              await client.page.getByTestId('reaction-surge-card').first().click();
              await sleep(250);

              // 6. Mood Shifts + CK3 4-Deep Tooltips (Arena — captured WHILE depth 4 is open!)
              await gate8MoodShiftsAngleAndThemes(client.page);
              for (const [orbId, shotName] of [
                ['hidden', 'arena_mood_unseen.png'],
                ['displaced', 'arena_mood_cloak.png'],
              ]) {
                const orb = client.page.locator(`[data-medallion-orb="${orbId}"]`).first();
                await orb.click();
                await sleep(120);
                await captureScreenshot(client.page, 'tier4', shotName);
                await orb.click();
                await sleep(80);
              }
              await gate9Ck3NestedTooltips(client.page, {
                surface: 'arena',
                screenshotSubDir: 'tier4',
                screenshotName: 'arena_tooltips_4deep.png',
              });

              // 7. DM Commander's War Table x 4 themes + CK3 4-Deep Tooltips (captured WHILE depth 4 is open!)
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
                await setTheme(dmClient.page, theme);
                await gate2SingleCommandMast(dmClient.page, { surface: 'dm' });
                await gate11DossiersAndDmParity(dmClient.page, { mode: 'dm-war-table' });
                await captureScreenshot(dmClient.page, 'tier4', `dm_${theme}_1440.png`);
              }
              await setTheme(dmClient.page, 'dark');
              await gate9Ck3NestedTooltips(dmClient.page, {
                surface: 'dm',
                screenshotSubDir: 'tier4',
                screenshotName: 'dm_codm_tooltips_4deep.png',
              });

              client.assertNoErrors('W10:Arena');
              dmClient.assertNoErrors('W10:DM');
            } finally {
              await client.close();
              await dmClient.close();
              await mcp.close();
            }
          });
        });
      },
    },
    {
      id: 'W11',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Mobile 390x844 Complete Multi-Surface Audit (Lobby, Studio, Arena x 2 themes, DM War Table) + Screenshot Matrix',
      features: [25, 27, 28, 31, 35],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const mob = await createAuditedPage(browser, {
              viewport: { width: 390, height: 844 },
              isMobile: true,
              hasTouch: true,
              deviceScaleFactor: 2,
            });
            try {
              await mob.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              await setTheme(mob.page, 'dark');
              await gate12MobileAndScreenshots(mob.page, { surface: 'lobby', screenshotSubDir: 'mobile', screenshotName: 'mobile_lobby_dark.png' });

              await (await resolveLocator(mob.page, 'lobby-creator', { role: 'button', name: /character studio|create hero/i })).first().click();
              await assertVisible(await resolveLocator(mob.page, 'character-studio'), 'W11:studio');
              await setTheme(mob.page, 'grimoire');
              await gate12MobileAndScreenshots(mob.page, { surface: 'studio', screenshotSubDir: 'mobile', screenshotName: 'mobile_studio_grimoire.png' });

              await mob.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await setTheme(mob.page, 'dark');
              await gate12MobileAndScreenshots(mob.page, { surface: 'arena', screenshotSubDir: 'mobile', screenshotName: 'mobile_arena_dark.png' });
              await setTheme(mob.page, 'vellum');
              await gate12MobileAndScreenshots(mob.page, { surface: 'arena', screenshotSubDir: 'mobile', screenshotName: 'mobile_arena_vellum.png' });

              await mob.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await setTheme(mob.page, 'dark');
              await gate12MobileAndScreenshots(mob.page, { surface: 'dm', screenshotSubDir: 'mobile', screenshotName: 'mobile_dm_dark.png' });

              mob.assertNoErrors('W11:Mobile390x844');
            } finally {
              await mob.close();
            }
          });
        });
      },
    },
    {
      id: 'W12',
      area: 'Workload',
      timeoutMs: 120_000,
      name: 'Cold-Pointer & Chaos Audit: 24-step [?] approach, resting-pointer & press-cancel guards, Nat 1 Miss safety, reduced-motion & non-WebGL',
      features: [21, 24, 34],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            // 1. Cold-pointer + Nat 1 Miss VFX safety + Arena & DM CK3 unwind
            const chaos = await createAuditedPage(browser, {
              initScript: () => {
                Math.random = () => 0.001;
              },
            });
            try {
              await chaos.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(chaos.page, {
                surface: 'arena',
                runRestingGuard: true,
                runPressGuard: true,
                run24StepApproach: true,
              });
              await gate7StandeeVfxAndMissSafety(chaos.page, {
                checkMiss: true,
                missFirst: true,
                triggerMissFn: async () => {
                  const card = await pickAttackCard(chaos.page);
                  await assertVisible(card, 'W12:attack-card');
                  await card.click();
                },
                triggerHitFn: async () => {
                  const overrideBtn = chaos.page.getByTestId('roll-damage-anyway-btn');
                  await assertVisible(overrideBtn, 'W12:override-for-hit', 3000);
                  await overrideBtn.first().click();
                },
              });
              await gate8MoodShiftsAngleAndThemes(chaos.page);
              chaos.assertNoErrors('W12:Chaos');
            } finally {
              await chaos.close();
            }

            // 2. Reduced-motion + non-WebGL graceful fallback
            const fallback = await createAuditedPage(browser, {
              reducedMotion: 'reduce',
              initScript: () => {
                const orig = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function (type, ...args) {
                  if (type === 'webgl2' || type === 'webgl') return null;
                  return orig.call(this, type, ...args);
                };
              },
            });
            try {
              await fallback.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(fallback.page, 'player-arena'), 'W12:fallback-arena');
              await fallback.page.locator('[data-testid="card-hand"] [data-card]').first().click();
              await sleep(300);
              await assertVisible(await resolveLocator(fallback.page, 'stage-die'), 'W12:fallback-svg-die');
              assert.equal(fallback.pageErrors.length, 0, `Fallback page errors: ${fallback.pageErrors}`);
            } finally {
              await fallback.close();
            }
          });
        });
      },
    },
  ]
);
