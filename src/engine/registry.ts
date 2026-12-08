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
import { current, isDraft, original } from 'immer';
import { z } from 'zod';
import {
  attackSchema,
  characterSchema,
  featureSchema,
  itemSchema,
  journalEntrySchema,
  placeSchema,
  playbookCardSchema,
  resourceSchema,
  spellSchema,
} from '../model/schema';
import { CAMPAIGN_FIELDS } from '../model/catalog/campaign';
import { RULING_IDS } from './rulings';
import * as generic from '../store/commands';
import * as classCommands from './commands/classes';
import type { Command, CommandContext, CommandOutcome } from '../store/commands';
import { sheetStore } from '../store/store';
import type { DispatchResult } from '../store/store';
import { applyCommand, rulesCommand } from './commands';
import type { SheetCommands } from './commands';
import type { ApplyResult } from './commands';
import type { DamageResult, RollResult } from './types';
import type { Character } from '../model/types';
import { introducedWarnings } from './warnings';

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
  table[name] = { name, summary, args, make: (a: z.output<S>) => withRuleWarnings(make(a)) };
}

/**
 * Every registered command reports the rule warnings it introduced (src/engine/warnings.ts):
 * the change is made, and the result says what it bends. A command that returned nothing (no log
 * line) but bent a rule still reports it.
 */
function withRuleWarnings(command: Command): Command {
  return {
    name: command.name,
    kind: command.kind,
    run(draft, ctx) {
      const out = command.run(draft, ctx);
      if (!isDraft(draft)) return out;
      const outcome: CommandOutcome | null = typeof out === 'string' ? { text: out } : out ? out : null;
      const warnings = introducedWarnings(original(draft) as Character, current(draft) as Character, outcome?.warnings ?? []);
      if (!warnings.length) return out;
      return { ...(outcome ?? { text: null }), warnings };
    },
  };
}

/** The factory of a rules command that follows the rulings of the character it runs on. */
function rules<K extends keyof SheetCommands>(name: K): (args: Parameters<SheetCommands[K]>[0]) => Command {
  return (args) => rulesCommand(name, args);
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
register('setResource', 'Sets a pool to an exact number of uses (above its maximum too, with a rule warning).', z.object({ id, cur: z.number().min(0) }), generic.setResource);
register('add:resources', 'Adds a limited-use pool (maximum, uses left, when it recharges).', z.object({ value: resourceSchema, index: whole.min(0).optional() }), generic.addPool);
register('update:resources', 'Changes fields of one pool (name, maximum, uses left, recharge, die).', z.object({ id, patch: resourceSchema.omit({ id: true }).partial() }), generic.updatePool);
register('remove:resources', 'Removes a pool and the links to it.', z.object({ id }), generic.removePool);
register('add:playbook', 'Adds a card to the play guide.', z.object({ value: playbookCardSchema, index: whole.min(0).optional() }), generic.addPlaybookCard);
register('update:playbook', 'Changes fields of one play guide card.', z.object({ id, patch: playbookCardSchema.omit({ id: true }).partial() }), generic.updatePlaybookCard);
register('remove:playbook', 'Removes a play guide card.', z.object({ id }), generic.removePlaybookCard);
register('add:journal', 'Adds a journal entry to the campaign.', z.object({ value: journalEntrySchema, index: whole.min(0).optional() }), generic.addJournalEntry);
register('update:journal', 'Changes a journal entry.', z.object({ id, patch: journalEntrySchema.omit({ id: true }).partial() }), generic.updateJournalEntry);
register('remove:journal', 'Removes a journal entry.', z.object({ id }), generic.removeJournalEntry);
register('add:places', "Adds a place off the character's person where items can be left.", z.object({ value: placeSchema, index: whole.min(0).optional() }), generic.addPlace);
register('update:places', 'Renames a place or changes its note.', z.object({ id, patch: placeSchema.omit({ id: true }).partial() }), generic.updatePlace);
register('remove:places', 'Removes a place; what was left there becomes unplaced.', z.object({ id }), generic.removePlace);
register(
  'setField',
  'Sets one plain field by path (text boxes and numbers that carry no rule).',
  z.object({ path: z.array(z.union([z.string(), z.number()])).min(1), value: z.unknown(), text: z.string().optional() }),
  generic.setField,
);

const mountSchema = characterSchema.shape.mount.unwrap();
register('addMount', 'Gives the character a mount or companion it can ride (replaces the one it has).', z.object({ mount: mountSchema }), generic.addMount);
register('updateMount', 'Changes fields of the mount (name, hit points, AC, speeds, attack, saves, shared spells ...).', z.object({ patch: mountSchema.omit({ id: true }).partial() }), generic.updateMount);
register('removeMount', 'Removes the mount; the character gets off it first.', none, () => generic.removeMount());

const classSchema = characterSchema.shape.classes.unwrap().element;
register(
  'addClass',
  'Adds a class: a whole record (value), or a class name and level (a PHB class or the Artificer fills hit die, spellcasting ability and saves). The character level follows the sum of the class levels.',
  z.object({ value: classSchema.optional(), name: z.string().min(1).optional(), level: whole.min(1).max(20).optional(), subclass: z.string().optional() }),
  classCommands.addClass,
);
register('updateClass', 'Changes fields of one class (name, subclass, level, hit die, spellcasting ability, saves).', z.object({ id, patch: classSchema.omit({ id: true }).partial() }), classCommands.updateClass);
register('setClassLevel', 'Sets the level of one class (0 to 20); the character level follows the sum.', z.object({ id, level: whole.min(0).max(20) }), classCommands.setClassLevel);
register('removeClass', 'Removes a class from the list; the character level follows the sum.', z.object({ id }), classCommands.removeClass);
register('syncSpellSlots', 'Recomputes Lv 1–9 multiclass spell slots and Warlock Pact Magic slots from current classes (2014 PHB pp. 164–165).', none, () => classCommands.syncSpellSlots());

// --- hit points ---------------------------------------------------------------------------------

register(
  'applyDamage',
  'Takes damage: full, half or quarter. Temp HP first; Death Ward turns 0 into 1; the Cloak switches off; asks for a concentration save.',
  z.object({ amount: z.number().min(0), mode: z.enum(['full', 'half', 'quarter']).optional() }),
  rules('applyDamage'),
);
register('heal', 'Heals, up to the effective maximum.', z.object({ amount: z.number().min(0) }), rules('heal'));
register('setTempHp', 'Sets temporary hit points.', z.object({ amount: z.number().min(0) }), rules('setTempHp'));
register('setHp', 'Sets current hit points (0 to the effective maximum).', z.object({ hp: z.number() }), rules('setHp'));
register('setMaxHp', 'Sets maximum hit points.', z.object({ maxHp: z.number().min(1) }), rules('setMaxHp'));
register('secondWind', 'Second Wind: bonus action, heals 1d10 + Fighter level.', none, () => rulesCommand('secondWind', undefined));
register(
  'spendHitDie',
  'Spends one hit die of a size and heals the roll + CON modifier.',
  z.object({ die: hitDie, fallback: z.boolean().optional(), rolled: whole.min(1).max(12).optional() }),
  rules('spendHitDie'),
);
register('recordDeathSave', 'Marks a death save from the die that counts and the total.', z.object({ d20: whole.min(1).max(20), total: whole }), rules('recordDeathSave'));
register('setDeathSaves', 'Sets the death save pips by hand.', z.object({ successes: whole.min(0).max(3), failures: whole.min(0).max(3) }), rules('setDeathSaves'));

// --- casting, the Ring, scrolls -----------------------------------------------------------------

register(
  'castSpell',
  'Casts a spell from a chosen source (slot, the Ring, a scroll, another item, or auto: Ring first, then a slot) and applies what the spell leaves running.',
  z.object({ spell: id, source: spellSource }),
  rules('castSpell'),
);
register(
  'storeSpellInRing',
  "Puts a spell into the Ring of Spell Storing; `fromSlot` spends one of the character's spell slots for it.",
  z.object({ itemId: id, spell: id, level: whole.min(1).max(9), fromSlot: z.boolean() }),
  rules('storeSpellInRing'),
);
register('reloadRing', 'Fills the Ring: with `spells`, or with the default fill.', z.object({ itemId: id.optional(), spells: z.array(ringEntry).optional() }), rules('reloadRing'));
register('scribeScroll', 'Scribes a 1st-level spell scroll for 25 gp.', z.object({ spell: z.string().min(1) }), rules('scribeScroll'));

// --- items --------------------------------------------------------------------------------------

register('useItem', 'Uses one of an item: a potion, antitoxin, holy water, a tattoo, a scroll, an arrow.', z.object({ itemId: id }), rules('useItem'));
register('unuseItem', 'Puts one back (a mis-click, or an arrow recovered).', z.object({ itemId: id }), rules('unuseItem'));
register('setShieldHeld', 'Shield in the off hand or doffed (carried). Without `held` it toggles.', z.object({ held: z.boolean().optional(), itemId: id.optional() }), rules('setShieldHeld'));
register(
  'changeGear',
  'Several item moves as one step (a weapon switch: blade away, shield off, bow in hand); `spend` marks the turn token it costs.',
  z.object({ moves: z.array(z.object({ id, to: itemLoc, qty: whole.positive().optional() })).min(1), spend: z.enum(['action', 'bonus']).optional() }),
  rules('changeGear'),
);
register('setCoins', 'Sets the total of one coin denomination.', z.object({ denomination, qty: z.number().min(0) }), rules('setCoins'));
register('addCoins', 'Gains (or with a negative number spends) coins of one denomination.', z.object({ denomination, qty: whole }), rules('addCoins'));

// --- conditions, states, switches ---------------------------------------------------------------

register('toggleCondition', 'Takes a condition on or off, with its side effects and refusals.', z.object({ id: conditionId }), rules('toggleCondition'));
register('toggleSelfState', "Takes one of the character's own states on or off (Hidden, Steady Aim, Dodging, Mounted ...).", z.object({ id: selfStateId }), rules('toggleSelfState'));
register('toggleTargetState', 'Takes a target state on or off (ally within 5 ft, long range ...).', z.object({ id: targetStateId }), rules('toggleTargetState'));
register('setCover', 'Sets cover: 0, +2 or +5.', z.object({ cover }), rules('setCover'));
register('setExhaustion', 'Sets the exhaustion level, 0 to 6.', z.object({ level: whole.min(0).max(6) }), rules('setExhaustion'));
register('setConcentration', 'Sets what the character concentrates on, or null for nothing.', z.object({ on: z.string().min(1).nullable() }), rules('setConcentration'));
register('toggleGuidance', 'Guidance on or off.', none, () => rulesCommand('toggleGuidance', undefined));
register('keepConcentration', 'The concentration save was made: clears the pending save.', none, () => rulesCommand('keepConcentration', undefined));
register('dropConcentration', 'Concentration ends.', none, () => rulesCommand('dropConcentration', undefined));
register('setRollMode', 'Sets the manual roll mode: normal, adv2 (2d20), adv (3d20 where it applies), disadv.', z.object({ mode: rollMode }), rules('setRollMode'));
register('setMovementMode', 'On foot, on the boots, or on the mount.', z.object({ mode: movementMode }), rules('setMovementMode'));
register('setBootsMode', "Sets the ruling for the boots' flight; without `mode` it cycles.", z.object({ mode: bootsMode.optional() }), rules('setBootsMode'));
register('toggleEconomy', 'Marks or clears a turn token: action, bonus, reaction, sneakAttack.', z.object({ slot: z.enum(['action', 'bonus', 'reaction', 'sneakAttack']) }), rules('toggleEconomy'));
register('toggleEffect', 'Switches a timed effect on or off by hand (Shield, Resist ALL, Absorb, Death Ward, antitoxin).', z.object({ key: timedEffectKey }), rules('toggleEffect'));
register('setInspiration', 'Inspiration on or off; without `on` it toggles.', onOff, rules('setInspiration'));
register('setCloakOn', 'The Cloak of Displacement switch; without `on` it toggles.', onOff, rules('setCloakOn'));
register('setSneakAttackOn', 'Sneak Attack dice on damage rolls; without `on` it toggles.', onOff, rules('setSneakAttackOn'));
register(
  'setSneakAttackMode',
  "Sneak Attack control: 'auto' when the rules allow, 'apply' on the next damage roll whatever the rules say (with a rule warning), 'hold' for later.",
  z.object({ mode: z.enum(['auto', 'apply', 'hold']) }),
  rules('setSneakAttackMode'),
);
register('setCritNext', 'Treat the next damage roll as a critical hit; without `on` it toggles.', onOff, rules('setCritNext'));
register('setClockworkArmed', 'Arms the Clockwork Amulet for the next attack roll; without `on` it toggles.', onOff, rules('setClockworkArmed'));

// --- turn and rests -----------------------------------------------------------------------------

register('newTurn', "Start of the character's turn: tokens reset, one-turn effects end, the Cloak comes back on unless suppressed.", none, () => rulesCommand('newTurn', undefined));
register('shortRest', 'Short Rest.', none, () => rulesCommand('shortRest', undefined));
register('rechargeAt', 'Dawn or dusk: refills the pools that recharge then.', z.object({ when: z.enum(['dawn', 'dusk']) }), rules('rechargeAt'));
register(
  'longRest',
  'Long Rest (4-hour trance). `storeUnusedSlots` names the spells the unused slots go into the Ring as; without it the default top-up happens.',
  z.object({ storeUnusedSlots: z.array(ringEntry).optional() }).nullish(),
  (args) => rulesCommand('longRest', args ?? {}),
);

// --- the character ------------------------------------------------------------------------------

register(
  'applyLevel',
  'Applies a level (up or down). A level in the plan applies its row; a level outside it moves the hit dice and max HP by the one kind of hit die in use, or by `hitDie` when given.',
  z.object({ level: whole.min(1).max(20), hitDie: z.enum(['d6', 'd8', 'd10', 'd12']).optional() }),
  rules('applyLevel'),
);
register(
  'setPlanRow',
  'Adds a level to the level plan or replaces its row: class label, max HP, hit dice in total at that level, Sneak Attack dice and a description.',
  z.object({
    level: whole.min(1).max(20),
    classLabel: z.string(),
    hp: whole.min(1),
    hitDice: z.object({ d6: whole.min(0).optional(), d8: whole.min(0).optional(), d10: whole.min(0).optional(), d12: whole.min(0).optional() }),
    sneakDice: whole.min(0).optional(),
    description: z.string().optional(),
  }),
  rules('setPlanRow'),
);
register('removePlanRow', 'Takes one level out of the level plan.', z.object({ level: whole.min(1).max(20) }), rules('removePlanRow'));
register('clearPlan', 'Empties the level plan; the character keeps its level and everything it has.', none, () => rulesCommand('clearPlan', undefined));
register('setAbilityScore', 'Sets an ability score, 1 to 30 (above 20 with a rule warning). CON moves max HP.', z.object({ ability: abilityKey, score: whole.min(1).max(30) }), rules('setAbilityScore'));
register('setFightingStyle', 'Chooses the fighting style.', z.object({ style: z.enum(['blind-fighting', 'defense']) }), rules('setFightingStyle'));
register('setSneakDice', 'Sets the Sneak Attack dice by hand; null goes back to the plan.', z.object({ dice: whole.min(1).nullable() }), rules('setSneakDice'));
register('setSkillRank', 'Sets a skill to 0 (none), 1 (proficient) or 2 (Expertise); without `rank` it cycles.', z.object({ skill: skillKey, rank: profRank.optional() }), rules('setSkillRank'));
register('setToolRank', "Sets a tool's proficiency; without `rank` it cycles.", z.object({ toolId: id, rank: profRank.optional() }), rules('setToolRank'));
register('setSaveProficiency', 'Sets a saving throw proficiency; without `proficient` it toggles.', z.object({ ability: abilityKey, proficient: z.boolean().optional() }), rules('setSaveProficiency'));
register('setTranceTools', 'Sets the two floating proficiencies of the trance.', z.object({ tools: z.tuple([z.string(), z.string()]) }), rules('setTranceTools'));
register('setBodyWeight', 'Sets body weight without gear, in lb.', z.object({ lb: z.number().min(20).max(999) }), rules('setBodyWeight'));
register('setMountHp', "Sets the mount's hit points; without `hp`, back to its maximum.", z.object({ hp: z.number().min(0).optional() }), rules('setMountHp'));

// --- named actions, reactions, finished rolls ---------------------------------------------------

register('ravenQueenStep', 'Blessing of the Raven Queen: bonus action, 30 ft teleport, resistance to all damage until the start of the next turn.', none, () => rulesCommand('ravenQueenStep', undefined));
register('uncannyDodge', 'Uncanny Dodge: uses the reaction.', none, () => rulesCommand('uncannyDodge', undefined));
register('reactionAttack', 'Uses an attack row as a reaction (War Caster, Riposte / Brace); Riposte spends a superiority die.', z.object({ attackId: id }), rules('reactionAttack'));
register(
  'commitRoll',
  'Records a finished roll and applies what it used up (`roll.changes`, `damage.changes`).',
  z.object({ roll: rollResult.optional(), damage: damageResult.optional() }),
  (args) => rulesCommand('commitRoll', args as { roll?: RollResult; damage?: DamageResult }),
);

register(
  'recordRoll',
  'Records a roll that changes nothing on the character (loose dice, a follow-up, the mount) in the log.',
  z.object({ roll: z.object({ title: z.string().min(1), total: z.number(), detail: z.string(), tag: z.string() }) }),
  rules('recordRoll'),
);

register(
  'setRollBar',
  'The roll mode bar: dis, normal, adv, clockwork (the d20 counts as 10 on the next attack roll) or inspiration (spend it on the next roll).',
  z.object({ option: z.enum(['dis', 'normal', 'adv', 'clockwork', 'inspiration']) }),
  rules('setRollBar'),
);
register(
  'useFeature',
  "Uses a feature: Steady Aim, Cunning Action (option 'Dash', 'Disengage' or 'Hide'), or any feature from its own `activation` (cost, the pool it spends, the dice it heals or rolls). A feature without one marks the bonus action and spends the pool it provides. An empty pool is used anyway, with a rule warning.",
  z.object({ featureId: id, option: z.string().optional() }),
  rules('useFeature'),
);

// --- hand edits, rulings, campaign, the whole sheet ------------------------------------------------

const identityShape = characterSchema.shape.identity;
const identityPatch = identityShape
  .omit({ details: true, roleplay: true })
  .partial()
  .extend({ details: identityShape.shape.details.partial().optional(), roleplay: identityShape.shape.roleplay.partial().optional() });
const proficiencyList = z.enum(['languages', 'armor', 'weapons']);
const recharge = resourceSchema.shape.recharge;
const campaignField = z.enum(Object.keys(CAMPAIGN_FIELDS) as [keyof typeof CAMPAIGN_FIELDS, ...(keyof typeof CAMPAIGN_FIELDS)[]]);
const rulingId = z.enum(RULING_IDS as [(typeof RULING_IDS)[number], ...(typeof RULING_IDS)[number][]]);

register(
  'setHouseRule',
  'A house rule on or off: maxHpPerLevel (maximum hit die at every level). Max HP follows when it was the old rule\'s figure.',
  z.object({ id: z.literal('maxHpPerLevel'), on: z.boolean() }),
  rules('setHouseRule'),
);
register('resetMaxHp', 'Max HP back to what the active rule gives (clears a hand-set max HP).', none, () => rulesCommand('resetMaxHp', undefined));
register(
  'setRuling',
  'Sets one table ruling: true = the old sheet\'s behaviour (the default), false = the books. Stored with the character; see listRulings().',
  z.object({ id: rulingId, value: z.boolean() }),
  rules('setRuling'),
);
register('resetRulings', 'Every table ruling back to the default, and the house rules back on (max HP per level, standard boots flight).', none, () => rulesCommand('resetRulings', undefined));
register(
  'setDataFix',
  "A data change from the rules review on or off: T4 (longbow row: silvered arrows), T6 (pouch 2 lb, thieves' tools 1 lb), T12 (Rewarded background text), N2 (DM granted the extra proficiencies). Never on by default; see listDataFixes().",
  z.object({ id: z.enum(['T4', 'T6', 'T12', 'N2']), on: z.boolean() }),
  rules('setDataFix'),
);
register(
  'setSpeed',
  "Speed corrections: `walk` replaces the features' base walking speed (null = from the features), `bonus` adds feet, `text` is shown instead of the computed speed ('' = computed).",
  z.object({ walk: z.number().min(0).nullable().optional(), bonus: whole.optional(), text: z.string().optional() }),
  rules('setSpeed'),
);
register('setAcModifier', 'Sets the manual AC correction (added to AC).', z.object({ value: whole }), rules('setAcModifier'));
register('addAcModifier', 'Adds a named AC modifier (a ruling, a boon, an effect the sheet does not model); it is added to AC and listed in the breakdown.', z.object({ label: z.string(), value: whole }), rules('addAcModifier'));
register('updateAcModifier', 'Renames a named AC modifier or changes its value.', z.object({ id, label: z.string().optional(), value: whole.optional() }), rules('updateAcModifier'));
register('removeAcModifier', 'Removes a named AC modifier.', z.object({ id }), rules('removeAcModifier'));
register('addTool', 'Adds a tool proficiency (rank 1 by default; 2 = Expertise).', z.object({ name: z.string().min(1), rank: profRank.optional() }), rules('addTool'));
register('removeTool', 'Removes a tool from the proficiency list.', z.object({ toolId: id }), rules('removeTool'));
register('renameTool', 'Renames a tool on the proficiency list.', z.object({ toolId: id, name: z.string().min(1) }), rules('renameTool'));
register('addProficiency', 'Adds a language, armor or weapon proficiency.', z.object({ list: proficiencyList, value: z.string().min(1) }), rules('addProficiency'));
register('removeProficiency', 'Removes a language, armor or weapon proficiency.', z.object({ list: proficiencyList, value: z.string().min(1) }), rules('removeProficiency'));
register('setProficiencyList', 'Replaces the whole list of languages, armor or weapon proficiencies.', z.object({ list: proficiencyList, values: z.array(z.string()) }), rules('setProficiencyList'));
register(
  'updateIdentity',
  'Changes header texts (name, player, alignment, race, background, class label ...), the details box (age, height, eyes, skin, hair, bodyWeightLb) and the roleplay boxes. Only the fields given change.',
  z.object({ patch: identityPatch }),
  rules('updateIdentity'),
);
register(
  'setItemCharges',
  "Gives an item charges (a pool the item owns), changes them, or with max null removes them.",
  z.object({ itemId: id, max: z.number().min(0).nullable(), cur: z.number().min(0).optional(), recharge: recharge.optional() }),
  rules('setItemCharges'),
);
register('setRodSegment', 'Sets a campaign tracker segment: 0 unfound, 1 located, 2 secured; without `state` it cycles.', z.object({ index: whole.min(0).max(19), state: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional() }), rules('setRodSegment'));
register('setCampaignText', 'Sets a campaign text: acqRole, acqHq, ledger, sessionNotes or combatNotes.', z.object({ field: campaignField, text: z.string() }), rules('setCampaignText'));
register(
  'setCampaignTracker',
  'The campaign tracker as data: its title and segment names (the number of names is its size, up to 20). Creates one when the character has none; states are kept by position.',
  z.object({ title: z.string().optional(), segments: z.array(z.string()).min(1).max(20).optional() }),
  rules('setCampaignTracker'),
);
register('removeCampaignTracker', 'Takes the campaign tracker off the character.', none, () => rulesCommand('removeCampaignTracker', undefined));
register(
  'setCampaignLabel',
  "Renames a campaign text field (acqRole, acqHq, ledger, sessionNotes, combatNotes) or the section of the two short fields ('franchise'); '' puts the shipped label back.",
  z.object({ field: z.union([campaignField, z.literal('franchise')]), label: z.string() }),
  rules('setCampaignLabel'),
);
register('setCampaignFieldShown', 'Shows or hides a campaign text field on the panel; its text is kept.', z.object({ field: campaignField, shown: z.boolean() }), rules('setCampaignFieldShown'));
register('setDmRulings', 'Replaces the list of DM rulings to check, one per entry.', z.object({ rulings: z.array(z.string()) }), rules('setDmRulings'));
register(
  'importCharacter',
  "Replaces the character with an imported one (JSON text or object; this app's export or the old sheet's save). A bad file changes nothing and the refusal says why. Undoable.",
  z.object({ data: z.unknown() }),
  rules('importCharacter'),
);
register('resetCharacter', 'Resets the character to the defaults. Undoable.', none, () => rulesCommand('resetCharacter', undefined));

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
