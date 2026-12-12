/**
 * Small helpers shared by the roll stage's modules.
 */
import type { Character, ResourcePool, RollTag, SpecialKey } from '../../model/types';
import { poolMax } from '../../store/commands';
import { effectsOf } from '../derive/facts';
import type { Facts } from '../derive/facts';
import { TIMED_EFFECT_RULES } from '../derive/registry';
import type { RollChanges, RollContext } from '../types';

/** The five kinds of d20 roll the old sheet tells apart (its `kind`, plus `isolated` for the mount). */
export type RollKind = 'attack' | 'check' | 'save' | 'death-save' | 'mount';

export function rollKind(ctx: RollContext): RollKind {
  switch (ctx.kind) {
    case 'attack':
    case 'spell-attack':
      return 'attack';
    case 'save':
      return 'save';
    case 'death-save':
      return 'death-save';
    case 'mount-save':
    case 'mount-attack':
      return 'mount';
    default:
      return 'check'; // skills, tools, plain ability checks and initiative
  }
}

/**
 * Id of the pool that the item or feature with this `special` key provides, when that owner is
 * in effect (a feature always is; an item has to be worn). null when he has no such thing.
 */
export function poolOfSpecial(f: Facts, key: SpecialKey): string | null {
  for (const { effect, owner } of effectsOf(f, 'resource')) {
    if (owner.specials.includes(key) && f.character.resources.some((r) => r.id === effect.pool)) return effect.pool;
  }
  return null;
}

export function poolById(c: Character, id: string | null): ResourcePool | null {
  return id ? (c.resources.find((r) => r.id === id) ?? null) : null;
}

/** Uses left in a pool, 0 when there is no such pool. */
export function poolLeft(c: Character, id: string | null): number {
  return poolById(c, id)?.cur ?? 0;
}

export function poolMaximum(c: Character, id: string | null): number {
  const pool = poolById(c, id);
  return pool ? poolMax(c, pool) : 0;
}

/** Names of whatever gives advantage on rolls with this tag right now, in data order, each once. */
export function advantageSourceNames(f: Facts, tag: RollTag): string[] {
  const names: string[] = [];
  const push = (name: string) => {
    if (!names.includes(name)) names.push(name);
  };
  for (const { effect, owner } of effectsOf(f, 'advantage')) if (effect.on.includes(tag)) push(owner.name);
  // A timed effect's label is "Antitoxin (2d20↑ Poison)": its name is the part before the bracket.
  for (const key of f.timed) if (TIMED_EFFECT_RULES[key].advantageOn?.includes(tag)) push(TIMED_EFFECT_RULES[key].label.replace(/\s*\(.*$/, ''));
  return names;
}

/** The mount's short name, from its id: "pegasus" -> "Pegasus" (as in derive's speed text). */
export function mountLabel(c: Character): string {
  return (c.mount?.id ?? 'mount')
    .split('-')
    .map((s) => (s ? s[0]!.toUpperCase() + s.slice(1) : s))
    .join(' ');
}

/** First letters of each word, case kept: "Pass without Trace" -> "PwT". */
export function initials(label: string): string {
  return label
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('');
}

export const NO_ROLL_CHANGES: Readonly<RollChanges> = Object.freeze({
  inspiration: false,
  hidden: false,
  steadyAim: false,
  guidance: false,
  clockworkPool: null,
  marks: null,
  spend: [],
  deathSave: null,
});

export function noRollChanges(): RollChanges {
  return { ...NO_ROLL_CHANGES, spend: [] };
}
