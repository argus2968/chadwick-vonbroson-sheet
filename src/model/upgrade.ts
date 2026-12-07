/**
 * One-time upgrades of saved data. A save made before a default record existed gets it once, at
 * load; `settings.upgrades` records which upgrades ran, so a record the player deletes afterwards
 * does not come back. New characters (makeDefaultCharacter) are created with every upgrade marked.
 *
 * An upgrade only adds what is missing and never changes a record the player has.
 */
import { DEFAULT_PLAYBOOK } from './catalog/playbook';
import { SPELL_SCHOOL, withExtraAttacks } from './templates';
import type { Character } from './types';

export interface Upgrade {
  id: string;
  /** What it adds, for the log. */
  text: string;
  /** Returns the upgraded copy (never mutates its input). */
  apply(character: Character): Character;
}

export const UPGRADES: Upgrade[] = [
  {
    id: 'm3-weapon-attacks',
    text: 'Added the plain +1 Rapier attack and the melee Silvered Dagger attack.',
    apply(c) {
      // Rows only make sense for weapons he has; a row whose weapon is missing is not added.
      const has = (id: string) => c.items.some((i) => i.id === id);
      const attacks = withExtraAttacks(c.attacks).filter((a) => c.attacks.includes(a) || !a.weapon || has(a.weapon));
      return { ...c, attacks };
    },
  },
  {
    id: 'm3-spell-schools',
    text: 'Recorded the school of magic of the known spells.',
    apply(c) {
      return { ...c, spells: c.spells.map((s) => (s.school || !SPELL_SCHOOL[s.id] ? s : { ...s, school: SPELL_SCHOOL[s.id] })) };
    },
  },
  {
    id: 'm3-playbook',
    text: 'Added the 12 cards of the Solo Combat & Intrigue Playbook as editable records.',
    apply(c) {
      if (c.playbook) return c;
      return { ...c, playbook: JSON.parse(JSON.stringify(DEFAULT_PLAYBOOK)) as typeof DEFAULT_PLAYBOOK };
    },
  },
];

export const UPGRADE_IDS: string[] = UPGRADES.map((u) => u.id);

/** Applies every upgrade the save has not had yet. Returns the same object when nothing ran. */
export function upgradeCharacter(character: Character): { character: Character; applied: Upgrade[] } {
  const done = new Set(character.settings.upgrades ?? []);
  const todo = UPGRADES.filter((u) => !done.has(u.id));
  if (!todo.length) return { character, applied: [] };
  let c = character;
  for (const u of todo) c = u.apply(c);
  c = { ...c, settings: { ...c.settings, upgrades: [...(character.settings.upgrades ?? []), ...todo.map((u) => u.id)] } };
  return { character: c, applied: todo };
}
