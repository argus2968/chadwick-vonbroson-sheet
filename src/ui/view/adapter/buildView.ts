/**
 * The view model from the Character and derive(): what the play screen shows, for whatever
 * character the store holds. Pure: no store, no React, no dice.
 *
 * Nothing here knows Chadwick. Rows come from the Character's records; behaviour is chosen by the
 * records' `special` keys, `builtin` keys, effect types and the engine's derived numbers. Words
 * that only describe how a 5e rule is shown (state presentation, plain skill lines) come from
 * src/model/catalog/presentation.ts.
 */
import { buildFacts, elvenAccuracyCovers } from '../../../engine/derive/facts';
import type { Facts } from '../../../engine/derive/facts';
import { attackBehaviour } from '../../../engine/derive/registry';
import { CONCENTRATION_ROLL_RULES, FAVORED_DICE, FOLLOW_UPS, PAD_DICE, rollBehaviour } from '../../../engine/rolls';
import { advantageSourceNames } from '../../../engine/rolls/shared';
import { parseDamageFormula } from '../../../engine/dice';
import type { Rulings } from '../../../engine/rulings';
import type { DamageTerm, Derived, Part, RollVerdict, Total } from '../../../engine/types';
import { ABILITIES, CONCENTRATION_OPTIONS, SKILLS, toolAbility } from '../../../model/catalog/rules';
import { SKILL_USE, STATE_PRESENTATION } from '../../../model/catalog/presentation';
import type { StatePresentation } from '../../../model/catalog/presentation';
import { CONDITIONS, SELF_STATES, TARGET_STATES } from '../../../model/catalog/rules';
import { isHeld, isInContainer, itemById, locationLabel } from '../../../model/inventory';
import { ATTACK_TEMPLATE_BY_ID, EXTRA_ATTACK_TEMPLATES } from '../../../model/templates';
import { mountSaveBonus } from '../../../model/mount';
import type { AbilityKey, ActionCost, AttackEntry, Character, Effect, Feature, Item, ItemLoc, RollTag, SlotId, SpecialKey, Spell } from '../../../model/types';
import type {
  AbilityKey as ViewAbility,
  AttackView,
  BonusActionView,
  BonusPart,
  CheckCard,
  Cost,
  DamageKind,
  DamageSpec,
  DamageType,
  Delivery,
  DerivedTerms,
  FeatureLine,
  HitDie,
  ItemKind,
  ItemView,
  KitLine,
  MountView,
  PlayView,
  Pool,
  ReactionView,
  RingView,
  RollBoost,
  RollSpec,
  School,
  SpellSource,
  SpellView,
  StateCatalog,
  StateDef,
  Where,
} from '../types';
import { BEHAVIOUR_EFFECTS, tagsOfEffects, tagsOfUse } from '../../theme/territory';
import { rollId } from './context';

// --- small helpers -------------------------------------------------------------------------------

const ABILITY_NAME = Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])) as Record<AbilityKey, string>;
const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
/** "Shadar-kai (MPMM)" -> "Shadar-kai": the book reference is kept in the record, not on the mast. */
const withoutSource = (s: string): string => s.replace(/\s*\([^)]*\)\s*$/, '').trim();
const stripHtml = (s: string): string =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function specials(effects: Effect[]): SpecialKey[] {
  return effects.flatMap((e) => (e.type === 'special' ? [e.key] : []));
}
const hasSpecial = (owner: { effects: Effect[] }, key: SpecialKey): boolean => specials(owner.effects).includes(key);

function viewCost(cost: ActionCost | 'long' | null | undefined): Cost {
  return cost === 'bonus' ? 'bonus' : cost === 'reaction' ? 'reaction' : cost === 'free' || cost === 'object' || cost === 'none' ? 'free' : 'action';
}

/** The tooltip key of a record: its glossary key, else a computed one. */
function recordTerm(c: Character, id: string | undefined | null): string | undefined {
  if (!id) return undefined;
  const item = c.items.find((i) => i.id === id);
  if (item) return item.ck ?? `item:${item.id}`;
  const feature = c.features.find((f) => f.id === id);
  if (feature) return feature.ck ?? `feature:${feature.id}`;
  const spell = c.spells.find((s) => s.id === id);
  if (spell) return spell.ck ?? `spell:${spell.id}`;
  return undefined;
}

function partsOf(c: Character, total: Total): BonusPart[] {
  return total.parts.map((p: Part) => {
    const term = recordTerm(c, p.sourceId);
    return { label: p.label, value: p.value, ...(term ? { term } : {}) };
  });
}

/** Standing advantage on a roll from an item or feature (the Sentinel Shield on initiative), by name. */
function standing(f: Facts, tag: RollTag): string | undefined {
  const names = advantageSourceNames(f, tag);
  return names.length ? names.join(' + ') : undefined;
}

function spec(
  c: Character,
  id: string,
  label: string,
  kind: RollSpec['kind'],
  total: Total,
  extra: Partial<RollSpec> = {},
): RollSpec {
  return { id, label, kind, bonus: total.total, parts: partsOf(c, total), term: `roll:${id}`, ...extra };
}

// --- identity ------------------------------------------------------------------------------------

function identityOf(c: Character, d: Derived): PlayView['identity'] {
  const words = c.identity.name.trim().split(/\s+/).filter(Boolean);
  const nameLines = words.length > 1 ? [words[0]!, words.slice(1).join(' ')] : words;
  // The plate is printed from the engine's class list (Character.classes, or what the engine reads
  // for a save that has none yet). The display label is never parsed here: a label with three
  // classes, a subclass in brackets or no numbers at all prints what the engine holds.
  const classes = d.classList
    .filter((k) => k.level > 0)
    // the plate prints the subclass where the record names one (a note listing several is not a name)
    .map((k) => ({ id: k.id, name: k.subclass && !/[,;/]/.test(k.subclass) ? k.subclass : k.name, level: k.level, className: k.name, ...(k.subclass ? { subclass: k.subclass } : {}) }));
  const monogram = words
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return {
    name: c.identity.name,
    nameLines,
    player: c.identity.player,
    classes,
    level: c.level,
    race: withoutSource(c.identity.race),
    background: withoutSource(c.identity.background),
    alignment: c.identity.alignment,
    monogram,
    terms: identityTerms(c),
  };
}

/** The name plate's tooltip keys: only keys a card exists for are given (the glossary's, or a race feature's). */
function identityTerms(c: Character): NonNullable<PlayView['identity']['terms']> {
  const race = c.features.find((f) => f.source.kind === 'race');
  return {
    // generated from the live character (src/ui/tooltips/dynamic.ts); the old glossary entries name one character's classes
    classes: 'identity:classes',
    ...(race ? { race: race.ck ?? `feature:${race.id}` } : {}),
    alignment: 'identity:alignment',
    level: 'hp-breakdown',
  };
}

// --- states --------------------------------------------------------------------------------------

function stateDefs(
  rows: { id: string; label: string; text: string }[],
  presentation: StatePresentation[],
): StateDef[] {
  return rows.map((r) => {
    const p = presentation.find((x) => x.id === r.id);
    const def: StateDef = { id: r.id, tag: p?.tag ?? r.id, name: p?.name ?? stripHtml(r.label), effect: p?.effect ?? stripHtml(r.text), term: `state:${r.id}` };
    if (p?.short) def.short = p.short;
    if (p?.lead) def.lead = p.lead;
    if (p?.valence) def.valence = p.valence;
    return def;
  });
}

export function stateCatalog(): StateCatalog {
  return {
    conditions: stateDefs(CONDITIONS, STATE_PRESENTATION.conditions),
    self: stateDefs(SELF_STATES, STATE_PRESENTATION.self),
    target: stateDefs(TARGET_STATES, STATE_PRESENTATION.target),
  };
}

/**
 * Self states that only make sense with a record that grants them: Steady Aim (the Rogue feature),
 * the Oil of Slipperiness state (the oil), Mounted (a mount). A state that is on is always listed,
 * so it can be switched off.
 */
const SELF_STATE_NEEDS: Partial<Record<string, (c: Character) => boolean>> = {
  'steady-aim': (c) => c.features.some((f) => specials(f.effects).includes('steady-aim')),
  'oil-fom': (c) => c.items.some((i) => specials(i.effects).includes('oil-of-slipperiness')),
  mounted: (c) => !!c.mount,
};

/** The state lists for this character (stateCatalog, with the self states it has no record for left out). */
export function statesFor(c: Character): StateCatalog {
  const all = stateCatalog();
  return { ...all, self: all.self.filter((s) => c.combat.selfStates.includes(s.id as never) || (SELF_STATE_NEEDS[s.id]?.(c) ?? true)) };
}

// --- items ---------------------------------------------------------------------------------------

/** Slot labels the play screen and the inventory figure use, by model slot. */
const SLOT_VIEW: Record<SlotId, string> = {
  'main-hand': 'Main hand',
  'off-hand': 'Off hand',
  armor: 'Body',
  cloak: 'Shoulders',
  neck: 'Neck',
  finger: 'Finger',
  feet: 'Feet',
  belt: 'Belt',
  pocket: 'Pocket',
  worn: 'Worn',
  skin: 'Skin',
};
/** The other way, including the labels the inventory figure offers for the general "worn" slot. */
const SLOT_FROM_VIEW: Record<string, SlotId> = {
  ...Object.fromEntries(Object.entries(SLOT_VIEW).map(([k, v]) => [v, k as SlotId])),
  Clothing: 'worn',
  Charm: 'worn',
  Armor: 'armor',
  Cloak: 'cloak',
};

function slotLabel(item: Item, slot: SlotId): string {
  if (slot === 'worn') return item.kind === 'clothing' ? 'Clothing' : 'Worn';
  return SLOT_VIEW[slot];
}

export function whereOf(c: Character, item: Item): Where {
  const loc = item.loc;
  if ('slot' in loc) {
    if (loc.slot === 'skin') return { at: 'skin' };
    if (loc.slot === 'belt') return { at: 'carried', slot: 'Belt' };
    return { at: 'worn', slot: slotLabel(item, loc.slot) };
  }
  if ('carried' in loc) return { at: 'carried' };
  if ('container' in loc) return { at: 'container', id: loc.container };
  if ('stash' in loc) return { at: 'stash', place: c.places.find((p) => p.id === loc.stash)?.name ?? loc.stash };
  return { at: 'unplaced' };
}

/** The model location for a view location (drop targets of the inventory). */
export function locOf(c: Character, where: Where, item?: Item): ItemLoc {
  switch (where.at) {
    case 'worn': {
      const slot = SLOT_FROM_VIEW[where.slot];
      if (slot) return { slot };
      // A label the figure offers that has no model slot: the general worn slot.
      return { slot: item?.kind === 'weapon' ? 'main-hand' : 'worn' };
    }
    case 'skin':
      return { slot: 'skin' };
    case 'carried':
      return where.slot && SLOT_FROM_VIEW[where.slot] ? { slot: SLOT_FROM_VIEW[where.slot]! } : { carried: true };
    case 'container':
      return { container: where.id };
    case 'stash':
      return { stash: c.places.find((p) => p.name === where.place || p.id === where.place)?.id ?? where.place };
    case 'unplaced':
      return { unplaced: true };
  }
}

function attackProfile(item: Item) {
  const e = item.effects.find((x) => x.type === 'attack');
  return e && e.type === 'attack' ? e.profile : null;
}

function itemKind(item: Item): ItemKind {
  switch (item.kind) {
    case 'wondrous':
      return 'wondrous item';
    case 'ammo':
      return 'ammunition';
    case 'weapon':
      return attackProfile(item)?.range.kind === 'ranged' ? 'ranged weapon' : 'weapon';
    default:
      return item.kind;
  }
}

const RARITY: Partial<Record<NonNullable<Item['rarity']>, ItemView['rarity']>> = { common: 'common', uncommon: 'uncommon', rare: 'rare', 'very-rare': 'rare', legendary: 'rare', artifact: 'rare' };

function diceSpec(dice: { count: number; sides: number }[], flat: number, kind: DamageKind, type: string, label: string, damageType?: DamageType): DamageSpec {
  return {
    terms: dice.map((d) => ({ count: d.count, sides: d.sides, kind, label, ...(damageType ? { type: damageType } : {}) })),
    flat,
    type,
  };
}

function itemUse(item: Item): ItemView['use'] | undefined {
  const consumable = item.effects.find((e) => e.type === 'consumable');
  if (consumable?.type === 'consumable') {
    const cost = viewCost(consumable.action);
    const use = consumable.use;
    if (use.kind === 'heal') return { label: 'Drink', cost, heal: diceSpec(use.dice, use.flat, 'healing', 'healing', 'healing') };
    if (use.kind === 'thrown-splash') return { label: 'Throw', cost };
    return { label: item.kind === 'potion' ? 'Drink' : 'Use', cost };
  }
  const cast = item.effects.find((e) => e.type === 'cast' && e.consumes === 'item');
  if (cast?.type === 'cast' && item.kind !== 'scroll') {
    return { label: 'Activate', cost: 'action', ...(hasSpecial(item, 'death-ward') ? { effect: 'death-ward' as const } : {}) };
  }
  return undefined;
}

function itemView(c: Character, d: Derived, item: Item): ItemView {
  const view: ItemView = {
    id: item.id,
    name: item.name,
    kind: itemKind(item),
    qty: item.qty,
    where: whereOf(c, item),
    term: item.ck ?? `item:${item.id}`,
  };
  if (item.weight != null) view.weight = item.weight;
  if (item.weightSource === 'phb') view.weightNote = 'Weight from the 2014 PHB; the old sheet does not state it.';
  else if (item.weightSource === 'split' && item.legacy?.rowName) view.weightNote = `The old sheet lists ${item.legacy.rowName} together at ${item.legacy.rowWeight ?? '?'} lb.`;
  const rarity = item.rarity ? RARITY[item.rarity] : undefined;
  if (rarity) view.rarity = rarity;
  if (item.attunement) view.attuned = item.attunement.attuned;
  if (item.territory) view.territory = item.territory;
  // what using it does (an antitoxin, an oil, a restoration tattoo), where its kind alone would not say
  const useTags = tagsOfUse(item.effects);
  if (useTags.length) view.tags = useTags;
  if (item.note) view.summary = item.note;
  const use = itemUse(item);
  if (use) view.use = use;
  if (item.container) {
    view.container = { capacity: item.container.capacityLb, retrieve: item.container.retrieveCost === 'action' ? '1 action to retrieve' : `${item.container.retrieveCost} to retrieve` };
  }
  void d;
  return view;
}

// --- attacks -------------------------------------------------------------------------------------

const KIND_OF_TERM = (t: DamageTerm, sneak: boolean): DamageKind => {
  if (sneak) return 'sneak';
  if (t.damageType === 'thunder') return 'thunder';
  if (t.damageType === 'fire') return 'fire';
  if (t.damageType === 'psychic') return 'psychic';
  return 'weapon';
};

function rangeText(attack: AttackEntry, item: Item | undefined, spell: Spell | undefined): string {
  const p = item ? attackProfile(item) : null;
  if (attack.kind === 'save') {
    const meta = spell?.meta?.split('·')[1]?.trim();
    return meta ? meta.replace(/'$/, ' ft') : 'Spell';
  }
  if (!p) return attack.kind === 'melee' ? 'Melee, 5 ft' : 'Ranged';
  if (attack.kind === 'melee') return `Melee, ${p.range.kind === 'ranged' ? 5 : p.range.reach} ft`;
  if (p.range.kind === 'melee') return `Melee, ${p.range.reach} ft`;
  return `${p.range.kind === 'thrown' ? 'Thrown' : 'Ranged'}, ${p.range.normal} / ${p.range.long} ft`;
}

function deliveryOf(attack: AttackEntry, item: Item | undefined): Delivery {
  if (attack.kind === 'save') return 'spell';
  if (attack.kind === 'melee') return 'melee';
  return item && attackProfile(item)?.range.kind === 'thrown' ? 'thrown' : 'ranged';
}

const TEMPLATE_NAME: Record<string, string> = {
  ...Object.fromEntries(Object.entries(ATTACK_TEMPLATE_BY_ID).map(([id, a]) => [id, a.name])),
  ...Object.fromEntries(EXTRA_ATTACK_TEMPLATES.map(({ attack }) => [attack.id, attack.name])),
};

/** True when the row's stored name is the player's own, not the shipped record name the screen replaces. */
export function isUserNamed(attack: AttackEntry): boolean {
  if (attack.custom) return true;
  const shipped = TEMPLATE_NAME[attack.id];
  return shipped === undefined || attack.name !== shipped;
}

function attackView(c: Character, d: Derived, f: Facts, attack: AttackEntry): AttackView | null {
  const row = d.attacks.find((a) => a.id === attack.id);
  if (!row) return null;
  const item = attack.weapon ? itemById(c, attack.weapon) : undefined;
  const spell = attack.spell ? c.spells.find((s) => s.id === attack.spell) : undefined;
  const profile = item ? attackProfile(item) : null;
  const delivery = deliveryOf(attack, item);
  const thrownWeapon = profile?.range.kind === 'thrown';
  const modeLabel = thrownWeapon && !attack.custom ? (attack.kind === 'melee' ? 'Melee' : 'Thrown') : undefined;
  const reactionSpell = attack.cost === 'reaction' && spell;

  // Names from the records: the spell when one rides on the attack, else the weapon.
  // A name the player wrote wins: a custom row, a row that is not one of the shipped templates, or a
  // shipped row whose stored name no longer matches the template's (renamed in the attack editor).
  const named = attack.custom || isUserNamed(attack);
  let name = named ? attack.name : (spell?.name ?? item?.name ?? attack.name);
  if (named) {
    /* kept as written */
  } else if (reactionSpell && attack.builtin === 'war-caster-oa') name = `Opportunity attack: ${spell.name}`;
  else if (attack.cost === 'reaction' && !spell) name = attack.name;
  let weapon = 'Weapon';
  if (attack.kind === 'save') weapon = spell && spell.level === 0 ? 'Cantrip' : 'Spell';
  else if (spell && item) weapon = item.name;
  else if (modeLabel) weapon = modeLabel;
  else if (profile?.ammunition) weapon = itemById(c, profile.ammunition)?.name ?? item?.name ?? 'Weapon';
  else if (item) weapon = item.name;
  if (attack.custom) weapon = attack.custom.stat === 'SAVE' ? 'Save' : 'Custom';

  const terms = row.damage.terms.map((t) => ({
    count: t.dice.count,
    sides: t.dice.sides,
    kind: KIND_OF_TERM(t, false),
    ...(t.damageType ? { type: t.damageType } : {}),
    label: t.damageType ?? (t.label || 'damage'),
    ...(t.doublesOnCrit ? {} : { critDoubles: false }),
  }));
  const view: AttackView = {
    id: attack.id,
    recordId: attack.id,
    name,
    weapon,
    range: rangeText(attack, item, spell),
    cost: viewCost(attack.cost),
    delivery,
    damage: { terms, flat: row.damage.flat.total, type: row.damage.terms[0]?.damageType ?? 'damage' },
    notes: row.note ? [row.note] : [],
    term: attack.ck ?? `card:attack-hit-${attack.id}`,
    hitLabel: row.hitLabel,
    average: row.average,
    ready: row.readiness.ready,
  };
  if (spell?.school) view.school = spell.school as School;
  if (modeLabel) view.modeLabel = modeLabel;
  if (item) view.weaponId = item.id;
  if (row.toHit) {
    view.toHit = spec(c, rollId.attack(attack.id), name, 'attack', row.toHit, {
      ability: (row.toHit.parts.find((p) => p.key === 'ability')?.label
        ? (Object.entries(ABILITY_NAME).find(([, n]) => n === row.toHit!.parts.find((p) => p.key === 'ability')!.label)?.[0] as ViewAbility | undefined)
        : undefined),
      elvenAccuracy: elvenAccuracyCovers(f, attack),
      attack: { range: attack.kind === 'melee' ? 'melee' : 'ranged', id: attack.id },
      term: `card:attack-hit-${attack.id}`,
    });
    if (!view.toHit.ability) delete view.toHit.ability;
    const adv = standing(f, 'attack');
    if (adv) view.toHit.advantage = adv;
  }
  if (row.saveDc != null) {
    const ability = (rollBehaviour(attack).saveAbility ?? d.spellcasting.ability) as ViewAbility;
    view.save = { ability, dc: row.saveDc, effect: row.note };
    // The note is the save line itself; listing it again under the row would repeat it.
    view.notes = [];
  }
  if (attack.sneak && d.sneakAttack.dice > 0) view.sneak = { dice: d.sneakAttack.dice, rule: attack.kind === 'melee' ? 'melee' : 'ranged' };
  const followUps = [...(rollBehaviour(attack).followUps ?? []), ...(!f.rulings.opportunityAttackAlwaysAddsMoveDice ? (rollBehaviour(attack).followUpsWhenMoveDiceSeparate ?? []) : [])];
  if (followUps.length) {
    const math = { tier: d.cantripTier, spellMod: d.abilities[d.spellcasting.ability].mod };
    view.riders = followUps.map((key) => {
      const rule = FOLLOW_UPS[key];
      const dice = rule.dice(math);
      return {
        id: key,
        label: rule.title,
        damage: { terms: [{ count: dice.count, sides: dice.sides, kind: KIND_OF_TERM({ damageType: rule.damageType } as DamageTerm, false), type: rule.damageType as DamageType, label: rule.damageType, critDoubles: false }], flat: rule.flat(math), type: rule.damageType },
      };
    });
  }
  // Riders written on a custom row: id 'custom:<rider id>', rolled by rollRider like the built-in follow-ups.
  for (const r of attack.custom?.riders ?? []) {
    const parsed = parseDamageFormula(r.dice, 0);
    const type = r.damageType ?? '';
    (view.riders ??= []).push({
      id: `custom:${r.id}`,
      label: r.name,
      damage: {
        terms: parsed.dice.map((dc) => ({ count: dc.count, sides: dc.sides, kind: KIND_OF_TERM({ damageType: r.damageType ?? null } as DamageTerm, false), type: (r.damageType ?? undefined) as DamageType, label: type, critDoubles: false })),
        flat: parsed.flat,
        type,
      },
    });
  }
  if (!row.readiness.ready) {
    if (row.readiness.locationLabel) view.where = `In ${row.readiness.locationLabel}`;
    if (row.readiness.note) view.readiness = row.readiness.note;
  }
  void attackBehaviour;
  return view;
}

// --- actions, reactions, features, boosts ----------------------------------------------------------

/** Features used as a bonus action, by behaviour key, with what using them offers. */
const BONUS_ACTION_SPECIALS: Partial<Record<SpecialKey, { options?: string[] }>> = {
  'steady-aim': {},
  'cunning-action': { options: ['Dash', 'Disengage', 'Hide'] },
  'blessing-of-the-raven-queen': {},
  'second-wind': {},
};

function poolOfOwner(c: Character, owner: { effects: Effect[] }): string | undefined {
  const ids = owner.effects.flatMap((e) => (e.type === 'resource' ? [e.pool] : []));
  return c.resources.find((r) => ids.includes(r.id))?.id;
}

/** A heal formula on a feature's activation ("1d10+3") as the card's dice. */
function healSpec(formula: string): DamageSpec {
  const parsed = parseDamageFormula(formula, 0);
  return { terms: parsed.dice.map((t) => ({ count: t.count, sides: t.sides, kind: 'healing' as const, label: 'healing' })), flat: parsed.flat, type: 'healing' };
}

/** A card for a feature from its own activation record (any character's features, homebrew too). */
function activationCard(c: Character, feature: Feature): BonusActionView {
  const act = feature.activation!;
  const view: BonusActionView = { id: feature.id, featureId: feature.id, name: feature.name, effect: feature.brief, term: feature.ck ?? `feature:${feature.id}` };
  const pool = act.pool && c.resources.some((r) => r.id === act.pool) ? act.pool : poolOfOwner(c, feature);
  if (pool) view.poolId = pool;
  if (act.options?.length) view.options = [...act.options];
  if (act.heal) view.heal = healSpec(act.heal);
  if (feature.territory) view.territory = feature.territory;
  return view;
}

function bonusActions(c: Character, d: Derived): BonusActionView[] {
  const out: BonusActionView[] = [];
  for (const feature of c.features) {
    const key = specials(feature.effects).find((k) => k in BONUS_ACTION_SPECIALS);
    if (!key) {
      if (feature.activation?.cost === 'bonus') out.push(activationCard(c, feature));
      continue;
    }
    const view: BonusActionView = { id: key, featureId: feature.id, name: feature.name, effect: feature.brief, term: feature.ck ?? `feature:${feature.id}` };
    const pool = poolOfOwner(c, feature);
    if (pool) view.poolId = pool;
    if (feature.territory) view.territory = feature.territory;
    const options = BONUS_ACTION_SPECIALS[key]?.options;
    if (options) view.options = options;
    if (key === 'second-wind') view.heal = { terms: [{ count: 1, sides: 10, kind: 'healing', label: 'healing' }], flat: d.classes.fighter ?? 0, type: 'healing' };
    out.push(view);
  }
  return out;
}

function sourceId(kind: string, id: string | null): string {
  return `${kind}:${id ?? ''}`;
}

/** Every spell with its sources, from derive's casting list. */
function spellViews(c: Character, d: Derived): SpellView[] {
  return d.casting.map(({ spell: id, sources }) => {
    const spell = c.spells.find((s) => s.id === id);
    const comps = spell?.components;
    const components = comps
      ? [comps.v ? 'V' : '', comps.s ? 'S' : '', comps.m ? `M${comps.material ? ` (${comps.material})` : ''}` : ''].filter(Boolean).join(', ') || 'None'
      : 'None (item)';
    return {
      id,
      name: spell?.name ?? cap(id.replace(/-/g, ' ')),
      level: spell?.level ?? 1,
      known: !!spell?.known,
      castingTime: spell?.castingTime === 'long' ? 'long' : spell?.castingTime ? viewCost(spell.castingTime) : 'action',
      concentration: !!spell?.concentration,
      components,
      ...(spell?.school ? { school: spell.school as School } : {}),
      brief: spell?.brief ?? stripHtml(spell?.detail ?? ''),
      term: spell?.ck ?? `spell:${id}`,
      sources: sources.map((s) => {
        const item = s.id ? c.items.find((i) => i.id === s.id) : undefined;
        const caveat = item && s.kind === 'scroll' && isInContainer(item.loc) ? `In ${locationLabel(c, item.loc)}: 1 action to retrieve` : undefined;
        return {
          id: sourceId(s.kind, s.id),
          kind: s.kind,
          label: s.kind === 'slot' ? 'Slot' : s.kind === 'ring' ? 'Ring' : s.kind === 'scroll' ? 'Scroll' : s.kind === 'at-will' ? 'At will' : (item?.name ?? s.label),
          count: s.available === Number.POSITIVE_INFINITY ? 99 : s.available,
          ...(s.kind === 'slot' && s.id ? { poolId: s.id } : {}),
          ...(s.kind === 'ring' && s.id ? { poolId: s.id } : {}),
          ...(item ? { itemId: item.id } : {}),
          ...(caveat ? { caveat } : {}),
          ...(s.blockedBy ? { blockedBy: s.blockedBy } : {}),
        };
      }),
    };
  });
}

function reactions(c: Character, spells: SpellView[]): ReactionView[] {
  const out: ReactionView[] = [];
  for (const s of spells) {
    const spell = c.spells.find((x) => x.id === s.id);
    if (spell?.castingTime !== 'reaction') continue;
    out.push({
      id: s.id,
      name: s.name,
      effect: s.brief,
      term: s.term,
      ...(s.school ? { school: s.school } : {}),
      sources: s.sources.filter((x) => x.kind === 'slot' || x.kind === 'ring' || x.kind === 'scroll').map((x) => ({ ...x, kind: x.kind as SpellSource['kind'] })),
    });
  }
  for (const feature of c.features) {
    if (hasSpecial(feature, 'uncanny-dodge')) {
      out.push({ id: 'uncanny-dodge', name: feature.name, effect: feature.brief, term: feature.ck ?? `feature:${feature.id}` });
      continue;
    }
    // any other feature used as a reaction, from its own activation record
    if (feature.activation?.cost === 'reaction') {
      const card = activationCard(c, feature);
      out.push({ id: card.id, name: card.name, effect: card.effect, ...(card.term ? { term: card.term } : {}), featureId: feature.id, ...(card.poolId ? { poolId: card.poolId } : {}), ...(card.territory ? { territory: card.territory } : {}) });
    }
  }
  for (const attack of c.attacks) {
    if (attack.cost !== 'reaction') continue;
    out.push({ id: attack.id, name: 'Opportunity attack', effect: attack.note || attack.name, attackId: attack.id, ...(attack.ck ? { term: attack.ck } : {}) });
  }
  return out;
}

function featureLines(c: Character): FeatureLine[] {
  const KIND: Record<Feature['source']['kind'], string> = { class: 'Class', subclass: 'Subclass', race: 'Race', feat: 'Feat', background: 'Background', gift: 'Gift', custom: 'Custom' };
  return c.features.map((f) => ({
    id: f.id,
    name: f.name,
    brief: f.brief,
    source: f.source.kind === 'class' || f.source.kind === 'subclass' ? withoutSource(f.source.label).replace(/\s+\d+$/, '') || KIND[f.source.kind] : KIND[f.source.kind],
    term: f.ck ?? `feature:${f.id}`,
  }));
}

function rollBoosts(c: Character): RollBoost[] {
  const out: RollBoost[] = [];
  for (const f of c.features) {
    const pool = poolOfOwner(c, f);
    if (!pool) continue;
    if (hasSpecial(f, 'lucky')) {
      out.push({ id: 'lucky', name: f.name, poolId: pool, kind: 'extra-d20', hotkey: 'U', appliesTo: ['attack', 'check', 'skill', 'tool', 'save', 'initiative'], effect: 'Roll one more d20 and choose which to use (PHB p. 167).' });
    }
    if (hasSpecial(f, 'favored-by-the-gods')) {
      out.push({ id: 'favored', name: f.name, poolId: pool, kind: 'add-dice', onFailOnly: true, hotkey: 'G', dice: { count: FAVORED_DICE.count, sides: FAVORED_DICE.sides }, appliesTo: ['attack', 'save'], effect: `After a failed save or a missed attack: add ${FAVORED_DICE.count}d${FAVORED_DICE.sides} to the total (XGtE p. 50).` });
    }
  }
  return out;
}

// --- pools ---------------------------------------------------------------------------------------

const RECHARGE: Record<string, Pool['recharge']> = { short: 'short rest', long: 'long rest', dawn: 'dawn', dusk: 'sunset', manual: 'manual' };

function pools(c: Character, d: Derived): Pool[] {
  const out: Pool[] = d.resources.map((r) => {
    const pool = c.resources.find((x) => x.id === r.id);
    const slot = /slot/i.test(r.id);
    const view: Pool = { id: r.id, name: r.name, max: r.max, recharge: RECHARGE[pool?.recharge ?? 'manual'] ?? 'manual', term: r.ck ?? `pool:${r.id}`, kind: slot ? 'slots' : 'pool' };
    if (pool?.die) view.die = pool.die;
    if (pool?.territory) view.territory = pool.territory;
    // What the owner does, in the territory helper's effect tags: a plain pool takes its ink from it.
    // a derived pool (a spell-storing item's levels) has no record of its own: its owner is named by derive
    const owner = pool
      ? pool.owner.kind === 'item'
        ? c.items.find((i) => i.id === pool.owner.id)
        : c.features.find((x) => x.id === pool.owner.id)
      : (c.items.find((i) => i.id === r.ownerId) ?? c.features.find((x) => x.id === r.ownerId));
    if (owner && !slot) {
      const t = tagsOfEffects(owner.effects);
      const tags: string[] = [...t.behaviours.flatMap((k) => BEHAVIOUR_EFFECTS[k] ?? []), ...t.effects];
      if ('storage' in owner && owner.storage) tags.unshift('spell-storage');
      if (tags.length) view.tags = [...new Set(tags)];
    }
    return view;
  });
  if (d.ring) {
    const item = c.items.find((i) => i.id === d.ring!.itemId);
    const stored = item?.storage?.stored ?? [];
    const pips: { label: string; title: string }[] = [];
    for (const s of stored) for (let k = 0; k < s.level; k++) pips.push({ label: s.name[0]!.toUpperCase(), title: `${s.name} (level ${s.level})` });
    while (pips.length < d.ring.capacity) pips.push({ label: '', title: 'Empty' });
    out.push({ id: d.ring.itemId, name: item?.name ?? 'Spell storage', max: d.ring.capacity, recharge: 'manual', term: item?.ck ?? `item:${d.ring.itemId}`, note: `${d.ring.capacity} spell levels`, pips, kind: 'storage' });
  }
  return out;
}

// --- checks and kit ------------------------------------------------------------------------------

const EXPLORE_SKILLS = ['stealth', 'perception', 'investigation', 'acrobatics', 'athletics'] as const;
const SOCIAL_SKILLS = ['persuasion', 'deception', 'insight', 'intimidation', 'performance'] as const;
/** Items whose behaviour is about appearance: the social tab's kit. */
const SOCIAL_SPECIALS: SpecialKey[] = ['masque-charm', 'shiftweave'];

// --- the view ------------------------------------------------------------------------------------

export function buildView(c: Character, d: Derived, rulings: Rulings): PlayView {
  const f = buildFacts(c, rulings);

  const abilities = ABILITIES.map(({ key }) => {
    const parts: Part[] = [{ label: ABILITY_NAME[key], value: d.abilities[key].mod }, ...d.initiative.bonus.parts.filter((p) => p.key === 'check-bonus')];
    const total: Total = { total: parts.reduce((n, p) => n + p.value, 0), parts };
    return { key, name: ABILITY_NAME[key], score: d.abilities[key].score, mod: d.abilities[key].mod, roll: spec(c, rollId.check(key), `${ABILITY_NAME[key]} check`, 'check', total, { ability: key, term: `card:check-${key}` }), term: `card:check-${key}` };
  });

  const saves = ABILITIES.map(({ key }) => {
    const s = d.saves[key];
    const adv = standing(f, `save:${key}`);
    return {
      key,
      name: ABILITY_NAME[key],
      proficient: s.proficient,
      roll: spec(c, rollId.save(key), `${ABILITY_NAME[key]} save`, 'save', s.bonus, { ability: key, term: `card:save-${key}`, ...(adv ? { advantage: adv } : {}) }),
      term: `card:save-${key}`,
    };
  });

  const saveNotes: string[] = [];
  for (const { effect, owner } of f.effects.filter((e) => e.effect.type === 'advantage') as { effect: Extract<Effect, { type: 'advantage' }>; owner: { name: string } }[]) {
    for (const tag of effect.on) {
      if (tag === 'concentration') saveNotes.push(`Advantage on Constitution saves for concentration (${owner.name})`);
      else if (tag === 'save-vs-charmed') saveNotes.push(`Advantage against being charmed (${owner.name})`);
      else if (tag === 'save-vs-poison') saveNotes.push(`Advantage on saves against poison (${owner.name})`);
      else if (tag.startsWith('save:')) saveNotes.push(`Advantage on ${ABILITY_NAME[tag.slice(5) as AbilityKey]} saves (${owner.name})`);
    }
  }

  const skills = SKILLS.map((info) => {
    const s = d.skills[info.key];
    const adv = standing(f, `skill:${info.key}`);
    return {
      name: info.name,
      ability: info.ability,
      rank: s.rank,
      use: SKILL_USE[info.key] ?? info.guide,
      roll: spec(c, rollId.skill(info.key), info.name, 'skill', s.bonus, { ability: info.ability, skill: info.name, term: `card:skill-${info.key}`, ...(adv ? { advantage: adv } : {}) }),
      term: `card:skill-${info.key}`,
    };
  });

  const tools = d.tools.map((t) => ({
    id: t.id,
    rank: t.rank,
    name: t.name,
    note: t.origin === 'trance' ? 'Trance' : t.rank === 2 ? 'Expertise' : t.rank === 1 ? 'Proficient' : 'Not proficient',
    roll: spec(c, rollId.tool(t.id), t.name, 'tool', t.bonus, { ability: t.ability, term: `card:tool-${t.id}` }),
    term: `card:tool-${t.id}`,
  }));

  const checkCard = (key: (typeof EXPLORE_SKILLS)[number] | (typeof SOCIAL_SKILLS)[number]): CheckCard => {
    const s = skills.find((x) => x.roll.skill === SKILLS.find((i) => i.key === key)!.name)!;
    return { roll: s.roll, name: s.name, ability: s.ability, rank: s.rank, use: s.use };
  };
  const toolCards: CheckCard[] = tools
    .filter((t) => t.rank > 0 && toolAbility(t.name) === 'DEX')
    .map((t) => ({ roll: t.roll, name: t.name, ability: t.roll.ability ?? 'DEX', rank: t.rank as 0 | 1 | 2, use: t.note }));

  const kitLine = (item: Item, detail: string): KitLine => {
    const where = item.loc && 'container' in item.loc ? locationLabel(c, item.loc) : undefined;
    return { itemId: item.id, name: item.name, detail, ...(where ? { where } : {}), term: item.ck ?? `item:${item.id}` };
  };
  const proficientTool = (item: Item) => c.proficiencies.tools.find((t) => t.id === item.id || t.name.toLowerCase() === item.name.toLowerCase());
  const exploreKit = c.items
    .filter((i) => (i.kind === 'gear' || i.kind === 'tool') && !i.effects.some((e) => e.type === 'consumable') && ('slot' in i.loc || 'carried' in i.loc || 'container' in i.loc))
    .filter((i) => i.kind === 'gear' || ['DEX', 'WIS'].includes(toolAbility(i.name)))
    .map((i) => kitLine(i, i.note ?? (proficientTool(i) ? 'Proficient' : '')));
  const socialKit = [
    ...c.items.filter((i) => SOCIAL_SPECIALS.some((k) => hasSpecial(i, k))).map((i) => kitLine(i, i.note ?? '')),
    ...c.items.filter((i) => i.kind === 'tool' && ['CHA', 'INT'].includes(toolAbility(i.name))).map((i) => kitLine(i, proficientTool(i) ? 'Proficient' : '')),
  ];
  // The explore tab's concentration cantrip: a known cantrip whose concentration adds a die to ability checks (Guidance).
  const guidanceSpell = c.spells.find((s) => s.known && s.level === 0 && s.concentration && CONCENTRATION_ROLL_RULES[s.id]?.extraDie.on.includes('check'));

  const spells = spellViews(c, d);
  const ringItem = d.ring ? c.items.find((i) => i.id === d.ring!.itemId) : undefined;
  const ring: RingView | null = d.ring
    ? {
        itemId: d.ring.itemId,
        name: ringItem?.name ?? 'Spell storage',
        capacity: d.ring.capacity,
        term: ringItem?.ck ?? `item:${d.ring.itemId}`,
        storable: c.spells.filter((s) => s.known && s.level >= 1).map((s) => ({ spell: s.id, name: s.name, level: s.level })),
      }
    : null;

  const shield = c.items.find((i) => i.id === d.ac.shieldItemId);
  const boots = c.items.find((i) => hasSpecial(i, 'shadow-step-boots') || i.effects.some((e) => e.type === 'speed' && e.mode === 'fly'));
  const cloak = c.items.find((i) => hasSpecial(i, 'cloak-of-displacement'));
  const wardSpell = c.spells.find((s) => s.id === 'death-ward');

  const mountItem = c.mount?.sourceItem ? c.items.find((i) => i.id === c.mount!.sourceItem) : undefined;
  const mount: MountView | null =
    c.mount && d.mount
    ? (() => {
        const m = c.mount!;
        const dm = d.mount!;
        const toHit: Total = { total: m.attack.toHit, parts: [{ label: `${m.name} attack bonus`, value: m.attack.toHit }] };
        const shared = m.sharedSpells.includes('shield');
        const shieldBonus = d.ac.withShieldSpell - d.ac.base.total;
        return {
          id: m.id,
          name: m.name,
          hpMax: m.maxHp,
          ac: m.ac,
          acWithShield: shared ? m.ac + shieldBonus : null,
          // derive's own figures (the §7.15 ruling decides whether the Shield is shared while not
          // riding), so the card, the bar and the DM export can never disagree
          acNow: dm.ac,
          shieldShared: dm.shieldShared,
          speed: `${m.speed.walk} ft, fly ${m.speed.fly} ft`,
          size: m.size,
          creatureType: m.creatureType,
          source: m.source,
          attack: {
            name: m.attack.name,
            toHit: spec(c, rollId.mountAttack, `${m.name}: ${m.attack.name}`, 'attack', toHit, { attack: { range: 'melee', id: 'mount' } }),
            damage: diceSpec(m.attack.damage, m.attack.flat, 'weapon', m.attack.damageType, m.attack.damageType, m.attack.damageType as DamageType),
          },
          // all six saves: a stated save bonus (proficient) or the ability modifier where the score is
          // known; a save with neither is left out (engine: describeMountSave)
          saves: ABILITIES.flatMap(({ key: ab }) => {
            const v = mountSaveBonus(m, ab);
            if (v === null) return [];
            const label = `${m.name}: ${ABILITY_NAME[ab]} save`;
            return [{ ...spec(c, rollId.mountSave(ab), label, 'save', { total: v, parts: [{ label: m.saves[ab] != null ? `${ABILITY_NAME[ab]} save (proficient)` : `${ABILITY_NAME[ab]} modifier`, value: v }] }, { ability: ab }), proficient: m.saves[ab] != null }];
          }),
          sharedSpells: m.sharedSpells,
          sourceItemId: m.sourceItem,
          term: mountItem?.ck ?? `item:${m.sourceItem ?? m.id}`,
        };
      })()
    : null;

  const items = c.items.map((i) => itemView(c, d, i));
  const quickItemIds = c.items
    .filter((i) => {
      const cons = i.effects.find((e) => e.type === 'consumable');
      if (cons?.type === 'consumable') return cons.use.kind !== 'thrown-splash';
      return i.kind === 'tattoo' && hasSpecial(i, 'death-ward');
    })
    .map((i) => i.id);

  const terms: DerivedTerms = {
    ac: 'card:ac',
    acBase: 'card:ac-base',
    initiative: 'card:initiative',
    passivePerception: 'card:passive-perception',
    passiveInsight: 'card:passive-insight',
    passiveInvestigation: 'card:passive-investigation',
    spellSaveDc: 'card:spell-dc',
    spellAttack: 'card:spell-attack',
    load: 'card:load',
    speed: 'card:speed',
    fly: 'card:fly',
    maxHp: c.settings.houseRules.maxHpPerLevel ? 'card:max-hp-rule' : 'card:max-hp-phb',
    proficiencyBonus: 'proficiency-bonus',
    deathSave: 'card:death-save',
    concentrationSave: 'card:concentration-save',
  };

  const verdictAdv = (v: RollVerdict): string | undefined => (v.mode === 'advantage' ? undefined : undefined);
  void verdictAdv;

  return {
    identity: identityOf(c, d),
    vitals: {
      ward: { name: wardSpell?.name ?? 'Death Ward', effect: wardSpell?.brief ?? 'The first time you would drop to 0 hit points, you drop to 1 instead.' },
      hp: c.vitals.hp,
      hpMax: d.hp.effectiveMax,
      tempHp: c.vitals.temp,
      ac: d.ac.base.total - d.ac.cover,
      acParts: partsOf(c, { total: 0, parts: d.ac.base.parts.filter((p) => p.key !== 'cover') }),
      shieldSpellBonus: d.ac.withShieldSpell - d.ac.base.total,
      cloak: cloak ? { name: cloak.name, term: cloak.ck ?? `item:${cloak.id}` } : { name: '', term: '' },
      initiative: spec(c, rollId.initiative, 'Initiative', 'initiative', d.initiative.bonus, { ability: 'DEX', term: 'card:initiative', ...(standing(f, 'initiative') ? { advantage: standing(f, 'initiative')! } : {}) }),
      proficiencyBonus: d.proficiencyBonus,
      passives: [
        { label: 'Perception', value: d.passives.perception.total },
        { label: 'Insight', value: d.passives.insight.total },
        { label: 'Investigation', value: d.passives.investigation.total },
      ],
      moveModes: [
        { id: 'foot', type: 'walk', name: 'On foot', speed: `${d.movement.walk} ft`, note: 'Walking' },
        ...(boots ? [{ id: 'boots' as const, type: 'fly' as const, name: boots.name, speed: `Fly ${d.movement.flyBase} ft`, note: d.movement.hover ? 'Hover' : 'Flying' }] : []),
        ...(c.mount ? [{ id: 'mount' as const, type: 'fly' as const, name: c.mount.name, speed: `Fly ${c.mount.speed.fly} ft`, note: 'Mounted' }] : []),
      ],
      moveMode: c.movement.mode,
      spellSaveDc: d.spellcasting.saveDc.total,
      spellAttack: d.spellcasting.attackBonus.total,
      concentrationOptions: CONCENTRATION_OPTIONS.map((o) => ({ id: o.id, name: c.spells.find((s) => s.id === o.id)?.name ?? o.name })),
      concentrationSave: spec(c, rollId.concentration, 'Concentration save', 'save', d.concentrationSave.bonus, {
        ability: 'CON',
        term: 'card:concentration-save',
        ...(standing(f, 'concentration') ? { advantage: standing(f, 'concentration')! } : {}),
      }),
      senses: d.senses.map((s) => ({ name: cap(s.sense), range: `${s.range} ft`, source: c.features.find((x) => x.id === s.sourceId)?.name ?? c.items.find((x) => x.id === s.sourceId)?.name ?? '' })),
    },
    states: statesFor(c),
    pools: pools(c, d),
    hitDice: d.hitDice.pools.map((p): HitDie => ({ die: p.die, max: p.max, source: `${p.die} hit dice`, term: 'hit-dice' })),
    abilities,
    saves,
    saveNotes,
    skills,
    tools,
    attacks: c.attacks.map((a) => attackView(c, d, f, a)).filter((a): a is AttackView => !!a),
    bonusActions: bonusActions(c, d),
    reactions: reactions(c, spells),
    features: featureLines(c),
    rollBoosts: rollBoosts(c),
    explore: {
      checks: [...EXPLORE_SKILLS.map(checkCard).slice(0, 3), ...toolCards, ...EXPLORE_SKILLS.map(checkCard).slice(3)],
      kit: exploreKit,
      guidance: guidanceSpell
        ? { id: guidanceSpell.id, name: guidanceSpell.name, effect: stripHtml(guidanceSpell.detail ?? guidanceSpell.brief ?? ''), term: guidanceSpell.ck ?? `spell:${guidanceSpell.id}` }
        : { id: 'guidance', name: 'Guidance', effect: '' },
    },
    social: {
      checks: SOCIAL_SKILLS.map(checkCard),
      kit: socialKit,
      languages: c.proficiencies.languages,
      role: { title: c.campaign.acqRole, place: c.campaign.acqHq },
      traits: [
        { label: 'Personality', text: c.identity.roleplay.personality },
        { label: 'Ideals', text: c.identity.roleplay.ideals },
        { label: 'Bonds', text: c.identity.roleplay.bonds },
        { label: 'Flaws', text: c.identity.roleplay.flaws },
      ],
    },
    quickItemIds,
    inventory: {
      items,
      stashes: c.places.map((p) => p.name),
      wornLabel: `On ${c.identity.name.split(/\s+/)[0] ?? 'you'}`,
      carryCapacity: d.load.capacity,
      flight: { item: boots?.name ?? '', rule: 'Flight needs your load within your carrying capacity.' },
      attunement: { max: d.attunement.limit },
      bodyWeight: c.identity.details.bodyWeightLb,
    },
    spells,
    ring,
    mount,
    deathSave: spec(c, rollId.deathSave, 'Death save', 'save', d.deathSave.bonus, { term: 'card:death-save' }),
    terms,
    dicePad: [...PAD_DICE],
  };
  void shield;
  void isHeld;
}
