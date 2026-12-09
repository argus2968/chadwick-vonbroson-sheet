import { describe, expect, it } from 'vitest';
import type { MonsterStatblock } from '@chadwick/core';
import {
  CR_TO_XP,
  HOMEBREW_PACK_FORMAT,
  HOMEBREW_PACK_SCHEMA_VERSION,
  encounterMultiplier,
  estimateMonsterCr,
  evaluateEncounterDifficulty,
  exportHomebrewPack,
  importHomebrewPack,
  partyXpThresholds,
  suggestBalancedEncounters,
} from '@chadwick/compendium';
import { loadSrd51CorePack } from '@chadwick/compendium/srd-data';

describe('Homebrew Pack Importer/Exporter & DMG 2014 Monster CR Calculator', () => {
  it('estimates Monster CR accurately across low, mid, and high CR tiers per DMG 2014 pp. 274–278', () => {
    // Low CR (~1/4): Goblin-like skirmisher
    const goblinLike: MonsterStatblock = {
      id: 'hb-goblin',
      name: 'Cave Skirmisher',
      size: 'small',
      creatureType: 'humanoid',
      cr: 0.25,
      xp: 50,
      ac: 15,
      hp: 7,
      speed: { walk: 30 },
      abilities: { STR: 8, DEX: 14, CON: 10, INT: 10, WIS: 8, CHA: 8 },
      actions: [
        {
          id: 'scimitar',
          name: 'Scimitar',
          kind: 'melee',
          toHit: 4,
          damage: [{ formula: '1d6+2', damageType: 'slashing' }],
        },
      ],
    };
    const lowEst = estimateMonsterCr(goblinLike);
    expect(lowEst.cr).toBeGreaterThanOrEqual(0.125);
    expect(lowEst.cr).toBeLessThanOrEqual(0.5);
    expect(lowEst.proficiencyBonus).toBe(2);
    expect(lowEst.breakdown.length).toBeGreaterThanOrEqual(3);

    // Mid CR (~5): Troll-like brute with Regeneration & Multiattack
    const midBrute: MonsterStatblock = {
      id: 'hb-brute',
      name: 'Bramble Troll',
      size: 'large',
      creatureType: 'giant',
      cr: 5,
      xp: 1800,
      ac: 15,
      hp: 84,
      speed: { walk: 30 },
      abilities: { STR: 18, DEX: 13, CON: 20, INT: 7, WIS: 9, CHA: 7 },
      traits: [{ id: 'regen', name: 'Regeneration', text: 'The troll regains 10 hit points at the start of its turn.' }],
      actions: [
        {
          id: 'multiattack',
          name: 'Multiattack',
          kind: 'multiattack',
          multiattack: { text: 'One bite and two claws.', sequence: [{ actionId: 'bite', count: 1 }, { actionId: 'claw', count: 2 }] },
        },
        { id: 'bite', name: 'Bite', kind: 'melee', toHit: 7, damage: [{ formula: '1d6+4', damageType: 'piercing' }] },
        { id: 'claw', name: 'Claw', kind: 'melee', toHit: 7, damage: [{ formula: '2d6+4', damageType: 'slashing' }] },
      ],
    };
    const midEst = estimateMonsterCr(midBrute);
    expect(midEst.cr).toBeGreaterThanOrEqual(4);
    expect(midEst.cr).toBeLessThanOrEqual(6);
    expect(midEst.effectiveHp).toBe(114); // 84 + 3*10 regen
    expect(midEst.xp).toBe(CR_TO_XP[String(midEst.cr)]);

    // High CR (~17–19): Adult Red Dragon-like boss with Legendary Resistance, Recharge AoE & Legendary Actions
    const dragonBoss: MonsterStatblock = {
      id: 'hb-dragon',
      name: 'Cinder Wyrm',
      size: 'huge',
      creatureType: 'dragon',
      cr: 17,
      xp: 18000,
      ac: 19,
      hp: 256,
      speed: { walk: 40, fly: 80 },
      abilities: { STR: 27, DEX: 10, CON: 25, INT: 16, WIS: 13, CHA: 21 },
      traits: [{ id: 'leg-res', name: 'Legendary Resistance (3/Day)', text: 'Can choose to succeed on a failed save.' }],
      actions: [
        {
          id: 'multiattack',
          name: 'Multiattack',
          kind: 'multiattack',
          multiattack: { text: 'One bite and two claws.', sequence: [{ actionId: 'bite', count: 1 }, { actionId: 'claw', count: 2 }] },
        },
        {
          id: 'bite',
          name: 'Bite',
          kind: 'melee',
          toHit: 14,
          damage: [
            { formula: '2d10+8', damageType: 'piercing' },
            { formula: '2d6', damageType: 'fire' },
          ],
        },
        { id: 'claw', name: 'Claw', kind: 'melee', toHit: 14, damage: [{ formula: '2d6+8', damageType: 'slashing' }] },
        { id: 'tail', name: 'Tail', kind: 'melee', toHit: 14, damage: [{ formula: '2d8+8', damageType: 'bludgeoning' }] },
        {
          id: 'breath',
          name: 'Fire Breath',
          kind: 'save',
          save: { ability: 'DEX', dc: 21, halfOnSuccess: true },
          recharge: { min: 5, max: 6, ready: true },
          damage: [{ formula: '18d6', damageType: 'fire' }],
          description: 'Exhales fire in a 60-foot cone. Each creature must make a DC 21 Dexterity save.',
        },
      ],
      legendaryActions: {
        perRound: 3,
        actions: [{ id: 'tail-attack', name: 'Tail Attack', kind: 'melee', legendaryCost: 1, description: 'Makes a tail attack.' }],
      },
    };
    const highEst = estimateMonsterCr(dragonBoss);
    expect(highEst.cr).toBeGreaterThanOrEqual(15);
    expect(highEst.cr).toBeLessThanOrEqual(21);
    expect(highEst.effectiveHp).toBe(346); // 256 + 3*30 Legendary Resistance
    expect(highEst.averageDpr).toBeGreaterThan(100);
  });

  it('round-trips Homebrew packs cleanly, auto-estimates omitted CR, and rejects invalid schemas', () => {
    const rawPack = {
      format: HOMEBREW_PACK_FORMAT,
      schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
      packId: 'hb-tavern-extras',
      name: 'Tavern Homebrew Pack',
      version: '1.2.0',
      exportedAt: 1_700_000_000_000,
      entries: {
        monsters: [
          {
            name: 'Clockwork Bouncer',
            size: 'medium',
            creatureType: 'construct',
            ac: 16,
            hp: 75,
            speed: { walk: 30 },
            abilities: { STR: 16, DEX: 10, CON: 16, INT: 6, WIS: 10, CHA: 6 },
            actions: [{ id: 'slam', name: 'Slam', kind: 'melee', toHit: 5, damage: [{ formula: '2d8+3', damageType: 'bludgeoning' }] }],
          },
        ],
        spells: [
          {
            name: 'Barkeep Ward',
            level: 1,
            school: 'Abjuration',
            castingTime: '1 reaction',
            range: 'Self',
            components: ['V', 'S'],
            duration: '1 round',
            concentration: false,
            ritual: false,
            classes: ['Wizard', 'Bard'],
            description: 'Deflects barroom projectiles with +3 AC.',
          },
        ],
        items: [
          {
            name: 'Mug of Endless Ale',
            category: 'wondrous',
            rarity: 'common',
            description: 'Never runs dry of frothy stout.',
          },
        ],
        subclasses: [
          {
            name: 'Way of the Tavern Brawler',
            className: 'Monk',
            brief: 'Improvised weapons count as monk weapons.',
          },
        ],
        rules: [
          {
            name: 'Drinking Contests',
            category: 'Downtime',
            description: 'Escalating DC 10 + 2 per mug Constitution saving throws.',
          },
        ],
      },
    };

    const imported = importHomebrewPack(JSON.stringify(rawPack), { campaignId: 'camp-1' });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.bundle.entries).toHaveLength(5);
    expect(imported.warnings).toHaveLength(1); // auto-CR warning for Clockwork Bouncer
    const bouncer = imported.bundle.entries.find((e) => e.id === 'clockwork-bouncer');
    expect(bouncer?.cr).toBeGreaterThanOrEqual(1);

    const exported = exportHomebrewPack(imported.bundle, { author: 'DM' });
    expect(exported.format).toBe(HOMEBREW_PACK_FORMAT);
    expect(exported.entries.monsters).toHaveLength(1);
    expect(exported.entries.spells).toHaveLength(1);
    expect(exported.entries.items).toHaveLength(1);
    expect(exported.entries.subclasses).toHaveLength(1);
    expect(exported.entries.rules).toHaveLength(1);

    const reimported = importHomebrewPack(exported);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.bundle.entries).toHaveLength(5);
      expect(reimported.warnings).toHaveLength(0);
    }

    // Corrupt JSON & invalid schema rejected cleanly
    expect(importHomebrewPack('{not valid json').ok).toBe(false);
    expect(importHomebrewPack({ format: 'wrong', schemaVersion: 99, entries: {} }).ok).toBe(false);
  });
});

describe('DMG 2014 Encounter CR/XP Difficulty Balancer', () => {
  it('computes exact DMG p. 82 thresholds and party-size-adjusted multipliers (<3, 3-5, >=6)', () => {
    // 4 Level-5 heroes: Easy 1000, Medium 2000, Hard 3000, Deadly 4400
    expect(partyXpThresholds([5, 5, 5, 5])).toEqual({
      easy: 1000,
      medium: 2000,
      hard: 3000,
      deadly: 4400,
    });

    // Standard party (4): 1->1x, 2->1.5x, 3..6->2x, 7..10->2.5x, 11..14->3x, 15+->4x
    expect(encounterMultiplier(1, 4)).toBe(1);
    expect(encounterMultiplier(2, 4)).toBe(1.5);
    expect(encounterMultiplier(4, 4)).toBe(2);
    expect(encounterMultiplier(8, 4)).toBe(2.5);
    expect(encounterMultiplier(12, 4)).toBe(3);
    expect(encounterMultiplier(16, 4)).toBe(4);

    // Small party (<3) shifts UP 1 step
    expect(encounterMultiplier(1, 2)).toBe(1.5);
    expect(encounterMultiplier(2, 2)).toBe(2);
    expect(encounterMultiplier(4, 2)).toBe(2.5);
    expect(encounterMultiplier(16, 2)).toBe(5);

    // Large party (>=6) shifts DOWN 1 step
    expect(encounterMultiplier(1, 6)).toBe(0.5);
    expect(encounterMultiplier(2, 6)).toBe(1);
    expect(encounterMultiplier(4, 6)).toBe(1.5);
    expect(encounterMultiplier(16, 6)).toBe(3);
  });

  it('evaluates difficulty verdicts accurately and suggests balanced groups from live SRD 5.1 monsters', async () => {
    // 4 Level-5 heroes vs 4 CR 1 monsters (4 * 200 * 2 = 1600 adjusted XP -> Easy)
    const easyEval = evaluateEncounterDifficulty([5, 5, 5, 5], [{ cr: 1, count: 4 }]);
    expect(easyEval.rawXp).toBe(800);
    expect(easyEval.multiplier).toBe(2);
    expect(easyEval.adjustedXp).toBe(1600);
    expect(easyEval.difficulty).toBe('easy');
    expect(easyEval.xpPerHero).toBe(200);

    // 4 Level-5 heroes vs 1 CR 5 + 3 CR 1/2 (1800 + 300 = 2100 * 2 = 4200 -> Hard)
    const hardEval = evaluateEncounterDifficulty([5, 5, 5, 5], [
      { cr: 5, count: 1 },
      { cr: 0.5, count: 3 },
    ]);
    expect(hardEval.adjustedXp).toBe(4200);
    expect(hardEval.difficulty).toBe('hard');

    // Empty edge cases
    expect(evaluateEncounterDifficulty([], [{ cr: 1, count: 2 }]).difficulty).toBe('trivial');
    expect(evaluateEncounterDifficulty([5, 5], []).difficulty).toBe('trivial');

    // Suggest balanced undead encounters for a Level 5 party using live SRD 5.1 catalog
    const srd = await loadSrd51CorePack();
    const suggestions = suggestBalancedEncounters({
      partyLevels: [5, 5, 5, 5],
      targetDifficulty: 'hard',
      candidates: srd.entries,
      creatureType: 'undead',
      maxSuggestions: 3,
    });
    expect(suggestions.length).toBeGreaterThanOrEqual(2);
    expect(suggestions[0]?.evaluation.difficulty).toBe('hard');
    for (const sug of suggestions) {
      expect(sug.monsters.length).toBeGreaterThan(0);
    }
  });
});
