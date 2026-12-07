/**
 * Colour territory: which of the five inks a thing prints in, decided by what it does in 5e.
 *
 *   heal     hit points regained, temporary hit points, restoration; a pass          (emerald)
 *   arcane   spell sources, teleports and planar magic, psychic and force, concentration,
 *            attunement                                                              (amethyst)
 *   defence  armor class, wards, resistance, damage taken less, abjuration, saves     (cobalt)
 *   offence  attacks and damage; harm                                                (vermilion)
 *   tempo    the turn, advantage and rerolls, movement, what is armed                (ochre)
 *
 * Nothing here names a character. A record is described by universal tags (`TerritoryTags`) and
 * `territoryOf` reads them in a fixed order. Components put the answer on the element as
 * `data-territory`; the stylesheets do the rest (see the territory block in src/styles/tokens.css).
 *
 * Order of the decision (the first that answers wins):
 *   1. `territory` on the record: an explicit override, for what tags cannot decide.
 *   2. It restores hit points (healing, temporary hit points, restoration): heal. A fire cantrip
 *      that heals is pressed for the healing.
 *   3. It deals damage: offence, or arcane when its first damage type is psychic or force.
 *      A weapon delivery with no dice listed is still an attack.
 *   4. The first effect tag that has a territory, in the order the record lists them
 *      (a teleport that also grants resistance is pressed for the teleport).
 *   5. School of magic: abjuration is defence, evocation offence, any other school arcane.
 *   6. A spell resource (slots, a spell-storing item) or concentration: arcane.
 *   7. Item kind: potion heal; armor and shield defence; weapon and ammunition offence.
 *   8. Attunement, an item that is magic by kind (scroll, ring, wondrous item, tattoo), or a
 *      spell with nothing else known about it: arcane.
 *   9. The fallback the caller gives for its region (a reaction with no tags sits in the defend
 *      block), else null: the thing prints in the sheet's own ink.
 */
import type { AttackView, BonusActionView, ItemView, PlayView, Pool, ReactionView } from '../view/types';
import type { RollResult } from '../view/controller';

export const TERRITORIES = ['heal', 'arcane', 'defence', 'offence', 'tempo'] as const;
export type Territory = (typeof TERRITORIES)[number];

/** What a record does, in universal 5e words. Each belongs to one territory. */
export const EFFECT_TERRITORY = {
  healing: 'heal',
  'temp-hp': 'heal',
  restoration: 'heal',

  ac: 'defence',
  resistance: 'defence',
  immunity: 'defence',
  'damage-reduction': 'defence',
  ward: 'defence',
  'save-bonus': 'defence',

  damage: 'offence',

  teleport: 'arcane',
  planar: 'arcane',
  summon: 'arcane',
  spellcasting: 'arcane',
  'spell-storage': 'arcane',
  illusion: 'arcane',

  advantage: 'tempo',
  reroll: 'tempo',
  movement: 'tempo',
  initiative: 'tempo',
  inspiration: 'tempo',
  'extra-action': 'tempo',
} as const satisfies Record<string, Territory>;
export type EffectTag = keyof typeof EFFECT_TERRITORY;

/**
 * What the engine's named behaviours do (the keys of `special` effects, src/model/types.ts
 * SpecialKey). They are 5e rules elements any character can have, not a character's ids. A key
 * that is not listed adds nothing. The order inside a list is the order of importance.
 */
export const BEHAVIOUR_EFFECTS: Readonly<Record<string, readonly EffectTag[]>> = {
  'second-wind': ['healing'],
  'blessing-of-the-raven-queen': ['teleport', 'resistance'],
  'uncanny-dodge': ['damage-reduction'],
  evasion: ['damage-reduction'],
  'cloak-of-displacement': ['ward'],
  'death-ward': ['ward'],
  'sentinel-shield': ['ac', 'advantage'],
  'defense-style': ['ac'],
  'ring-of-spell-storing': ['spell-storage'],
  'masque-charm': ['illusion'],
  shiftweave: ['illusion'],
  'find-greater-steed': ['summon'],
  'war-caster': ['spellcasting'],
  'sneak-attack': ['damage'],
  'battle-master': ['damage'],
  'steady-aim': ['advantage'],
  'elven-accuracy': ['advantage'],
  'cunning-action': ['movement'],
  'shadow-step-boots': ['movement'],
  'fancy-footwork': ['movement'],
  lucky: ['reroll'],
  'favored-by-the-gods': ['reroll'],
  'clockwork-amulet': ['reroll'],
  'reliable-talent': ['reroll'],
  'action-surge': ['extra-action'],
  alert: ['initiative'],
  // what a consumable does while it lasts (the keys of its timed effect, its state, its behaviour)
  antitoxin: ['save-bonus'],
  'oil-of-slipperiness': ['ward'],
  'oil-fom': ['ward'],
};

/**
 * Spells whose school does not say what casting them is for: restoration is abjuration by school
 * and healing by what it does. Keyed by the spell's id (a 5e spell, whoever has it).
 */
export const SPELL_EFFECTS: Readonly<Record<string, readonly EffectTag[]>> = {
  'lesser-restoration': ['restoration'],
  'greater-restoration': ['restoration'],
  'cure-wounds': ['healing'],
  'healing-word': ['healing'],
  'false-life': ['temp-hp'],
};

/** Damage that is mind or raw magic: an attack that deals it first is arcane. */
const ARCANE_DAMAGE: ReadonlySet<string> = new Set(['psychic', 'force']);
const WEAPON_DELIVERY: ReadonlySet<string> = new Set(['melee', 'ranged', 'thrown']);
const KIND_TERRITORY: Readonly<Record<string, Territory>> = {
  potion: 'heal',
  armor: 'defence',
  shield: 'defence',
  weapon: 'offence',
  'ranged weapon': 'offence',
  ammunition: 'offence',
  ammo: 'offence',
};
const MAGIC_KINDS: ReadonlySet<string> = new Set(['scroll', 'ring', 'wondrous item', 'wondrous', 'tattoo']);

/** The universal tags of one record. Everything is optional: say what is known. */
export interface TerritoryTags {
  /** Explicit override carried by the record. */
  territory?: Territory | null;
  /** What it does: `EffectTag`s (unknown words are ignored), in order of importance. */
  effects?: readonly string[];
  /** Engine behaviour keys (`special` effect keys). */
  behaviours?: readonly string[];
  /** 5e damage types of the dice it rolls against a target, the first one first. */
  damageTypes?: readonly string[];
  /** School of magic. */
  school?: string | null;
  /** How an attack is delivered: melee, ranged, thrown or spell. */
  delivery?: string | null;
  /** 'slots' for spell slots, 'storage' for a spell-storing item's levels. */
  resource?: string | null;
  concentration?: boolean;
  attunement?: boolean;
  /** Item kind: potion, armor, shield, weapon, scroll, ring, wondrous item, tattoo ... */
  itemKind?: string | null;
}

const isTerritory = (v: unknown): v is Territory => typeof v === 'string' && (TERRITORIES as readonly string[]).includes(v);
const effectTerritory = (tag: string): Territory | undefined => (Object.hasOwn(EFFECT_TERRITORY, tag) ? EFFECT_TERRITORY[tag as EffectTag] : undefined);

/** The territory of a record from its tags, or `fallback` (default null: the sheet's own ink). */
export function territoryOf(tags: TerritoryTags, fallback: Territory | null = null): Territory | null {
  if (isTerritory(tags.territory)) return tags.territory;
  const effects = [...(tags.effects ?? []), ...(tags.behaviours ?? []).flatMap((k) => BEHAVIOUR_EFFECTS[k] ?? [])];
  if (effects.some((e) => effectTerritory(e) === 'heal')) return 'heal';
  const types = tags.damageTypes ?? [];
  if (types.length > 0) return ARCANE_DAMAGE.has(types[0]!) ? 'arcane' : 'offence';
  if (tags.delivery && WEAPON_DELIVERY.has(tags.delivery)) return 'offence';
  for (const e of effects) {
    const t = effectTerritory(e);
    if (t) return t;
  }
  if (tags.school) return tags.school === 'abjuration' ? 'defence' : tags.school === 'evocation' ? 'offence' : 'arcane';
  if (tags.resource === 'slots' || tags.resource === 'storage' || tags.concentration) return 'arcane';
  const byKind = tags.itemKind ? KIND_TERRITORY[tags.itemKind] : undefined;
  if (byKind) return byKind;
  if (tags.attunement || (tags.itemKind && MAGIC_KINDS.has(tags.itemKind))) return 'arcane';
  if (tags.delivery === 'spell') return 'arcane';
  return fallback;
}

// --- tags from records ---------------------------------------------------------------------------

/** A model effect, as far as its territory goes (src/model/types.ts `Effect`, read structurally). */
export interface EffectLike {
  type: string;
  key?: string;
  use?: { kind: string; effect?: string; state?: string };
  spell?: string;
}

/**
 * What using an item does, as effect tags, for a thing that is used up or cast from (a potion, an
 * oil, a tattoo, a scroll): the named effect of its consumable, and the spell it casts when the
 * spell's school does not say (restoration). Only what the two tables list; anything else adds
 * nothing and the item keeps the territory of its kind. The adapter puts the answer on the item's
 * view record as `tags`.
 */
export function tagsOfUse(effects: readonly EffectLike[]): string[] {
  const used = effects.some((e) => e.type === 'consumable' || e.type === 'cast');
  if (!used) return [];
  const out: string[] = [];
  for (const e of effects) {
    if (e.type === 'cast' && e.spell) out.push(...(SPELL_EFFECTS[e.spell] ?? []));
    else if (e.type === 'consumable') out.push(...(BEHAVIOUR_EFFECTS[e.use?.effect ?? ''] ?? []), ...(BEHAVIOUR_EFFECTS[e.use?.state ?? ''] ?? []));
    else if (e.type === 'special' && e.key && e.key !== 'death-ward') out.push(...(BEHAVIOUR_EFFECTS[e.key] ?? []));
  }
  return [...new Set(out)];
}

/** Effect tags and behaviour keys of a model record's effects, in the record's order. */
export function tagsOfEffects(effects: readonly EffectLike[]): Required<Pick<TerritoryTags, 'effects' | 'behaviours'>> {
  const out: string[] = [];
  const behaviours: string[] = [];
  for (const e of effects) {
    if (e.type === 'special' && e.key) behaviours.push(e.key);
    else if (e.type === 'ac.base' || e.type === 'ac.bonus') out.push('ac');
    else if (e.type === 'save.bonus') out.push('save-bonus');
    else if (e.type === 'resistance') out.push('resistance');
    else if (e.type === 'cast') out.push('spellcasting');
    else if (e.type === 'attack') out.push('damage');
    else if (e.type === 'advantage') out.push('advantage');
    else if (e.type === 'speed') out.push('movement');
    else if (e.type === 'initiative.bonus') out.push('initiative');
    else if (e.type === 'consumable') {
      if (e.use?.kind === 'heal') out.push('healing');
      else if (e.use?.kind === 'thrown-splash') out.push('damage');
    }
  }
  return { effects: out, behaviours };
}

/** What a view record may carry beside its own fields: an override and extra tags (the adapter may add either). */
export interface Tagged {
  territory?: Territory | null;
  tags?: readonly string[];
}
const own = (r: Tagged): TerritoryTags => ({ ...(r.territory ? { territory: r.territory } : {}), ...(r.tags ? { effects: r.tags } : {}) });

export function attackTags(a: Pick<AttackView, 'damage' | 'delivery'> & { school?: string } & Tagged): TerritoryTags {
  const types = a.damage.terms.flatMap((t) => (t.type ? [t.type as string] : []));
  return { ...own(a), damageTypes: types, delivery: a.delivery, ...(a.school ? { school: a.school } : {}) };
}

/** A reaction: the attack it makes, else its spell's school, else what its behaviour key says. */
export function reactionTags(r: Pick<ReactionView, 'id' | 'school'> & Tagged, attack?: Parameters<typeof attackTags>[0]): TerritoryTags {
  if (attack) return { ...attackTags(attack), ...own(r) };
  return { ...own(r), behaviours: [r.id], ...(r.school ? { school: r.school } : {}) };
}

/** A bonus action: healing dice, else what its behaviour key says. */
export function bonusTags(b: Pick<BonusActionView, 'id' | 'heal'> & Tagged): TerritoryTags {
  const base = own(b);
  return { ...base, effects: [...(b.heal ? ['healing'] : []), ...(base.effects ?? [])], behaviours: [b.id] };
}

/** An item as the play screen knows it: what using it does, its kind, whether it is attuned. */
export function itemTags(i: Pick<ItemView, 'kind' | 'attuned' | 'use'> & Tagged): TerritoryTags {
  const base = own(i);
  return {
    ...base,
    effects: [...(i.use?.heal ? ['healing'] : []), ...(base.effects ?? [])],
    ...(i.use?.effect ? { behaviours: [i.use.effect] } : {}),
    itemKind: i.kind,
    ...(i.attuned ? { attunement: true } : {}),
  };
}

type PoolLinks = Pick<PlayView, 'bonusActions' | 'rollBoosts' | 'reactions'>;

/**
 * A pool of uses takes the territory of what it pays for: spell slots and a spell-storing item are
 * arcane; a pool a bonus action spends follows that action; a pool spent on a roll after it is
 * made is tempo; a pool a spell is cast from is arcane. Otherwise null.
 */
export function territoryOfPool(pool: Pick<Pool, 'id' | 'kind'> & Tagged, links: PoolLinks): Territory | null {
  const direct = territoryOf({ ...own(pool), resource: pool.kind ?? null });
  if (direct) return direct;
  const action = links.bonusActions.find((b) => b.poolId === pool.id);
  if (action) return territoryOf(bonusTags(action), 'tempo');
  if (links.rollBoosts.some((b) => b.poolId === pool.id)) return 'tempo';
  if (links.reactions.some((r) => r.sources?.some((s) => s.poolId === pool.id))) return 'arcane';
  return null;
}

/**
 * What the outcome stage prints a result in: healing is heal; damage follows the attack (or its
 * first damage type); a saving throw is defence, initiative tempo, an attack roll its attack.
 * A check has no territory: it lands on the stage's own ink.
 */
export function territoryOfRoll(r: RollResult, attacks: readonly (Parameters<typeof attackTags>[0] & { id: string })[]): Territory | null {
  if (r.kind !== 'd20') {
    if (r.kind === 'healing') return 'heal';
    const attack = r.attackId ? attacks.find((a) => a.id === r.attackId) : undefined;
    if (attack) return territoryOf(attackTags(attack), 'offence');
    return territoryOf({ damageTypes: r.groups.flatMap((g) => (g.type ? [g.type as string] : [])) }, 'offence');
  }
  if (r.spec.kind === 'save') return 'defence';
  if (r.spec.kind === 'initiative') return 'tempo';
  if (r.spec.kind === 'attack') {
    const attack = attacks.find((a) => a.id === r.spec.attack?.id);
    return attack ? territoryOf(attackTags(attack), 'offence') : 'offence';
  }
  return null;
}

/** Territories in the order regions are laid out when a list is grouped by them; null (no territory) sorts between tempo and heal. */
const GROUP_ORDER: readonly (Territory | null)[] = ['arcane', 'defence', 'offence', 'tempo', null, 'heal'];
export const territoryRank = (t: Territory | null): number => GROUP_ORDER.indexOf(t);
