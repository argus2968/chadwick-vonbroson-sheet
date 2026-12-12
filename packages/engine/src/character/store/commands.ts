/**
 * Command framework and the generic (rule-free) commands.
 *
 * A command is a named function that edits a draft of the Character and returns one readable
 * line for the log. The store runs it through immer, keeps the patches for undo/redo and
 * appends the log line. Rules commands (damage, rests, casting, new turn, level-up) are built
 * with the same `defineCommand` in the engine stage; see RulesCommands in src/engine/types.ts.
 */
import { current, isDraft } from 'immer';
import type { Draft } from 'immer';
import { characterSchema } from '../model/schema';
import { proficiencyBonus } from '../model/catalog/rules';
import { isInContainer, isSlot, itemById, locationLabel, sameLoc } from '../model/inventory';
import type {
  AttackEntry,
  Character,
  Feature,
  Item,
  ItemLoc,
  JournalEntry,
  LogKind,
  Mount,
  Place,
  PlaybookCard,
  ResourcePool,
  SlotId,
  Spell,
} from '../model/types';

export interface CommandContext {
  /** Milliseconds since the epoch. */
  now: number;
  /** Returns a float in [0, 1). All dice go through this so tests and replays can fix them. */
  rng: () => number;
}

/**
 * Dice a command threw (a potion, Second Wind, a hit die), for the roll dock: title, total,
 * breakdown and tag like every other roll. The same fields as the roll stage's `SimpleRoll`.
 */
export interface CommandRoll {
  kind: 'healing' | 'hit-die' | 'dice';
  title: string;
  total: number;
  /** Breakdown text without markup: "2d4[4+4] + 2 → HP 50/70". */
  detail: string;
  tag: string;
  tone: 'crit' | 'fail' | 'info' | '';
  rolls: { label: string; sides: number; rolls: number[]; total: number }[];
}

/**
 * Something a command did that bends the active rules (docs/ARCHITECTURE.md, "Guardrails warn,
 * they never block"). The change is made; the warning says what it bends, for the UI to show
 * without interrupting and for a remote caller to read in the command result.
 */
export interface RuleWarning {
  /** Stable key of the rule that is bent, e.g. 'sneak-attack-not-eligible'. */
  code: string;
  /** One plain sentence: what was done and what the rules say. */
  text: string;
  /** Book reference, when there is one, e.g. 'PHB p. 96'. */
  source?: string;
  /** The record the warning is about, when there is one. */
  recordId?: string;
  /** Stable key of this bend on this record (src/engine/warnings.ts). Absent on warnings a command writes itself. */
  id?: string;
  /** 'warning' (bends a rule) or 'info' (a hand-set number that differs from the rules). Absent = 'warning'. */
  severity?: 'warning' | 'info';
}

export interface CommandOutcome {
  /** Log line. null = the change is not worth a log line (it still happens and can be undone). */
  text: string | null;
  kind?: LogKind;
  /** Set by commands that roll dice; `dispatch` hands it back to the caller. */
  roll?: CommandRoll;
  /** Rules the command bent; `dispatch` hands them back to the caller. */
  warnings?: RuleWarning[];
}

export interface Command {
  name: string;
  kind: LogKind;
  run(draft: Draft<Character>, ctx: CommandContext): string | CommandOutcome | void;
}

/** Thrown by a command to refuse an action; the store leaves the state untouched. */
export class CommandError extends Error {}

export function defineCommand<A = void>(
  name: string,
  kind: LogKind,
  fn: (draft: Draft<Character>, args: A, ctx: CommandContext) => string | CommandOutcome | void,
): (args: A) => Command {
  return (args: A) => ({ name, kind, run: (draft, ctx) => fn(draft, args, ctx) });
}

// --- helpers ----------------------------------------------------------------------------------

function needItem(c: Draft<Character>, id: string): Draft<Item> {
  const item = c.items.find((i) => i.id === id);
  if (!item) throw new CommandError(`No item with id "${id}".`);
  return item;
}

function needPool(c: Draft<Character>, id: string): Draft<ResourcePool> {
  const pool = c.resources.find((r) => r.id === id);
  if (!pool) throw new CommandError(`No resource pool with id "${id}".`);
  return pool;
}

/** Current maximum of a pool ('pb' = proficiency bonus at the character's level). */
export function poolMax(c: Pick<Character, 'level'>, pool: Pick<ResourcePool, 'max'>): number {
  return pool.max === 'pb' ? proficiencyBonus(c.level) : pool.max;
}

function uniqueItemId(c: Draft<Character>, base: string): string {
  let id = base;
  let n = 2;
  while (c.items.some((i) => i.id === id)) id = `${base}~${n++}`;
  return id;
}

/** Slots that hold exactly one thing. Putting a second thing there moves the first to "carried". */
const SINGLE_SLOTS: SlotId[] = ['main-hand', 'off-hand', 'armor', 'cloak', 'feet'];

/** Two stacks that can merge: the same thing in every way that matters. */
export function stackable(a: Item, b: Item): boolean {
  return (
    a.name === b.name &&
    a.kind === b.kind &&
    a.weight === b.weight &&
    a.ck === b.ck &&
    a.note === b.note &&
    !a.container &&
    !b.container &&
    !a.storage &&
    !b.storage &&
    JSON.stringify(a.effects) === JSON.stringify(b.effects)
  );
}

function qtyLabel(qty: number, name: string): string {
  return qty === 1 ? name : `${qty} × ${name}`;
}

// --- items ------------------------------------------------------------------------------------

export interface MoveItemArgs {
  id: string;
  to: ItemLoc;
  /** How many of the stack to move. Omit to move all of it. */
  qty?: number;
}

/**
 * Moves an item, or part of a stack, to another location.
 * - a part of a stack becomes its own stack at the destination (or joins an equal one there);
 * - a single-occupancy slot takes one unit, and its previous occupant goes to "carried";
 * - a container cannot go inside itself or inside something that is inside it.
 */
export const moveItem = defineCommand<MoveItemArgs>('moveItem', 'item', (c, { id, to, qty }) => {
  const item = needItem(c, id);
  const from = locationLabel(c as Character, item.loc);
  if (sameLoc(item.loc, to)) return;

  if (isInContainer(to)) {
    const target = itemById(c as Character, to.container);
    if (!target?.container) throw new CommandError('That is not a container.');
    let cursor: Item | undefined = target;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      if (cursor.id === item.id) throw new CommandError('A container cannot go inside itself.');
      seen.add(cursor.id);
      cursor = isInContainer(cursor.loc) ? itemById(c as Character, cursor.loc.container) : undefined;
    }
  }
  if ('stash' in to && !c.places.some((p) => p.id === to.stash)) throw new CommandError('No such place.');

  const single = isSlot(to) && SINGLE_SLOTS.includes(to.slot);
  let count = qty == null ? item.qty : Math.floor(qty);
  if (single) count = Math.min(count, 1);
  if (!(count >= 1) || count > item.qty) throw new CommandError(`Cannot move ${qty} of ${item.qty}.`);

  let displaced = '';
  if (single) {
    for (const other of c.items) {
      if (other.id !== item.id && sameLoc(other.loc, to)) {
        other.loc = { carried: true };
        displaced += ` ${other.name} moved to Carried.`;
      }
    }
  }

  const dest = locationLabel(c as Character, to);
  const mergeInto = single ? undefined : c.items.find((o) => o.id !== item.id && sameLoc(o.loc, to) && stackable(o as Item, item as Item));

  if (count === item.qty) {
    if (mergeInto) {
      mergeInto.qty += count;
      c.items.splice(c.items.indexOf(item), 1);
    } else item.loc = to;
  } else {
    item.qty -= count;
    if (mergeInto) mergeInto.qty += count;
    else {
      const part = JSON.parse(JSON.stringify(item)) as Item;
      part.id = uniqueItemId(c, item.id.replace(/~\d+$/, ''));
      part.qty = count;
      part.loc = to;
      c.items.splice(c.items.indexOf(item) + 1, 0, part);
    }
  }
  return `Moved ${qtyLabel(count, item.name)}: ${from} → ${dest}.${displaced}`;
});

export const setItemQty = defineCommand<{ id: string; qty: number }>('setItemQty', 'item', (c, { id, qty }) => {
  const item = needItem(c, id);
  const next = Math.max(0, Math.floor(qty));
  if (next === item.qty) return;
  const before = item.qty;
  item.qty = next;
  return `${item.name}: ${before} → ${next}.`;
});

export const addItem = defineCommand<{ item: Item }>('addItem', 'item', (c, { item }) => {
  const copy = JSON.parse(JSON.stringify(item)) as Item;
  copy.id = uniqueItemId(c, copy.id || 'item');
  c.items.push(copy);
  return `Added ${qtyLabel(copy.qty, copy.name)} (${locationLabel(c as Character, copy.loc)}).`;
});

/** Changes fields of one item. `id` and `loc` are not changed here (use moveItem). */
export const updateItem = defineCommand<{ id: string; patch: Partial<Omit<Item, 'id' | 'loc'>> }>(
  'updateItem',
  'edit',
  (c, { id, patch }) => {
    const item = needItem(c, id);
    Object.assign(item, JSON.parse(JSON.stringify(patch)));
    return `Edited ${item.name}.`;
  },
);

/** Removes an item. Anything inside it is left unplaced rather than deleted. */
export const removeItem = defineCommand<{ id: string }>('removeItem', 'item', (c, { id }) => {
  const item = needItem(c, id);
  let spilled = 0;
  for (const other of c.items) {
    if (isInContainer(other.loc) && other.loc.container === id) {
      other.loc = { unplaced: true };
      spilled++;
    }
  }
  c.items.splice(c.items.indexOf(item), 1);
  return `Removed ${qtyLabel(item.qty, item.name)}.${spilled ? ` ${spilled} thing(s) that were inside are now not placed.` : ''}`;
});

export const setAttuned = defineCommand<{ id: string; attuned: boolean }>('setAttuned', 'item', (c, { id, attuned }) => {
  const item = needItem(c, id);
  if (!item.attunement) item.attunement = { required: true, attuned };
  else if (item.attunement.attuned === attuned) return;
  else item.attunement.attuned = attuned;
  return `${item.name}: ${attuned ? 'attuned' : 'attunement ended'}.`;
});

// --- features, spells, attacks ----------------------------------------------------------------

/**
 * Add, update and remove for one list of records. `list(c)` returns the array to edit (creating it
 * when the character has none yet); `nameOf` gives the record's name for the log line.
 * Command names are `add:<key>`, `update:<key>`, `remove:<key>`.
 */
function recordListCommands<T extends { id: string }>(
  key: string,
  label: string,
  list: (c: Draft<Character>) => T[],
  nameOf: (row: T) => string = (row) => String((row as { name?: unknown }).name ?? (row as { title?: unknown }).title ?? row.id),
  onRemove?: (c: Draft<Character>, row: T) => string,
) {
  const find = (c: Draft<Character>, id: string): T => {
    const row = list(c).find((r) => r.id === id);
    if (!row) throw new CommandError(`No ${label} with id "${id}".`);
    return row;
  };
  return {
    add: defineCommand<{ value: T; index?: number }>(`add:${key}`, 'edit', (c, { value, index }) => {
      const copy = JSON.parse(JSON.stringify(value)) as T;
      let id = copy.id || label;
      let n = 2;
      while (list(c).some((r) => r.id === id)) id = `${copy.id || label}-${n++}`;
      copy.id = id;
      if (index == null) list(c).push(copy);
      else list(c).splice(index, 0, copy);
      return `Added ${label}: ${nameOf(copy)}.`;
    }),
    update: defineCommand<{ id: string; patch: Partial<Omit<T, 'id'>> }>(`update:${key}`, 'edit', (c, { id, patch }) => {
      const row = find(c, id);
      const before = JSON.stringify(row);
      Object.assign(row, JSON.parse(JSON.stringify(patch)));
      if (JSON.stringify(row) === before) return;
      return `Edited ${label}: ${nameOf(row)}.`;
    }),
    remove: defineCommand<{ id: string }>(`remove:${key}`, 'edit', (c, { id }) => {
      const row = find(c, id);
      list(c).splice(list(c).indexOf(row), 1);
      const extra = onRemove ? onRemove(c, row) : '';
      return `Removed ${label}: ${nameOf(row)}.${extra}`;
    }),
  };
}

function listCommands<T extends { id: string; name: string }>(key: 'features' | 'spells' | 'attacks', label: string) {
  return recordListCommands<T>(key, label, (c) => c[key] as unknown as T[]);
}

/** Removing a feature also removes the pools it owns (Lucky's points go with the Lucky feat), in the same undo step. */
const featureCommands = recordListCommands<Feature>('features', 'feature', (c) => c.features as Feature[], undefined, (c, feature) => {
  const owned = c.resources.filter((r) => r.owner?.kind === 'feature' && r.owner.id === feature.id);
  if (!owned.length) return '';
  const gone = new Set(owned.map((r) => r.id));
  c.resources = c.resources.filter((r) => !gone.has(r.id));
  for (const owner of [...c.features, ...c.items]) owner.effects = owner.effects.filter((e) => !(e.type === 'resource' && gone.has(e.pool)));
  return ` Its ${owned.length === 1 ? 'pool' : 'pools'} went with it: ${owned.map((r) => r.name).join(', ')}.`;
});
export const addFeature = featureCommands.add;
export const updateFeature = featureCommands.update;
export const removeFeature = featureCommands.remove;

const spellCommands = listCommands<Spell>('spells', 'spell');
export const addSpell = spellCommands.add;
export const updateSpell = spellCommands.update;
export const removeSpell = spellCommands.remove;

const attackCommands = listCommands<AttackEntry>('attacks', 'attack');
export const addAttack = attackCommands.add;
export const updateAttack = attackCommands.update;
export const removeAttack = attackCommands.remove;

/** Resource pools. Removing a pool also removes the `resource` effects that point at it. */
const poolCommands = recordListCommands<ResourcePool>('resources', 'pool', (c) => c.resources as ResourcePool[], undefined, (c, pool) => {
  for (const owner of [...c.features, ...c.items]) owner.effects = owner.effects.filter((e) => !(e.type === 'resource' && e.pool === pool.id));
  return '';
});
export const addPool = poolCommands.add;
export const updatePool = poolCommands.update;
export const removePool = poolCommands.remove;

/** The play guide's cards (Character.playbook). */
const playbookCommands = recordListCommands<PlaybookCard>('playbook', 'card', (c) => (c.playbook ??= []) as PlaybookCard[]);
export const addPlaybookCard = playbookCommands.add;
export const updatePlaybookCard = playbookCommands.update;
export const removePlaybookCard = playbookCommands.remove;

/** Journal entries of the campaign. */
const journalCommands = recordListCommands<JournalEntry>('journal', 'journal entry', (c) => c.campaign.journal as JournalEntry[], (e) => e.title || 'untitled');
export const addJournalEntry = journalCommands.add;
export const updateJournalEntry = journalCommands.update;
export const removeJournalEntry = journalCommands.remove;

/** Places off his person where items can be left. Removing one leaves what was there unplaced. */
const placeCommands = recordListCommands<Place>('places', 'place', (c) => c.places as Place[], undefined, (c, place) => {
  let n = 0;
  for (const item of c.items) {
    if ('stash' in item.loc && item.loc.stash === place.id) {
      item.loc = { unplaced: true };
      n++;
    }
  }
  return n ? ` ${n} thing(s) that were there are now not placed.` : '';
});
export const addPlace = placeCommands.add;
export const updatePlace = placeCommands.update;
export const removePlace = placeCommands.remove;

// --- resources --------------------------------------------------------------------------------

export const spendResource = defineCommand<{ id: string; amount?: number }>('spendResource', 'spend', (c, { id, amount = 1 }) => {
  const pool = needPool(c, id);
  if (pool.cur < amount) throw new CommandError(`${pool.name}: ${pool.cur} left, cannot spend ${amount}.`);
  pool.cur -= amount;
  return `${pool.name}: spent ${amount} (${pool.cur}/${poolMax(c, pool)} left).`;
});

/** Restores `amount` uses, or all of them when `amount` is omitted. Never above the maximum. */
export const restoreResource = defineCommand<{ id: string; amount?: number }>('restoreResource', 'restore', (c, { id, amount }) => {
  const pool = needPool(c, id);
  const max = poolMax(c, pool);
  const next = amount == null ? max : Math.min(max, pool.cur + amount);
  if (next === pool.cur) return;
  pool.cur = next;
  return `${pool.name}: ${pool.cur}/${max}.`;
});

/**
 * Sets a pool to an exact value (clicking a pip, or typing a number). A value above the maximum is
 * kept: it bends the rules, so the registry reports a rule warning instead of refusing it.
 */
export const setResource = defineCommand<{ id: string; cur: number }>('setResource', 'spend', (c, { id, cur }) => {
  const pool = needPool(c, id);
  const max = poolMax(c, pool);
  const next = Math.max(0, Math.floor(cur));
  if (next === pool.cur) return;
  const kind: LogKind = next < pool.cur ? 'spend' : 'restore';
  pool.cur = next;
  return { text: `${pool.name}: ${pool.cur}/${max}.`, kind };
});

// --- any other field --------------------------------------------------------------------------

export interface SetFieldArgs {
  /** Path from the Character root, e.g. ['identity', 'roleplay', 'bonds'] or ['campaign', 'rodSegments', 2]. */
  path: (string | number)[];
  value: unknown;
  /** Log line. Defaults to "Edited <path>". */
  text?: string;
}

const PROTECTED_ROOTS = new Set(['schemaVersion', 'log', 'items', 'features', 'spells', 'attacks', 'resources', 'places', 'playbook', 'mount', 'classes', 'progression']);

/**
 * Sets one plain field by path. For text boxes, toggles and numbers that carry no rules.
 * Lists of records have their own commands above, so this refuses to replace them wholesale.
 */
export const setField = defineCommand<SetFieldArgs>('setField', 'edit', (c, { path, value, text }) => {
  if (!path.length) throw new CommandError('Empty path.');
  if (path.length === 1 && PROTECTED_ROOTS.has(String(path[0]))) throw new CommandError(`Use a dedicated command for "${path[0]}".`);
  let node: Record<string | number, unknown> = c as unknown as Record<string | number, unknown>;
  for (const key of path.slice(0, -1)) {
    const next = node[key];
    if (next == null || typeof next !== 'object') throw new CommandError(`No such field: ${path.join('.')}`);
    node = next as Record<string | number, unknown>;
  }
  const last = path[path.length - 1]!;
  if (JSON.stringify(node[last]) === JSON.stringify(value)) return;
  node[last] = value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  // The value carries no schema of its own, so the whole Character is checked: a value of the
  // wrong shape is refused here instead of being saved and losing the game at the next load.
  const check = characterSchema.safeParse(isDraft(c) ? current(c) : c);
  if (!check.success) {
    const issue = check.error.issues[0];
    throw new CommandError(`${path.join('.')}: ${issue ? `${issue.path.join('.') || '(root)'}: ${issue.message}` : 'not valid'}. Nothing changed.`);
  }
  return text ?? `Edited ${path.join('.')}.`;
});

// --- the mount or companion -------------------------------------------------------------------

/** Gives the character a mount (or replaces the one he has). */
export const addMount = defineCommand<{ mount: Mount }>('addMount', 'edit', (c, { mount }) => {
  const had = c.mount?.name ?? null;
  c.mount = JSON.parse(JSON.stringify(mount)) as Draft<Mount>;
  return had ? `Mount: ${had} replaced by ${mount.name}.` : `Mount added: ${mount.name}.`;
});

/** Changes fields of the mount (not its id). */
export const updateMount = defineCommand<{ patch: Partial<Omit<Mount, 'id'>> }>('updateMount', 'edit', (c, { patch }) => {
  if (!c.mount) throw new CommandError('There is no mount on the sheet (addMount adds one).');
  const before = JSON.stringify(c.mount);
  Object.assign(c.mount, JSON.parse(JSON.stringify(patch)));
  if (c.mount.hp > c.mount.maxHp) c.mount.hp = c.mount.maxHp;
  if (JSON.stringify(c.mount) === before) return;
  return `${c.mount.name}: edited.`;
});

/** Removes the mount: he gets off it first, and nothing on the sheet points at it any more. */
export const removeMount = defineCommand('removeMount', 'edit', (c) => {
  if (!c.mount) return;
  const name = c.mount.name;
  c.mount = null;
  if (c.movement.mode === 'mount') c.movement.mode = 'foot';
  c.combat.selfStates = c.combat.selfStates.filter((s) => s !== 'mounted');
  return `Mount removed: ${name}.`;
});
