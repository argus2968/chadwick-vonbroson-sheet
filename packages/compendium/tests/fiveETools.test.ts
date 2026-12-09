import { describe, expect, it } from 'vitest';
import { combatantFromStatblock } from '@chadwick/core';
import type { MonsterStatblock } from '@chadwick/core';
import {
  importFiveEToolsJson,
  parseFiveEToolsEntries,
  parseFiveEToolsString,
} from '@chadwick/compendium';

describe('Deterministic 5etools Importer (0 AI tokens)', () => {
  it('parses all 5etools {@tags} cleanly into readable text AND structured rules metadata', () => {
    const raw =
      '{@atk mw,rw} {@hit 7} to hit, reach 5 ft. or range 20/60 ft., one target. ' +
      '{@h}11 ({@damage 2d6 + 4}) piercing damage plus {@damage 1d6} fire damage, and the target must succeed on a ' +
      '{@dc 15} Constitution saving throw or be {@condition poisoned|PHB} and {@condition restrained} while {@status concentration} holds. ' +
      'Casts {@spell fireball|phb|Fireball} {@recharge 5}, spots {@creature goblin|mm|goblins} via {@sense darkvision} with {@skill Perception}, ' +
      'using {@item longsword|phb} and {@action Dodge} rolling {@dice 1d4} ({@b bold} and {@i italic}).';

    const parsed = parseFiveEToolsString(raw);
    expect(parsed.text).not.toContain('{@');
    expect(parsed.text).toContain('Melee or Ranged Weapon Attack:');
    expect(parsed.text).toContain('+7 to hit');
    expect(parsed.text).toContain('Hit: 11 (2d6 + 4) piercing damage');
    expect(parsed.text).toContain('DC 15');
    expect(parsed.text).toContain('(Recharge 5–6)');
    expect(parsed.text).toContain('Fireball');
    expect(parsed.text).toContain('goblins');
    expect(parsed.text).toContain('bold and italic');

    expect(parsed.metadata.attackTypes).toContain('mw,rw');
    expect(parsed.metadata.toHitBonuses).toEqual([7]);
    expect(parsed.metadata.damages).toEqual([
      { dice: '2d6 + 4', damageType: 'piercing' },
      { dice: '1d6', damageType: 'fire' },
    ]);
    expect(parsed.metadata.saveDcs).toEqual([15]);
    expect(parsed.metadata.conditions).toEqual(['poisoned', 'restrained']);
    expect(parsed.metadata.spells).toEqual(['fireball']);
    expect(parsed.metadata.recharges).toEqual([{ min: 5, max: 6 }]);
    expect(parsed.metadata.creatures).toContain('goblin');
    expect(parsed.metadata.items).toContain('longsword');
    expect(parsed.metadata.skills).toContain('perception');
    expect(parsed.metadata.actions).toContain('dodge');
    expect(parsed.metadata.statuses).toContain('concentration');
    expect(parsed.metadata.senses).toContain('darkvision');
    expect(parsed.metadata.dice).toContain('1d4');
  });

  it('resolves multi-hop _copy + _mod chains cleanly (appendArr, prependArr, removeArr, replaceArr, replaceOrAppendArr, insertArr, replaceTxt, wildcard *)', () => {
    const payload = {
      monster: [
        {
          name: 'Base Cultist',
          source: 'MM',
          size: ['M'],
          type: { type: 'humanoid', tags: ['any race'] },
          ac: [{ ac: 12, from: ['{@item leather armor|phb}'] }],
          hp: { average: 9, formula: '2d8' },
          speed: { walk: 30 },
          str: 11,
          dex: 12,
          con: 10,
          int: 10,
          wis: 11,
          cha: 10,
          cr: '1/8',
          trait: [
            { name: 'Dark Devotion', entries: ['The cultist has advantage on saving throws against being {@condition charmed} or {@condition frightened}.'] },
            { name: 'Weak Knees', entries: ['The cultist dislikes heights.'] },
          ],
          action: [
            {
              name: 'Scimitar',
              entries: ['{@atk mw} {@hit 3} to hit, reach 5 ft., one target. {@h}4 ({@damage 1d6 + 1}) slashing damage.'],
            },
          ],
        },
        {
          name: 'Cult Captain',
          source: 'CUSTOM',
          hp: { average: 45, formula: '6d8 + 18' },
          cr: '2',
          _copy: {
            name: 'Base Cultist',
            source: 'MM',
            _mod: {
              '*': { mode: 'replaceTxt', replace: 'cultist', with: 'captain', flags: 'gi' },
              trait: [
                { mode: 'removeArr', names: 'Weak Knees' },
                { mode: 'prependArr', items: { name: 'Pack Tactics', entries: ['The captain has advantage on melee attacks.'] } },
                { mode: 'appendArr', items: { name: 'Zealotry', entries: ['The captain fights to the death.'] } },
              ],
              action: [
                {
                  mode: 'replaceArr',
                  replace: 'Scimitar',
                  items: {
                    name: 'Flame Blade',
                    entries: ['{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}9 ({@damage 2d6 + 2}) fire damage.'],
                  },
                },
                {
                  mode: 'insertArr',
                  index: 0,
                  items: { name: 'Multiattack', entries: ['The captain makes two Flame Blade attacks.'] },
                },
              ],
            },
          },
        },
        {
          name: 'Arch Cult Captain',
          source: 'CUSTOM',
          cr: '5',
          _copy: {
            name: 'Cult Captain',
            source: 'CUSTOM',
            _mod: {
              action: [
                { mode: 'scalarAddHit', scalar: 2 },
                {
                  mode: 'replaceOrAppendArr',
                  replace: 'Shadow Nova',
                  items: {
                    name: 'Shadow Nova {@recharge 5}',
                    entries: ['Each creature within 15 ft must make a {@dc 14} Constitution save or take {@damage 4d6} necrotic damage.'],
                  },
                },
              ],
            },
          },
        },
      ],
    };

    const result = importFiveEToolsJson(payload, { packId: 'test-5etools', packName: 'Test 5etools' });
    expect(result.warnings).toEqual([]);
    expect(result.importedCount).toBe(3);

    const arch = result.pack.entries.find((e) => e.id === 'arch-cult-captain');
    expect(arch).toBeDefined();
    expect(arch?.cr).toBe(5);
    const stat = arch?.data as unknown as MonsterStatblock;

    // Inherited & modified across 2 hops!
    expect(stat.traits?.map((t) => t.name)).toEqual(['Pack Tactics', 'Dark Devotion', 'Zealotry']);
    expect(stat.traits?.[1]?.text.toLowerCase()).toContain('captain');
    expect(stat.traits?.[1]?.text).not.toContain('{@');

    const flameBlade = stat.actions?.find((a) => a.name === 'Flame Blade');
    expect(flameBlade?.toHit).toBe(7); // +5 shifted +2 by scalarAddHit!
    expect(flameBlade?.damage?.[0]).toEqual({ formula: '2d6+2', damageType: 'fire' });

    const nova = stat.actions?.find((a) => a.name === 'Shadow Nova');
    expect(nova?.recharge).toEqual({ min: 5, max: 6, ready: true });
    expect(nova?.save).toEqual({ ability: 'CON', dc: 14, halfOnSuccess: false });

    // Instantiates cleanly in @chadwick/core
    const combatant = combatantFromStatblock(stat);
    expect(combatant.maxHp).toBe(45);
  });

  it('detects circular _copy chains cleanly with structured warnings and never crashes', () => {
    const payload = {
      monster: [
        { name: 'Cycle A', source: 'HB', _copy: { name: 'Cycle B', source: 'HB' } },
        { name: 'Cycle B', source: 'HB', _copy: { name: 'Cycle A', source: 'HB' } },
        { name: 'Self Loop', source: 'HB', _copy: { name: 'Self Loop', source: 'HB' } },
        { name: 'Orphan Copy', source: 'HB', _copy: { name: 'Does Not Exist', source: 'MM' } },
        { name: 'Bad Monster Missing HP', source: 'HB', ac: [12], cr: '1' },
        {
          name: 'Valid Guard',
          source: 'MM',
          size: ['M'],
          type: 'humanoid',
          ac: [16],
          hp: { average: 11, formula: '2d8 + 2' },
          cr: '1/8',
          speed: { walk: 30 },
          str: 13,
          dex: 12,
          con: 12,
          int: 10,
          wis: 11,
          cha: 10,
        },
      ],
    };

    const result = importFiveEToolsJson(payload);
    expect(result.importedCount).toBe(1);
    expect(result.pack.entries[0]?.id).toBe('valid-guard');
    expect(result.skippedCount).toBe(5);
    expect(result.warnings.some((w) => w.code === 'circular_copy')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'missing_copy_target')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'validation_failed')).toBe(true);
  });

  it('imports multi-kind 5etools bundles (spells, items, classes, subclasses, races, feats, backgrounds)', () => {
    const payload = {
      spell: [
        {
          name: 'Arcane Lance',
          source: 'HB',
          level: 2,
          school: 'V',
          time: [{ number: 1, unit: 'action' }],
          range: { type: 'point', distance: { type: 'feet', amount: 90 } },
          components: { v: true, s: true, m: 'a shard of quartz' },
          duration: [{ type: 'instant' }],
          classes: { fromClassList: [{ name: 'Wizard' }, { name: 'Sorcerer' }] },
          entries: ['You hurl a spear of force dealing {@damage 4d8} force damage on a failed {@dc 14} Dexterity save.'],
          entriesHigherLevel: [{ type: 'entries', name: 'At Higher Levels', entries: ['Add {@scaledamage 4d8|2-9|1d8} per slot level.'] }],
        },
      ],
      item: [
        {
          name: '+1 Sunblade',
          source: 'DMG',
          rarity: 'rare',
          reqAttune: true,
          weapon: true,
          dmg1: '1d8',
          dmgType: 'R',
          weight: 2,
          entries: ['This blade sheds bright sunlight and grants {@hit 1} to attack rolls.'],
        },
      ],
      class: [{ name: 'Mystic', source: 'UA', hd: { faces: 8 }, proficiency: ['int', 'wis'] }],
      subclass: [{ name: 'Order of the Blade', source: 'UA', className: 'Mystic', entries: ['Psionic blade techniques.'] }],
      race: [{ name: 'Starborn', source: 'HB', speed: 30, darkvision: 60, entries: ['Born beneath astral comets.'] }],
      feat: [{ name: 'Tactical Surge', source: 'HB', entries: ['Gain +2 initiative and bonus reaction stride.'] }],
      background: [{ name: 'Sky Corsair', source: 'HB', skillProficiencies: [{ acrobatics: true, perception: true }], entries: ['Airship veteran.'] }],
    };

    const result = importFiveEToolsJson(payload);
    expect(result.warnings).toEqual([]);
    expect(result.importedCount).toBe(7);
    expect(result.countsByKind).toEqual({
      spell: 1,
      item: 1,
      class: 1,
      subclass: 1,
      race: 1,
      feat: 1,
      background: 1,
    });

    const parsedNested = parseFiveEToolsEntries({ type: 'list', items: ['{@condition blinded}', '{@spell shield}'] });
    expect(parsedNested.metadata.conditions).toContain('blinded');
    expect(parsedNested.metadata.spells).toContain('shield');
  });

  it('benchmarks importing a 500-entry 5etools pack in strictly < 2,000ms with 0 AI tokens', () => {
    const monsters: Record<string, unknown>[] = [];
    for (let i = 0; i < 300; i++) {
      monsters.push({
        name: `Benchmark Fiend ${i}`,
        source: 'BM',
        size: ['M'],
        type: 'fiend',
        ac: [{ ac: 14 + (i % 5), from: ['natural armor'] }],
        hp: { average: 35 + i, formula: '6d8 + 12' },
        speed: { walk: 30, fly: 40 },
        str: 16,
        dex: 14,
        con: 14,
        int: 10,
        wis: 12,
        cha: 14,
        cr: String(Math.min(20, 1 + (i % 15))),
        action: [
          {
            name: 'Claw',
            entries: ['{@atk mw} {@hit 6} to hit, reach 5 ft., one target. {@h}10 ({@damage 2d6 + 3}) slashing damage.'],
          },
        ],
      });
    }
    const spells: Record<string, unknown>[] = [];
    for (let i = 0; i < 200; i++) {
      spells.push({
        name: `Benchmark Spell ${i}`,
        source: 'BM',
        level: i % 10,
        school: 'V',
        time: [{ number: 1, unit: 'action' }],
        range: { type: 'point', distance: { type: 'feet', amount: 60 } },
        components: { v: true, s: true },
        duration: [{ type: 'instant' }],
        classes: { fromClassList: [{ name: 'Wizard' }] },
        entries: [`Deals {@damage ${1 + (i % 8)}d6} fire damage and may inflict {@condition prone}.`],
      });
    }

    const res = importFiveEToolsJson({ monster: monsters, spell: spells }, { packId: 'bench-500' });
    expect(res.importedCount).toBe(500);
    expect(res.warnings).toEqual([]);
    expect(res.durationMs).toBeLessThan(2000);
  });
});
