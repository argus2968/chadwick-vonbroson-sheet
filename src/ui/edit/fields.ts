/**
 * Ready field lists for the record types of the model. They are data: the same RecordForm turns
 * any of them into an editor, and a new record type only needs a new list. Keys are dot paths
 * into the model's own record shape (src/model/types.ts); where the model uses null for "none",
 * the consumer maps it to the empty value shown here (noted per field).
 *
 * Lists that depend on the character (where an item can be put) are functions of their options.
 */
import type { FieldSpec, SelectOption } from './types';

const opts = (pairs: [string, string][]): SelectOption<string>[] => pairs.map(([value, label]) => ({ value, label }));

export const ITEM_KIND_OPTIONS = opts([
  ['weapon', 'Weapon'],
  ['armor', 'Armor'],
  ['shield', 'Shield'],
  ['wondrous', 'Wondrous item'],
  ['ring', 'Ring'],
  ['potion', 'Potion'],
  ['scroll', 'Scroll'],
  ['tattoo', 'Tattoo'],
  ['tool', 'Tool'],
  ['gear', 'Gear'],
  ['ammo', 'Ammunition'],
  ['coin', 'Coins'],
  ['container', 'Container'],
  ['clothing', 'Clothing'],
  ['mount', 'Mount'],
]);

/** '' stands for the model's null (no rarity stated). */
export const RARITY_OPTIONS = opts([
  ['', 'Not stated'],
  ['mundane', 'Mundane'],
  ['common', 'Common'],
  ['uncommon', 'Uncommon'],
  ['rare', 'Rare'],
  ['very-rare', 'Very rare'],
  ['legendary', 'Legendary'],
  ['artifact', 'Artifact'],
]);

export const COST_OPTIONS = opts([
  ['action', 'Action'],
  ['bonus', 'Bonus action'],
  ['reaction', 'Reaction'],
  ['free', 'Free'],
  ['object', 'Object interaction'],
  ['none', 'No action'],
]);

export const RECHARGE_OPTIONS = opts([
  ['short', 'Short or long rest'],
  ['long', 'Long rest'],
  ['dawn', 'Dawn'],
  ['dusk', 'Dusk'],
  ['manual', 'By hand'],
]);

export const ABILITY_OPTIONS = opts([
  ['STR', 'STR'],
  ['DEX', 'DEX'],
  ['CON', 'CON'],
  ['INT', 'INT'],
  ['WIS', 'WIS'],
  ['CHA', 'CHA'],
]);

/**
 * The colour territory of a record ('' stands for the model's absent field: decided by what the
 * record does). For homebrew whose effects say nothing: a healing feature, a pool of ki.
 */
export const TERRITORY_OPTIONS = opts([
  ['', 'By what it does'],
  ['heal', 'Healing (emerald)'],
  ['arcane', 'Arcane (amethyst)'],
  ['defence', 'Defence (cobalt)'],
  ['offence', 'Offence (vermilion)'],
  ['tempo', 'Tempo (ochre)'],
]);
const TERRITORY_FIELD: FieldSpec = { key: 'territory', label: 'Prints in', kind: 'select', options: TERRITORY_OPTIONS, span: 2 };

export const FEATURE_SOURCE_OPTIONS = opts([
  ['class', 'Class'],
  ['subclass', 'Subclass'],
  ['race', 'Race'],
  ['feat', 'Feat'],
  ['background', 'Background'],
  ['gift', 'Supernatural gift'],
  ['custom', 'Other'],
]);

/**
 * Item. `attunement` in the model is null when the item never needs it; map null to
 * { required: false, attuned: false } for the form and back. `rarity` '' = null.
 * `loc` is a select over location keys the consumer builds ('slot:feet', 'carried',
 * 'container:<id>', 'stash:<id>', 'unplaced'), see itemFields().
 */
export function itemFields(locationOptions: SelectOption<string>[] = []): FieldSpec[] {
  return [
    { key: 'name', label: 'Name', kind: 'text', required: true, span: 4 },
    { key: 'kind', label: 'Kind', kind: 'select', options: ITEM_KIND_OPTIONS, span: 2 },
    { key: 'qty', label: 'Quantity', kind: 'number', min: 0, step: 1, span: 2 },
    { key: 'weight', label: 'Weight of one', kind: 'number', min: 0, step: 0.25, nullable: true, unit: 'lb', hint: 'Empty: no source states it', span: 2 },
    { key: 'rarity', label: 'Rarity', kind: 'select', options: RARITY_OPTIONS, span: 2 },
    ...(locationOptions.length ? [{ key: 'loc', label: 'Where it is', kind: 'select', options: locationOptions, span: 3 } as FieldSpec] : []),
    { key: 'attunement.required', label: 'Needs attunement', kind: 'toggle', span: locationOptions.length ? 1 : 2 },
    { key: 'attunement.attuned', label: 'Attuned', kind: 'toggle', span: 2, when: (d) => !!(d.attunement as { required?: boolean } | undefined)?.required },
    { key: 'charges.max', label: 'Charges', kind: 'number', min: 0, nullable: true, hint: 'Empty: no charges', span: 2 },
    { key: 'charges.recharge', label: 'Charges come back', kind: 'select', options: RECHARGE_OPTIONS, span: 2, when: (d) => typeof (d.charges as { max?: unknown } | undefined)?.max === 'number' },
    { key: 'source', label: 'Book and page', kind: 'text', placeholder: 'DMG p. 158', span: 2 },
    TERRITORY_FIELD,
    { key: 'note', label: 'Note', kind: 'textarea', span: 6 },
  ];
}
export const ITEM_FIELDS: FieldSpec[] = itemFields();

/** A custom attack row: its own formula (AttackEntry.custom). */
export const ATTACK_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', required: true, span: 4 },
  { key: 'kind', label: 'Kind', kind: 'select', options: opts([['melee', 'Melee'], ['ranged', 'Ranged'], ['save', 'Save']]), span: 2 },
  { key: 'custom.stat', label: 'Uses', kind: 'select', options: [...ABILITY_OPTIONS, { value: 'SAVE', label: 'Spell save DC' }], span: 2 },
  { key: 'custom.bonus', label: 'Extra to hit', kind: 'number', step: 1, span: 2 },
  { key: 'custom.damage', label: 'Damage', kind: 'dice', required: true, placeholder: '1d8+3 + 2d6', span: 2 },
  { key: 'cost', label: 'Takes', kind: 'select', options: COST_OPTIONS, span: 2 },
  { key: 'sneak', label: 'Sneak Attack can apply', kind: 'toggle', span: 2 },
  { key: 'elven', label: 'Elven Accuracy applies', kind: 'toggle', span: 2 },
  { key: 'note', label: 'Note', kind: 'textarea', span: 6 },
];

/** Spell. `castingTime` null in the model = not stated (map to ''). */
export const SPELL_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', required: true, span: 4 },
  { key: 'level', label: 'Level', kind: 'number', min: 0, max: 9, step: 1, hint: '0 = cantrip', span: 2 },
  { key: 'castingTime', label: 'Casting time', kind: 'select', options: [...COST_OPTIONS.filter((o) => o.value !== 'object' && o.value !== 'none'), { value: 'long', label: 'Longer' }, { value: '', label: 'Not stated' }], span: 2 },
  { key: 'concentration', label: 'Concentration', kind: 'toggle', span: 2 },
  { key: 'known', label: 'Known (castable with slots)', kind: 'toggle', span: 2 },
  { key: 'components.v', label: 'Verbal', kind: 'toggle', span: 2 },
  { key: 'components.s', label: 'Somatic', kind: 'toggle', span: 2 },
  { key: 'components.m', label: 'Material', kind: 'toggle', span: 2 },
  { key: 'components.material', label: 'Material component', kind: 'text', span: 6, when: (d) => !!(d.components as { m?: boolean } | undefined)?.m },
  { key: 'knownVia', label: 'Known through', kind: 'text', placeholder: 'Sorcerer 1', span: 3 },
  { key: 'meta', label: 'One-line summary', kind: 'text', placeholder: '1 Act · 60 ft · V,S', span: 3 },
  { key: 'brief', label: 'What it does', kind: 'text', span: 6 },
  { key: 'detail', label: 'Rules text', kind: 'textarea', span: 6 },
];

export const FEATURE_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', required: true, span: 4 },
  { key: 'source.kind', label: 'Comes from', kind: 'select', options: FEATURE_SOURCE_OPTIONS, span: 2 },
  { key: 'source.label', label: 'Source', kind: 'text', placeholder: 'Rogue', span: 2 },
  { key: 'source.level', label: 'At level', kind: 'number', min: 1, max: 20, nullable: true, span: 2 },
  TERRITORY_FIELD,
  { key: 'brief', label: 'In one line', kind: 'text', span: 6, hint: 'Optional: left empty, the first sentence of the rules text is used' },
  { key: 'detail', label: 'Rules text', kind: 'textarea', span: 6 },
];

/** A play guide card. Steps are one per line. */
export const PLAYBOOK_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', required: true, span: 4 },
  { key: 'category', label: 'Category', kind: 'text', placeholder: 'offense', span: 2 },
  { key: 'badge', label: 'Badge', kind: 'text', placeholder: '0 slots · hit and run', span: 6 },
  { key: 'when', label: 'When', kind: 'text', span: 6 },
  { key: 'stepsText', label: 'Steps, one per line', kind: 'textarea', span: 6 },
  { key: 'payoff', label: 'Payoff', kind: 'text', span: 6 },
  { key: 'raw', label: 'Rule reference', kind: 'text', span: 6 },
];

/** Resource pool. `max` may be the word 'pb' in the model (equals the proficiency bonus): the consumer maps it. */
export const POOL_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', required: true, span: 4 },
  { key: 'recharge', label: 'Comes back', kind: 'select', options: RECHARGE_OPTIONS, span: 2 },
  { key: 'max', label: 'Maximum', kind: 'number', min: 0, step: 1, span: 2 },
  { key: 'cur', label: 'Left now', kind: 'number', min: 0, step: 1, span: 2 },
  { key: 'die', label: 'Die size', kind: 'number', min: 2, max: 20, step: 2, nullable: true, hint: 'For dice pools', span: 2 },
  TERRITORY_FIELD,
];

export const FIELDS = { item: ITEM_FIELDS, attack: ATTACK_FIELDS, spell: SPELL_FIELDS, feature: FEATURE_FIELDS, pool: POOL_FIELDS } as const;
