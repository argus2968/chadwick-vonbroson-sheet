/**
 * Chadwick's real default state, transcribed from the old sheet's makeDefaultState()
 * (legacy/index.html 1329-1404). Personal details are Charlie's and must never change here.
 */
import { CHADWICK_CLASSES } from './catalog/classes';
import { DEFAULT_PLAYBOOK } from './catalog/playbook';
import { ROADMAP } from './catalog/roadmap';
import { SKILLS } from './catalog/rules';
import {
  ATTACK_TEMPLATES,
  FEATURE_TEMPLATES,
  ITEM_TEMPLATES,
  PEGASUS_TEMPLATE,
  PLACES,
  RESOURCE_TEMPLATES,
  SPELL_TEMPLATES,
  withExtraAttacks,
} from './templates';
import { UPGRADE_IDS } from './upgrade';
import { SCHEMA_VERSION } from './types';
import type { Character, ProfRank, SkillKey } from './types';

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** The six DM rulings the old sheet lists under "DM Rulings Check:", one per entry, verbatim. */
export const DEFAULT_RULINGS: string[] = [
  'Rewarded background (Lucky, BoMT p. 34)',
  'Blessing of Protection gift (DMG p. 228)',
  'Serpent Scale Armor (CM p. 98)',
  "Shadow-Step Boots (Uncommon, 2 lb, 0 attune: flat 30' Hover; sideways trade from DMG Broom of Flying dropping 50' sprint & 1-mi recall)",
  'Spellwrought Tattoos (TCoE p. 135)',
  'Pre-scribed 25 gp 1st-lv scrolls (XGtE p. 133).',
];

export function makeDefaultCharacter(): Character {
  const skills = Object.fromEntries(SKILLS.map((s) => [s.key, s.defaultRank])) as Record<SkillKey, ProfRank>;
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: 0,
    identity: {
      name: 'Chadwick VonBroson',
      player: 'Charlie',
      alignment: 'Chaotic Good',
      race: 'Shadar-kai (MPMM)',
      background: 'Rewarded (Lucky)',
      classLabel: 'Divine Soul 1 / Fighter 1 / Swashbuckler 5',
      experienceLabel: 'Lv 7 · Blessing of Protection',
      spellcastingLabel: 'Divine Soul Sorcerer 1 (Law) + Ring (5)',
      details: {
        age: '38',
        height: '5\'11"',
        eyes: 'Green Hazel',
        skin: 'Sun Kissed Bronze Tan',
        hair: 'Dirty Blonde',
        bodyWeightLb: 190,
      },
      roleplay: {
        personality: 'Cool-headed duelist; treats lethal planar crises like billable corporate fieldwork.',
        ideals: 'Freedom & Leverage — Outsmart tyrants and planar bullies; read the fine print so nobody owns you.',
        bonds: 'Waterdeep franchise ambitions and the scattered law-forged pieces of the Rod.',
        flaws: 'Never backs down from outwitting a room that thinks one elf is outnumbered.',
      },
    },
    level: 7,
    classes: clone(CHADWICK_CLASSES),
    abilities: { STR: 8, DEX: 18, CON: 14, INT: 10, WIS: 14, CHA: 16 },
    proficiencies: {
      saves: ['CON', 'WIS', 'CHA'],
      skills,
      tools: [
        { id: 'thieves-tools', name: "Thieves' Tools", rank: 1 },
        { id: 'disguise-kit', name: 'Disguise Kit', rank: 1 },
        { id: 'forgery-kit', name: 'Forgery Kit', rank: 1 },
        { id: 'gaming-set', name: 'Gaming Set', rank: 1 },
      ],
      armor: ['Light', 'Medium', 'Shields'],
      weapons: ['Simple', 'Martial'],
      languages: ['Common', 'Elvish', "Thieves' Cant", 'Abyssal', 'Celestial', 'Primordial (Auran)', 'Undercommon'],
      tranceTools: ['Herbalism Kit', "Poisoner's Kit"],
    },
    items: clone(ITEM_TEMPLATES),
    places: clone(PLACES),
    features: clone(FEATURE_TEMPLATES),
    spells: clone(SPELL_TEMPLATES),
    attacks: withExtraAttacks(clone(ATTACK_TEMPLATES)),
    resources: clone(RESOURCE_TEMPLATES),
    vitals: {
      hp: 70,
      maxHp: 70,
      temp: 0,
      hitDice: { d8: { cur: 5, max: 5 }, d10: { cur: 1, max: 1 }, d6: { cur: 1, max: 1 } },
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: false,
    },
    combat: {
      conditions: [],
      selfStates: [],
      targetStates: [],
      cover: 0,
      concentration: null,
      economy: { action: false, bonus: false, reaction: false, sneakAttack: false },
      rollMode: 'normal',
      effects: [],
      cloakOn: true,
      sneakAttackOn: true,
      critNext: false,
      clockworkArmed: false,
    },
    movement: { mode: 'boots', bootsMode: 'standard', speedOverride: '' },
    mount: clone(PEGASUS_TEMPLATE),
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: 'Field Operative / Decisionist',
      acqHq: 'Waterdeep Franchise',
      ledger: '',
      rulings: [...DEFAULT_RULINGS],
      sessionNotes: '',
      combatNotes:
        'War Caster = cast Shield/Absorb/Guidance w/ Rapier+Shield!\nRing of Spell Storing spells use ZERO V/S/M components & share onto Pegasus!',
      journal: [],
    },
    progression: clone(ROADMAP),
    settings: {
      theme: 'dark',
      houseRules: { maxHpPerLevel: true },
      manual: { acMisc: 0, sneakDiceOverride: null },
      upgrades: [...UPGRADE_IDS],
    },
    log: [],
    migrationNotes: [],
    playbook: clone(DEFAULT_PLAYBOOK),
  };
}
