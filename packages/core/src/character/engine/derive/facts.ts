/**
 * Facts: what derive and the roll evaluator both need, read once from the Character.
 * Which effects apply right now is decided here and nowhere else (docs/ARCHITECTURE.md,
 * "When effects apply"):
 * - a feature's effects always apply;
 * - an item's effects apply while the item is in a slot, there is at least one of it and, if it
 *   needs attunement, it is attuned;
 * - an effect's own `when` adds requirements: held, attuned, armored, load-within-capacity.
 */
import { impliedClassList } from '../../model/catalog/classes';
import { ABILITY_KEYS, abilityMod, cantripTier, proficiencyBonus } from '../../model/catalog/rules';
import { carriedLoadLb, carryCapacityLb, isHeld, isSlot } from '../../model/inventory';
import type {
  AbilityKey,
  AttackEntry,
  Character,
  CharacterClass,
  ConditionId,
  Effect,
  EffectWhen,
  Feature,
  Item,
  SelfStateId,
  SpecialKey,
  TargetStateId,
  TimedEffectKey,
} from '../../model/types';
import { rulingsOf } from '../rulings';
import type { Rulings } from '../rulings';
import { CONDITION_RULES, EXHAUSTION, sneakDiceForRogueLevel } from './registry';

export interface EffectOwner {
  kind: 'item' | 'feature';
  id: string;
  name: string;
  item: Item | null;
  feature: Feature | null;
  /** `special` keys among the owner's own effects. */
  specials: SpecialKey[];
}

export interface OwnedEffect<E extends Effect = Effect> {
  effect: E;
  owner: EffectOwner;
}

type EffectOf<T extends Effect['type']> = Extract<Effect, { type: T }>;

export interface Facts {
  character: Character;
  rulings: Rulings;
  level: number;
  pb: number;
  tier: 1 | 2 | 3 | 4;
  /** Class levels by class id (0 for a class he has no levels in is not listed). */
  classes: Record<string, number>;
  /** The classes in order: the character's own list, else read from the label, else the old sheet's split. */
  classList: CharacterClass[];
  mods: Record<AbilityKey, number>;
  conditions: ConditionId[];
  selfStates: SelfStateId[];
  targetStates: TargetStateId[];
  exhaustion: number;
  /** The Oil of Slipperiness state is on. */
  oilActive: boolean;
  /** The oil cancels Paralyzed and Restrained (state on and the ruling says so). */
  oilNegates: boolean;
  /** Keys of the timed effects that are running. */
  timed: TimedEffectKey[];
  /** Carried load and capacity, lb. */
  carried: number;
  capacity: number;
  /** The worn item that gives the armor's base AC, if any. */
  armorItem: Item | null;
  /** Every effect that applies right now, features first in list order, then items in list order. */
  effects: OwnedEffect[];
  /** `special` keys of the owners whose effects apply right now. */
  specials: Set<SpecialKey>;
  /** Conditions that set speed to 0 right now, in the order they were added. */
  movementStoppers: ConditionId[];
  /** Conditions that suppress the Cloak of Displacement right now, in the order they were added. */
  cloakSuppressors: ConditionId[];
  sneakDice: number;
}

function ownerOfItem(item: Item): EffectOwner {
  return {
    kind: 'item',
    id: item.id,
    name: item.name,
    item,
    feature: null,
    specials: item.effects.flatMap((e) => (e.type === 'special' ? [e.key] : [])),
  };
}

function ownerOfFeature(feature: Feature): EffectOwner {
  return {
    kind: 'feature',
    id: feature.id,
    name: feature.name,
    item: null,
    feature,
    specials: feature.effects.flatMap((e) => (e.type === 'special' ? [e.key] : [])),
  };
}

/** The item is worn or held, there is at least one, and it is attuned if it needs to be. */
export function itemIsActive(item: Item): boolean {
  if (!isSlot(item.loc) || item.qty <= 0) return false;
  return !item.attunement?.required || item.attunement.attuned;
}

function whenOf(effect: Effect): EffectWhen[] {
  return 'when' in effect && effect.when ? effect.when : [];
}

interface WhenEnv {
  armorItem: Item | null;
  carried: number;
  capacity: number;
}

function whenHolds(w: EffectWhen, owner: EffectOwner, env: WhenEnv): boolean {
  switch (w) {
    case 'held':
      return !!owner.item && isHeld(owner.item);
    case 'attuned':
      return !!owner.item?.attunement?.attuned;
    case 'armored':
      return env.armorItem !== null;
    case 'load-within-capacity':
      return env.carried <= env.capacity;
  }
}

export function buildFacts(character: Character, rulings: Rulings = rulingsOf(character)): Facts {
  const c = character;
  const level = Math.max(1, Math.min(20, Math.floor(c.level) || 1));
  const pb = proficiencyBonus(level);
  const row = c.progression.find((r) => r.level === level);
  const classList = classListOf(c, level, row?.classes);
  const classes: Record<string, number> = {};
  for (const k of classList) classes[k.id] = (classes[k.id] ?? 0) + k.level;
  const mods = Object.fromEntries(ABILITY_KEYS.map((k) => [k, abilityMod(c.abilities[k])])) as Record<AbilityKey, number>;

  const conditions = c.combat.conditions;
  const selfStates = c.combat.selfStates;
  const exhaustion = c.vitals.exhaustion;
  const oilActive = selfStates.includes('oil-fom');
  const oilNegates = oilActive && rulings.oilNegatesParalyzedAndRestrained;

  const carried = carriedLoadLb(c);
  const capacity = carryCapacityLb(c);

  const activeItems = c.items.filter(itemIsActive);
  const armorItem = activeItems.find((i) => i.effects.some((e) => e.type === 'ac.base')) ?? null;

  const env: WhenEnv = { armorItem, carried, capacity };
  const effects: OwnedEffect[] = [];
  const specials = new Set<SpecialKey>();
  const add = (owner: EffectOwner, list: Effect[]) => {
    for (const key of owner.specials) specials.add(key);
    for (const effect of list) {
      // Speed effects are always listed: a flight rule in the registry may replace their `when`
      // (the boots' "raw-broom" ruling ignores capacity). deriveMovement checks them.
      if (effect.type === 'speed' || whenOf(effect).every((w) => whenHolds(w, owner, env))) effects.push({ effect, owner });
    }
  };
  for (const feature of c.features) add(ownerOfFeature(feature), feature.effects);
  for (const item of activeItems) add(ownerOfItem(item), item.effects);

  const negated = (id: ConditionId) => oilNegates && !!CONDITION_RULES[id].oilNegates;
  const movementStoppers = conditions.filter(
    (id) =>
      !negated(id) &&
      !!CONDITION_RULES[id].stopsMovement &&
      !(id === 'incapacitated' && !rulings.incapacitatedSetsSpeedZero),
  );
  const cloakSuppressors = conditions.filter(
    (id) =>
      !negated(id) && !!CONDITION_RULES[id].suppressesCloak && !(id === 'grappled' && !rulings.grappledSuppressesCloak),
  );

  const sneakDice =
    c.settings.manual.sneakDiceOverride ?? row?.sneakDice ?? sneakDiceForRogueLevel(classes.rogue ?? 0);

  return {
    character: c,
    rulings,
    level,
    pb,
    tier: cantripTier(level),
    classes,
    classList,
    mods,
    conditions,
    selfStates,
    targetStates: c.combat.targetStates,
    exhaustion,
    oilActive,
    oilNegates,
    timed: c.combat.effects.map((e) => e.key),
    carried,
    capacity,
    armorItem,
    effects,
    specials,
    movementStoppers,
    cloakSuppressors,
    sneakDice,
  };
}

/** The applying effects of one type. */
export function effectsOf<T extends Effect['type']>(f: Facts, type: T): OwnedEffect<EffectOf<T>>[] {
  return f.effects.filter((e): e is OwnedEffect<EffectOf<T>> => e.effect.type === type);
}

/** An owner with this `special` key is in effect. */
export function has(f: Facts, key: SpecialKey): boolean {
  return f.specials.has(key);
}

/** The `when` conditions of a speed effect hold (checked by deriveMovement, see buildFacts). */
export function speedWhenHolds(f: Facts, e: OwnedEffect<EffectOf<'speed'>>): boolean {
  return (e.effect.when ?? []).every((w) => whenHolds(w, e.owner, f));
}

/** Exhaustion gives disadvantage on ability checks. */
export const exhaustedChecks = (f: Facts): boolean => f.exhaustion >= EXHAUSTION.checkDisadvantage;
/** Exhaustion gives disadvantage on attacks, saves and death saves. */
export const exhaustedAttacks = (f: Facts): boolean => f.exhaustion >= EXHAUSTION.attackSaveDisadvantage;

/**
 * The ability an attack row rolls with: a custom row's own stat, a weapon's ability ('finesse' =
 * the better of STR and DEX, or DEX under `Rulings.weaponRowsAlwaysUseDex`), null for a row that
 * makes no attack roll (a save, or a custom row with no ability).
 */
export function attackAbilityOf(f: Facts, attack: AttackEntry): AbilityKey | null {
  if (attack.custom) return attack.custom.stat === 'SAVE' || attack.custom.stat === 'none' ? null : attack.custom.stat;
  if (attack.kind === 'save') return null;
  const weapon = attack.weapon ? f.character.items.find((i) => i.id === attack.weapon) : undefined;
  const effect = weapon?.effects.find((e) => e.type === 'attack');
  const a = effect && effect.type === 'attack' ? effect.profile.ability : 'DEX';
  if (a === 'finesse') return !f.rulings.weaponRowsAlwaysUseDex && f.mods.STR > f.mods.DEX ? 'STR' : 'DEX';
  return a;
}

/** Abilities whose attack rolls Elven Accuracy covers (XGtE p. 74). */
export const ELVEN_ACCURACY_ABILITIES: readonly AbilityKey[] = ['DEX', 'INT', 'WIS', 'CHA'];

/**
 * Elven Accuracy covers this attack row: the character has the feat and the row rolls with DEX,
 * INT, WIS or CHA. A row's own `elven` switch forces it on (a hand override; warnings.ts reports
 * it when the rules would not give it).
 */
export function elvenAccuracyCovers(f: Facts, attack: AttackEntry): boolean {
  if (attack.elven) return true;
  const ability = attackAbilityOf(f, attack);
  return has(f, 'elven-accuracy') && ability != null && ELVEN_ACCURACY_ABILITIES.includes(ability);
}

/** The classes of a character: its own list when it has one, else the list it is read as (see impliedClassList). */
export function classListOf(c: Character, level: number, planned?: Record<string, number>): CharacterClass[] {
  if (c.classes) return c.classes;
  return impliedClassList(c.identity.classLabel, level, planned);
}
