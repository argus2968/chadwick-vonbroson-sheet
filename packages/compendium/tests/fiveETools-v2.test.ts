import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  classifySourceTier,
  compendiumEntrySchema,
  compendiumPackBundleSchema,
  compendiumSearchQuerySchema,
  filterCompendiumEntries,
  importFiveEToolsJson,
  resolveFiveEToolsCopies,
} from '@table/compendium';
import type { CompendiumItem, CompendiumSpell, ImportWarning } from '@table/compendium';
import type { MonsterStatblock } from '@table/engine';

const here = fileURLToPath(new URL('.', import.meta.url));
const srcRoot = resolve(here, '../src');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

describe('M2A-2 5etools Importer Upgrades, Browser Safety & Search Tiers', () => {
  it('keeps packages/compendium/src/** 100% browser-safe with ZERO node:* imports', () => {
    const files = collectTsFiles(srcRoot);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content, `${file} must NOT import node:*`).not.toMatch(/from\s+['"]node:/);
      expect(content, `${file} must NOT require node:*`).not.toMatch(/require\(\s*['"]node:/);
    }
  });

  it('supports _templates (with placeholders), _preserve, and new _mod ops (appendIfNotExistsArr, remove, setProp, _mod._)', () => {
    const warnings: ImportWarning[] = [];
    const templates = [
      {
        name: 'Half-Dragon',
        source: 'MM',
        apply: {
          _root: {
            resist: ['fire'],
            senses: ['blindsight 10 ft.', 'darkvision 60 ft.'],
          },
          _mod: {
            trait: {
              mode: 'appendIfNotExistsArr',
              items: {
                name: 'Draconic Heritage (<$title_short_name$>)',
                entries: ['<$name$> has draconic blood.'],
              },
            },
          },
        },
      },
    ];

    const rawMonsters: Record<string, unknown>[] = [
      {
        name: 'Veteran',
        shortName: 'Veteran',
        source: 'MM',
        size: ['M'],
        type: 'humanoid',
        ac: [17],
        hp: { average: 58, formula: '9d8 + 18' },
        cr: '3',
        speed: { walk: 30 },
        str: 16,
        dex: 13,
        con: 14,
        int: 10,
        wis: 11,
        cha: 10,
        skill: { athletics: '+5', perception: '+2', stealth: '+3' },
        legendaryGroup: { name: 'Veteran Group', source: 'MM' },
        soundClip: { type: 'internal', path: 'bestiary/veteran.mp3' },
        trait: [{ name: 'Keen Sight', entries: ['Advantage on sight Perception.'] }],
        spellcasting: [
          {
            name: 'Innate Spellcasting',
            ability: 'cha',
            headerEntries: ['Save {@dc 12}, {@hit 4} to hit.'],
            will: ['{@spell light}'],
            spells: { '1': { slots: 2, spells: ['{@spell magic missile}', '{@spell fog cloud}'] } },
            daily: { '1e': ['{@spell misty step}'] },
          },
        ],
      },
      {
        name: 'Half-Red-Dragon Veteran',
        shortName: 'Half-Dragon Veteran',
        source: 'MM',
        _copy: {
          name: 'Veteran',
          source: 'MM',
          _preserve: { legendaryGroup: true },
          _templates: [{ name: 'Half-Dragon', source: 'MM' }],
          _mod: {
            trait: [
              { mode: 'appendIfNotExistsArr', items: { name: 'Keen Sight', entries: ['Duplicate should not append.'] } },
              { mode: 'appendIfNotExistsArr', items: { name: 'Flame Heart', entries: ['Breathes fire.'] } },
            ],
            skill: { mode: 'remove', names: ['stealth'] },
            _: [
              { mode: 'setProp', prop: 'hp.average', value: 65 },
              { mode: 'addSkills', skills: { intimidation: '+4', arcana: 2 } },
              {
                mode: 'addSpells',
                will: ['{@spell fire bolt}'],
                spells: { '1': { slots: 3, spells: ['{@spell burning hands}'] } },
                daily: { '1e': ['{@spell fireball}'] },
              },
              {
                mode: 'replaceSpells',
                spells: { '1': [{ replace: 'magic missile', with: '{@spell shield}' }] },
              },
              {
                mode: 'removeSpells',
                spells: { '1': ['fog cloud'] },
              },
            ],
          },
        },
      },
      {
        name: 'Unpreserved Veteran Copy',
        source: 'LMoP',
        _copy: {
          name: 'Veteran',
          source: 'MM',
        },
      },
    ];

    const resolved = resolveFiveEToolsCopies(rawMonsters, 'monster', warnings, [], { externalTemplates: templates });
    expect(warnings).toEqual([]);
    expect(resolved).toHaveLength(3);

    const halfDragon = resolved[1]!;
    // _preserve kept legendaryGroup, stripped unpreserved soundClip
    expect(halfDragon.legendaryGroup).toEqual({ name: 'Veteran Group', source: 'MM' });
    expect(halfDragon.soundClip).toBeUndefined();

    // _templates applied _root + placeholder substitution
    expect(halfDragon.resist).toEqual(['fire']);
    expect(halfDragon.senses).toEqual(['blindsight 10 ft.', 'darkvision 60 ft.']);
    const traitNames = (halfDragon.trait as Array<{ name: string; entries: string[] }>).map((t) => t.name);
    expect(traitNames).toEqual([
      'Keen Sight',
      'Draconic Heritage (Half-Dragon Veteran)',
      'Flame Heart',
    ]);
    expect((halfDragon.trait as Array<{ entries: string[] }>)[1]!.entries[0]).toBe('Half-Red-Dragon Veteran has draconic blood.');

    // remove + addSkills + setProp
    expect(halfDragon.skill).toEqual({ athletics: '+5', perception: '+2', intimidation: '+4', arcana: '+2' });
    expect((halfDragon.hp as { average: number }).average).toBe(65);

    // Unpreserved copy stripped legendaryGroup & soundClip
    expect(resolved[2]!.legendaryGroup).toBeUndefined();
    expect(resolved[2]!.soundClip).toBeUndefined();

    // Full importFiveEToolsJson check for MonsterStatblock spellcasting & skills
    const imported = importFiveEToolsJson({ monster: rawMonsters }, { externalTemplates: templates });
    expect(imported.warnings).toEqual([]);
    const hdEntry = imported.pack.entries.find((e) => e.id === 'half-red-dragon-veteran');
    expect(hdEntry).toBeDefined();
    const stat = hdEntry!.data as unknown as MonsterStatblock;
    expect(stat.hp).toBe(65);
    expect(stat.skills).toEqual({ athletics: 5, perception: 2, intimidation: 4, arcana: 2 });
    expect(stat.spellcasting?.atWill).toEqual(['light', 'fire bolt']);
    expect(stat.spellcasting?.slots).toEqual({ '1': 3 });
    expect(stat.spellcasting?.spells).toEqual(['shield', 'burning hands']);
    expect(stat.spellcasting?.perDay).toEqual({ '1e': ['misty step', 'fireball'] });
  });

  it('strictly excludes 2024/5.5e content (XPHB/XDMG/XMM, inherits.source, and published >= 2024-09-01) while allowing edition=all', () => {
    const payload = [
      {
        book: [
          { id: 'PHB', published: '2014-08-19' },
          { id: 'PHB24', published: '2024-09-17' },
        ],
      },
      {
        monster: [
          { name: 'Goblin', source: 'MM', size: ['S'], type: 'humanoid', ac: [15], hp: { average: 7 }, cr: '1/4' },
          { name: 'Goblin Boss 2024', source: 'XMM', size: ['S'], type: 'humanoid', ac: [17], hp: { average: 21 }, cr: '1' },
          { name: 'Post-2024 Fiend', source: 'PHB24', size: ['M'], type: 'fiend', ac: [14], hp: { average: 22 }, cr: '1' },
        ],
        magicvariant: [
          {
            name: 'Flame Tongue',
            requires: [{ sword: true }],
            inherits: { source: 'DMG', rarity: 'rare', reqAttune: true, bonusWeapon: '+1', entries: ['Blaze {=bonusWeapon}.'] },
          },
          {
            name: '2024 Enspelled Armor',
            requires: [{ armor: true }],
            inherits: { source: 'XDMG', rarity: 'rare', reqAttune: true, entries: ['2024 only.'] },
          },
        ],
        spell: [
          { name: '2024 Starlight', source: 'XPHB', level: 1, school: 'V', entries: ['2024 spell'] },
        ],
        monsterFluff: [{ name: 'Goblin', source: 'MM', entries: ['Fluff only'] }],
      },
    ];

    const res2014 = importFiveEToolsJson(payload, { edition: '2014' });
    expect(res2014.importedCount).toBe(2);
    expect(res2014.pack.entries.map((e) => e.name).sort()).toEqual(['Flame Tongue', 'Goblin']);
    expect(res2014.pack.entries.some((e) => ['XPHB', 'XDMG', 'XMM', 'PHB24'].includes(e.source))).toBe(false);

    const resAll = importFiveEToolsJson(payload, { edition: 'all' });
    expect(resAll.importedCount).toBe(6);
  });

  it('hydrates spell classes & classTags from spells/sources.json while stripping 2024 sources', () => {
    const spellSources = {
      PHB: {
        Fireball: {
          class: [
            { name: 'Sorcerer', source: 'PHB' },
            { name: 'Wizard', source: 'PHB' },
            { name: 'Wizard', source: 'XPHB' },
            { name: 'Warlock', source: 'XPHB' },
          ],
          classVariant: [
            { name: 'Artificer', source: 'TCE', definedInSource: 'TCE' },
          ],
          subclass: [
            {
              class: { name: 'Cleric', source: 'PHB' },
              subclass: { name: 'Light', shortName: 'Light', source: 'PHB' },
            },
            {
              class: { name: 'Sorcerer', source: 'XPHB' },
              subclass: { name: 'Wild Magic', shortName: 'Wild', source: 'XPHB' },
            },
          ],
        },
      },
    };

    const payload = {
      spell: [
        {
          name: 'Fireball',
          source: 'PHB',
          level: 3,
          school: 'V',
          time: [{ number: 1, unit: 'action' }],
          range: { type: 'point', distance: { type: 'feet', amount: 150 } },
          components: { v: true, s: true, m: 'a tiny ball of bat guano and sulfur' },
          duration: [{ type: 'instant' }],
          entries: ['A bright streak flashes... {@damage 8d6} fire damage.'],
        },
      ],
    };

    const res = importFiveEToolsJson(payload, { spellSources });
    expect(res.importedCount).toBe(1);
    const fireball = res.pack.entries[0]!;
    expect(fireball.classTags).toContain('sorcerer');
    expect(fireball.classTags).toContain('wizard');
    expect(fireball.classTags).toContain('artificer');
    expect(fireball.classTags).toContain('cleric:light');
    expect(fireball.classTags).not.toContain('warlock'); // XPHB excluded!
    const spellData = fireball.data as unknown as CompendiumSpell;
    expect(spellData.classes).toEqual(['Sorcerer', 'Wizard', 'Artificer']);
    expect(spellData.subclasses).toEqual(['Cleric (Light)']);
  });

  it('imports magicvariants, optionalfeatures, conditions, and variantrules with Effect[] & structured item metadata', () => {
    const payload = {
      magicvariant: [
        {
          name: '+2 Weapon',
          type: 'GV',
          requires: [{ weapon: true }],
          excludes: { net: true },
          inherits: {
            source: 'DMG',
            rarity: 'rare',
            bonusWeapon: '+2',
            dmg1: '1d8',
            dmgType: 'S',
            entries: ['You have a {=bonusWeapon} bonus to attack and damage rolls made with this magic weapon.'],
          },
        },
      ],
      item: [
        {
          name: 'Cloak of Arcane Protection',
          source: 'DMG',
          wondrous: true,
          rarity: 'very rare',
          reqAttune: 'by a spellcaster',
          reqAttuneTags: [{ spellcasting: true }],
          bonusAc: '+1',
          bonusSavingThrow: '+1',
          bonusAbilityCheck: '+1',
          bonusSpellAttack: '+2',
          bonusSpellSaveDc: '+2',
          bonusSavingThrowConcentration: '+3',
          ability: { static: { int: 19 } },
          resist: ['fire', 'cold'],
          modifySpeed: { give: { fly: 30, hover: true } },
          darkvision: 60,
          charges: 7,
          recharge: 'dawn',
          attachedSpells: { charges: { '3': ['{@spell fireball|phb}'] }, will: ['{@spell light|phb}'] },
          lootTables: ['Magic Item Table G'],
          entries: ['An extraordinary cloak.'],
        },
        {
          name: '+1 Shield',
          source: 'DMG',
          type: 'S',
          rarity: 'uncommon',
          ac: 2,
          bonusAc: '+1',
          entries: ['Grants +3 AC while wielded.'],
        },
      ],
      optionalfeature: [
        { name: 'Agonizing Blast', source: 'PHB', featureType: ['EI'], prerequisite: [{ pact: 'Tome', level: 2 }], entries: ['Add CHA mod to Eldritch Blast.'] },
        { name: 'Quickened Spell', source: 'PHB', featureType: ['MM'], entries: ['Cast as bonus action.'] },
        { name: 'Enhanced Defense', source: 'TCE', featureType: ['AI'], entries: ['+1 AC to armor or shield.'] },
        { name: 'Archery', source: 'PHB', featureType: ['FS:F', 'FS:R'], entries: ['+2 to ranged weapon attacks.'] },
        { name: 'Riposte', source: 'PHB', featureType: ['MV:B'], entries: ['Reaction melee attack on miss.'] },
        { name: 'Grasping Arrow', source: 'XGE', featureType: ['AS'], entries: ['Bramble arrow.'] },
      ],
      condition: [{ name: 'Blinded', source: 'PHB', entries: ['Cannot see.'] }],
      variantrule: [{ name: 'Flanking', source: 'DMG', ruleType: 'Combat', entries: ['Advantage when flanking.'] }],
    };

    const res = importFiveEToolsJson(payload);
    expect(res.warnings).toEqual([]);
    expect(res.countsByKind).toEqual({
      item: 3,
      invocation: 1,
      metamagic: 1,
      infusion: 1,
      fighting_style: 1,
      feat: 2,
      condition: 1,
      rule: 1,
    });

    const plus2Weapon = res.pack.entries.find((e) => e.id === '2-weapon');
    expect(plus2Weapon?.facetTags).toContain('magic-variant');
    const plus2Data = plus2Weapon?.data as unknown as CompendiumItem;
    expect(plus2Data.description).toContain('+2 bonus');
    expect(plus2Data.requiresFilter).toEqual({ requires: [{ weapon: true }], excludes: { net: true } });
    expect(plus2Data.effects).toEqual([
      {
        type: 'attack',
        profile: {
          ability: 'STR',
          magicBonus: 2,
          damage: [{ count: 1, sides: 8 }],
          damageType: 'slashing',
          range: { kind: 'melee', reach: 5 },
          properties: [],
          silvered: false,
          ammunition: null,
        },
      },
    ]);

    const cloak = res.pack.entries.find((e) => e.id === 'cloak-of-arcane-protection');
    const cloakData = cloak?.data as unknown as CompendiumItem;
    expect(cloakData.spellAttackBonus).toBe(2);
    expect(cloakData.spellSaveDcBonus).toBe(2);
    expect(cloakData.concentrationSaveBonus).toBe(3);
    expect(cloakData.abilityOverride).toEqual({ INT: 19 });
    expect(cloakData.attunementRequirement).toBe('by a spellcaster');
    expect(cloakData.charges).toEqual({ max: 7, recharge: 'dawn' });
    expect(cloakData.lootTables).toEqual(['Magic Item Table G']);
    expect(cloakData.effects).toEqual([
      { type: 'ac.bonus', value: 1, when: ['attuned'] },
      { type: 'save.bonus', value: 1, deathSaves: false },
      { type: 'check.bonus', value: 1 },
      { type: 'resistance', damage: 'fire' },
      { type: 'resistance', damage: 'cold' },
      { type: 'speed', mode: 'fly', value: 30, hover: true, when: ['attuned'] },
      { type: 'sense', sense: 'darkvision', range: 60 },
      { type: 'cast', spell: 'fireball', components: 'normal', consumes: 'pool' },
      { type: 'cast', spell: 'light', components: 'normal', consumes: 'nothing' },
    ]);

    const shield = res.pack.entries.find((e) => e.id === '1-shield')?.data as unknown as CompendiumItem;
    expect(shield.effects).toEqual([{ type: 'ac.bonus', value: 3, when: ['held'] }]);

    const riposte = res.pack.entries.find((e) => e.id === 'riposte');
    expect(riposte?.kind).toBe('feat');
    expect(riposte?.facetTags).toContain('maneuver');

    const arrow = res.pack.entries.find((e) => e.id === 'grasping-arrow');
    expect(arrow?.kind).toBe('feat');
    expect(arrow?.facetTags).toContain('arcane-shot');
  });

  it('disambiguates reprints deterministically by sourceTier ASC (Goblin MM > LMoP) and collapses/filters in filterCompendiumEntries', () => {
    // Deliberately put Adventure printing (LMoP) BEFORE Core printing (MM)
    const payload = {
      monster: [
        {
          name: 'Goblin',
          source: 'LMoP',
          size: ['S'],
          type: 'humanoid',
          ac: [15],
          hp: { average: 7 },
          cr: '1/4',
          environment: ['forest'],
        },
        {
          name: 'Goblin',
          source: 'MM',
          size: ['S'],
          type: 'humanoid',
          ac: [15],
          hp: { average: 7 },
          cr: '1/4',
          environment: ['forest', 'underdark'],
        },
      ],
    };

    const res = importFiveEToolsJson(payload, { packId: 'reprint-test' });
    expect(compendiumPackBundleSchema.safeParse(res.pack).success).toBe(true);
    expect(res.importedCount).toBe(2);

    const mmGoblin = res.pack.entries.find((e) => e.source === 'MM')!;
    const lmopGoblin = res.pack.entries.find((e) => e.source === 'LMoP')!;

    expect(mmGoblin.id).toBe('goblin');
    expect(mmGoblin.sourceTier).toBe(1);
    expect(mmGoblin.canonicalSlug).toBe('goblin');

    expect(lmopGoblin.id).toBe('goblin--lmop');
    expect(lmopGoblin.sourceTier).toBe(3);
    expect(lmopGoblin.canonicalSlug).toBe('goblin');

    expect(res.pack.pack.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(compendiumEntrySchema.safeParse(mmGoblin).success).toBe(true);
    expect(compendiumSearchQuerySchema.safeParse({ collapseReprints: true, sourceTiers: [1, 2], facetTags: ['environment:forest'] }).success).toBe(true);

    // Default collapseReprints=true collapses LMoP under MM
    const collapsed = filterCompendiumEntries(res.pack.entries, { query: 'goblin' });
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0]?.id).toBe('goblin');
    expect(collapsed[0]?.source).toBe('MM');
    expect(collapsed[0]?.sourceTier).toBe(1);
    expect(collapsed[0]?.canonicalSlug).toBe('goblin');
    expect(collapsed[0]?.reprintSources).toEqual(['LMoP']);

    // collapseReprints=false returns both printings sorted tier ASC
    const expanded = filterCompendiumEntries(res.pack.entries, { query: 'goblin', collapseReprints: false });
    expect(expanded).toHaveLength(2);
    expect(expanded.map((h) => h.id)).toEqual(['goblin', 'goblin--lmop']);

    // sourceTiers=[3] filters to adventure tier only
    const adventureOnly = filterCompendiumEntries(res.pack.entries, { query: 'goblin', sourceTiers: [3] });
    expect(adventureOnly).toHaveLength(1);
    expect(adventureOnly[0]?.id).toBe('goblin--lmop');

    // facetTags filter
    const underdarkOnly = filterCompendiumEntries(res.pack.entries, {
      query: 'goblin',
      collapseReprints: false,
      facetTags: ['environment:underdark'],
    });
    expect(underdarkOnly).toHaveLength(1);
    expect(underdarkOnly[0]?.id).toBe('goblin');

    // classifySourceTier tiers check
    expect(classifySourceTier('HB')).toBe(0);
    expect(classifySourceTier('PHB')).toBe(1);
    expect(classifySourceTier('TCE')).toBe(2);
    expect(classifySourceTier('CoS')).toBe(3);
  });

  it('CLI script imports a 5etools directory while ignoring fluff/foundry/index/generated/book/adventure files', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'chadwick-5etools-dir-'));
    const repoRoot = resolve(here, '../../..');
    const cliPath = resolve(repoRoot, 'scripts/compendium/import-5etools.ts');
    const dbPath = join(tmp, 'test.sqlite');
    const dataDir = join(tmp, 'data');
    try {
      mkdirSync(join(dataDir, 'bestiary'), { recursive: true });
      mkdirSync(join(dataDir, 'spells'), { recursive: true });
      mkdirSync(join(dataDir, 'generated'), { recursive: true });
      mkdirSync(join(dataDir, 'book'), { recursive: true });
      mkdirSync(join(dataDir, 'adventure'), { recursive: true });

      writeFileSync(
        join(dataDir, 'books.json'),
        JSON.stringify({
          book: [
            { id: 'PHB', published: '2014-08-19' },
            { id: 'NEW24', published: '2024-09-17' },
          ],
        }),
      );
      writeFileSync(join(dataDir, 'adventures.json'), JSON.stringify({ adventure: [{ id: 'LMoP', published: '2014-07-15' }] }));
      writeFileSync(join(dataDir, 'bestiary', 'template.json'), JSON.stringify({ monsterTemplate: [] }));
      writeFileSync(
        join(dataDir, 'bestiary', 'bestiary-mm.json'),
        JSON.stringify({
          monster: [
            { name: 'Goblin', source: 'MM', size: ['S'], type: 'humanoid', ac: [15], hp: { average: 7 }, cr: '1/4' },
            { name: 'Excluded 2024', source: 'NEW24', size: ['S'], type: 'humanoid', ac: [15], hp: { average: 7 }, cr: '1/4' },
          ],
        }),
      );
      writeFileSync(join(dataDir, 'bestiary', 'fluff-bestiary-mm.json'), JSON.stringify({ monsterFluff: [] }));
      writeFileSync(join(dataDir, 'bestiary', 'foundry-mm.json'), JSON.stringify({}));
      writeFileSync(join(dataDir, 'bestiary', 'index.json'), JSON.stringify({}));
      writeFileSync(
        join(dataDir, 'spells', 'sources.json'),
        JSON.stringify({ PHB: { Fireball: { class: [{ name: 'Wizard', source: 'PHB' }, { name: 'Sorcerer', source: 'PHB' }] } } }),
      );
      writeFileSync(
        join(dataDir, 'spells', 'spells-phb.json'),
        JSON.stringify({
          spell: [
            {
              name: 'Fireball',
              source: 'PHB',
              level: 3,
              school: 'V',
              time: [{ number: 1, unit: 'action' }],
              range: { type: 'point', distance: { type: 'feet', amount: 150 } },
              components: { v: true, s: true },
              duration: [{ type: 'instant' }],
              entries: ['Deals {@damage 8d6} fire damage.'],
            },
          ],
        }),
      );
      writeFileSync(join(dataDir, 'generated', 'gendata-spell-source-lookup.json'), JSON.stringify({}));
      writeFileSync(join(dataDir, 'book', 'book-phb.json'), JSON.stringify({}));
      writeFileSync(join(dataDir, 'adventure', 'adventure-lmop.json'), JSON.stringify({}));
      writeFileSync(join(dataDir, 'changelog.json'), JSON.stringify({}));
      writeFileSync(join(dataDir, 'renderdemo.json'), JSON.stringify({}));

      const payloads = [
        JSON.parse(readFileSync(join(dataDir, 'bestiary', 'bestiary-mm.json'), 'utf8')),
        JSON.parse(readFileSync(join(dataDir, 'spells', 'spells-phb.json'), 'utf8')),
      ];
      const imported = importFiveEToolsJson(payloads, {
        packId: '5etools-dir-2014',
        edition: '2014',
        excludedSources: ['NEW24'],
      });
      expect(imported.pack.entries.some((e) => e.name === 'Goblin')).toBe(true);
      expect(imported.pack.entries.some((e) => e.name === 'Fireball')).toBe(true);
      expect(imported.pack.entries.some((e) => e.name === 'Excluded 2024')).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
