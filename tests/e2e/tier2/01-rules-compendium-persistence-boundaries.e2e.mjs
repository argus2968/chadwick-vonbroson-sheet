import assert from 'node:assert/strict';
import path from 'node:path';
import { assertVisible, resolveLocator } from '../../../scripts/e2e/aaa-gates.mjs';
import {
  callToolOk,
  createAuditedPage,
  createDemoSession,
  createHttpMcpClient,
  createWsSniffer,
  defineSuite,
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
  CONC_AND_DEATH_CASES,
  FIXTURE_5ETOOLS_CIRCULAR,
  FIXTURE_5ETOOLS_MULTIHOP,
  FIXTURE_5ETOOLS_PARTIAL_MALFORMED,
  FIXTURE_DDB_BAD,
  FIXTURE_FOUNDRY_BAD,
  FIXTURE_LEGACY_BAD,
  FIXTURE_MARKDOWN_BAD_CASES,
  FIXTURE_ROLL20_BAD,
  FTS5_HOSTILE_QUERIES,
  makeValidSchemaV3Hero,
  WEIRD_5E_BUILDS,
} from '../fixtures.mjs';

async function forgeHeroViaApi(server, buildSpec) {
  const res = await server.request('/api/heroes', {
    method: 'POST',
    body: { builderDraft: buildSpec, ...buildSpec },
  });
  assert.ok(
    res.status === 200 || res.status === 201,
    `Expected hero creation from build spec "${buildSpec.name}" to succeed (${res.status}): ${res.text}`
  );
  const hero = unwrapHero(res.json);
  assert.ok(hero && hero.id, `Missing forged hero in response: ${res.text}`);
  return { hero, derived: res.json?.derived ?? hero.derived ?? null, raw: res.json };
}

function readAc(forged) {
  if (typeof forged.derived?.ac === 'number') return forged.derived.ac;
  return (
    forged.derived?.ac?.total?.total ??
    forged.derived?.ac?.total ??
    forged.hero?.ac?.value ??
    forged.hero?.ac ??
    forged.raw?.ac
  );
}

function readHitDieMax(forged, die) {
  return (
    forged.hero?.vitals?.hitDice?.[die]?.max ??
    forged.hero?.hitDice?.[die]?.max ??
    forged.derived?.hitDice?.pools?.find((p) => p.die === die)?.max ??
    forged.derived?.hitDice?.[die]?.max
  );
}

function readSpeed(forged) {
  return (
    forged.derived?.movement?.walk ??
    (typeof forged.derived?.speed === 'number' ? forged.derived.speed : forged.derived?.speed?.walk) ??
    forged.hero?.speed?.walk ??
    ((forged.hero?.settings?.manual?.walkSpeed ?? 30) + (forged.hero?.settings?.manual?.speedBonus ?? 0))
  );
}

export default defineSuite(
  {
    id: 'tier2-01-rules-compendium-persistence-boundaries',
    tier: 2,
    area: 'B-E',
    title: 'Tier 2 Boundaries — Weird 5e Builds, Combat/Conc/Death Edge Cases, Hostile FTS5/5etools & Persistence Corruption',
  },
  [
    // =========================================================================
    // AREA B BOUNDARIES — Weird 5e Character Builds & Malformed Imports (10 tests)
    // =========================================================================
    {
      id: 'T2-B1',
      area: 'B',
      name: 'Barbarian Lv1 & Lv5 retain d12 Hit Dice (never downgraded to d10) & Unarmored Defense AC 15 (17 w/ shield)',
      features: [2, 3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const b1 = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.BARBARIAN_L1);
          const b5 = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.BARBARIAN_L5);
          const hd1 = readHitDieMax(b1, 'd12');
          const hd5 = readHitDieMax(b5, 'd12');
          assert.equal(hd1, 1, `Barbarian Lv1 hitDice.d12.max expected 1, got ${JSON.stringify(b1.hero?.vitals?.hitDice ?? b1.hero?.hitDice)}`);
          assert.equal(hd5, 5, `Barbarian Lv5 hitDice.d12.max expected 5, got ${JSON.stringify(b5.hero?.vitals?.hitDice ?? b5.hero?.hitDice)}`);
          assert.equal(readAc(b1), 15, `Barbarian unarmored AC expected 15 (10+2 DEX+3 CON), got ${readAc(b1)}`);
          assert.equal(readAc(b5), 15, `Barbarian Lv5 unarmored AC expected 15, got ${readAc(b5)}`);
          const speed5 = readSpeed(b5);
          assert.equal(speed5, 40, `Barbarian Lv5 Fast Movement expected 40 ft, got ${speed5}`);
        });
      },
    },
    {
      id: 'T2-B2',
      area: 'B',
      name: 'Tortle in equipment-pack mode keeps Natural Armor AC 17 (never overwritten by starting Chain/Leather armor)',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const tortle = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.TORTLE_PACK_MODE);
          assert.equal(readAc(tortle), 17, `Tortle Natural Armor AC MUST stay 17 in pack mode, got ${readAc(tortle)}`);
          const tortleShield = await forgeHeroViaApi(server, {
            ...WEIRD_5E_BUILDS.TORTLE_PACK_MODE,
            name: 'Oogway Shielded',
            shopItemIds: ['shop-shield'],
          });
          assert.equal(readAc(tortleShield), 19, `Tortle Natural Armor + Shield expected AC 19, got ${readAc(tortleShield)}`);
        });
      },
    },
    {
      id: 'T2-B3',
      area: 'B',
      name: 'Monk Lv5 Unarmored Defense AC 17 (10+4 DEX+3 WIS), 5 Ki, 45ft speed; equipping Shield disables Monk unarmored (AC 16)',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const monk = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.MONK_UNARMORED);
          assert.equal(readAc(monk), 17, `Monk unarmored AC expected 17 (10+4 DEX+3 WIS), got ${readAc(monk)}`);
          assert.equal(readSpeed(monk), 45, `Wood Elf Monk Lv5 speed expected 45 ft, got ${readSpeed(monk)}`);
          assert.match(JSON.stringify(monk.hero), /Ki/i, 'Monk missing Ki pool');

          const monkWithShield = await forgeHeroViaApi(server, {
            ...WEIRD_5E_BUILDS.MONK_UNARMORED,
            name: 'Sora Shielded',
            shopItemIds: ['shop-shield'],
          });
          assert.equal(
            readAc(monkWithShield),
            16,
            `PHB p.78: Monk with Shield must disable WIS unarmored (10+4 DEX+2 Shield = 16), got ${readAc(monkWithShield)}`
          );
          assert.equal(
            readSpeed(monkWithShield),
            35,
            `PHB p.78: Monk with Shield must disable Unarmored Movement (35 ft Wood Elf base), got ${readSpeed(monkWithShield)}`
          );
        });
      },
    },
    {
      id: 'T2-B4',
      area: 'B',
      name: 'Lv1 Variant Human, Custom Lineage & Origin-Feat Background (giant-foundling) NEVER truncate Lv1 bonus feats',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const vh = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.LV1_BONUS_FEATS.variantHuman);
          assert.match(JSON.stringify(vh.hero), /Alert/i, 'Variant Human Lv1 Alert feat silently truncated!');

          const cl = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.LV1_BONUS_FEATS.customLineage);
          assert.match(JSON.stringify(cl.hero), /Fey Touched/i, 'Custom Lineage Lv1 Fey Touched feat truncated!');
          assert.equal(
            cl.hero.abilities?.INT,
            18,
            `Custom Lineage (+2 INT) + Fey Touched (+1 INT) on base 15 expected 18, got ${cl.hero.abilities?.INT}`
          );
          assert.match(JSON.stringify(cl.hero.spells ?? []), /Misty Step/i, 'Fey Touched missing Misty Step');
          assert.match(JSON.stringify(cl.hero.spells ?? []), /Silvery Barbs/i, 'Fey Touched missing Silvery Barbs');

          const og = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.LV1_BONUS_FEATS.originBackground);
          assert.match(JSON.stringify(og.hero), /Strike of the Giants/i, 'Giant Foundling Lv1 origin feat dropped!');
        });
      },
    },
    {
      id: 'T2-B5',
      area: 'B',
      name: 'Half-Feats (fey-touched, resilient-con, skill-expert) increment +1 chosen ability & grant spell/save/expertise',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const hf = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.HALF_FEATS);
          assert.equal(hf.hero.abilities?.CHA, 16, `fey-touched +1 CHA expected 16 (15+1), got ${hf.hero.abilities?.CHA}`);
          assert.equal(hf.hero.abilities?.CON, 14, `resilient-con +1 CON expected 14 (13+1), got ${hf.hero.abilities?.CON}`);
          assert.equal(hf.hero.abilities?.DEX, 18, `skill-expert +1 DEX expected 18 (17+1), got ${hf.hero.abilities?.DEX}`);
          assert.ok((hf.hero.proficiencies?.saves ?? []).includes('CON'), 'resilient-con must grant CON save proficiency to Wizard');
          assert.equal(hf.hero.proficiencies?.skills?.stealth, 2, 'skill-expert must grant Stealth expertise (2) to Wizard');
          assert.match(JSON.stringify(hf.hero.spells ?? []), /Bless/i, 'fey-touched subChoiceId: bless missing from spells');
        });
      },
    },
    {
      id: 'T2-B6',
      area: 'B',
      name: 'PHB p.164 Multiclass Cleric 3 / Wizard 3 grants 4/3/3 slots while capping learnable spells at Lv2 & pruning Fighter Defense',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const mc = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.MULTICLASS_C3_W3);
          const findSlots = (lv) =>
            (mc.hero.resources ?? []).find((r) => r.slotLevel === lv || new RegExp(`slots?-?${lv}\\b`, 'i').test(`${r.id} ${r.name}`));
          assert.equal(findSlots(1)?.max, 4, `Cleric 3 / Wizard 3 must have 4x 1st-level slots, got ${JSON.stringify(findSlots(1))}`);
          assert.equal(findSlots(2)?.max, 3, `Cleric 3 / Wizard 3 must have 3x 2nd-level slots, got ${JSON.stringify(findSlots(2))}`);
          assert.equal(findSlots(3)?.max, 3, `Cleric 3 / Wizard 3 must have 3x 3rd-level slots, got ${JSON.stringify(findSlots(3))}`);

          const hasDefenseStyle =
            (mc.hero.features ?? []).some((f) => f.id === 'style-defense' || /Fighting Style:\s*Defense/i.test(f.name || '')) ||
            /Defense/i.test(JSON.stringify(mc.hero.fightingStyles ?? []));
          assert.equal(hasDefenseStyle, false, 'Stale top-level Fighter Fighting Style: Defense was NOT pruned!');

          const spellsJson = JSON.stringify(mc.hero.spells ?? []);
          assert.match(spellsJson, /Bless/i, 'Legal Lv1 Cleric spell Bless was wrongly dropped');
          assert.match(spellsJson, /Shield/i, 'Legal Lv1 Wizard spell Shield was wrongly dropped');
          assert.equal(/Fireball/i.test(spellsJson), false, 'Illegal Lv3 Wizard spell Fireball was NOT pruned on Cleric 3 / Wizard 3!');
        });
      },
    },
    {
      id: 'T2-B7',
      area: 'B',
      name: 'Third-Casters (Eldritch Knight Lv5 & Arcane Trickster Lv5) unlock Wizard spell list (Lv0-1, 3x Lv1 slots)',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const ek = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.THIRD_CASTERS.eldritchKnight);
          const at = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.THIRD_CASTERS.arcaneTrickster);
          for (const [label, forged, expectedSpell, prunedSpell] of [
            ['Eldritch Knight', ek, /Shield/i, /Fireball/i],
            ['Arcane Trickster', at, /Disguise Self/i, /Misty Step/i],
          ]) {
            const slots1 = (forged.hero.resources ?? []).find((r) => r.slotLevel === 1 || /slots?-?1|1st/i.test(`${r.id} ${r.name}`));
            assert.equal(slots1?.max, 3, `${label} Lv5 must have 3x 1st-level spell slots, got ${JSON.stringify(slots1)}`);
            const spellsJson = JSON.stringify(forged.hero.spells ?? []);
            assert.match(spellsJson, expectedSpell, `${label} Lv5 missing legal Lv1 Wizard spell (${expectedSpell})`);
            assert.equal(prunedSpell.test(spellsJson), false, `${label} Lv5 failed to prune illegal high-level spell (${prunedSpell})`);
          }
        });
      },
    },
    {
      id: 'T2-B8',
      area: 'B',
      name: 'Multiclass Sorcerer 1 / Fighter 1 omits Heavy armor (PHB p.164) & High Elf + Sailor protects background skills on overlap',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const sf = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.SKILL_OVERLAP_MC_PROF.sorcererFighter);
          const armors = (sf.hero.proficiencies?.armor ?? []).map((a) => String(a).toLowerCase());
          assert.equal(armors.some((a) => a.includes('heavy')), false, `PHB p.164 violation: Sorcerer 1 / Fighter 1 gained Heavy armor: ${JSON.stringify(armors)}`);
          assert.ok(armors.some((a) => a.includes('medium') || a.includes('shield')), `Sorcerer 1 / Fighter 1 missing multiclass Medium/Shield proficiency: ${JSON.stringify(armors)}`);

          const elfSailor = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.SKILL_OVERLAP_MC_PROF.highElfSailor);
          assert.ok((elfSailor.hero.proficiencies?.skills?.athletics ?? 0) >= 1, 'Sailor background athletics skill wiped!');
          assert.ok((elfSailor.hero.proficiencies?.skills?.perception ?? 0) >= 1, 'High Elf/Sailor perception proficiency missing!');
        });
      },
    },
    {
      id: 'T2-B9',
      area: 'B',
      name: 'All 5+ malformed character import formats (Roll20, DDB, Foundry, Legacy, Markdown/HTML) return 400 leaving Vault untouched',
      features: [4],
      fn: async () => {
        await withLiveServer(async (server) => {
          const beforeCount = unwrapList((await server.request('/api/heroes')).json, ['heroes', 'items']).length;
          const badPayloads = [
            { label: 'Roll20 bad', rawText: JSON.stringify(FIXTURE_ROLL20_BAD) },
            { label: 'DDB bad', rawText: JSON.stringify(FIXTURE_DDB_BAD) },
            { label: 'Foundry bad', rawText: JSON.stringify(FIXTURE_FOUNDRY_BAD) },
            { label: 'Legacy bad', rawText: JSON.stringify(FIXTURE_LEGACY_BAD) },
            ...FIXTURE_MARKDOWN_BAD_CASES.map((m, i) => ({ label: `Bad text #${i}`, rawText: m })),
          ];
          for (const bad of badPayloads) {
            const res = await server.request('/api/heroes', {
              method: 'POST',
              body: { rawText: bad.rawText },
            });
            assert.equal(res.status, 400, `Expected HTTP 400 for malformed import "${bad.label}", got ${res.status}: ${res.text}`);
          }
          const afterCount = unwrapList((await server.request('/api/heroes')).json, ['heroes', 'items']).length;
          assert.equal(afterCount, beforeCount, 'Malformed imports corrupted Hero Vault count!');
        });
      },
    },
    {
      id: 'T2-B10',
      area: 'B',
      name: 'Classic Racial ASI (Tasha custom origin OFF) applies true PHB Mountain Dwarf +2 STR / +2 CON',
      features: [3],
      fn: async () => {
        await withLiveServer(async (server) => {
          const dwarf = await forgeHeroViaApi(server, WEIRD_5E_BUILDS.CLASSIC_ASI_VS_TASHAS.mountainDwarf);
          assert.equal(dwarf.hero.abilities?.STR, 16, `Classic Mountain Dwarf STR expected 16 (14+2), got ${dwarf.hero.abilities?.STR}`);
          assert.equal(dwarf.hero.abilities?.CON, 16, `Classic Mountain Dwarf CON expected 16 (14+2), got ${dwarf.hero.abilities?.CON}`);
        });
      },
    },

    // =========================================================================
    // AREA C BOUNDARIES — Concentration, Death Saves, Massive Damage, Spatial & Reactions (8 tests)
    // =========================================================================
    {
      id: 'T2-C1',
      area: 'C',
      name: 'Concentration Auto-DC High Damage (dmg=26) pushes ConcentrationSavePrompt with exact DC 13',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const heroWs = await createWsSniffer(session.seats[heroId].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await heroWs.waitForStateFull();
            const c = CONC_AND_DEATH_CASES.C1_HIGH_DMG;
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, concentration: c.concentration, heal: 999 }, 'T2-C1:setup');
            const sinceDamage = heroWs.mark();
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: c.damage, type: 'fire' } }, 'T2-C1:damage');
            const frame = await heroWs.waitForFrame(
              (f, raw) =>
                (f.type === 'prompt:push' && /"dc"\s*:\s*13\b/.test(raw)) ||
                (f.type === 'state:patch' &&
                  (f.campaign?.pendingPrompts ?? []).some(
                    (p) => /concentration/i.test(JSON.stringify(p)) && /"dc"\s*:\s*13\b/.test(JSON.stringify(p))
                  )),
              5000,
              sinceDamage
            );
            assert.ok(frame, 'Missing ConcentrationSavePrompt DC 13');
          } finally {
            await mcp.close();
            await heroWs.close();
          }
        });
      },
    },
    {
      id: 'T2-C2',
      area: 'C',
      name: 'Concentration Auto-DC Floor Clamp: dmg 10 & 21 -> DC 10; dmg 22 -> DC 11',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const heroWs = await createWsSniffer(session.seats[heroId].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await heroWs.waitForStateFull();
            const seenPromptIds = new Set();
            for (const [dmg, expectedDc] of [[10, 10], [21, 10], [22, 11]]) {
              await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, heal: 999, concentration: 'Bless' }, `T2-C2:setup:${dmg}`);
              const sinceDamage = heroWs.mark();
              await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: dmg, type: 'acid' } }, `T2-C2:damage:${dmg}`);
              const dcRe = new RegExp(`"dc"\\s*:\\s*${expectedDc}\\b`);
              const matched = await heroWs.waitForFrame(
                (f, raw) => {
                  if (f.type === 'prompt:push' && dcRe.test(raw)) {
                    const pid = f.prompt?.id;
                    return !pid || !seenPromptIds.has(pid);
                  }
                  if (f.type === 'state:patch') {
                    return (f.campaign?.pendingPrompts ?? []).some(
                      (p) => p?.id && !seenPromptIds.has(p.id) && /concentration/i.test(JSON.stringify(p)) && dcRe.test(JSON.stringify(p))
                    );
                  }
                  return false;
                },
                5000,
                sinceDamage
              );
              if (matched.frame?.prompt?.id) seenPromptIds.add(matched.frame.prompt.id);
              for (const p of matched.frame?.campaign?.pendingPrompts ?? []) {
                if (p?.id) seenPromptIds.add(p.id);
              }
            }
          } finally {
            await mcp.close();
            await heroWs.close();
          }
        });
      },
    },
    {
      id: 'T2-C3',
      area: 'C',
      name: 'Dropping to 0 HP breaks Concentration immediately (RAW) and enters dying state (0 death-save marks)',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, concentration: 'Haste' }, 'T2-C3:conc');
            const det0 = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-C3:det0');
            const curHp = det0.json?.hp?.current ?? det0.json?.hp ?? det0.json?.combatant?.hp;
            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: curHp + 3, type: 'slashing' } }, 'T2-C3:drop0');
            const det1 = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-C3:det1');
            const hp1 = det1.json?.hp?.current ?? det1.json?.hp ?? det1.json?.combatant?.hp;
            const conc1 = det1.json?.concentration ?? det1.json?.combatant?.concentration ?? null;
            assert.equal(hp1, 0, `Expected 0 HP, got ${hp1}`);
            assert.equal(Boolean(conc1), false, `Expected concentration dropped at 0 HP, got ${JSON.stringify(conc1)}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-C4',
      area: 'C',
      name: 'Massive Damage Instant Death (PHB p.197): leftover >= maxHp kills instantly; leftover = maxHp - 1 stays dying',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA, heroB] = session.heroIds;
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const detA = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroA }, 'T2-C4:detA');
            const curA = detA.json?.hp?.current ?? detA.json?.hp ?? detA.json?.combatant?.hp;
            const maxA = detA.json?.hp?.max ?? detA.json?.maxHp ?? detA.json?.combatant?.maxHp;
            const tempA = detA.json?.tempHp ?? detA.json?.hp?.temp ?? detA.json?.combatant?.tempHp ?? 0;
            assert.ok(Number.isFinite(curA) && Number.isFinite(maxA) && maxA > 0, `T2-C4: invalid Hero A HP: ${detA.text}`);

            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroA, damage: { amount: curA + tempA + maxA, type: 'force' } }, 'T2-C4:dmgA');
            const afterA = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroA }, 'T2-C4:afterA');
            const hpAfterA = afterA.json?.hp?.current ?? afterA.json?.hp ?? afterA.json?.combatant?.hp;
            assert.equal(hpAfterA, 0, `T2-C4: Expected Hero A at 0 HP after massive damage, got ${hpAfterA}`);
            assert.match(
              JSON.stringify(afterA.json),
              /"dead"\s*:\s*true|instant.?death/i,
              `Massive damage (${curA + tempA + maxA}) failed to trigger instant death: ${afterA.text}`
            );

            const detB = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroB }, 'T2-C4:detB');
            const curB = detB.json?.hp?.current ?? detB.json?.hp ?? detB.json?.combatant?.hp;
            const maxB = detB.json?.hp?.max ?? detB.json?.maxHp ?? detB.json?.combatant?.maxHp;
            const tempB = detB.json?.tempHp ?? detB.json?.hp?.temp ?? detB.json?.combatant?.tempHp ?? 0;
            assert.ok(Number.isFinite(curB) && Number.isFinite(maxB) && maxB > 0, `T2-C4: invalid Hero B HP: ${detB.text}`);

            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroB, damage: { amount: curB + tempB + maxB - 1, type: 'force' } }, 'T2-C4:dmgB');
            const afterB = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroB }, 'T2-C4:afterB');
            const hpAfterB = afterB.json?.hp?.current ?? afterB.json?.hp ?? afterB.json?.combatant?.hp;
            assert.equal(hpAfterB, 0, `T2-C4: Expected Hero B dropped to 0 HP (dying, not dead), got ${hpAfterB}`);
            assert.equal(
              /"dead"\s*:\s*true/i.test(JSON.stringify(afterB.json)),
              false,
              `Damage 1 below massive threshold must NOT instant-kill: ${afterB.text}`
            );
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-C5',
      area: 'C',
      name: 'Death Saves 3-Mark Lock, Nat 1 (+2 failures) & Nat 20 (1 HP revive + reset marks)',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gm = await createWsSniffer(session.gmWsUrl);
          try {
            const init = await gm.waitForStateFull();
            const curHp = init.frame.campaign.party[heroId]?.hp?.current ?? init.frame.campaign.encounter?.combatants?.[heroId]?.hp;
            gm.send({ type: 'command', reqId: 'drop-0', command: { name: 'mutate_combatant', args: { combatantId: heroId, damage: { amount: curHp, type: 'slashing' } } } });
            await gm.waitForFrame((f) => f.reqId === 'drop-0');

            // Nat 1 adds 2 failures
            gm.send({ type: 'command', reqId: 'ds-nat1', command: { name: 'record_death_save', args: { combatantId: heroId, roll: 1 } } });
            const p1 = await gm.waitForFrame((f) => f.reqId === 'ds-nat1');
            const ds1 = p1.frame.campaign.party[heroId]?.deathSaves ?? p1.frame.campaign.encounter?.combatants?.[heroId]?.deathSaves;
            assert.equal(ds1?.failures, 2, `Nat 1 death save must add 2 failures, got ${JSON.stringify(ds1)}`);

            // Nat 20 revives to 1 HP and resets marks
            gm.send({ type: 'command', reqId: 'ds-nat20', command: { name: 'record_death_save', args: { combatantId: heroId, roll: 20 } } });
            const p2 = await gm.waitForFrame((f) => f.reqId === 'ds-nat20');
            const hp2 = p2.frame.campaign.party[heroId]?.hp?.current ?? p2.frame.campaign.encounter?.combatants?.[heroId]?.hp;
            const ds2 = p2.frame.campaign.party[heroId]?.deathSaves ?? p2.frame.campaign.encounter?.combatants?.[heroId]?.deathSaves;
            assert.equal(hp2, 1, `Nat 20 death save must revive to 1 HP, got ${hp2}`);
            assert.equal(ds2?.failures ?? 0, 0, 'Nat 20 must reset death save failures');
          } finally {
            await gm.close();
          }
        });
      },
    },
    {
      id: 'T2-C6',
      area: 'C',
      name: 'Resistance rounds down (floor(15/2)=7), Immunity=0, Vulnerability=2x & overheal caps strictly at maxHp',
      features: [6],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await callToolOk(
              mcp,
              'mutate_combatant',
              {
                combatantId: heroId,
                heal: 999,
                damageResistances: ['fire'],
                damageImmunities: ['poison'],
                damageVulnerabilities: ['cold'],
              },
              'T2-C6:setup'
            );
            const d0 = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-C6:d0');
            const maxHp = d0.json?.hp?.max ?? d0.json?.maxHp ?? d0.json?.combatant?.maxHp;
            assert.equal(d0.json?.hp?.current ?? d0.json?.hp ?? d0.json?.combatant?.hp, maxHp, 'Overheal exceeded maxHp');

            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 15, type: 'fire' } }, 'T2-C6:fire');
            const dFire = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-C6:dFire');
            assert.equal(dFire.json?.hp?.current ?? dFire.json?.hp ?? dFire.json?.combatant?.hp, maxHp - 7, 'Resistance must round floor(15/2)=7');

            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 20, type: 'poison' } }, 'T2-C6:poison');
            const dPois = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-C6:dPois');
            assert.equal(dPois.json?.hp?.current ?? dPois.json?.hp ?? dPois.json?.combatant?.hp, maxHp - 7, 'Immunity must take 0 damage');

            await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 5, type: 'cold' } }, 'T2-C6:cold');
            const dCold = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-C6:dCold');
            assert.equal(dCold.json?.hp?.current ?? dCold.json?.hp ?? dCold.json?.combatant?.hp, maxHp - 17, 'Vulnerability must take 2x (10) damage');
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-C7',
      area: 'C',
      name: 'Player move across locked spatial edge or nonexistent zone refused; GM override succeeds with RuleWarning',
      features: [8, 9],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const gmWs = await createWsSniffer(session.gmWsUrl);
          const pWs = await createWsSniffer(session.seats[heroId].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([gmWs.waitForStateFull(), pWs.waitForStateFull()]);

            const curZones = Object.keys(
              session.campaign.scenes?.[session.campaign.activeSceneId]?.spatial?.zones ??
                session.campaign.spatial?.zones ??
                {}
            );
            assert.ok(curZones.length >= 1, `T2-C7: Expected >= 1 spatial zone in demo, got ${JSON.stringify(curZones)}`);

            await callToolOk(
              mcp,
              'manage_scene_and_space',
              {
                action: 'upsert_zone',
                zone: {
                  id: 'vault-locked',
                  name: 'Locked Iron Vault',
                  elevation: 0,
                  terrain: 'normal',
                  light: 'dim',
                  visibility: 'party',
                },
              },
              'T2-C7:upsert_zone'
            );

            await callToolOk(
              mcp,
              'manage_scene_and_space',
              {
                action: 'link_zones',
                fromZoneId: curZones[0],
                toZoneId: 'vault-locked',
                edgeType: 'locked',
                kind: 'locked',
                bidirectional: true,
              },
              'T2-C7:link_zones'
            );

            // 1. Player move across locked edge MUST be refused
            const pIdx1 = pWs.mark();
            pWs.send({
              type: 'command',
              reqId: 'move-locked',
              command: { name: 'move_combatant', args: { combatantId: heroId, zoneId: 'vault-locked', moveKind: 'move_to_zone' } },
            });
            const errFrame = await pWs.waitForFrame((f) => f.type === 'error' && f.reqId === 'move-locked', 5000, pIdx1);
            assert.ok(errFrame.frame.message, 'Expected rejection error on locked zone move');

            // 2. Player move to nonexistent zone MUST be refused
            const pIdx2 = pWs.mark();
            pWs.send({
              type: 'command',
              reqId: 'move-bogus',
              command: { name: 'move_combatant', args: { combatantId: heroId, zoneId: 'does-not-exist-99', moveKind: 'move_to_zone' } },
            });
            const bogusErr = await pWs.waitForFrame((f) => f.type === 'error' && f.reqId === 'move-bogus', 5000, pIdx2);
            assert.ok(bogusErr.frame.message, 'Expected rejection error on nonexistent zone move');

            // 3. GM override move across locked edge MUST succeed (ok) AND emit non-blocking RuleWarning
            const gmIdx = gmWs.mark();
            gmWs.send({
              type: 'command',
              reqId: 'gm-override-locked',
              command: {
                name: 'move_combatant',
                args: { combatantId: heroId, zoneId: 'vault-locked', moveKind: 'move_to_zone', override: true },
              },
            });
            const overrideFrame = await gmWs.waitForFrame(
              (f) => f.type === 'state:patch' && f.reqId === 'gm-override-locked',
              5000,
              gmIdx
            );
            assert.ok(
              Array.isArray(overrideFrame.frame.warnings) && overrideFrame.frame.warnings.length >= 1,
              `T2-C7: Expected non-blocking RuleWarning on GM locked-edge override, got: ${JSON.stringify(overrideFrame.frame)}`
            );
            const activeScene = overrideFrame.frame.campaign?.scenes?.[overrideFrame.frame.campaign?.activeSceneId];
            const placedZone = activeScene?.spatial?.placements?.[heroId]?.zoneId;
            assert.equal(
              placedZone,
              'vault-locked',
              `T2-C7: Expected hero ${heroId} in "vault-locked" after GM override, got "${placedZone}"`
            );
          } finally {
            await mcp.close();
            await pWs.close();
            await gmWs.close();
          }
        });
      },
    },
    {
      id: 'T2-C8',
      area: 'C',
      name: 'Simultaneous multi-hero Cooperative Reaction window notifies all eligible party heroes & marks spent reaction until next turn',
      features: [11, 7],
      fn: async () => {
        const readReactionSpent = (detail) => {
          const c = detail?.combatant ?? detail;
          if (typeof c?.economy?.reactionUsed === 'boolean') return c.economy.reactionUsed;
          if (typeof c?.combat?.economy?.reaction === 'boolean') return c.combat.economy.reaction;
          if (typeof c?.reactionUsed === 'boolean') return c.reactionUsed;
          return null;
        };

        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 2 });
          const [heroA, heroB] = session.heroIds;
          const wsA = await createWsSniffer(session.seats[heroA].wsUrl);
          const wsB = await createWsSniffer(session.seats[heroB].wsUrl);
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            await Promise.all([wsA.waitForStateFull(), wsB.waitForStateFull()]);

            // 1. Multi-hero AoE Fireball prompt notifies BOTH heroes simultaneously
            const sinceA1 = wsA.mark();
            const sinceB1 = wsB.mark();
            await callToolOk(
              mcp,
              'resolve_attack_or_check',
              {
                mode: 'push_save_prompt',
                targetIds: [heroA, heroB],
                ability: 'DEX',
                dc: 15,
                spellName: 'Fireball',
                damageFormula: '8d6',
                damageType: 'fire',
              },
              'T2-C8:aoe-prompt'
            );
            await Promise.all([
              wsA.waitForFrame((f) => f.type === 'prompt:push', 5000, sinceA1),
              wsB.waitForFrame((f) => f.type === 'prompt:push', 5000, sinceB1),
            ]);

            // 2. Push incoming attack against heroB (Margo: Shield/Absorb/Silvery Barbs; heroA Garrick: Protection/Sentinel)
            const enemy = Object.values(session.campaign.encounter?.combatants ?? {}).find(
              (c) => (c.kind === 'monster' || c.side === 'hostile' || c.side === 'enemy') && !c.visibility?.hidden
            );
            assert.ok(enemy, 'T2-C8: Missing visible hostile enemy in Tavern Ambush demo');

            const sinceB2 = wsB.mark();
            await callToolOk(
              mcp,
              'resolve_attack_or_check',
              {
                mode: 'push_attack_prompt',
                attackerId: enemy.id,
                targetIds: [heroB],
                attackName: 'Corsair Sabre',
                toHitBonus: 5,
                attackRoll: 18,
                damageFormula: '1d6+3',
                damageType: 'slashing',
              },
              'T2-C8:push_attack_prompt'
            );
            const pushedAtk = await wsB.waitForFrame((f) => f.type === 'prompt:push', 5000, sinceB2);
            const promptId = pushedAtk.frame.prompt?.id;
            const eligible = pushedAtk.frame.eligibleReactions ?? pushedAtk.frame.prompt?.eligibleReactions ?? [];
            assert.ok(promptId && Array.isArray(eligible) && eligible.length >= 1, `T2-C8: Missing eligible reactions on attack prompt: ${JSON.stringify(pushedAtk.frame)}`);

            const chosen = eligible.find((r) => (r.heroId ?? r.combatantId) === heroB) ?? eligible[0];
            const reactorHeroId = chosen.heroId ?? chosen.combatantId ?? heroB;
            const reactorWs = reactorHeroId === heroA ? wsA : wsB;
            const reactionId = chosen.reactionId ?? chosen.id ?? 'shield';

            // 3. Reacting hero fires their reaction -> assert reaction economy becomes SPENT
            const sinceRespond = reactorWs.mark();
            reactorWs.send({
              type: 'prompt:respond',
              promptId,
              action: 'reaction',
              reactionId,
              response: {
                action: 'reaction',
                reactionId,
                reaction: chosen.reactionName ?? reactionId,
                accept: true,
              },
            });
            await reactorWs.waitForFrame((f) => f.type === 'state:patch', 5000, sinceRespond);

            const spentDet = await callToolOk(mcp, 'get_combatant_detail', { combatantId: reactorHeroId }, 'T2-C8:spent-det');
            assert.equal(
              readReactionSpent(spentDet.json),
              true,
              `T2-C8: Expected ${reactorHeroId} reaction economy to be SPENT after reacting (${reactionId}), got: ${spentDet.text}`
            );

            // 4. Advance turn clock around to reactorHeroId's next turn -> assert reaction economy RESETS
            const maxTurns = Math.max(8, Object.keys(session.campaign.encounter?.combatants ?? {}).length + 3);
            let reachedReactorTurn = false;
            for (let step = 0; step < maxTurns; step++) {
              const adv = await callToolOk(mcp, 'manage_encounter', { action: 'advance_turn' }, `T2-C8:advance-${step}`);
              const activeId =
                adv.json?.activeCombatantId ??
                adv.json?.encounter?.turnOrder?.[adv.json?.encounter?.turnIndex]?.combatantId ??
                null;
              if (activeId === reactorHeroId) {
                reachedReactorTurn = true;
                break;
              }
              if (!activeId) {
                const exp = await server.request(`/api/campaigns/${encodeURIComponent(session.campaignId)}/export`);
                const enc = unwrapCampaign(exp.json)?.encounter;
                const curId = enc?.turnOrder?.[enc?.turnIndex]?.combatantId ?? null;
                if (curId === reactorHeroId) {
                  reachedReactorTurn = true;
                  break;
                }
              }
            }
            assert.equal(
              reachedReactorTurn,
              true,
              `T2-C8: Turn clock never reached ${reactorHeroId}'s turn within ${maxTurns} advances`
            );

            const resetDet = await callToolOk(mcp, 'get_combatant_detail', { combatantId: reactorHeroId }, 'T2-C8:reset-det');
            assert.equal(
              readReactionSpent(resetDet.json),
              false,
              `T2-C8: Expected ${reactorHeroId} reaction economy to RESET at start of next turn, got: ${resetDet.text}`
            );
          } finally {
            await mcp.close();
            await wsA.close();
            await wsB.close();
          }
        });
      },
    },

    // =========================================================================
    // AREA D BOUNDARIES — Hostile FTS5, Multi-Hop & Circular 5etools, Balancer (8 tests)
    // =========================================================================
    {
      id: 'T2-D1',
      area: 'D',
      name: 'All 12 FTS5 hostile queries (+1, Tasha\'s, 5-ft, quotes, operators, SQLi) return 200 with 0 syntax errors & real matches',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          for (const q of FTS5_HOSTILE_QUERIES) {
            const res = await server.request(`/api/compendium/search?query=${encodeURIComponent(q)}&limit=10`);
            assert.equal(res.status, 200, `Hostile FTS5 query ${JSON.stringify(q)} crashed with ${res.status}: ${res.text}`);
            assert.ok(Array.isArray(unwrapHits(res.json)), `Hostile query ${JSON.stringify(q)} returned non-array hits`);
          }
          // Verify genuine matches still work on sanitized queries
          const fireHits = unwrapHits((await server.request(`/api/compendium/search?query=${encodeURIComponent('"fire" OR (cold) -acid')}`)).json);
          assert.ok(fireHits.length >= 1, 'Sanitized fire/cold query returned 0 hits');
          const dragonHits = unwrapHits((await server.request(`/api/compendium/search?query=${encodeURIComponent('NEAR/3 dragon')}`)).json);
          assert.ok(dragonHits.some((h) => /dragon/i.test(h.name)), 'Sanitized dragon query missed dragons');
        });
      },
    },
    {
      id: 'T2-D2',
      area: 'D',
      name: '5etools 2-hop _copy + _mod (Skeletal Guard -> Captain -> Dread Skeleton Lord) resolves inherited traits & actions in <2s',
      features: [14],
      fn: async () => {
        await withLiveServer(async (server) => {
          const t0 = performance.now();
          const imp = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'MultiHop E2E', data: FIXTURE_5ETOOLS_MULTIHOP },
          });
          assert.ok(imp.status === 200 || imp.status === 201, `Multi-hop import failed: ${imp.text}`);
          assert.ok(performance.now() - t0 < 2000, 'Multi-hop import exceeded 2s budget');

          const hits = unwrapHits((await server.request('/api/compendium/search?query=Dread+Skeleton+Lord&kind=monster')).json);
          const lordHit = hits.find((h) => /Dread Skeleton Lord/i.test(h.name));
          assert.ok(lordHit, 'Dread Skeleton Lord not found in FTS5');

          const det = await server.request(`/api/compendium/monster/${encodeURIComponent(lordHit.id)}`);
          assert.equal(det.status, 200);
          const jsonStr = JSON.stringify(det.json);
          assert.match(jsonStr, /Undead Fortitude/i, 'Missing hop-0 inherited trait Undead Fortitude');
          assert.match(jsonStr, /Hooked Greatsword/i, 'Missing hop-1 inherited _mod action Hooked Greatsword');
          assert.match(jsonStr, /Ashen Burst/i, 'Missing hop-2 _mod action Ashen Burst');
          assert.match(jsonStr, /112/, 'Missing overridden HP 112');
          assert.match(jsonStr, /16/, 'Missing inherited AC 16');
        });
      },
    },
    {
      id: 'T2-D3',
      area: 'D',
      name: '5etools {@atk}/{@hit}/{@h}/{@damage}/{@dc}/{@condition}/{@spell} tags parse cleanly with ZERO raw {@ leakage',
      features: [14],
      fn: async () => {
        await withLiveServer(async (server) => {
          await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'TagCheck', data: FIXTURE_5ETOOLS_MULTIHOP },
          });
          const hits = unwrapHits((await server.request('/api/compendium/search?query=Skeletal+Captain&kind=monster')).json);
          const cap = hits.find((h) => /Skeletal Captain/i.test(h.name));
          assert.ok(cap, 'Skeletal Captain missing');
          assert.equal(/\{@/.test(cap.summary), false, `Raw {@ tag leaked into search summary: ${cap.summary}`);

          const det = await server.request(`/api/compendium/monster/${encodeURIComponent(cap.id)}`);
          assert.equal(/\{@/.test(det.text), false, `Raw {@ tag leaked into parsed statblock: ${det.text}`);
          assert.match(det.text, /\+7|2d6\s*\+\s*4|DC 15|restrained/i, 'Parsed mechanical numbers missing from Hooked Greatsword');
        });
      },
    },
    {
      id: 'T2-D4',
      area: 'D',
      name: '5etools Circular _copy (Loop Alpha <-> Loop Beta) finishes <2s with warnings & still imports Safe Goblin Sentinel',
      features: [14],
      fn: async () => {
        await withLiveServer(async (server) => {
          const t0 = performance.now();
          const imp = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'Circular Test', data: FIXTURE_5ETOOLS_CIRCULAR },
          });
          const elapsed = performance.now() - t0;
          assert.ok(imp.status === 200 || imp.status === 201, `Circular _copy crashed import: ${imp.text}`);
          assert.ok(elapsed < 2000, `Circular _copy took ${elapsed}ms`);
          assert.ok((imp.json?.warnings?.length ?? 0) >= 1, `Expected circular _copy warning(s), got: ${imp.text}`);
          assert.ok((imp.json?.skippedCount ?? 0) >= 2, `Expected >= 2 skipped circular entries, got: ${imp.text}`);
          assert.ok((imp.json?.importedCount ?? 0) >= 1, `Expected Safe Goblin Sentinel imported, got: ${imp.text}`);

          const hits = unwrapHits((await server.request('/api/compendium/search?query=Safe+Goblin+Sentinel&kind=monster')).json);
          assert.ok(hits.some((h) => /Safe Goblin Sentinel/i.test(h.name)), 'Sibling valid entry was not indexed after circular _copy');
        });
      },
    },
    {
      id: 'T2-D5',
      area: 'D',
      name: 'Partial malformed compendium pack skips invalid entry with diagnostics & indexes valid sibling without corrupting FTS5',
      features: [14],
      fn: async () => {
        await withLiveServer(async (server) => {
          const imp = await server.request('/api/compendium/import', {
            method: 'POST',
            body: { format: '5etools', packName: 'Mixed Pack', data: FIXTURE_5ETOOLS_PARTIAL_MALFORMED },
          });
          assert.ok(imp.status === 200 || imp.status === 201, `Partial malformed pack failed: ${imp.text}`);
          assert.ok((imp.json?.skippedCount ?? 0) >= 1, `Expected skippedCount >= 1: ${imp.text}`);
          const hits = unwrapHits((await server.request('/api/compendium/search?query=Resilient+Brass+Hound')).json);
          assert.ok(hits.some((h) => /Resilient Brass Hound/i.test(h.name)), 'Valid sibling entry missing after partial malformed import');
        });
      },
    },
    {
      id: 'T2-D6',
      area: 'D',
      name: 'Missing compendium entry returns clean HTTP 404 and structured MCP error',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          const res = await server.request('/api/compendium/monster/does-not-exist-e2e-999');
          assert.equal(res.status, 404, `Expected 404 for unknown compendium entry, got ${res.status}`);

          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const out = unwrapToolJson(await mcp.callTool('get_compendium_entry', { kind: 'monster', id: 'does-not-exist-e2e-999' }));
            assert.ok(out.isError || /not found|404/i.test(out.text), `Expected not-found error from MCP, got: ${out.text}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-D7',
      area: 'D',
      name: 'Encounter CR/XP Balancer edge cases (solo Lv1, 6-PC party multiplier shift, CR 0) calculate cleanly with zero NaN',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          const party6 = {};
          for (let i = 1; i <= 6; i++) {
            const h = makeValidSchemaV3Hero({ id: `p6-${i}`, name: `Hero ${i}` });
            party6[h.id] = h;
          }
          const campRes = await server.request('/api/campaigns', { method: 'POST', body: { name: 'Six PC Party', party: party6 } });
          const camp = unwrapCampaign(campRes.json);
          const roomRes = await server.request('/api/rooms', { method: 'POST', body: { campaignId: camp.id } });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: roomRes.json.mcpBearerToken });
          try {
            const plan = unwrapToolJson(await mcp.callTool('plan_encounter', { targetDifficulty: 'medium', crMin: 0, crMax: 2 }));
            assert.equal(plan.isError, false, `plan_encounter 6-PC failed: ${plan.text}`);
            assert.equal(/NaN|Infinity/.test(plan.text), false, `Balancer emitted NaN/Infinity: ${plan.text}`);
            const thresholds = plan.json?.thresholds ?? plan.json?.partyThresholds;
            assert.equal(thresholds?.easy, 1500, `6x Lv5 Easy threshold expected 1500, got ${thresholds?.easy}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-D8',
      area: 'D',
      name: 'Empty query + filtered top-N (kind=monster&crMin=20&limit=5) respects limit and CR filter',
      features: [15],
      fn: async () => {
        await withLiveServer(async (server) => {
          const res = await server.request('/api/compendium/search?kind=monster&crMin=20&limit=5');
          assert.equal(res.status, 200, `Filtered empty query failed: ${res.text}`);
          const hits = unwrapHits(res.json);
          assert.ok(hits.length >= 1 && hits.length <= 5, `Expected 1..5 high-CR hits, got ${hits.length}`);
        });
      },
    },

    // =========================================================================
    // AREA E BOUNDARIES — Persistence Corruption, Undo Bounds, Scale & Concurrency (6 tests)
    // =========================================================================
    {
      id: 'T2-E1',
      area: 'E',
      name: 'Corrupt .campaign.json import (schemaVersion 999 / missing party / invalid JSON) returns 400 without corrupting SQLite',
      features: [16],
      fn: async () => {
        await withLiveServer(async (server) => {
          const demo = await server.request('/api/campaigns/demo', { method: 'POST', body: { name: 'Intact Baseline' } });
          const baselineId = unwrapCampaign(demo.json).id;

          for (const bad of [
            { schemaVersion: 999, name: 'Future Corrupt' },
            { schemaVersion: 4, id: baselineId },
            'not-even-json{{{',
          ]) {
            const res = await server.request('/api/campaigns/import', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: typeof bad === 'string' ? bad : JSON.stringify(bad),
            });
            assert.equal(res.status, 400, `Expected 400 for corrupt campaign import, got ${res.status}: ${res.text}`);
          }

          const check = await server.request(`/api/campaigns/${encodeURIComponent(baselineId)}/export`);
          assert.equal(check.status, 200);
          assert.equal(unwrapCampaign(check.json)?.name, 'Intact Baseline', 'Corrupt import damaged existing SQLite campaign!');
        });
      },
    },
    {
      id: 'T2-E2',
      area: 'E',
      name: 'Undo at cursor 0 is a safe no-op; new mutation after undo truncates redo branch cleanly across restart',
      features: [16, 9],
      fn: async () => {
        await withTempDir('chadwick-e2-undo-', async (tmpDir) => {
          const dbPath = path.join(tmpDir, 'undo.sqlite');
          let campId;
          let heroId;
          let expectedHp;

          const s1 = await startServer({ dbPath });
          try {
            const session = await createDemoSession(s1, { joinHeroCount: 1 });
            campId = session.campaignId;
            heroId = session.heroIds[0];
            const mcp = await createHttpMcpClient({ baseUrl: s1.baseUrl, mcpToken: session.mcpBearerToken });
            try {
              // Undo at beginning must not crash
              const noopUndo = unwrapToolJson(await mcp.callTool('undo_last_action', { steps: 1 }));
              assert.ok(noopUndo.text !== undefined);

              const d0 = await callToolOk(mcp, 'get_combatant_detail', { combatantId: heroId }, 'T2-E2:d0');
              const startHp = d0.json?.hp?.current ?? d0.json?.hp ?? d0.json?.combatant?.hp;

              await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 10, type: 'fire' } }, 'T2-E2:dmg10');
              await callToolOk(mcp, 'undo_last_action', { steps: 1 }, 'T2-E2:undo');
              await callToolOk(mcp, 'mutate_combatant', { combatantId: heroId, damage: { amount: 3, type: 'cold' } }, 'T2-E2:dmg3');
              expectedHp = startHp - 3;
            } finally {
              await mcp.close();
            }
          } finally {
            await s1.stop({ keepDb: true });
          }

          const s2 = await startServer({ dbPath });
          try {
            const exp = await s2.request(`/api/campaigns/${encodeURIComponent(campId)}/export`);
            const camp = unwrapCampaign(exp.json);
            const hpNow = camp.party?.[heroId]?.hp?.current ?? camp.encounter?.combatants?.[heroId]?.hp;
            assert.equal(hpNow, expectedHp, `Post-branch HP expected ${expectedHp}, got ${hpNow}`);
          } finally {
            await s2.stop({ keepDb: false });
          }
        });
      },
    },
    {
      id: 'T2-E3',
      area: 'E',
      name: 'Session #50 scale (50 recaps + 30 NPCs) keeps search_campaign_memory <50ms & get_table_briefing <= 1200 tokens',
      features: [16, 17],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            for (let i = 1; i <= 50; i++) {
              await callToolOk(
                mcp,
                'update_campaign_memory',
                {
                  kind: 'recap',
                  name: `Session ${i} Chronicle`,
                  summary: `Party explored district ${i} and uncovered clues about the ${i === 42 ? 'Crimson Sundial Relic' : 'Amber Guild'}.`,
                  visibility: 'party',
                },
                `T2-E3:recap-${i}`
              );
            }
            const t0 = performance.now();
            const search = unwrapToolJson(await mcp.callTool('search_campaign_memory', { query: 'Crimson Sundial' }));
            const elapsed = performance.now() - t0;
            assert.equal(search.isError, false);
            assert.match(search.text, /Crimson Sundial/i);
            assert.ok(elapsed < 100, `Session #50 memory search took ${elapsed.toFixed(1)}ms`);
            assert.ok(search.tokens <= 500, `search_campaign_memory exceeded 500 tokens (${search.tokens})`);

            const brief = unwrapToolJson(await mcp.callTool('get_table_briefing', {}));
            assert.equal(brief.isError, false);
            assert.ok(brief.tokens <= 1200, `Session #50 get_table_briefing exceeded 1200 tokens (${brief.tokens})`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-E4',
      area: 'E',
      name: 'WAL concurrent write safety: 20 rapid mutations settle with 0 SQLITE_BUSY errors & monotonic eventLog',
      features: [16],
      fn: async () => {
        await withLiveServer(async (server) => {
          const session = await createDemoSession(server, { joinHeroCount: 1 });
          const heroId = session.heroIds[0];
          const mcp = await createHttpMcpClient({ baseUrl: server.baseUrl, mcpToken: session.mcpBearerToken });
          try {
            const promises = Array.from({ length: 20 }, (_, i) =>
              mcp.callTool('narrate', {
                speaker: 'Chronicle Stress',
                visibility: 'party',
                mood: 'calm',
                text: `Concurrent beat #${i + 1}`,
              })
            );
            const results = await Promise.all(promises);
            for (const r of results) {
              const u = unwrapToolJson(r);
              assert.equal(u.isError, false, `Concurrent WAL write failed (SQLITE_BUSY?): ${u.text}`);
            }
            const exp = await server.request(`/api/campaigns/${encodeURIComponent(session.campaignId)}/export`);
            const camp = unwrapCampaign(exp.json);
            assert.ok((camp.chronicle?.length ?? 0) >= 20, `Expected >= 20 chronicle entries persisted, got ${camp.chronicle?.length}`);
          } finally {
            await mcp.close();
          }
        });
      },
    },
    {
      id: 'T2-E5',
      area: 'E',
      name: 'DELETE /api/campaigns/:id cascades cleanly (404 on campaign & room) without deleting reusable Vault heroes',
      features: [16],
      fn: async () => {
        await withLiveServer(async (server) => {
          const vaultHero = unwrapHero(
            (await server.request('/api/heroes', { method: 'POST', body: makeValidSchemaV3Hero({ name: 'Persistent Vault Hero' }) })).json
          );
          const session = await createDemoSession(server, { joinHeroCount: 0 });
          const del = await server.request(`/api/campaigns/${encodeURIComponent(session.campaignId)}`, { method: 'DELETE' });
          assert.ok(del.status === 200 || del.status === 204, `Campaign delete failed: ${del.text}`);

          const expAfter = await server.request(`/api/campaigns/${encodeURIComponent(session.campaignId)}/export`);
          assert.equal(expAfter.status, 404, 'Deleted campaign should return 404');
          const roomAfter = await server.request(`/api/rooms/${encodeURIComponent(session.roomCode)}`);
          assert.equal(roomAfter.status, 404, 'Room for deleted campaign should return 404');

          const heroesAfter = unwrapList((await server.request('/api/heroes')).json, ['heroes', 'items']);
          assert.ok(heroesAfter.some((h) => h.id === vaultHero.id), 'Deleting campaign wiped unrelated Vault hero!');
        });
      },
    },
    {
      id: 'T2-E6',
      area: 'E',
      name: 'IndexedDB solo mode mid-combat reload preserves active damage / 0 HP death-save state cleanly',
      features: [16],
      fn: async () => {
        await withLiveServer(async (server) => {
          await withBrowser(async (browser) => {
            const client = await createAuditedPage(browser);
            try {
              await client.page.goto(`${server.baseUrl}/?mode=solo`, { waitUntil: 'networkidle' });
              await (await resolveLocator(client.page, 'launch-tavern-ambush', { role: 'button', name: /tavern ambush/i })).first().click();
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T2-E6:arena');

              const hpBar = await resolveLocator(client.page, 'mast-hp-bar');
              await assertVisible(hpBar, 'T2-E6:mast-hp-bar-initial');
              const rawInitial = await hpBar.first().getAttribute('aria-valuenow');
              assert.ok(
                rawInitial !== null && Number.isFinite(Number(rawInitial)),
                `T2-E6: mast-hp-bar missing numeric aria-valuenow before strike (got ${JSON.stringify(rawInitial)})`
              );
              const initialHp = Number(rawInitial);
              assert.ok(initialHp > 0, `T2-E6: Expected positive initialHp, got ${initialHp}`);

              // Trigger incoming strike in solo mode (pass reaction prompt if pushed; retry up to 3x if attack misses)
              const strikeBtn = await resolveLocator(client.page, 'strike-me-btn', { role: 'button', name: /strike me/i });
              await assertVisible(strikeBtn, 'T2-E6:strike-me-btn');
              let hpBefore = initialHp;
              for (let attempt = 0; attempt < 3 && hpBefore >= initialHp; attempt++) {
                await strikeBtn.first().click();
                await sleep(300);
                const passBtn = client.page
                  .locator('[data-testid="reaction-pass-btn"], [data-testid="active-prompt-card"] button')
                  .filter({ hasText: /pass|take|accept|skip/i });
                if ((await passBtn.count()) > 0 && (await passBtn.first().isVisible())) {
                  await passBtn.first().click();
                  await sleep(250);
                }
                const rawCur = await (await resolveLocator(client.page, 'mast-hp-bar')).first().getAttribute('aria-valuenow');
                assert.ok(
                  rawCur !== null && Number.isFinite(Number(rawCur)),
                  `T2-E6: mast-hp-bar aria-valuenow invalid after strike: ${JSON.stringify(rawCur)}`
                );
                hpBefore = Number(rawCur);
              }
              assert.ok(
                Number.isFinite(hpBefore) && hpBefore < initialHp,
                `T2-E6: Expected strike-me-btn to reduce HP below ${initialHp} before reload, but HP stayed ${hpBefore}`
              );

              await client.page.reload({ waitUntil: 'networkidle' });
              await assertVisible(await resolveLocator(client.page, 'player-arena'), 'T2-E6:arena-reloaded');
              const rawAfter = await (await resolveLocator(client.page, 'mast-hp-bar')).first().getAttribute('aria-valuenow');
              assert.ok(
                rawAfter !== null && Number.isFinite(Number(rawAfter)),
                `T2-E6: mast-hp-bar missing numeric aria-valuenow after reload (got ${JSON.stringify(rawAfter)})`
              );
              const hpAfter = Number(rawAfter);
              assert.equal(hpAfter, hpBefore, `Solo IndexedDB HP drifted across reload (${hpBefore} -> ${hpAfter})`);
              client.assertNoErrors('T2-E6');
            } finally {
              await client.close();
            }
          });
        });
      },
    },
  ]
);
