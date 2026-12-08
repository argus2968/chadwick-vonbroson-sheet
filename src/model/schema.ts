/**
 * zod schema for the Character (schema version 3). Used to validate anything that comes from
 * outside the app: a saved game in localStorage, an imported JSON file, pasted JSON.
 * The `satisfies` check at the bottom keeps this file and types.ts from drifting apart.
 */
import { z } from 'zod';
import { SCHEMA_VERSION } from './types';
import type { Character, RollTag } from './types';

const abilityKey = z.enum(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);

const skillKey = z.enum([
  'acrobatics',
  'animal-handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight-of-hand',
  'stealth',
  'survival',
]);

const profRank = z.union([z.literal(0), z.literal(1), z.literal(2)]);

const conditionId = z.enum([
  'surprised',
  'prone',
  'frightened',
  'poisoned',
  'restrained',
  'blinded',
  'invisible',
  'grappled',
  'charmed',
  'deafened',
  'incapacitated',
  'paralyzed',
  'stunned',
  'petrified',
  'unconscious',
]);

const selfStateId = z.enum([
  'hidden',
  'steady-aim',
  'dodging',
  'lightly-obs',
  'heavy-fog',
  'heavy-obsc-far',
  'mounted',
  'squeezing',
  'silence',
  'underwater',
  'oil-fom',
]);

const targetStateId = z.enum([
  'target-adv',
  'target-prone-near',
  'target-prone-far',
  'ally-5ft',
  'crowded-melee',
  'long-range',
]);

const rollMode = z.enum(['normal', 'adv2', 'adv', 'disadv']);

const diceTerm = z.object({ count: z.number().int(), sides: z.number().int().positive() });

const FIXED_ROLL_TAGS = ['attack', 'initiative', 'concentration', 'death-save', 'save-vs-charmed', 'save-vs-poison'];
const rollTag = z.custom<RollTag>(
  (v) => typeof v === 'string' && (FIXED_ROLL_TAGS.includes(v) || /^(skill|save|tool):.+/.test(v)),
  'not a roll tag',
);

const effectWhen = z.enum(['held', 'attuned', 'armored', 'load-within-capacity']);

const damageType = z.enum([
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
]);

const attackRange = z.union([
  z.object({ kind: z.literal('melee'), reach: z.number() }),
  z.object({ kind: z.literal('ranged'), normal: z.number(), long: z.number() }),
  z.object({ kind: z.literal('thrown'), reach: z.number(), normal: z.number(), long: z.number() }),
]);

const attackProfile = z.object({
  ability: z.union([abilityKey, z.literal('finesse')]),
  magicBonus: z.number(),
  damage: z.array(diceTerm),
  damageType,
  range: attackRange,
  properties: z.array(z.string()),
  silvered: z.boolean(),
  ammunition: z.string().nullable(),
});

const duration = z.union([
  z.object({ kind: z.literal('until-next-turn') }),
  z.object({ kind: z.literal('rounds'), total: z.number(), left: z.number() }),
  z.object({ kind: z.literal('minutes'), total: z.number() }),
  z.object({ kind: z.literal('hours'), total: z.number() }),
  z.object({ kind: z.literal('until-triggered') }),
  z.object({ kind: z.literal('manual') }),
]);

const timedEffectKey = z.enum([
  'shield-spell',
  'raven-queen-resistance',
  'potion-of-invulnerability',
  'resistance-all-unknown',
  'absorb-elements',
  'death-ward',
  'antitoxin',
]);

const actionCost = z.enum(['action', 'bonus', 'reaction', 'free', 'object', 'none']);

const consumableUse = z.union([
  z.object({ kind: z.literal('heal'), dice: z.array(diceTerm), flat: z.number() }),
  z.object({ kind: z.literal('timed-effect'), effect: timedEffectKey, duration }),
  z.object({ kind: z.literal('self-state'), state: selfStateId, duration }),
  z.object({ kind: z.literal('thrown-splash'), dice: z.array(diceTerm), damageType, note: z.string() }),
  z.object({ kind: z.literal('manual') }),
]);

const specialKey = z.enum([
  'cloak-of-displacement',
  'clockwork-amulet',
  'ring-of-spell-storing',
  'sentinel-shield',
  'shadow-step-boots',
  'stone-of-good-luck',
  'oil-of-slipperiness',
  'death-ward',
  'bag-of-holding',
  'masque-charm',
  'shiftweave',
  'sneak-attack',
  'steady-aim',
  'cunning-action',
  'rakish-audacity',
  'fancy-footwork',
  'uncanny-dodge',
  'elven-accuracy',
  'lucky',
  'war-caster',
  'favored-by-the-gods',
  'second-wind',
  'blessing-of-the-raven-queen',
  'blind-fighting',
  'defense-style',
  'trance',
  'evasion',
  'action-surge',
  'battle-master',
  'student-of-war',
  'panache',
  'alert',
  'reliable-talent',
  'tough',
  'elegant-maneuver',
  'find-greater-steed',
  'archery-style',
  'dueling-style',
  'thrown-weapon-style',
  'unarmed-fighting',
  'agonizing-blast',
  'observant',
  'medium-armor-master',
  'heavy-armor-master',
]);

const whenList = z.array(effectWhen).optional();

export const effectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ac.base'),
    base: z.number(),
    dexCap: z.number().nullable(),
    ability: abilityKey.optional(),
    allowsShield: z.boolean().optional(),
  }),
  z.object({ type: z.literal('ac.bonus'), value: z.number(), when: whenList }),
  z.object({
    type: z.literal('save.bonus'),
    value: z.number(),
    saves: z.array(abilityKey).optional(),
    deathSaves: z.boolean(),
  }),
  z.object({ type: z.literal('check.bonus'), value: z.number() }),
  z.object({ type: z.literal('initiative.bonus'), value: z.union([z.number(), abilityKey]) }),
  z.object({ type: z.literal('advantage'), on: z.array(rollTag), when: whenList }),
  z.object({
    type: z.literal('speed'),
    mode: z.enum(['walk', 'fly', 'swim', 'climb']),
    value: z.number(),
    hover: z.boolean().optional(),
    when: whenList,
  }),
  z.object({
    type: z.literal('sense'),
    sense: z.enum(['darkvision', 'blindsight', 'truesight', 'tremorsense']),
    range: z.number(),
  }),
  z.object({ type: z.literal('resistance'), damage: z.union([damageType, z.literal('all')]) }),
  z.object({
    type: z.literal('proficiency'),
    category: z.enum(['save', 'skill', 'tool', 'armor', 'weapon', 'language']),
    value: z.string(),
    rank: profRank.optional(),
  }),
  z.object({ type: z.literal('ability.increase'), ability: abilityKey, value: z.number() }),
  z.object({ type: z.literal('resource'), pool: z.string() }),
  z.object({ type: z.literal('attack'), profile: attackProfile }),
  z.object({
    type: z.literal('cast'),
    spell: z.string(),
    components: z.enum(['none', 'normal']),
    consumes: z.enum(['item', 'pool', 'nothing']),
  }),
  z.object({ type: z.literal('consumable'), use: consumableUse, action: actionCost }),
  z.object({ type: z.literal('special'), key: specialKey }),
]);

const slotId = z.enum([
  'main-hand',
  'off-hand',
  'armor',
  'cloak',
  'neck',
  'finger',
  'feet',
  'belt',
  'pocket',
  'worn',
  'skin',
]);

const itemLoc = z.union([
  z.strictObject({ slot: slotId }),
  z.strictObject({ carried: z.literal(true) }),
  z.strictObject({ container: z.string() }),
  z.strictObject({ stash: z.string() }),
  z.strictObject({ unplaced: z.literal(true) }),
]);

const recordOrigin = z.enum(['official', 'homebrew']).optional();
const recordTerritory = z.enum(['heal', 'arcane', 'defence', 'offence', 'tempo']).nullable().optional();

export const itemSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum([
    'weapon',
    'armor',
    'shield',
    'wondrous',
    'ring',
    'potion',
    'scroll',
    'tattoo',
    'tool',
    'gear',
    'ammo',
    'coin',
    'container',
    'clothing',
    'mount',
  ]),
  qty: z.number().min(0),
  weight: z.number().min(0).nullable(),
  weightSource: z.enum(['sheet', 'phb', 'split', 'user', 'none']),
  rarity: z.enum(['mundane', 'common', 'uncommon', 'rare', 'very-rare', 'legendary', 'artifact']).nullable(),
  attunement: z.object({ required: z.boolean(), attuned: z.boolean() }).nullable(),
  ck: z.string().nullable(),
  note: z.string().nullable(),
  source: z.string().nullable(),
  loc: itemLoc,
  effects: z.array(effectSchema),
  container: z
    .object({ capacityLb: z.number(), contentsCountTowardLoad: z.boolean(), retrieveCost: actionCost })
    .optional(),
  storage: z
    .object({
      capacityLevels: z.number(),
      stored: z.array(z.object({ spell: z.string(), name: z.string(), level: z.number() })),
      note: z.string().nullable(),
    })
    .optional(),
  coin: z.object({ denomination: z.enum(['cp', 'sp', 'ep', 'gp', 'pp']), gpValue: z.number() }).optional(),
  image: z.string().nullable().optional(),
  territory: recordTerritory,
  origin: recordOrigin,
  legacy: z
    .object({
      from: z.string(),
      rowName: z.string().optional(),
      rowWeight: z.number().optional(),
      rowNote: z.string().optional(),
      notes: z.array(z.string()).optional(),
    })
    .optional(),
});

export const featureSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  source: z.object({
    kind: z.enum(['class', 'subclass', 'race', 'feat', 'background', 'gift', 'custom']),
    label: z.string(),
    level: z.number().optional(),
  }),
  ck: z.string().nullable(),
  brief: z.string(),
  detail: z.string().nullable(),
  choice: z.string().optional(),
  effects: z.array(effectSchema),
  activation: z
    .object({
      cost: actionCost,
      pool: z.string().optional(),
      heal: z.string().optional(),
      roll: z.string().optional(),
      options: z.array(z.string()).optional(),
    })
    .optional(),
  territory: recordTerritory,
  origin: recordOrigin,
  legacy: z.object({ from: z.string(), rowName: z.string().optional() }).optional(),
});

export const spellSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  level: z.number().int().min(0).max(9),
  school: z.enum(['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation']).optional(),
  known: z.boolean(),
  knownVia: z.string().nullable(),
  castingTime: z.union([actionCost, z.literal('long')]).nullable(),
  concentration: z.boolean(),
  components: z
    .object({ v: z.boolean(), s: z.boolean(), m: z.boolean(), material: z.string().nullable() })
    .nullable(),
  meta: z.string().nullable(),
  ck: z.string().nullable(),
  brief: z.string().nullable(),
  detail: z.string().nullable(),
  origin: recordOrigin,
  legacy: z.object({ from: z.string(), name: z.string().optional() }).optional(),
});

export const attackSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['melee', 'ranged', 'save']),
  weapon: z.string().nullable(),
  spell: z.string().nullable(),
  cost: actionCost,
  builtin: z
    .enum(['booming-blade', 'green-flame-blade', 'war-caster-oa', 'riposte-brace', 'mind-sliver', 'longbow', 'dagger'])
    .nullable(),
  sneak: z.boolean(),
  elven: z.boolean(),
  ck: z.string().nullable(),
  note: z.string(),
  custom: z
    .object({
      stat: z.union([abilityKey, z.literal('SAVE'), z.literal('none')]),
      bonus: z.number(),
      damage: z.string(),
      proficient: z.boolean().optional(),
      damageTypes: z.array(damageType).optional(),
      range: z.string().optional(),
      properties: z.array(z.string()).optional(),
      riders: z
        .array(
          z.object({
            id: z.string().min(1),
            name: z.string(),
            dice: z.string(),
            damageType: damageType.nullable().optional(),
            note: z.string().optional(),
          }),
        )
        .optional(),
      saveAbility: abilityKey.optional(),
    })
    .nullable(),
  origin: recordOrigin,
  legacy: z.object({ from: z.string() }).optional(),
});

export const resourceSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  owner: z.object({ kind: z.enum(['feature', 'item']), id: z.string() }),
  max: z.union([z.number().min(0), z.literal('pb')]),
  cur: z.number().min(0),
  recharge: z.enum(['short', 'long', 'dawn', 'dusk', 'manual']),
  legacyRest: z.enum(['short', 'long', 'manual']),
  legacyKey: z.string(),
  ck: z.string().nullable(),
  die: z.number().optional(),
  slotLevel: z.number().int().min(1).max(9).optional(),
  territory: recordTerritory,
  origin: recordOrigin,
});

export const playbookCardSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  category: z.string(),
  badge: z.string(),
  when: z.string(),
  steps: z.array(z.string()),
  payoff: z.string(),
  raw: z.string(),
  origin: recordOrigin,
});

export const journalEntrySchema = z.object({ id: z.string().min(1), at: z.number(), title: z.string(), text: z.string() });
export const placeSchema = z.object({ id: z.string().min(1), name: z.string(), note: z.string().nullable() });

const hitDie = z.object({ cur: z.number().min(0), max: z.number().min(0) });

const roadmapLevel = z.object({
  level: z.number().int(),
  classLabel: z.string(),
  classes: z.record(z.string(), z.number()),
  hp: z.number(),
  hitDice: z.object({ d6: z.number(), d8: z.number(), d10: z.number(), d12: z.number().optional() }),
  sneakDice: z.number(),
  dex: z.number(),
  expertiseUpgrade: z.boolean(),
  description: z.string(),
});

const logEntry = z.object({
  id: z.string(),
  at: z.number(),
  kind: z.enum(['roll', 'spend', 'restore', 'hp', 'item', 'condition', 'effect', 'rest', 'turn', 'edit', 'level', 'system']),
  command: z.string(),
  text: z.string(),
});

export const characterClassSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  subclass: z.string().optional(),
  level: z.number().int().min(0).max(20),
  hitDie: z.number().int().min(4).max(12),
  spellcasting: abilityKey.nullable(),
  saves: z.array(abilityKey),
});

export const characterSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: z.number(),
  identity: z.object({
    name: z.string(),
    player: z.string(),
    alignment: z.string(),
    race: z.string(),
    background: z.string(),
    classLabel: z.string(),
    experienceLabel: z.string(),
    spellcastingLabel: z.string(),
    details: z.object({
      age: z.string(),
      height: z.string(),
      eyes: z.string(),
      skin: z.string(),
      hair: z.string(),
      bodyWeightLb: z.number(),
    }),
    roleplay: z.object({ personality: z.string(), ideals: z.string(), bonds: z.string(), flaws: z.string() }),
    portrait: z.string().nullable().optional(),
  }),
  level: z.number().int().min(1).max(20),
  classes: z.array(characterClassSchema).optional(),
  abilities: z.record(abilityKey, z.number()),
  proficiencies: z.object({
    saves: z.array(abilityKey),
    skills: z.record(skillKey, profRank),
    tools: z.array(z.object({ id: z.string(), name: z.string(), rank: profRank })),
    armor: z.array(z.string()),
    weapons: z.array(z.string()),
    languages: z.array(z.string()),
    tranceTools: z.tuple([z.string(), z.string()]),
  }),
  items: z.array(itemSchema),
  places: z.array(placeSchema),
  features: z.array(featureSchema),
  spells: z.array(spellSchema),
  attacks: z.array(attackSchema),
  resources: z.array(resourceSchema),
  vitals: z.object({
    hp: z.number().min(0),
    maxHp: z.number().min(1),
    temp: z.number().min(0),
    hitDice: z.object({ d6: hitDie, d8: hitDie, d10: hitDie, d12: hitDie.optional() }),
    deathSaves: z.object({ successes: z.number().min(0).max(3), failures: z.number().min(0).max(3) }),
    exhaustion: z.number().int().min(0).max(6),
    inspiration: z.boolean(),
  }),
  combat: z.object({
    conditions: z.array(conditionId),
    selfStates: z.array(selfStateId),
    targetStates: z.array(targetStateId),
    cover: z.union([z.literal(0), z.literal(2), z.literal(5)]),
    concentration: z.string().nullable(),
    economy: z.object({
      action: z.boolean(),
      bonus: z.boolean(),
      reaction: z.boolean(),
      sneakAttack: z.boolean(),
    }),
    rollMode,
    effects: z.array(
      z.object({ id: z.string(), key: timedEffectKey, sourceId: z.string().nullable(), duration }),
    ),
    cloakOn: z.boolean(),
    sneakAttackOn: z.boolean(),
    sneakAttackForce: z.boolean().optional(),
    critNext: z.boolean(),
    clockworkArmed: z.boolean(),
    spendInspirationNext: z.boolean().optional(),
    concentrationCheck: z.object({ dc: z.number(), damage: z.number(), dismissed: z.boolean().optional() }).nullable().optional(),
  }),
  movement: z.object({
    // 'pegasus' is the name older saves used for riding the mount.
    mode: z.preprocess((v) => (v === 'pegasus' ? 'mount' : v), z.enum(['foot', 'boots', 'mount'])),
    bootsMode: z.enum(['standard', 'sprint50', 'raw-broom']),
    speedOverride: z.string(),
  }),
  mount: z.object({
    id: z.string(),
    name: z.string(),
    sourceItem: z.string().nullable(),
    summoned: z.boolean(),
    hp: z.number().min(0),
    maxHp: z.number().min(1),
    ac: z.number(),
    size: z.string(),
    creatureType: z.string(),
    speed: z.object({ walk: z.number(), fly: z.number() }),
    abilities: z.partialRecord(abilityKey, z.number()),
    saves: z.partialRecord(abilityKey, z.number()),
    telepathy: z.string().nullable(),
    attack: z.object({
      name: z.string(),
      toHit: z.number(),
      damage: z.array(diceTerm),
      flat: z.number(),
      damageType,
    }),
    sharedSpells: z.array(z.string()),
    source: z.string(),
  }).nullable(),
  campaign: z.object({
    rodSegments: z.array(z.number().int().min(0).max(2)).max(20),
    tracker: z.object({ title: z.string(), segments: z.array(z.string()).max(20) }).nullable().optional(),
    labels: z.record(z.string(), z.string()).optional(),
    hidden: z.array(z.string()).optional(),
    acqRole: z.string(),
    acqHq: z.string(),
    ledger: z.string(),
    rulings: z.array(z.string()),
    sessionNotes: z.string(),
    combatNotes: z.string(),
    journal: z.array(journalEntrySchema),
  }),
  progression: z.array(roadmapLevel),
  settings: z.object({
    theme: z.enum(['dark', 'paper', 'grimoire', 'vellum']),
    houseRules: z.object({ maxHpPerLevel: z.boolean() }),
    manual: z.object({
      acMisc: z.number(),
      sneakDiceOverride: z.number().nullable(),
      walkSpeed: z.number().min(0).nullable().optional(),
      speedBonus: z.number().optional(),
      acModifiers: z.array(z.object({ id: z.string().min(1), label: z.string(), value: z.number() })).optional(),
    }),
    upgrades: z.array(z.string()).optional(),
    rulings: z.record(z.string(), z.boolean()).optional(),
  }),
  log: z.array(logEntry),
  migrationNotes: z.array(z.string()),
  playbook: z.array(playbookCardSchema).optional(),
});

// Compile-time check: the schema's output must be assignable to Character and the other way round.
type SchemaOut = z.infer<typeof characterSchema>;
type Assert<T extends true> = T;
type IsAssignable<A, B> = [A] extends [B] ? true : false;
export type _SchemaMatchesType = Assert<IsAssignable<SchemaOut, Character>>;
export type _TypeMatchesSchema = Assert<IsAssignable<Character, SchemaOut>>;

export type ParseResult = { ok: true; character: Character } | { ok: false; errors: string[] };

/** Validates unknown data as a version-3 Character. Never throws. */
export function parseCharacter(data: unknown): ParseResult {
  const res = characterSchema.safeParse(data);
  if (res.success) return { ok: true, character: res.data as Character };
  return {
    ok: false,
    errors: res.error.issues.slice(0, 20).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}
