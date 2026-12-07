/**
 * The numbers the sheet prints, as one labelled list, and the difference between two characters.
 * The rulings switches use it to say what a flip changes right now ("Walking speed 30 → 0"), the
 * levels panel to back its preview. Any character: labels come from the records.
 */
import { derive, rulingsOf } from '../../engine';
import type { Derived } from '../../engine/types';
import { ABILITY_KEYS } from '../../model/catalog/rules';
import type { Character } from '../../model/types';

export interface SheetNumber {
  key: string;
  label: string;
  value: string;
  /** Which ink the change prints in (src/ui/theme/territory.ts). */
  territory: 'heal' | 'arcane' | 'defence' | 'offence' | 'tempo' | null;
}

const ABILITY: Record<string, string> = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };
const sgn = (n: number) => (n >= 0 ? `+${n}` : String(n));
const dice = (v: { mode: string; dice: number } | null | undefined) => (!v ? '' : v.mode === 'normal' ? '' : v.mode === 'advantage' ? ` (${v.dice}d20 keep highest)` : ' (2d20 keep lowest)');

export function sheetNumbers(c: Character, d: Derived = derive(c, rulingsOf(c))): SheetNumber[] {
  const out: SheetNumber[] = [];
  const add = (key: string, label: string, value: string | number, territory: SheetNumber['territory'] = null) => out.push({ key, label, value: String(value), territory });
  add('ac', 'Armor class', d.ac.total.total, 'defence');
  add('ac-shield', 'Armor class with Shield', d.ac.withShieldSpell, 'defence');
  add('hp-max', 'Hit point maximum', d.hp.effectiveMax, 'heal');
  add('init', 'Initiative', `${sgn(d.initiative.bonus.total)}${dice(d.initiative.roll)}`, 'tempo');
  add('walk', 'Walking speed', `${d.movement.walk} ft`, 'tempo');
  add('fly', 'Flying speed', `${d.movement.fly} ft`, 'tempo');
  add('pp', 'Passive Perception', d.passives.perception.total);
  add('pi', 'Passive Insight', d.passives.insight.total);
  add('pinv', 'Passive Investigation', d.passives.investigation.total);
  add('dc', 'Spell save DC', d.spellcasting.saveDc.total, 'arcane');
  add('spell-atk', 'Spell attack', sgn(d.spellcasting.attackBonus.total), 'arcane');
  add('sneak', 'Sneak Attack dice', `${d.sneakAttack.dice}d6`, 'offence');
  add('pb', 'Proficiency bonus', sgn(d.proficiencyBonus));
  add('attune', 'Attuned items', `${d.attunement.count} of ${d.attunement.limit}`, 'arcane');
  add('load', 'Carried load', `${d.load.carried} of ${d.load.capacity} lb`);
  for (const k of ABILITY_KEYS) add(`save-${k}`, `${ABILITY[k]} save`, `${sgn(d.saves[k].bonus.total)}${dice(d.saves[k].roll)}`, 'defence');
  add('death', 'Death save', sgn(d.deathSave.bonus.total), 'heal');
  add('conc', 'Concentration save', `${sgn(d.concentrationSave.bonus.total)}${dice(d.concentrationSave.roll)}`, 'arcane');
  for (const s of Object.values(d.skills)) add(`skill-${s.skill}`, s.name, `${sgn(s.bonus.total)}${dice(s.roll)}`);
  for (const t of d.tools) add(`tool-${t.id}`, t.name, sgn(t.bonus.total));
  for (const a of d.attacks) add(`atk-${a.id}`, `${a.name} to hit`, a.toHit ? `${sgn(a.toHit.total)}${dice(a.roll)}` : `DC ${a.saveDc}`, 'offence');
  for (const a of d.attacks) add(`dmg-${a.id}`, `${a.name} damage`, a.damageLabel, 'offence');
  for (const r of d.resources) add(`pool-${r.id}`, `${r.name} uses`, `${r.cur} of ${r.max}`);
  add('cloak', 'Displacement', d.cloak.present ? (d.cloak.on ? 'working' : 'suppressed') : 'none', 'defence');
  add('resist', 'Resistances', d.resistances.map((r) => r.label).join(', ') || 'none', 'defence');
  return out;
}

export interface NumberChange extends SheetNumber {
  from: string;
}

/** The numbers that differ between two characters, in sheet order. */
export function numberChanges(before: Character, after: Character): NumberChange[] {
  const a = sheetNumbers(before);
  const b = new Map(sheetNumbers(after).map((n) => [n.key, n]));
  const out: NumberChange[] = [];
  for (const n of a) {
    const m = b.get(n.key);
    if (m && m.value !== n.value) out.push({ ...m, from: n.value });
  }
  return out;
}
