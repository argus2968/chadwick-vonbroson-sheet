// Pure Node ESM opaque-box fixtures for Chadwick V2 4-Tier E2E Suite
// Zero internal workspace imports!

export const LEGACY_INDEX_EXPECTED_BYTES = 376929;
export const LEGACY_INDEX_EXPECTED_SHA256 =
  '382edce20c4e2963715eeeb894bcacb2e2107908ec657ba748e6dafcff9068d7';

export const PROTECTED_REFERENCE_SCREENSHOTS = Object.freeze([
  'm6_ad_dark_arena.webp',
  'm6_ad_paper_arena.webp',
  'm6_ad_grimoire_arena.webp',
  'm6_ad_vellum_arena.webp',
  'm6_ad_booming_vfx.webp',
  'cc2_02_step2_class_roadmap.webp',
  'cc2_09_quick_expert_workbench.webp',
]);

export const GRIMOIRE_ASSETS = Object.freeze([
  'vellum.webp',
  'cloth.svg',
  'diaper.svg',
  'ornament.svg',
  'frame.svg',
  'frame-hot.svg',
]);

export const EXPECTED_MCP_TOOLS = Object.freeze([
  'get_table_briefing',
  'get_combatant_detail',
  'lookup_compendium',
  'get_compendium_entry',
  'search_campaign_memory',
  'plan_encounter',
  'narrate',
  'run_gm_batch',
  'manage_encounter',
  'resolve_attack_or_check',
  'roll_secret_check',
  'mutate_combatant',
  'manage_scene_and_space',
  'grant_loot_or_xp',
  'update_campaign_memory',
  'upsert_homebrew',
  'undo_last_action',
]);

export const EXPECTED_MCP_RESOURCES = Object.freeze([
  'table://briefing',
  'table://scene',
  'table://party',
]);

export const EXPECTED_MCP_PROMPT = 'master_ai_gm_director';

export const WIRE_CANARIES = Object.freeze({
  GM_NOTES: 'CANARY_GM_NOTES_9F3A7C_SECRET_TRAPDOOR',
  WORLD_SECRET: 'CANARY_WORLD_SECRET_3A8D9E_CULT_LEADER',
  HIDDEN_MONSTER: 'CANARY_HIDDEN_ASSASSIN_8B2E4D',
  BLOODIED_HP_AC: Object.freeze({
    hp: 47,
    maxHp: 94,
    ac: 19,
    tag: 'CANARY_BLOODIED_FOE_7D1C',
  }),
  SECRET_ROLL: 'CANARY_SECRET_PERCEPTION_6E9A1B',
  HEROB_WHISPER: 'CANARY_HEROB_SILVER_LATCH_5C4F2A',
});

export const FTS5_HOSTILE_QUERIES = Object.freeze([
  '+1 Longsword',
  "Tasha's Hideous Laughter",
  '5-ft',
  '"fire" OR (cold) -acid',
  'a*b:c',
  "Mordenkainen's Faithful Hound",
  '++--(())**',
  '"unclosed quote',
  'NEAR/3 dragon',
  'NOT OR AND',
  '   ',
  "'; DROP TABLE compendium_entries; --",
]);

// ---------------------------------------------------------------------------
// 8 Weird 5e Character Build Specs + Expected RAW Invariants
// ---------------------------------------------------------------------------

export const WEIRD_5E_BUILDS = Object.freeze({
  BARBARIAN_L1: {
    name: 'Torvald Ironhide L1',
    raceId: 'half-orc',
    backgroundId: 'outlander',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'STR',
    originPlus1A: 'CON',
    classes: [{ className: 'Barbarian', subclass: '', level: 1 }],
    baseAbilities: { STR: 14, DEX: 14, CON: 15, INT: 8, WIS: 12, CHA: 10 },
    fightingStyleIds: [],
    asiPicks: [],
    equipmentMode: 'packs',
    expected: { hitDie: 'd12', hitDieCount: 1, unarmoredAc: 15, shieldAc: 17, maxHp: 15 },
  },
  BARBARIAN_L5: {
    name: 'Torvald Ironhide L5',
    raceId: 'half-orc',
    backgroundId: 'outlander',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'STR',
    originPlus1A: 'CON',
    classes: [{ className: 'Barbarian', subclass: 'Path of the Totem Warrior', level: 5 }],
    baseAbilities: { STR: 14, DEX: 14, CON: 15, INT: 8, WIS: 12, CHA: 10 },
    fightingStyleIds: [],
    asiPicks: [{ kind: 'asi', bonuses: { STR: 2 }, featId: '' }],
    equipmentMode: 'packs',
    expected: { hitDie: 'd12', hitDieCount: 5, unarmoredAc: 15, shieldAc: 17, avgMaxHp: 55, speed: 40 },
  },
  TORTLE_PACK_MODE: {
    name: 'Oogway Shellguard',
    raceId: 'tortle',
    backgroundId: 'sage',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'INT',
    originPlus1A: 'CON',
    classes: [{ className: 'Wizard', subclass: '', level: 1 }],
    baseAbilities: { STR: 10, DEX: 10, CON: 14, INT: 15, WIS: 12, CHA: 8 },
    fightingStyleIds: [],
    equipmentMode: 'packs',
    expected: { naturalAc: 17, shieldAc: 19 },
  },
  MONK_UNARMORED: {
    name: 'Sora Windstep',
    raceId: 'wood-elf',
    backgroundId: 'hermit',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'DEX',
    originPlus1A: 'WIS',
    classes: [{ className: 'Monk', subclass: 'Way of Mercy', level: 5 }],
    baseAbilities: { STR: 10, DEX: 14, CON: 14, INT: 10, WIS: 15, CHA: 8 },
    fightingStyleIds: [],
    asiPicks: [{ kind: 'asi', bonuses: { DEX: 2 }, featId: '' }],
    equipmentMode: 'packs',
    expected: { unarmoredAc: 17, shieldDisabledAc: 16, kiMax: 5, speed: 45, shieldedSpeed: 35 },
  },
  LV1_BONUS_FEATS: {
    variantHuman: {
      name: 'Vance Vigilant',
      raceId: 'variant-human',
      backgroundId: 'soldier',
      useTashaOrigin: true,
      originSpread: '2-1',
      originPlus2: 'STR',
      originPlus1A: 'CON',
      classes: [{ className: 'Fighter', subclass: '', level: 1 }],
      baseAbilities: { STR: 14, DEX: 14, CON: 13, INT: 10, WIS: 12, CHA: 8 },
      fightingStyleIds: ['defense'],
      bonusFeatPicks: [{ kind: 'feat', bonuses: {}, featId: 'alert' }],
      equipmentMode: 'packs',
      expected: { featName: 'Alert', initBonus: 7 },
    },
    customLineage: {
      name: 'Lyra Feyborn',
      raceId: 'custom-lineage',
      backgroundId: 'sage',
      useTashaOrigin: true,
      originSpread: '2-1',
      originPlus2: 'INT',
      originPlus1A: 'CON',
      classes: [{ className: 'Wizard', subclass: '', level: 1 }],
      baseAbilities: { STR: 8, DEX: 14, CON: 13, INT: 15, WIS: 12, CHA: 10 },
      fightingStyleIds: [],
      bonusFeatPicks: [{ kind: 'feat', bonuses: {}, featId: 'fey-touched', halfFeatAbility: 'INT', subChoiceId: 'silvery-barbs' }],
      equipmentMode: 'packs',
      expected: { intScore: 18, spells: ['Misty Step', 'Silvery Barbs'], darkvision: 60 },
    },
    originBackground: {
      name: 'Astrid Runecarver',
      raceId: 'high-elf',
      backgroundId: 'giant-foundling',
      useTashaOrigin: true,
      originSpread: '2-1',
      originPlus2: 'STR',
      originPlus1A: 'CON',
      classes: [{ className: 'Fighter', subclass: '', level: 1 }],
      baseAbilities: { STR: 14, DEX: 14, CON: 13, INT: 10, WIS: 12, CHA: 8 },
      fightingStyleIds: ['defense'],
      bonusFeatPicks: [{ kind: 'feat', bonuses: {}, featId: 'strike-giants' }],
      equipmentMode: 'packs',
      expected: { originFeat: 'Strike of the Giants' },
    },
  },
  HALF_FEATS: {
    name: 'Garrick Halfstep',
    raceId: 'human',
    backgroundId: 'noble',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'INT',
    originPlus1A: 'WIS',
    // Wizard 12 starts with INT/WIS saves & 0 native Expertise -> CON save prof & Stealth expertise are 100% non-vacuous!
    classes: [{ className: 'Wizard', subclass: 'School of Evocation', level: 12 }],
    baseAbilities: { STR: 10, DEX: 17, CON: 13, INT: 14, WIS: 11, CHA: 15 },
    fightingStyleIds: [],
    asiPicks: [
      { kind: 'feat', bonuses: {}, featId: 'fey-touched', halfFeatAbility: 'CHA', subChoiceId: 'bless' },
      { kind: 'feat', bonuses: {}, featId: 'resilient-con', halfFeatAbility: 'CON' },
      { kind: 'feat', bonuses: {}, featId: 'skill-expert', halfFeatAbility: 'DEX', subChoiceId: 'stealth' },
    ],
    equipmentMode: 'packs',
    expected: { CHA: 16, CON: 14, DEX: 18, INT: 16, WIS: 12, conSaveProf: true, stealthExpertise: 2, spells: ['Misty Step', 'Bless'] },
  },
  MULTICLASS_C3_W3: {
    name: 'Theron Mystic',
    raceId: 'high-elf',
    backgroundId: 'acolyte',
    useTashaOrigin: true,
    originSpread: '2-1',
    originPlus2: 'INT',
    originPlus1A: 'WIS',
    classes: [
      { className: 'Cleric', subclass: 'Life Domain', level: 3 },
      { className: 'Wizard', subclass: 'School of Evocation', level: 3 },
    ],
    baseAbilities: { STR: 10, DEX: 14, CON: 14, INT: 14, WIS: 15, CHA: 10 },
    // Top-level stale Fighter style & illegal Lv3 Wizard spell MUST be pruned by pruneDraftForClasses!
    fightingStyleIds: ['defense'],
    spellIds: ['bless', 'shield', 'fireball'],
    equipmentMode: 'packs',
    expected: { totalLevel: 6, slots: { 1: 4, 2: 3, 3: 3 }, maxLearnableSpellLevel: 2, prunedDefenseStyle: true },
  },
  THIRD_CASTERS: {
    eldritchKnight: {
      name: 'Bram Spellblade',
      raceId: 'human',
      backgroundId: 'soldier',
      useTashaOrigin: true,
      originSpread: '2-1',
      originPlus2: 'STR',
      originPlus1A: 'INT',
      classes: [{ className: 'Fighter', subclass: 'Eldritch Knight', level: 5 }],
      baseAbilities: { STR: 14, DEX: 12, CON: 14, INT: 15, WIS: 10, CHA: 8 },
      fightingStyleIds: ['defense'],
      asiPicks: [{ kind: 'asi', bonuses: { STR: 2 }, featId: '' }],
      spellIds: ['booming-blade', 'shield', 'fireball'],
      equipmentMode: 'packs',
      expected: { spellList: 'Wizard', maxSpellLevel: 1, slots1: 3 },
    },
    arcaneTrickster: {
      name: 'Nyx Shadowscript',
      raceId: 'lightfoot-halfling',
      backgroundId: 'criminal',
      useTashaOrigin: true,
      originSpread: '2-1',
      originPlus2: 'DEX',
      originPlus1A: 'INT',
      classes: [{ className: 'Rogue', subclass: 'Arcane Trickster', level: 5 }],
      baseAbilities: { STR: 8, DEX: 14, CON: 14, INT: 15, WIS: 12, CHA: 10 },
      fightingStyleIds: [],
      asiPicks: [{ kind: 'asi', bonuses: { DEX: 2 }, featId: '' }],
      spellIds: ['mage-hand', 'disguise-self', 'misty-step'],
      equipmentMode: 'packs',
      expected: { spellList: 'Wizard', maxSpellLevel: 1, slots1: 3 },
    },
  },
  SKILL_OVERLAP_MC_PROF: {
    sorcererFighter: {
      name: 'Cyrus Battlemage',
      raceId: 'human',
      backgroundId: 'soldier',
      useTashaOrigin: true,
      originSpread: '2-1',
      originPlus2: 'CHA',
      originPlus1A: 'STR',
      baseAbilities: { STR: 13, DEX: 12, CON: 14, INT: 10, WIS: 10, CHA: 14 },
      classes: [
        { className: 'Sorcerer', subclass: 'Draconic Bloodline', level: 1 },
        { className: 'Fighter', subclass: '', level: 1 },
      ],
      fightingStyleIds: ['defense'],
      equipmentMode: 'packs',
      expectedArmor: ['Light armor', 'Medium armor', 'Shields'],
      forbiddenArmor: ['Heavy armor'],
    },
    highElfSailor: {
      name: 'Elenwe Tidewatch',
      raceId: 'high-elf',
      backgroundId: 'sailor',
      useTashaOrigin: false,
      baseAbilities: { STR: 10, DEX: 14, CON: 14, INT: 12, WIS: 12, CHA: 10 },
      classes: [{ className: 'Rogue', subclass: '', level: 1 }],
      fightingStyleIds: [],
      classSkills: ['stealth', 'acrobatics', 'sleight-of-hand', 'deception'],
      bonusSkills: ['investigation'],
      equipmentMode: 'packs',
      overlapSkill: 'perception',
      protectedBgSkill: 'athletics',
    },
  },
  CLASSIC_ASI_VS_TASHAS: {
    mountainDwarf: {
      name: 'Thorin Classic',
      raceId: 'mountain-dwarf',
      backgroundId: 'soldier',
      useTashaOrigin: false,
      classes: [{ className: 'Fighter', subclass: '', level: 1 }],
      baseAbilities: { STR: 14, DEX: 10, CON: 14, INT: 10, WIS: 12, CHA: 8 },
      fightingStyleIds: ['defense'],
      equipmentMode: 'packs',
      classicExpected: { STR: 16, CON: 16 },
    },
  },
});

// ---------------------------------------------------------------------------
// Valid Schema v3 Hero Fixture (for Hero Vault REST CRUD)
// ---------------------------------------------------------------------------

export function makeValidSchemaV3Hero(overrides = {}) {
  return {
    id: overrides.id ?? `hero-e2e-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    schemaVersion: 3,
    name: overrides.name ?? 'Isolde Brightshield',
    identity: {
      name: overrides.name ?? 'Isolde Brightshield',
      race: 'Half-Elf',
      background: 'Noble',
      alignment: 'Lawful Good',
      classes: [{ name: 'Paladin', subclass: 'Oath of Devotion', level: 5, hitDie: 'd10' }],
    },
    abilities: {
      STR: 16,
      DEX: 12,
      CON: 14,
      INT: 10,
      WIS: 12,
      CHA: 16,
    },
    hp: { current: 44, max: 44, temp: 0 },
    speed: { walk: 30 },
    proficiencies: {
      saves: ['WIS', 'CHA'],
      skills: { athletics: 1, persuasion: 1, insight: 1 },
      armor: ['Light armor', 'Medium armor', 'Heavy armor', 'Shields'],
      weapons: ['Simple weapons', 'Martial weapons'],
    },
    items: [
      { id: 'itm-ls', name: 'Longsword', kind: 'weapon', equipped: true, damage: '1d8', damageType: 'slashing' },
      { id: 'itm-cm', name: 'Chain Mail', kind: 'armor', equipped: true, acBase: 16 },
      { id: 'itm-sh', name: 'Shield', kind: 'shield', equipped: true, acBonus: 2 },
    ],
    spells: [
      { id: 'sp-bless', name: 'Bless', level: 1, school: 'Enchantment', prepared: true, concentration: true },
      { id: 'sp-smite', name: 'Wrathful Smite', level: 1, school: 'Evocation', prepared: true, concentration: true },
    ],
    resources: [
      { id: 'slots-1', name: '1st-Level Slots', current: 4, max: 4, recharge: 'long' },
      { id: 'slots-2', name: '2nd-Level Slots', current: 2, max: 2, recharge: 'long' },
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 5 Valid + 5 Malformed Multi-Format Character Import Fixtures
// ---------------------------------------------------------------------------

export const FIXTURE_ROLL20_VALID = Object.freeze({
  schema_version: 3,
  type: 'character',
  character: {
    name: 'Kaelen Ashford',
    bio: '<p>Sworn sentinel of the Silver Marches.</p>',
    attribs: [
      { name: 'character_name', current: 'Kaelen Ashford', max: '' },
      { name: 'class', current: 'Paladin', max: '' },
      { name: 'subclass', current: 'Oath of Vengeance', max: '' },
      { name: 'base_level', current: '5', max: '' },
      { name: 'level', current: '5', max: '' },
      { name: 'race', current: 'Half-Elf', max: '' },
      { name: 'background', current: 'Noble', max: '' },
      { name: 'alignment', current: 'Lawful Good', max: '' },
      { name: 'strength_base', current: '16', max: '' },
      { name: 'dexterity_base', current: '12', max: '' },
      { name: 'constitution_base', current: '14', max: '' },
      { name: 'intelligence_base', current: '10', max: '' },
      { name: 'wisdom_base', current: '12', max: '' },
      { name: 'charisma_base', current: '16', max: '' },
      { name: 'hp', current: '44', max: '44' },
      { name: 'hp_temp', current: '5', max: '' },
      { name: 'ac', current: '18', max: '' },
      { name: 'speed', current: '30', max: '' },
      { name: 'athletics_prof', current: '(@{pb}*@{athletics_type})', max: '' },
      { name: 'persuasion_prof', current: '(@{pb}*@{persuasion_type})', max: '' },
      { name: 'repeating_attack_-abc1_atkname', current: 'Longsword +1', max: '' },
      { name: 'repeating_attack_-abc1_dmgbase', current: '1d8', max: '' },
      { name: 'repeating_attack_-abc1_dmgtype', current: 'slashing', max: '' },
      { name: 'repeating_spell-1_-sp1_spellname', current: 'Bless', max: '' },
      { name: 'repeating_spell-2_-sp2_spellname', current: 'Misty Step', max: '' },
    ],
  },
});

export const FIXTURE_ROLL20_BAD = Object.freeze({
  schema_version: 3,
  type: 'character',
  character: {
    name: '',
    attribs: 'not-an-array',
  },
});

export const FIXTURE_DDB_VALID = Object.freeze({
  data: {
    name: 'Maren Lind',
    alignmentId: 3,
    baseHitPoints: 52,
    bonusHitPoints: 0,
    removedHitPoints: 7,
    temporaryHitPoints: 5,
    race: { fullName: 'Shadar-kai', weightSpeeds: { normal: { walk: 30 } } },
    background: { definition: { name: 'Feylost' } },
    stats: [
      { id: 1, value: 10 },
      { id: 2, value: 16 },
      { id: 3, value: 14 },
      { id: 4, value: 12 },
      { id: 5, value: 16 },
      { id: 6, value: 8 },
    ],
    bonusStats: [{ id: 2, value: 2 }],
    overrideStats: [],
    modifiers: {
      race: [
        { type: 'set-base', subType: 'darkvision', value: 60 },
        { type: 'resistance', subType: 'necrotic' },
      ],
      class: [
        { type: 'proficiency', subType: 'stealth' },
        { type: 'expertise', subType: 'perception' },
      ],
    },
    classes: [
      {
        isStartingClass: true,
        level: 5,
        definition: { name: 'Ranger', hitDice: 10 },
        subclassDefinition: { name: 'Gloom Stalker' },
        classFeatures: [],
      },
      {
        isStartingClass: false,
        level: 3,
        definition: { name: 'Cleric', hitDice: 8 },
        subclassDefinition: { name: 'Twilight Domain' },
        classFeatures: [],
      },
    ],
    inventory: [
      {
        quantity: 1,
        equipped: true,
        isAttuned: false,
        definition: {
          name: 'Longbow +1',
          filterType: 'Weapon',
          attackType: 2,
          range: 150,
          longRange: 600,
          magicBonus: 1,
          damage: { diceString: '1d8' },
          damageType: 'Piercing',
          properties: [{ name: 'Ammunition' }, { name: 'Heavy' }],
        },
      },
    ],
    classSpells: [
      {
        spells: [
          {
            definition: {
              name: 'Pass without Trace',
              level: 2,
              school: 'Abjuration',
              concentration: true,
              activation: { activationType: 1 },
              snippet: '+10 Stealth aura.',
            },
          },
        ],
      },
    ],
    feats: [{ definition: { name: 'Sharpshooter', snippet: 'Ignore cover.' } }],
  },
});

export const FIXTURE_DDB_BAD = Object.freeze({
  data: { name: 'Broken', stats: 'bad', classes: null },
});

export const FIXTURE_FOUNDRY_VALID = Object.freeze({
  name: 'Henrik Dalgaard',
  type: 'character',
  system: {
    abilities: {
      str: { value: 18, proficient: 1 },
      dex: { value: 12, proficient: 0 },
      con: { value: 16, proficient: 1 },
      int: { value: 10, proficient: 0 },
      wis: { value: 14, proficient: 0 },
      cha: { value: 8, proficient: 0 },
    },
    attributes: {
      hp: { value: 62, max: 68, temp: 0 },
      movement: { walk: 25 },
      inspiration: true,
    },
    details: { alignment: 'Lawful Good', race: 'Hill Dwarf', background: 'Soldier' },
    skills: { ath: { value: 1 }, prc: { value: 2 } },
  },
  items: [
    { name: 'Fighter', type: 'class', system: { identifier: 'fighter', levels: 6 } },
    { name: 'Rune Knight', type: 'subclass', system: { classIdentifier: 'fighter' } },
    {
      name: 'Warhammer',
      type: 'weapon',
      system: { equipped: true, actionType: 'mwak', damage: { parts: [['1d8', 'bludgeoning']] } },
    },
    {
      name: 'Plate Armor',
      type: 'equipment',
      system: { equipped: true, armor: { type: 'heavy', value: 18 } },
    },
  ],
});

export const FIXTURE_FOUNDRY_BAD = Object.freeze({
  name: 'BrokenFoundry',
  type: 'character',
  system: {},
  items: 'oops',
});

export const FIXTURE_LEGACY_VALID = Object.freeze({
  _schemaVersion: 2,
  charName: 'Chadwick VonBroson',
  classLevel: 'Divine Soul 1 / Fighter 1 / Swashbuckler 5',
  level: 7,
  hp: 70,
  maxHp: 70,
  tempHp: 0,
  abilities: { STR: 8, DEX: 18, CON: 14, INT: 10, WIS: 14, CHA: 16 },
  saveProf: { STR: false, DEX: true, CON: false, INT: true, WIS: false, CHA: false },
  hdMax: { d8: 5, d10: 1, d6: 1 },
  hdCur: { d8: 5, d10: 1, d6: 1 },
  coins: { pp: 0, gp: 250, ep: 0, sp: 15, cp: 0 },
  attacks: [
    { name: 'Rapier +1', bonus: '+8', damage: '1d8+5 piercing' },
  ],
  gear: ['Studded Leather', 'Cloak of Displacement', 'Ring of Spell Storing'],
  skills: { stealth: 2, persuasion: 2, perception: 1, acrobatics: 1 },
});

export const FIXTURE_LEGACY_BAD = Object.freeze({
  _schemaVersion: 2,
  charName: 'Corrupt',
  abilities: 'invalid',
});

export const FIXTURE_MARKDOWN_VALID = `# Piotr Halvorsen
Race: Warforged | Background: Guild Artisan | Alignment: Lawful Neutral
Artificer (Battle Smith) 5 / Wizard (War Magic) 2

| STR | DEX | CON | INT | WIS | CHA |
| --- | --- | --- | --- | --- | --- |
| 10  | 14  | 16  | 18  | 12  | 8   |

HP: 58/58 | Speed: 30 ft
Proficient: Arcana, Investigation, Perception (E)

## Attacks
- Infused Warhammer (+1): +8 to hit, 1d8+5 bludgeoning

## Spells
- Cantrips: Fire Bolt, Guidance
- 1st-level: Shield, Absorb Elements
- 2nd-level: Web, Misty Step
`;

export const FIXTURE_MARKDOWN_BAD_CASES = Object.freeze([
  '',
  'too short',
  '{ invalid json syntax',
  '<html><body><p>Not a character sheet</p></body></html>',
]);

// ---------------------------------------------------------------------------
// 5etools Multi-Hop _copy + _mod + {@tag} Pack & Circular Safety Pack
// ---------------------------------------------------------------------------

export const FIXTURE_5ETOOLS_MULTIHOP = Object.freeze({
  monster: [
    {
      name: 'Skeletal Guard',
      source: 'E2E',
      size: ['M'],
      type: 'undead',
      alignment: ['L', 'E'],
      ac: [{ ac: 14, from: ['armor scraps'] }],
      hp: { average: 26, formula: '4d8 + 8' },
      speed: { walk: 30 },
      str: 14,
      dex: 12,
      con: 14,
      int: 6,
      wis: 10,
      cha: 5,
      cr: '1',
      trait: [
        {
          name: 'Undead Fortitude',
          entries: ['If damage reduces the guard to 0 HP, make a {@dc 12} Constitution saving throw.'],
        },
      ],
      action: [
        {
          name: 'Shortsword',
          entries: ['{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}6 ({@damage 1d6 + 2}) piercing damage.'],
        },
      ],
    },
    {
      name: 'Skeletal Captain',
      source: 'E2E',
      _copy: {
        name: 'Skeletal Guard',
        source: 'E2E',
        _mod: {
          action: {
            mode: 'appendArr',
            items: {
              name: 'Hooked Greatsword',
              entries: [
                '{@atk mw} {@hit 7} to hit, reach 5 ft., one target. {@h}11 ({@damage 2d6 + 4}) slashing damage, and the target must succeed on a {@dc 15} Strength saving throw or become {@condition restrained}.',
              ],
            },
          },
        },
      },
      ac: [{ ac: 16, from: ['chain mail'] }],
      hp: { average: 58, formula: '9d8 + 18' },
      cr: '3',
    },
    {
      name: 'Dread Skeleton Lord',
      source: 'E2E',
      _copy: {
        name: 'Skeletal Captain',
        source: 'E2E',
        _mod: {
          action: {
            mode: 'appendArr',
            items: {
              name: 'Ashen Burst (Recharge 5-6)',
              entries: [
                'Unleashes a dark {@spell fireball} ({@dc 15} Dexterity save, {@damage 8d6} fire damage).',
              ],
            },
          },
        },
      },
      hp: { average: 112, formula: '15d8 + 45' },
      cr: '6',
    },
  ],
  spell: [
    {
      name: 'E2E Solar Lance',
      source: 'E2E',
      level: 3,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 120 } },
      components: { v: true, s: true },
      duration: [{ type: 'instant' }],
      entries: [
        'A beam deals {@damage 6d8} radiant damage on a failed {@dc 15} Constitution save and inflicts {@condition blinded} until the end of your next turn.',
      ],
      classes: {
        fromClassList: [
          { name: 'Cleric', source: 'PHB' },
          { name: 'Wizard', source: 'PHB' },
        ],
      },
    },
  ],
  item: [
    {
      name: 'Aegis of the Ember Watch',
      source: 'E2E',
      rarity: 'rare',
      type: 'S',
      ac: 2,
      bonusAc: '+1',
      entries: ['While holding this shield, you have a +1 bonus to AC in addition to the shield normal bonus.'],
    },
  ],
});

export const FIXTURE_5ETOOLS_CIRCULAR = Object.freeze({
  monster: [
    { name: 'Loop Alpha', source: 'E2E_LOOP', _copy: { name: 'Loop Beta', source: 'E2E_LOOP' } },
    { name: 'Loop Beta', source: 'E2E_LOOP', _copy: { name: 'Loop Alpha', source: 'E2E_LOOP' } },
    {
      name: 'Safe Goblin Sentinel',
      source: 'E2E_LOOP',
      size: ['S'],
      type: 'humanoid',
      ac: [15],
      hp: { average: 7, formula: '2d6' },
      speed: { walk: 30 },
      str: 8,
      dex: 14,
      con: 10,
      int: 10,
      wis: 8,
      cha: 8,
      cr: '1/4',
      action: [
        {
          name: 'Scimitar',
          entries: ['{@atk mw} {@hit 4} to hit. {@h}5 ({@damage 1d6 + 2}) slashing damage.'],
        },
      ],
    },
  ],
});

export const FIXTURE_5ETOOLS_PARTIAL_MALFORMED = Object.freeze({
  monster: [
    { name: '', source: 'BAD', hp: 'corrupt-not-object', ac: 'bad' },
    {
      name: 'Resilient Brass Hound',
      source: 'E2E_MIX',
      size: ['M'],
      type: 'construct',
      ac: [15],
      hp: { average: 32, formula: '5d8 + 10' },
      speed: { walk: 40 },
      str: 16,
      dex: 12,
      con: 14,
      int: 4,
      wis: 12,
      cha: 6,
      cr: '2',
      action: [
        { name: 'Brass Bite', entries: ['{@atk mw} {@hit 5} to hit. {@h}10 ({@damage 2d6 + 3}) piercing damage.'] },
      ],
    },
  ],
});

export const FIXTURE_HOMEBREW_PACK = Object.freeze({
  packName: 'E2E Cinder Forge Pack',
  monsters: [
    {
      id: 'hb-cinder-wyrm',
      name: 'Cinder Wyrmling',
      size: 'Medium',
      type: 'dragon',
      ac: 17,
      hp: 85,
      hpFormula: '10d8+40',
      speed: { walk: 30, fly: 60 },
      abilities: { STR: 18, DEX: 12, CON: 18, INT: 10, WIS: 12, CHA: 14 },
      cr: 5,
      legendaryActionsPerRound: 2,
      actions: [
        { name: 'Bite', toHit: 7, damage: '2d8+4', damageType: 'piercing' },
        {
          name: 'Cinder Breath',
          recharge: '5-6',
          saveDc: 15,
          saveAbility: 'DEX',
          damage: '6d6',
          damageType: 'fire',
        },
      ],
    },
  ],
  items: [
    {
      id: 'hb-bulwark-shield',
      name: 'Bulwark of the Tavern Hearth',
      rarity: 'rare',
      kind: 'shield',
      attunement: true,
      effects: [{ kind: 'ac.bonus', value: 2 }],
      description: 'An oak-and-iron tavern buckler reinforced with runic brass.',
    },
  ],
  spells: [
    {
      id: 'hb-hearthfire-ward',
      name: 'Hearthfire Ward',
      level: 2,
      school: 'Abjuration',
      castingTime: '1 reaction',
      range: 'Self',
      duration: '1 round',
      classes: ['Wizard', 'Sorcerer', 'Cleric'],
      description: 'Grants +3 AC and fire resistance until the start of your next turn.',
    },
  ],
});

// ---------------------------------------------------------------------------
// Concentration Auto-DC & Death Save / Massive Damage Cases (2014 PHB p.197/203)
// ---------------------------------------------------------------------------

export const CONC_AND_DEATH_CASES = Object.freeze({
  C1_HIGH_DMG: { startHp: 45, maxHp: 45, tempHp: 0, concentration: 'Bless', damage: 26, expectedHp: 19, expectedDc: 13 },
  C2_FLOOR_10: { startHp: 45, maxHp: 45, tempHp: 0, concentration: 'Bless', damage: 10, expectedHp: 35, expectedDc: 10 },
  C2B_DMG_21: { startHp: 45, maxHp: 45, tempHp: 0, concentration: 'Bless', damage: 21, expectedHp: 24, expectedDc: 10 },
  C2C_DMG_22: { startHp: 45, maxHp: 45, tempHp: 0, concentration: 'Bless', damage: 22, expectedHp: 23, expectedDc: 11 },
  C3_TEMP_HP_SOAK: { startHp: 30, maxHp: 45, tempHp: 10, concentration: 'Bless', damage: 24, expectedTempHp: 0, expectedHp: 16, expectedDc: 12 },
  C4_ZERO_HP_RAW: { startHp: 12, maxHp: 45, tempHp: 0, concentration: 'Haste', damage: 15, expectedHp: 0, expectedDead: false, expectedConcDropped: true },
  C5_MASSIVE_DEATH: { startHp: 10, maxHp: 30, tempHp: 0, damage: 40, expectedHp: 0, expectedDead: true },
  C6_JUST_UNDER_MASSIVE: { startHp: 10, maxHp: 30, tempHp: 0, damage: 39, expectedHp: 0, expectedDead: false },
});
