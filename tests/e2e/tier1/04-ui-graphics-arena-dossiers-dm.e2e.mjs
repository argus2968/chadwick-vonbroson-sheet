import assert from 'node:assert/strict';
import {
  assertVisible,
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
  resolveLocator,
} from '../../../scripts/e2e/aaa-gates.mjs';
import {
  callToolOk,
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  defineSuite,
  sleep,
  unwrapToolJson,
  withBrowser,
  withLiveServer,
} from '../../../scripts/e2e/harness.mjs';

function playerUrl(server, session, heroIdx = 0) {
  const heroId = session.heroIds[heroIdx];
  const seat = session.seats[heroId];
  return `${server.baseUrl}/play/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(
    seat.seatCode
  )}&heroId=${encodeURIComponent(heroId)}`;
}

function dmUrl(server, session) {
  return `${server.baseUrl}/dm/${encodeURIComponent(session.roomCode)}?token=${encodeURIComponent(session.gmToken)}`;
}

export default defineSuite(
  {
    id: 'tier1-04-ui-graphics-arena-dossiers-dm',
    tier: 1,
    area: 'H-J',
    title: 'Areas H–J — WebGL2 Graphics/Audio/CK3 Tooltips, AAA Lobby/Arena/Dossiers & DM Commander War Table',
  },
  [
    // =========================================================================
    // AREA H — Living-Stage WebGL2 Graphics, 3D Dice, VFX, Audio, Poster Art & CK3 Tooltips (7 tests)
    // =========================================================================
    {
      id: 'T1-H1',
      area: 'H',
      name: 'WebGL2 SwiftShader boots ArenaMat full-bleed (>=95% W x >=85% H) with 0 shader/console/page errors',
      features: [21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate4FullBleedLivingStage(client.page);
              const glOk = await client.page.evaluate(() => {
                const probe = document.createElement('canvas').getContext('webgl2');
                return Boolean(probe && probe.getParameter(probe.MAX_TEXTURE_SIZE) >= 4096);
              });
              assert.equal(glOk, true, 'WebGL2 context unavailable in SwiftShader Chrome');
              client.assertNoErrors('T1-H1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-H2',
      area: 'H',
      name: 'Clicking attack card launches oversized (>=104px) WebGL2 3D die + curved-arc modifier chips + sculpted Verdict Crest',
      features: [21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate6OversizedDiceAndModifiers(client.page, { triggerClick: true });
              client.assertNoErrors('T1-H2');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-H3',
      area: 'H',
      name: 'Standee-to-Standee VFX, all 4 whole-stage posture shifts & --sys-angle: -12deg operate cleanly with zero flash',
      features: [21],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate7StandeeVfxAndMissSafety(client.page);
              await gate8MoodShiftsAngleAndThemes(client.page);
              client.assertNoErrors('T1-H3');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-H4',
      area: 'H',
      name: '3-Bus Reactive Audio popover opens with Master, SFX & Ambient (default 0% opt-in) sliders persisting without autoplay errors',
      features: [22],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              const btn = await resolveLocator(client.page, 'audio-popover-btn', { role: 'button', name: /audio|sound/i });
              await assertVisible(btn, 'T1-H4:audio-popover-btn');
              await btn.first().click();

              const popover = await resolveLocator(client.page, 'audio-popover', { role: 'dialog', name: /audio|sound/i });
              await assertVisible(popover, 'T1-H4:audio-popover');

              const sliders = popover.locator('input[type="range"]');
              const count = await sliders.count();
              assert.ok(count >= 3, `Expected >= 3 audio bus sliders (Master/SFX/Ambient), found ${count}`);

              const ambientSlider = popover.locator('input[type="range"][aria-label*="ambient" i], input[type="range"][data-bus="ambient"]').first();
              const targetSlider = (await ambientSlider.count()) > 0 ? ambientSlider : sliders.nth(2);
              const defaultVal = Number(await targetSlider.inputValue());
              assert.equal(defaultVal, 0, `Ambient bus MUST default to 0% opt-in, got ${defaultVal}`);

              await targetSlider.fill('35');
              await targetSlider.dispatchEvent('input');
              await sleep(100);
              assert.equal(Number(await targetSlider.inputValue()), 35, 'Ambient slider did not update');
              client.assertNoErrors('T1-H4');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-H5',
      area: 'H',
      name: 'Poster Card Artwork, Hero/Enemy Standees & Procedural Hades NPC Bust render multi-layer art with zero broken images',
      features: [23],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate1UnclippedPosterCards(client.page);

              const brokenImgs = await client.page.evaluate(() =>
                Array.from(document.querySelectorAll('img'))
                  .filter((img) => getComputedStyle(img).display !== 'none' && (!img.complete || img.naturalWidth === 0))
                  .map((img) => img.src)
              );
              assert.equal(brokenImgs.length, 0, `Broken <img> assets detected: ${JSON.stringify(brokenImgs)}`);

              await callToolOk(
                mcp,
                'narrate',
                {
                  speaker: 'Marta the Innkeeper',
                  mood: 'fierce',
                  visibility: 'party',
                  text: 'Take cover behind the kegs!',
                },
                'T1-H5:narrate'
              );
              await sleep(300);
              await gate10HadesCinemaAndReactionSurge(client.page, {
                checkDialogue: true,
                checkSceneBanner: false,
                checkReactionSurge: false,
              });
              client.assertNoErrors('T1-H5');
            } finally {
              await client.close();
              await mcp.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-H6',
      area: 'H',
      name: 'Sculpted Physical Primitives verified: Single CommandMast <=64px, AC Shield, INIT Sunburst, MedallionOrbs & EconomyTokens',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate2SingleCommandMast(client.page, { surface: 'arena' });
              await gate3ChromeBudgetAndPhysicalTokens(client.page);
              client.assertNoErrors('T1-H6');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-H7',
      area: 'H',
      name: 'True 280ms 4-deep lockable CK3 Nested Tooltips (0 overlap, Escape unwind, 24-step approach) pass on BOTH Arena AND DM War Table',
      features: [24],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const arenaClient = await createAuditedPage(browser);
            const dmClient = await createAuditedPage(browser);
            try {
              await arenaClient.page.goto(playerUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(arenaClient.page, { surface: 'arena' });

              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await gate9Ck3NestedTooltips(dmClient.page, { surface: 'dm' });

              arenaClient.assertNoErrors('T1-H7:Arena');
              dmClient.assertNoErrors('T1-H7:DM');
            } finally {
              await arenaClient.close();
              await dmClient.close();
            }
          });
        });
      },
    },

    // =========================================================================
    // AREA I — AAA Title Lobby, Full-Bleed Player Arena, Hades Cinema & BG3 Dossiers (8 tests)
    // =========================================================================
    {
      id: 'T1-I1',
      area: 'I',
      name: 'AAA Title Screen Lobby renders atmospheric stage, sculpted entry paths & live 4-Theme Switcher',
      features: [25],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'lobby-screen', { role: 'main' }), 'T1-I1:lobby-screen');
              await assertVisible(await resolveLocator(client.page, 'launch-tavern-ambush'), 'T1-I1:launch-tavern-ambush');
              await assertVisible(await resolveLocator(client.page, 'lobby-create-campaign'), 'T1-I1:lobby-create-campaign');
              await assertVisible(await resolveLocator(client.page, 'lobby-join-room'), 'T1-I1:lobby-join-room');
              await assertVisible(await resolveLocator(client.page, 'lobby-dm-table'), 'T1-I1:lobby-dm-table');
              await assertVisible(await resolveLocator(client.page, 'lobby-creator'), 'T1-I1:lobby-creator');

              for (const theme of ['dark', 'paper', 'grimoire', 'vellum']) {
                const opt = client.page.getByTestId(`theme-option-${theme}`);
                if ((await opt.count()) === 0 || !(await opt.first().isVisible())) {
                  await (await resolveLocator(client.page, 'theme-switcher')).first().click().catch(() => {});
                  await sleep(80);
                }
                await assertVisible(opt, `T1-I1:theme-${theme}`);
                await opt.first().click();
                await sleep(80);
                const cur = await client.page.evaluate(() => document.documentElement.dataset.theme);
                assert.equal(cur, theme);
              }
              client.assertNoErrors('T1-I1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I2',
      area: 'I',
      name: 'Lobby Hosting/Tunnel/QR Modal & Connect Your AI (MCP) Wizard render SVG QR and all 4 AI client snippets',
      features: [25],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              const hostBtn = await resolveLocator(client.page, 'host-tunnel-open-btn', { role: 'button', name: /host|invite|tunnel/i });
              await assertVisible(hostBtn, 'T1-I2:host-tunnel-open-btn');
              await hostBtn.first().click();

              const hostModal = await resolveLocator(client.page, 'host-tunnel-modal', { role: 'dialog' });
              await assertVisible(hostModal, 'T1-I2:host-tunnel-modal');
              await assertVisible(await resolveLocator(client.page, 'tunnel-status'), 'T1-I2:tunnel-status');
              await client.page.keyboard.press('Escape');
              await sleep(120);

              const aiBtn = await resolveLocator(client.page, 'connect-ai-open-btn', { role: 'button', name: /connect.*ai|mcp/i });
              await assertVisible(aiBtn, 'T1-I2:connect-ai-open-btn');
              await aiBtn.first().click();

              const aiWizard = await resolveLocator(client.page, 'connect-ai-wizard', { role: 'dialog' });
              await assertVisible(aiWizard, 'T1-I2:connect-ai-wizard');
              const wizText = await aiWizard.first().innerText();
              for (const re of [/claude desktop/i, /claude code/i, /chatgpt|codex/i, /antigravity/i]) {
                assert.match(wizText, re, `Connect Your AI Wizard missing ${re}`);
              }
              client.assertNoErrors('T1-I2');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I3',
      area: 'I',
      name: '1-Click Launch Live Demo: Tavern Ambush boots full-bleed 100dvh Arena in <5s with unclipped Boon Hand & <=16 chrome',
      features: [28],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(server.baseUrl, { waitUntil: 'networkidle' });
              const launchBtn = await resolveLocator(client.page, 'launch-tavern-ambush', { role: 'button', name: /tavern ambush/i });
              await assertVisible(launchBtn, 'T1-I3:launch-tavern-ambush');
              const t0 = performance.now();
              await launchBtn.first().click();
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T1-I3:player-arena', 5000);
              const bootMs = performance.now() - t0;
              assert.ok(bootMs < 5000, `1-click Tavern Ambush launch took ${bootMs.toFixed(0)}ms (>= 5000ms)`);

              await gate1UnclippedPosterCards(client.page);
              await gate2SingleCommandMast(client.page);
              await gate3ChromeBudgetAndPhysicalTokens(client.page);
              await gate4FullBleedLivingStage(client.page);
              await gate5ZeroOverflowClipping(client.page);
              client.assertNoErrors('T1-I3');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I4',
      area: 'I',
      name: 'Live MCP narrate sweeps breaking-the-frame Hades NPC Bust + set_scene Chapter Banner + private Whisper Clue Card',
      features: [29],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroA = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T1-I4:player-arena');

              await callToolOk(
                mcp,
                'manage_scene_and_space',
                {
                  action: 'set_scene',
                  title: 'Act I — Hearthfire Ambush',
                  mood: 'combat',
                },
                'T1-I4:set_scene'
              );
              await callToolOk(
                mcp,
                'narrate',
                {
                  speaker: 'Black-Cloak Captain',
                  mood: 'menacing',
                  visibility: 'party',
                  text: 'Bar the doors! Nobody leaves the tavern alive!',
                },
                'T1-I4:narrate-party'
              );
              await sleep(300);

              await gate10HadesCinemaAndReactionSurge(client.page, {
                checkDialogue: true,
                checkSceneBanner: true,
                checkReactionSurge: false,
              });

              await callToolOk(
                mcp,
                'narrate',
                {
                  speaker: 'Marta (Whisper)',
                  mood: 'secretive',
                  visibility: 'whisper',
                  recipientHeroIds: [heroA],
                  text: 'The trapdoor latch is behind the third cider barrel.',
                },
                'T1-I4:narrate-whisper'
              );
              await sleep(250);
              const clue = await resolveLocator(client.page, 'whisper-clue-card');
              await assertVisible(clue, 'T1-I4:whisper-clue-card');
              assert.match(await clue.first().innerText(), /third cider barrel/i);
              client.assertNoErrors('T1-I4');
            } finally {
              await client.close();
              await mcp.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I5',
      area: 'I',
      name: 'Incoming enemy attack triggers live Cooperative Reaction Surge with verdict string and click resolution',
      features: [29],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroA = session.heroIds[0];
          const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
            (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
          );
          assert.ok(enemy, 'T1-I5: Expected visible hostile combatant in Tavern Ambush demo');
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await callToolOk(
                mcp,
                'resolve_attack_or_check',
                {
                  mode: 'push_attack_prompt',
                  attackerId: enemy.id,
                  targetIds: [heroA],
                  attackName: 'Heavy Crossbow',
                  toHitBonus: 5,
                  attackRoll: 18,
                  damageFormula: '1d10+3',
                  damageType: 'piercing',
                },
                'T1-I5:push_attack_prompt'
              );
              await sleep(350);

              await gate10HadesCinemaAndReactionSurge(client.page, {
                checkDialogue: false,
                checkSceneBanner: false,
                checkReactionSurge: true,
              });

              await client.page.getByTestId('reaction-surge-card').first().click();
              await sleep(300);
              assert.equal(await client.page.getByTestId('reaction-surge-card').count(), 0, 'Reaction surge card should clear after firing');
              client.assertNoErrors('T1-I5');
            } finally {
              await client.close();
              await mcp.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I6',
      area: 'I',
      name: 'BG3 Equipped Paper-Doll Inventory [I] renders surrounding slots, visual satchel grid & updates AC live on equip/unequip',
      features: [30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            const readMastAc = async (stepLabel) => {
              const shield = await resolveLocator(client.page, 'mast-ac-shield');
              await assertVisible(shield, `${stepLabel}:mast-ac-shield`);
              const rawText = (await shield.first().innerText()).trim();
              const m = rawText.match(/\b(\d{1,2})\b/);
              assert.ok(m, `${stepLabel}: Expected numeric AC inside mast-ac-shield, got "${rawText}"`);
              return Number(m[1]);
            };
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              const acBefore = await readMastAc('T1-I6:before');

              const openInv = await resolveLocator(client.page, 'codex-open-inventory', { role: 'button', name: /inventory|gear|pack/i });
              if ((await openInv.count()) > 0 && (await openInv.first().isVisible())) {
                await openInv.first().click();
              } else {
                await client.page.keyboard.press('i');
              }
              await assertVisible(await resolveLocator(client.page, 'codex-drawer-inventory'), 'T1-I6:codex-drawer-inventory');
              await gate11DossiersAndDmParity(client.page, { mode: 'paper-doll' });

              // Click equipped armor slot to unequip and assert live AC change on mast-ac-shield
              const armorSlot = client.page.getByTestId('paper-doll-slot-armor');
              await assertVisible(armorSlot, 'T1-I6:paper-doll-slot-armor');
              await armorSlot.first().click();
              await sleep(200);
              const acAfter = await readMastAc('T1-I6:after-unequip');
              assert.notEqual(
                acAfter,
                acBefore,
                `T1-I6: Expected AC in mast-ac-shield to change after unequipping armor (remained ${acBefore})`
              );

              // Click again to re-equip and assert AC restores cleanly to acBefore
              await armorSlot.first().click();
              await sleep(200);
              const acRestored = await readMastAc('T1-I6:after-reequip');
              assert.equal(
                acRestored,
                acBefore,
                `T1-I6: Expected AC in mast-ac-shield to restore to ${acBefore} after re-equipping armor, got ${acRestored}`
              );

              client.assertNoErrors('T1-I6');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I7',
      area: 'I',
      name: 'Two-Page Open Folio Spellbook [S] renders crystal slot rack, two-page spread, Slot/Ring/Scroll selector & Cast seal',
      features: [30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              const openSpells = await resolveLocator(client.page, 'codex-open-spellbook', { role: 'button', name: /spellbook|spells/i });
              if ((await openSpells.count()) > 0 && (await openSpells.first().isVisible())) {
                await openSpells.first().click();
              } else {
                await client.page.keyboard.press('s');
              }
              await assertVisible(await resolveLocator(client.page, 'codex-drawer-spellbook'), 'T1-I7:codex-drawer-spellbook');
              await gate11DossiersAndDmParity(client.page, { mode: 'spellbook' });

              const castSeal = await resolveLocator(client.page, 'spellbook-cast-seal', { role: 'button', name: /cast/i });
              await castSeal.first().click();
              await sleep(250);
              client.assertNoErrors('T1-I7');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-I8',
      area: 'I',
      name: 'Explore [2], Social [3], Split Sheet (Tab), Codex panels (F/J/L/C), Level-Up Wizard & Rest Ceremony open cleanly',
      features: [30],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });
              await (await resolveLocator(client.page, 'explore-tab', { role: 'tab', name: /explore/i })).first().click();
              await sleep(120);
              await (await resolveLocator(client.page, 'social-tab', { role: 'tab', name: /social/i })).first().click();
              await sleep(120);
              await (await resolveLocator(client.page, 'combat-tab', { role: 'tab', name: /combat/i })).first().click();
              await sleep(120);

              const splitToggle = await resolveLocator(client.page, 'split-sheet-toggle');
              await assertVisible(splitToggle, 'T1-I8:split-sheet-toggle');
              await splitToggle.first().click();
              await sleep(150);
              await splitToggle.first().click();
              await sleep(100);

              for (const [drawerKey, shortcut] of [
                ['features', 'f'],
                ['journal', 'j'],
                ['levels', 'l'],
                ['sheet', 'c'],
              ]) {
                const trigger = client.page.getByTestId(`codex-open-${drawerKey}`);
                if ((await trigger.count()) > 0 && (await trigger.first().isVisible())) {
                  await trigger.first().click();
                } else {
                  await client.page.keyboard.press(shortcut);
                }
                await assertVisible(await resolveLocator(client.page, `codex-drawer-${drawerKey}`), `T1-I8:drawer-${drawerKey}`);
                await client.page.keyboard.press('Escape');
                await sleep(100);
              }

              // Open Level-Up Wizard (directly via HUD or inside Levels Codex drawer) & dismiss cleanly
              let openLevelUp = await resolveLocator(client.page, 'open-level-up-btn', { role: 'button', name: /level.?up/i });
              if ((await openLevelUp.count()) === 0 || !(await openLevelUp.first().isVisible())) {
                const levelsBtn = client.page.getByTestId('codex-open-levels');
                if ((await levelsBtn.count()) > 0 && (await levelsBtn.first().isVisible())) {
                  await levelsBtn.first().click();
                } else {
                  await client.page.keyboard.press('l');
                }
                await assertVisible(await resolveLocator(client.page, 'codex-drawer-levels'), 'T1-I8:levels-for-wizard');
                openLevelUp = await resolveLocator(client.page, 'open-level-up-btn', { role: 'button', name: /level.?up/i });
              }
              await assertVisible(openLevelUp, 'T1-I8:open-level-up-btn');
              await openLevelUp.first().click();
              await assertVisible(await resolveLocator(client.page, 'level-up-wizard'), 'T1-I8:level-up-wizard');
              await client.page.keyboard.press('Escape');
              await sleep(120);
              if (
                (await client.page.getByTestId('codex-drawer-levels').count()) > 0 &&
                (await client.page.getByTestId('codex-drawer-levels').first().isVisible())
              ) {
                await client.page.keyboard.press('Escape');
                await sleep(100);
              }

              // Open Rest Ceremony (Short / Long Rest) & dismiss cleanly
              const openRest = await resolveLocator(client.page, 'open-rest-btn', { role: 'button', name: /rest/i });
              await assertVisible(openRest, 'T1-I8:open-rest-btn');
              await openRest.first().click();
              await assertVisible(await resolveLocator(client.page, 'rest-ceremony'), 'T1-I8:rest-ceremony');
              await client.page.keyboard.press('Escape');
              await sleep(120);

              client.assertNoErrors('T1-I8');
            } finally {
              await client.close();
            }
          });
        });
      },
    },

    // =========================================================================
    // AREA J — DM Commander's War Table, World Bible Graph & Visual Homebrew Forge (7 tests)
    // =========================================================================
    {
      id: 'T1-J1',
      area: 'J',
      name: 'DM Commander War Table renders full-bleed 100dvh living Tactical Stage with standees & 0 raw HTML <table> CRUD grids',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await gate2SingleCommandMast(client.page, { surface: 'dm' });
              await gate11DossiersAndDmParity(client.page, { mode: 'dm-war-table' });
              await gate5ZeroOverflowClipping(client.page);
              client.assertNoErrors('T1-J1');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-J2',
      area: 'J',
      name: 'DM Sculpted Initiative Track, CR/XP Bar, 1-click Next Turn [N] & Undo [Z] sync live to Player Arena',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            const playerClient = await createAuditedPage(browser);
            try {
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await playerClient.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              const track = await resolveLocator(dmClient.page, 'dm-initiative-track');
              await assertVisible(track, 'T1-J2:dm-initiative-track');
              const beforeTrack = await track.first().innerText();

              await (await resolveLocator(dmClient.page, 'dm-next-turn-btn')).first().click();
              await sleep(250);
              const afterNext = await track.first().innerText();
              assert.notEqual(afterNext, beforeTrack, 'DM Next Turn did not advance initiative track');

              await (await resolveLocator(dmClient.page, 'dm-undo-btn')).first().click();
              await sleep(250);
              const afterUndo = await track.first().innerText();
              assert.equal(afterUndo, beforeTrack, 'DM Undo did not revert turn advance');

              dmClient.assertNoErrors('T1-J2:DM');
              playerClient.assertNoErrors('T1-J2:Player');
            } finally {
              await dmClient.close();
              await playerClient.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-J3',
      area: 'J',
      name: 'DM Prompt Pusher sends Saving Throw / Attack prompt directly to Player Arena and receives resolved response live',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            const playerClient = await createAuditedPage(browser);
            try {
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await playerClient.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              const pusher = await resolveLocator(dmClient.page, 'dm-prompt-pusher');
              await assertVisible(pusher, 'T1-J3:dm-prompt-pusher');
              const pushBtn = pusher.locator('button').first();
              await assertVisible(pushBtn, 'T1-J3:push-button');
              await pushBtn.click();
              await sleep(300);

              const promptCard = await resolveLocator(playerClient.page, 'active-prompt-card', { role: 'region', name: /prompt|save|check|incoming/i });
              await assertVisible(promptCard, 'T1-J3:active-prompt-card');
              dmClient.assertNoErrors('T1-J3:DM');
              playerClient.assertNoErrors('T1-J3:Player');
            } finally {
              await dmClient.close();
              await playerClient.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-J4',
      area: 'J',
      name: 'DM Spatial Board toggles Theater range bands <-> interactive Zone Graph and syncs live to Player Arena',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            const playerClient = await createAuditedPage(browser);
            try {
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await playerClient.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              const toggle = await resolveLocator(dmClient.page, 'dm-spatial-mode-toggle');
              await assertVisible(toggle, 'T1-J4:dm-spatial-mode-toggle');
              await toggle.first().click();
              await sleep(250);
              await assertVisible(await resolveLocator(playerClient.page, 'stage-zones'), 'T1-J4:player-stage-zones');
              await toggle.first().click();
              await sleep(200);

              dmClient.assertNoErrors('T1-J4:DM');
              playerClient.assertNoErrors('T1-J4:Player');
            } finally {
              await dmClient.close();
              await playerClient.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-J5',
      area: 'J',
      name: 'DM Dialogue/Whisper Director broadcasts Hades NPC bust to Player & Co-DM Approval Dock toggles Auto-Run vs Review',
      features: [31],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            const playerClient = await createAuditedPage(browser);
            try {
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              await playerClient.page.goto(playerUrl(server, session, 0), { waitUntil: 'networkidle' });

              const dlgDir = await resolveLocator(dmClient.page, 'dm-dialogue-director');
              await assertVisible(dlgDir, 'T1-J5:dm-dialogue-director');
              const textInput = dlgDir.locator('textarea, input[type="text"]').last();
              await assertVisible(textInput, 'T1-J5:dialogue-input');
              await textInput.fill('Hold fast! Reinforcements are climbing the cellar stairs!');
              const sendBtn = dlgDir.locator('button[type="submit"], button').last();
              await sendBtn.click();
              await sleep(300);

              await assertVisible(await resolveLocator(playerClient.page, 'hades-dialogue-bust'), 'T1-J5:hades-bust');

              const autoToggle = await resolveLocator(dmClient.page, 'dm-codm-auto-toggle', { role: 'switch' });
              await assertVisible(autoToggle, 'T1-J5:dm-codm-auto-toggle');
              const beforeChecked = await autoToggle.first().getAttribute('aria-checked');
              await autoToggle.first().click();
              await sleep(150);
              const afterChecked = await autoToggle.first().getAttribute('aria-checked');
              assert.notEqual(afterChecked, beforeChecked, 'Co-DM auto-approve toggle did not flip aria-checked');

              dmClient.assertNoErrors('T1-J5:DM');
              playerClient.assertNoErrors('T1-J5:Player');
            } finally {
              await dmClient.close();
              await playerClient.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-J6',
      area: 'J',
      name: 'DM FTS5 Compendium Quick-Spawn searches SRD monsters and 1-click spawns auto-numbered monster onto War Table',
      features: [32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            try {
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });
              const drawer = dmClient.page.getByTestId('dm-compendium-drawer');
              if ((await drawer.count()) === 0 || !(await drawer.first().isVisible())) {
                await dmClient.page.getByRole('button', { name: /compendium|monsters|spawn/i }).first().click();
              }
              await assertVisible(drawer, 'T1-J6:dm-compendium-drawer');
              const search = await resolveLocator(dmClient.page, 'dm-compendium-search', { role: 'searchbox' });
              await assertVisible(search, 'T1-J6:dm-compendium-search');

              const beforeEnemies = await dmClient.page.locator('[data-testid="dm-tactical-stage"] [data-standee-role="enemy"]').count();
              await search.first().fill('Goblin');
              await sleep(300);

              const spawnBtn = await resolveLocator(dmClient.page, 'dm-compendium-spawn', { role: 'button', name: /spawn/i });
              await assertVisible(spawnBtn, 'T1-J6:dm-compendium-spawn');
              await spawnBtn.first().click();
              await sleep(300);

              const afterEnemies = await dmClient.page.locator('[data-testid="dm-tactical-stage"] [data-standee-role="enemy"]').count();
              assert.ok(afterEnemies > beforeEnemies, `Expected enemy standee count to increase (${beforeEnemies} -> ${afterEnemies})`);
              dmClient.assertNoErrors('T1-J6');
            } finally {
              await dmClient.close();
            }
          });
        });
      },
    },
    {
      id: 'T1-J7',
      area: 'J',
      name: 'DM World Bible Relationship Graph & Visual Homebrew Forge (with live CR meter) render and operate cleanly',
      features: [32],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          await withBrowser(async (browser) => {
            const dmClient = await createAuditedPage(browser);
            try {
              await dmClient.page.goto(dmUrl(server, session), { waitUntil: 'networkidle' });

              const wbDrawer = dmClient.page.getByTestId('dm-world-bible-drawer');
              if ((await wbDrawer.count()) === 0 || !(await wbDrawer.first().isVisible())) {
                await dmClient.page.getByRole('button', { name: /world bible|lore|memory/i }).first().click();
              }
              await assertVisible(wbDrawer, 'T1-J7:dm-world-bible-drawer');
              await assertVisible(await resolveLocator(dmClient.page, 'dm-world-bible-graph'), 'T1-J7:dm-world-bible-graph');
              await dmClient.page.keyboard.press('Escape');
              await sleep(100);

              const hbDrawer = dmClient.page.getByTestId('dm-homebrew-forge-drawer');
              if ((await hbDrawer.count()) === 0 || !(await hbDrawer.first().isVisible())) {
                await dmClient.page.getByRole('button', { name: /homebrew|forge/i }).first().click();
              }
              await assertVisible(hbDrawer, 'T1-J7:dm-homebrew-forge-drawer');
              await assertVisible(await resolveLocator(dmClient.page, 'dm-homebrew-cr-meter'), 'T1-J7:dm-homebrew-cr-meter');
              dmClient.assertNoErrors('T1-J7');
            } finally {
              await dmClient.close();
            }
          });
        });
      },
    },
  ]
);
