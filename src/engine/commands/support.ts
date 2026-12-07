/**
 * Helpers shared by the rules commands. Nothing here is a rule of its own.
 *
 * A command runs on an immer draft. To read derived numbers inside one, `viewOf` takes a plain
 * snapshot of the draft (`current`) and runs the same `derive` the screens use, so a command and
 * the screen can never disagree about effective max HP, the Cloak or a proficiency bonus.
 */
import { current, isDraft, produce } from 'immer';
import type { Draft } from 'immer';
import { isInContainer, isStashed, itemById, storedSpellLevels } from '../../model/inventory';
import type {
  ActionCost,
  Character,
  Duration,
  Effect,
  Item,
  LogKind,
  ResourcePool,
  SpecialKey,
  TimedEffect,
  TimedEffectKey,
} from '../../model/types';
import { CommandError, poolMax } from '../../store/commands';
import type { Command, CommandContext, CommandRoll, RuleWarning } from '../../store/commands';
import { derive, slotLevelOfPool } from '../derive';
import { TIMED_EFFECT_RULES } from '../derive/registry';
import type { Rulings } from '../rulings';
import type { Derived } from '../types';

export type Sheet = Draft<Character>;

/** A plain copy of the draft as it is right now (or the value itself when it is not a draft). */
export function snapshot(c: Sheet | Character): Character {
  return isDraft(c) ? (current(c) as Character) : (c as Character);
}

/** Derived numbers for the draft as it is right now. */
export function viewOf(c: Sheet | Character, rulings: Rulings): Derived {
  return derive(snapshot(c), rulings);
}

/** Refuses the action: the store leaves the state untouched and reports the message. */
export function refuse(message: string): never {
  throw new CommandError(message);
}

/** The old sheet's `parseInt(value, 10) || fallback` for a number that came from a text box. */
export function wholeNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'string' ? parseInt(value, 10) : Math.trunc(Number(value));
  return Number.isFinite(n) && n !== 0 ? n : fallback;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Chip labels of the old sheet carry HTML entities ("Dark/Fog &gt;10'"); log lines are plain text. */
export function plain(label: string): string {
  return label.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
}

// --- items, owners, pools -------------------------------------------------------------------------

export function needItem(c: Sheet, id: string): Draft<Item> {
  const item = c.items.find((i) => i.id === id);
  if (!item) refuse(`No item with id "${id}".`);
  return item;
}

export interface Owner {
  kind: 'feature' | 'item';
  id: string;
  name: string;
  effects: readonly Effect[];
}

/** Features, then items, that carry this `special` key (whether or not the item is worn). */
export function ownersWithSpecial(c: Sheet | Character, key: SpecialKey): Owner[] {
  const carries = (effects: readonly Effect[]) => effects.some((e) => e.type === 'special' && e.key === key);
  const out: Owner[] = [];
  for (const f of c.features) if (carries(f.effects)) out.push({ kind: 'feature', id: f.id, name: f.name, effects: f.effects });
  for (const i of c.items) if (carries(i.effects)) out.push({ kind: 'item', id: i.id, name: i.name, effects: i.effects });
  return out;
}

/** The pool an owner provides: named by its `resource` effect, else the pool that lists it as owner. */
export function poolOfOwner(c: Sheet, owner: Pick<Owner, 'id' | 'effects'>): Draft<ResourcePool> | null {
  const ids = owner.effects.flatMap((e) => (e.type === 'resource' ? [e.pool] : []));
  return c.resources.find((r) => ids.includes(r.id)) ?? c.resources.find((r) => r.owner.id === owner.id) ?? null;
}

/** The pool of the feature or item with this `special` key, when he has one. */
export function poolOfSpecial(c: Sheet, key: SpecialKey): Draft<ResourcePool> | null {
  for (const owner of ownersWithSpecial(c, key)) {
    const pool = poolOfOwner(c, owner);
    if (pool) return pool;
  }
  return null;
}

export function maxOf(c: Sheet | Character, pool: Pick<ResourcePool, 'max'>): number {
  return poolMax(c, pool);
}

/** Spell slot pools with their slot level, lowest level first. */
export function slotPools(c: Sheet): { pool: Draft<ResourcePool>; level: number }[] {
  const out: { pool: Draft<ResourcePool>; level: number }[] = [];
  for (const pool of c.resources) {
    const level = slotLevelOfPool(pool);
    if (level != null) out.push({ pool, level });
  }
  return out.sort((a, b) => a.level - b.level);
}

/** The item that stores spells (the Ring of Spell Storing): the one named, else the first there is. */
export function storageItem(c: Sheet, itemId?: string): Draft<Item> | null {
  if (itemId) {
    const item = c.items.find((i) => i.id === itemId);
    return item?.storage ? item : null;
  }
  return c.items.find((i) => i.storage) ?? null;
}

export function storedLevels(item: Draft<Item> | Item): number {
  return storedSpellLevels(item as Item);
}

// --- timed effects --------------------------------------------------------------------------------

/** Ids follow the legacy migration ("fx-shield-spell"), so a migrated and a fresh effect are the same record. */
export const effectId = (key: TimedEffectKey): string => `fx-${key}`;

export function hasEffect(c: Sheet | Character, key: TimedEffectKey): boolean {
  return c.combat.effects.some((e) => e.key === key);
}

/** Starts a timed effect, or restarts it when it is already running. */
export function startEffect(c: Sheet, key: TimedEffectKey, sourceId: string | null, duration: Duration): void {
  const fresh: TimedEffect = { id: effectId(key), key, sourceId, duration: { ...duration } };
  const at = c.combat.effects.findIndex((e) => e.key === key);
  if (at >= 0) c.combat.effects[at] = fresh;
  else c.combat.effects.push(fresh);
}

/** Ends every timed effect the test picks. Returns how many ended. */
export function endEffects(c: Sheet, test: (effect: TimedEffect) => boolean): number {
  const before = c.combat.effects.length;
  c.combat.effects = c.combat.effects.filter((e) => !test(e as TimedEffect));
  return before - c.combat.effects.length;
}

/** "Resist ALL": the three keys the old sheet kept in one flag. */
export const isResistAll = (key: TimedEffectKey): boolean => TIMED_EFFECT_RULES[key].resistance === 'all';

// --- turn economy, hit points ---------------------------------------------------------------------

/** Marks what an action cost uses up this turn. 'long', 'free', 'object' and 'none' mark nothing. */
export function markEconomy(c: Sheet, cost: ActionCost | 'long' | null | undefined): void {
  if (cost === 'action') c.combat.economy.action = true;
  else if (cost === 'bonus') c.combat.economy.bonus = true;
  else if (cost === 'reaction') c.combat.economy.reaction = true;
}

/** Adds hit points up to the effective maximum (legacy 4278, 3624, 3834, 4293, 4310). */
export function healBy(c: Sheet, amount: number, effectiveMax: number, rulings: Rulings): void {
  c.vitals.hp = Math.min(effectiveMax, c.vitals.hp + amount);
  if (!rulings.healingKeepsDeathSavePips && amount > 0 && c.vitals.hp > 0) c.vitals.deathSaves = { successes: 0, failures: 0 };
}

/** Ends concentration and closes the alert of the save that was pending for it (its DC stays, legacy 4285). */
export function endConcentration(c: Sheet): void {
  c.combat.concentration = null;
  dismissConcentrationCheck(c);
}

/** Closes the concentration alert. The DC stays for the next concentration save until damage sets a new one (legacy `pendingConcDc`, 4252 and 4273). */
export function dismissConcentrationCheck(c: Sheet): void {
  const check = c.combat.concentrationCheck;
  if (check && !check.dismissed) check.dismissed = true;
}

// --- texts ----------------------------------------------------------------------------------------

/** One roll as one line, the old "[ROLL]" receipt without its frame: "Second Wind (BA): 10 (1d10[9] + 1 → HP 50/70 · HEAL)". */
export function rollLine(roll: Pick<CommandRoll, 'title' | 'total' | 'detail' | 'tag'>): string {
  return `${roll.title}: ${roll.total} (${roll.detail}${roll.tag ? ` · ${roll.tag}` : ''})`;
}

/** "2d4[4+4]". */
export function diceGroupText(group: { sides: number; rolls: number[] }): string {
  return `${group.rolls.length}d${group.sides}[${group.rolls.join('+')}]`;
}

const COST_TEXT: Record<ActionCost, string> = {
  action: '1 action',
  bonus: '1 bonus action',
  reaction: '1 reaction',
  object: 'object interaction',
  free: 'free',
  none: '',
};

export function costText(cost: ActionCost): string {
  return COST_TEXT[cost];
}

/**
 * What getting at an item costs when it is not on him: " · Bag of Holding (Campaign): 1 action to
 * take out" (DMG p. 153), or a note that it is stashed somewhere else. '' when it is on him.
 */
export function retrievalNote(c: Sheet | Character, item: Pick<Item, 'loc'>): string {
  if (isInContainer(item.loc)) {
    const container = itemById(c as Character, item.loc.container);
    const cost = container?.container ? costText(container.container.retrieveCost) : '';
    return ` · ${container?.name ?? 'Container'}${cost ? `: ${cost} to take out` : ''}`;
  }
  if (isStashed(item.loc)) {
    const stash = item.loc.stash;
    return ` · kept at ${c.places.find((p) => p.id === stash)?.name ?? 'a stash'}, not on him`;
  }
  return '';
}

// --- running a command without the store ----------------------------------------------------------

export type ApplyResult =
  | { ok: true; character: Character; text: string | null; kind: LogKind; roll: CommandRoll | null; warnings?: RuleWarning[] }
  | { ok: false; error: string };

/**
 * Runs one command on a Character and returns the new Character, with no store, no log line and
 * no saving: for tests, replays and a server-side caller. The input is not changed.
 */
export function applyCommand(character: Character, command: Command, ctx: CommandContext): ApplyResult {
  const out: { text: string | null; kind: LogKind; roll: CommandRoll | null; warnings?: RuleWarning[] } = { text: null, kind: command.kind, roll: null };
  try {
    const next = produce(character, (draft) => {
      const res = command.run(draft, ctx);
      if (typeof res === 'string') out.text = res;
      else if (res) {
        out.text = res.text;
        if (res.kind) out.kind = res.kind;
        if (res.roll) out.roll = res.roll;
        if (res.warnings?.length) out.warnings = res.warnings;
      }
    });
    return { ok: true, character: next, ...out };
  } catch (e) {
    if (e instanceof CommandError) return { ok: false, error: e.message };
    return { ok: false, error: `${command.name} failed: ${e instanceof Error ? e.message : String(e)}. Nothing changed.` };
  }
}
