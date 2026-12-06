/**
 * The command registry: every command the sheet has, by name, with a zod schema for its
 * arguments. `run(name, args)` validates the arguments and dispatches the command, so a caller
 * that only has JSON (`{ name, args }`: the planned Cloudflare Worker and MCP link, a test, a
 * replay of the log) can drive the sheet without importing a single command function.
 *
 * A name here is the command's own `Command.name`, the one the log records, so a log line's
 * `command` field is a key of this registry.
 *
 * - `run(name, args)`        on the app's store (or a store you pass)
 * - `runOn(character, ...)`  on a plain Character, no store: returns the new Character
 * - `runCall({ name, args })` the same from one JSON object
 * - `listCommands()`         names, one-line summaries and JSON Schemas, for a tool listing
 */
import { z } from 'zod';
import { attackSchema, characterSchema, featureSchema, itemSchema, spellSchema } from '../model/schema';
import * as generic from '../store/commands';
import type { Command, CommandContext } from '../store/commands';
import { sheetStore } from '../store/store';
import type { DispatchResult } from '../store/store';
import { COMMANDS, applyCommand } from './commands';
import type { ApplyResult } from './commands';
import type { DamageResult, RollResult } from './types';
import type { Character } from '../model/types';

export interface RegisteredCommand {
  name: string;
  /** One line: what it does. */
  summary: string;
  /** Schema of `args`. Commands without arguments take nothing, `null` or `{}`. */
  args: z.ZodType;
  // The schema has already checked the arguments, so the factory takes them as they are.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  make: (args: any) => Command;
}

const table: Record<string, RegisteredCommand> = {};

/** Registers a command. `make` must accept exactly what the schema lets through (checked by the compiler). */
function register<S extends z.ZodType>(name: string, summary: string, args: S, make: (args: z.output<S>) => Command): void {
  if (table[name]) throw new Error(`command registered twice: ${name}`);
  table[name] = { name, summary, args, make };
}

// --- shared pieces of the schemas, taken from the Character schema so they cannot drift ----------

const combat = characterSchema.shape.combat.shape;
const conditionId = combat.conditions.element;
const selfStateId = combat.selfStates.element;
const targetStateId = combat.targetStates.element;
const rollMode = combat.rollMode;
const cover = combat.cover;
const timedEffectKey = combat.effects.element.shape.key;
const abilityKey = characterSchema.shape.proficiencies.shape.saves.element;
const profRank = characterSchema.shape.proficiencies.shape.tools.element.shape.rank;
const movementMode = characterSchema.shape.movement.shape.mode;
const bootsMode = characterSchema.shape.movement.shape.bootsMode;
const itemLoc = itemSchema.shape.loc;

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
const hitDie = z.enum(['d6', 'd8', 'd10']);
const denomination = z.enum(['cp', 'sp', 'ep', 'gp', 'pp']);
const id = z.string().min(1);
const whole = z.number().int();
/** No arguments: nothing, null or an empty object. */
const none = z.object({}).nullish();
const onOff = z.object({ on: z.boolean().optional() });
const ringEntry = z.object({ spell: id, level: whole.min(1).max(9) });

const spellSource = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('slot') }),
  z.object({ kind: z.literal('ring'), itemId: id }),
  z.object({ kind: z.literal('scroll'), itemId: id }),
  z.object({ kind: z.literal('item'), itemId: id }),
  z.object({ kind: z.literal('auto') }),
]);

/** A finished roll comes from the roll stage; only what `commitRoll` reads is checked here. */
const rollChanges = z.looseObject({
  inspiration: z.boolean(),
  hidden: z.boolean(),
  steadyAim: z.boolean(),
  guidance: z.boolean(),
  clockworkPool: z.string().nullable(),
  marks: z.enum(['action', 'reaction']).nullable(),
  spend: z.array(z.object({ pool: z.string(), amount: z.number() })),
  deathSave: z.object({ successes: z.number(), failures: z.number(), revive: z.boolean() }).nullable(),
});
const rollResult = z.looseObject({ title: z.string(), total: z.number(), detail: z.string(), tag: z.string(), changes: rollChanges });
const damageResult = z.looseObject({
  title: z.string(),
  total: z.number(),
  detail: z.string(),
  changes: z.looseObject({ sneakAttack: z.boolean(), absorb: z.boolean(), critNext: z.boolean(), marks: z.literal('action').nullable() }),
});

// --- the store's generic commands ---------------------------------------------------------------

register('moveItem', 'Moves an item, or part of a stack, to a slot, to carried, into a container, to a stash, or to unplaced.', z.object({ id, to: itemLoc, qty: whole.positive().optional() }), generic.moveItem);
register('setItemQty', 'Sets how many of an item there are.', z.object({ id, qty: z.number().min(0) }), generic.setItemQty);
register('addItem', 'Adds an item record.', z.object({ item: itemSchema }), generic.addItem);
register('updateItem', 'Changes fields of one item (not its id or place).', z.object({ id, patch: itemSchema.omit({ id: true, loc: true }).partial() }), generic.updateItem);
register('removeItem', 'Removes an item; what was inside it becomes unplaced.', z.object({ id }), generic.removeItem);
register('setAttuned', 'Attunes an item or ends its attunement.', z.object({ id, attuned: z.boolean() }), generic.setAttuned);

register('add:features', 'Adds a feature record.', z.object({ value: featureSchema, index: whole.min(0).optional() }), generic.addFeature);
register('update:features', 'Changes fields of one feature.', z.object({ id, patch: featureSchema.omit({ id: true }).partial() }), generic.updateFeature);
register('remove:features', 'Removes a feature.', z.object({ id }), generic.removeFeature);
register('add:spells', 'Adds a spell record.', z.object({ value: spellSchema, index: whole.min(0).optional() }), generic.addSpell);
register('update:spells', 'Changes fields of one spell.', z.object({ id, patch: spellSchema.omit({ id: true }).partial() }), generic.updateSpell);
register('remove:spells', 'Removes a spell.', z.object({ id }), generic.removeSpell);
register('add:attacks', 'Adds an attack row.', z.object({ value: attackSchema, index: whole.min(0).optional() }), generic.addAttack);
register('update:attacks', 'Changes fields of one attack row.', z.object({ id, patch: attackSchema.omit({ id: true }).partial() }), generic.updateAttack);
register('remove:attacks', 'Removes an attack row.', z.object({ id }), generic.removeAttack);

register('spendResource', 'Spends uses of a limited-use pool (default 1).', z.object({ id, amount: whole.positive().optional() }), generic.spendResource);
register('restoreResource', 'Restores uses of a pool: `amount`, or all of them.', z.object({ id, amount: whole.positive().optional() }), generic.restoreResource);
register('setResource', 'Sets a pool to an exact number of uses.', z.object({ id, cur: z.number().min(0) }), generic.setResource);
register(
  'setField',
  'Sets one plain field by path (text boxes and numbers that carry no rule).',
  z.object({ path: z.array(z.union([z.string(), z.number()])).min(1), value: z.unknown(), text: z.string().optional() }),
  generic.setField,
);

// --- hit points ---------------------------------------------------------------------------------

register(
  'applyDamage',
  'Takes damage: full, half or quarter. Temp HP first; Death Ward turns 0 into 1; the Cloak switches off; asks for a concentration save.',
  z.object({ amount: z.number().min(0), mode: z.enum(['full', 'half', 'quarter']).optional() }),
  COMMANDS.applyDamage,
);
register('heal', 'Heals, up to the effective maximum.', z.object({ amount: z.number().min(0) }), COMMANDS.heal);
register('setTempHp', 'Sets temporary hit points.', z.object({ amount: z.number().min(0) }), COMMANDS.setTempHp);
register('setHp', 'Sets current hit points (0 to the effective maximum).', z.object({ hp: z.number() }), COMMANDS.setHp);
register('setMaxHp', 'Sets maximum hit points.', z.object({ maxHp: z.number().min(1) }), COMMANDS.setMaxHp);
register('secondWind', 'Second Wind: bonus action, heals 1d10 + Fighter level.', none, () => COMMANDS.secondWind());
register(
  'spendHitDie',
  'Spends one hit die of a size and heals the roll + CON modifier.',
  z.object({ die: hitDie, fallback: z.boolean().optional(), rolled: whole.min(1).max(12).optional() }),
  COMMANDS.spendHitDie,
);
register('recordDeathSave', 'Marks a death save from the die that counts and the total.', z.object({ d20: whole.min(1).max(20), total: whole }), COMMANDS.recordDeathSave);
register('setDeathSaves', 'Sets the death save pips by hand.', z.object({ successes: whole.min(0).max(3), failures: whole.min(0).max(3) }), COMMANDS.setDeathSaves);

// --- casting, the Ring, scrolls -----------------------------------------------------------------

register(
  'castSpell',
  'Casts a spell from a chosen source (slot, the Ring, a scroll, another item, or auto: Ring first, then a slot) and applies what the spell leaves running.',
  z.object({ spell: id, source: spellSource }),
  COMMANDS.castSpell,
);
register(
  'storeSpellInRing',
  'Puts a spell into the Ring of Spell Storing; `fromSlot` spends one of his slots for it.',
  z.object({ itemId: id, spell: id, level: whole.min(1).max(9), fromSlot: z.boolean() }),
  COMMANDS.storeSpellInRing,
);
register('reloadRing', 'Fills the Ring: with `spells`, or with the default fill.', z.object({ itemId: id.optional(), spells: z.array(ringEntry).optional() }), COMMANDS.reloadRing);
register('scribeScroll', 'Scribes a 1st-level spell scroll for 25 gp.', z.object({ spell: z.string().min(1) }), COMMANDS.scribeScroll);

// --- items --------------------------------------------------------------------------------------

register('useItem', 'Uses one of an item: a potion, antitoxin, holy water, a tattoo, a scroll, an arrow.', z.object({ itemId: id }), COMMANDS.useItem);
register('unuseItem', 'Puts one back (a mis-click, or an arrow recovered).', z.object({ itemId: id }), COMMANDS.unuseItem);
register('setShieldHeld', 'Shield in the off hand or doffed (carried). Without `held` it toggles.', z.object({ held: z.boolean().optional(), itemId: id.optional() }), COMMANDS.setShieldHeld);
register('setCoins', 'Sets the total of one coin denomination.', z.object({ denomination, qty: z.number().min(0) }), COMMANDS.setCoins);
register('addCoins', 'Gains (or with a negative number spends) coins of one denomination.', z.object({ denomination, qty: whole }), COMMANDS.addCoins);

// --- conditions, states, switches ---------------------------------------------------------------

register('toggleCondition', 'Takes a condition on or off, with its side effects and refusals.', z.object({ id: conditionId }), COMMANDS.toggleCondition);
register('toggleSelfState', 'Takes one of his own states on or off (Hidden, Steady Aim, Dodging, Mounted ...).', z.object({ id: selfStateId }), COMMANDS.toggleSelfState);
register('toggleTargetState', 'Takes a target state on or off (ally within 5 ft, long range ...).', z.object({ id: targetStateId }), COMMANDS.toggleTargetState);
register('setCover', 'Sets cover: 0, +2 or +5.', z.object({ cover }), COMMANDS.setCover);
register('setExhaustion', 'Sets the exhaustion level, 0 to 6.', z.object({ level: whole.min(0).max(6) }), COMMANDS.setExhaustion);
register('setConcentration', 'Sets what he concentrates on, or null for nothing.', z.object({ on: z.string().min(1).nullable() }), COMMANDS.setConcentration);
register('toggleGuidance', 'Guidance on or off.', none, () => COMMANDS.toggleGuidance());
register('keepConcentration', 'The concentration save was made: clears the pending save.', none, () => COMMANDS.keepConcentration());
register('dropConcentration', 'Concentration ends.', none, () => COMMANDS.dropConcentration());
register('setRollMode', 'Sets the manual roll mode: normal, adv2 (2d20), adv (3d20 where it applies), disadv.', z.object({ mode: rollMode }), COMMANDS.setRollMode);
register('setMovementMode', 'On foot, on the boots, or on the mount.', z.object({ mode: movementMode }), COMMANDS.setMovementMode);
register('setBootsMode', "Sets the ruling for the boots' flight; without `mode` it cycles.", z.object({ mode: bootsMode.optional() }), COMMANDS.setBootsMode);
register('toggleEconomy', 'Marks or clears a turn token: action, bonus, reaction, sneakAttack.', z.object({ slot: z.enum(['action', 'bonus', 'reaction', 'sneakAttack']) }), COMMANDS.toggleEconomy);
register('toggleEffect', 'Switches a timed effect on or off by hand (Shield, Resist ALL, Absorb, Death Ward, antitoxin).', z.object({ key: timedEffectKey }), COMMANDS.toggleEffect);
register('setInspiration', 'Inspiration on or off; without `on` it toggles.', onOff, COMMANDS.setInspiration);
register('setCloakOn', 'The Cloak of Displacement switch; without `on` it toggles.', onOff, COMMANDS.setCloakOn);
register('setSneakAttackOn', 'Sneak Attack dice on damage rolls; without `on` it toggles.', onOff, COMMANDS.setSneakAttackOn);
register('setCritNext', 'Treat the next damage roll as a critical hit; without `on` it toggles.', onOff, COMMANDS.setCritNext);
register('setClockworkArmed', 'Arms the Clockwork Amulet for the next attack roll; without `on` it toggles.', onOff, COMMANDS.setClockworkArmed);

// --- turn and rests -----------------------------------------------------------------------------

register('newTurn', 'Start of his turn: tokens reset, one-turn effects end, the Cloak comes back on unless suppressed.', none, () => COMMANDS.newTurn());
register('shortRest', 'Short Rest.', none, () => COMMANDS.shortRest());
register(
  'longRest',
  'Long Rest (4-hour trance). `storeUnusedSlots` names the spells the unused slots go into the Ring as; without it the default top-up happens.',
  z.object({ storeUnusedSlots: z.array(ringEntry).optional() }).nullish(),
  (args) => COMMANDS.longRest(args ?? {}),
);

// --- the character ------------------------------------------------------------------------------

register('applyLevel', 'Applies a level of the plan (up or down).', z.object({ level: whole.min(1).max(20) }), COMMANDS.applyLevel);
register('setAbilityScore', 'Sets an ability score, 1 to 30. CON moves max HP.', z.object({ ability: abilityKey, score: whole.min(1).max(30) }), COMMANDS.setAbilityScore);
register('setFightingStyle', 'Chooses the fighting style.', z.object({ style: z.enum(['blind-fighting', 'defense']) }), COMMANDS.setFightingStyle);
register('setSneakDice', 'Sets the Sneak Attack dice by hand; null goes back to the plan.', z.object({ dice: whole.min(1).nullable() }), COMMANDS.setSneakDice);
register('setSkillRank', 'Sets a skill to 0 (none), 1 (proficient) or 2 (Expertise); without `rank` it cycles.', z.object({ skill: skillKey, rank: profRank.optional() }), COMMANDS.setSkillRank);
register('setToolRank', "Sets a tool's proficiency; without `rank` it cycles.", z.object({ toolId: id, rank: profRank.optional() }), COMMANDS.setToolRank);
register('setSaveProficiency', 'Sets a saving throw proficiency; without `proficient` it toggles.', z.object({ ability: abilityKey, proficient: z.boolean().optional() }), COMMANDS.setSaveProficiency);
register('setTranceTools', 'Sets the two floating proficiencies of the trance.', z.object({ tools: z.tuple([z.string(), z.string()]) }), COMMANDS.setTranceTools);
register('setBodyWeight', 'Sets body weight without gear, in lb.', z.object({ lb: z.number().min(20).max(999) }), COMMANDS.setBodyWeight);
register('setMountHp', "Sets the mount's hit points; without `hp`, back to its maximum.", z.object({ hp: z.number().min(0).optional() }), COMMANDS.setMountHp);

// --- named actions, reactions, finished rolls ---------------------------------------------------

register('ravenQueenStep', 'Blessing of the Raven Queen: bonus action, 30 ft teleport, resistance to all damage until his next turn.', none, () => COMMANDS.ravenQueenStep());
register('uncannyDodge', 'Uncanny Dodge: uses the reaction.', none, () => COMMANDS.uncannyDodge());
register('reactionAttack', 'Uses an attack row as a reaction (War Caster, Riposte / Brace); Riposte spends a superiority die.', z.object({ attackId: id }), COMMANDS.reactionAttack);
register(
  'commitRoll',
  'Records a finished roll and applies what it used up (`roll.changes`, `damage.changes`).',
  z.object({ roll: rollResult.optional(), damage: damageResult.optional() }),
  (args) => COMMANDS.commitRoll(args as { roll?: RollResult; damage?: DamageResult }),
);

// --- public API ---------------------------------------------------------------------------------

/** Every registered command, by name. */
export const REGISTRY: Readonly<Record<string, RegisteredCommand>> = table;

export const COMMAND_NAMES: string[] = Object.keys(table);

export type BuildResult = { ok: true; command: Command } | { ok: false; error: string };

/** Checks the arguments and builds the command, without running it. */
export function buildCommand(name: string, args?: unknown): BuildResult {
  const entry = Object.hasOwn(table, name) ? table[name] : undefined;
  if (!entry) return { ok: false, error: `Unknown command "${name}".` };
  const parsed = entry.args.safeParse(args);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'args'}: ${i.message}`);
    return { ok: false, error: `${name}: ${issues.join('; ')}` };
  }
  return { ok: true, command: entry.make(parsed.data) };
}

/** Anything with the store's `dispatch`: the store's state, or the store module itself. */
export interface DispatchTarget {
  dispatch(command: Command): DispatchResult;
}

/**
 * Validates and dispatches one command by name: on the app's store, or on the target given.
 * Never throws for a bad name, bad arguments or a refused action; the result says what happened.
 */
export function run(name: string, args?: unknown, target?: DispatchTarget): DispatchResult {
  const built = buildCommand(name, args);
  if (!built.ok) return { ok: false, error: built.error };
  return (target ?? sheetStore().getState()).dispatch(built.command);
}

/** The same on a plain Character, with no store: returns the new Character. */
export function runOn(character: Character, name: string, args: unknown, ctx: CommandContext): ApplyResult {
  const built = buildCommand(name, args);
  if (!built.ok) return { ok: false, error: built.error };
  return applyCommand(character, built.command, ctx);
}

const callSchema = z.object({ name: z.string().min(1), args: z.unknown().optional() });

/** One JSON call `{ name, args }`, as a remote caller sends it. */
export function runCall(call: unknown, target?: DispatchTarget): DispatchResult {
  const parsed = callSchema.safeParse(call);
  if (!parsed.success) return { ok: false, error: 'A call is { "name": string, "args"?: object }.' };
  return run(parsed.data.name, parsed.data.args, target);
}

export interface CommandListing {
  name: string;
  summary: string;
  /** JSON Schema of `args`, or null when a schema cannot be written as JSON Schema. */
  args: unknown;
}

/** Names, summaries and argument schemas of every command, for a tool listing. */
export function listCommands(): CommandListing[] {
  return COMMAND_NAMES.map((name) => {
    const entry = table[name]!;
    let args: unknown = null;
    try {
      args = z.toJSONSchema(entry.args, { unrepresentable: 'any' });
    } catch {
      args = null;
    }
    return { name, summary: entry.summary, args };
  });
}
