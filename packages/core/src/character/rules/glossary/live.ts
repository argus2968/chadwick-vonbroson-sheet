/**
 * The live numbers the rules texts print, read once from (character, derived).
 *
 * The old sheet's glossary took them from `computeDerived` and recomputed a few inline with
 * constants (legacy/index.html 1859-1873: the rapier's +1, the armor's 14, Expertise on Stealth).
 * Here every one of them comes from derive or from the character's own records:
 * - `v` is the engine's LegacyDerivedView, the old `der` fields computed from Derived;
 * - totals that derive owns (saves, tools, death saves, the Shield spell's AC) are read from it;
 * - a number that belongs to one item (magic bonus, damage die, armor base) is read from the item
 *   whose `ck` names the entry.
 *
 * One thing is kept as the old sheet printed it, behind Rulings.rulesTextAssumesSkillRanks: the
 * skill ranks its texts wrote in (see `assumedRanks` below).
 */
import { SPECIAL_RULES, rulingsOf, averageOfTerms, buildFacts, diceText, effectsOf, signed, toLegacyDerivedView } from '../../engine';
import type { Derived, LegacyDerivedView, RollVerdict, Rulings } from '../../engine';
import { ABILITY_KEYS } from '../../model/catalog/rules';
import { ITEM_TEMPLATE_BY_ID } from '../../model/templates';
import type { AbilityKey, AttackProfile, Character, Item, ProfRank, RollTag, SkillKey, SpecialKey } from '../../model/types';

/** One rules text: the shape of the old sheet's glossary entries. `plain` and `raw` are markup (src/rules/richtext.ts). */
export interface GlossaryEntry {
  title: string;
  /** Source line under the title. The old tooltip showed "2014 RAW" when it was empty. */
  tag: string;
  /** The main text. */
  plain: string;
  /** The stricter rules note, shown in the inset block. */
  raw: string;
}

/** A weapon's numbers as the texts print them. */
export interface WeaponNumbers {
  /** Ability modifier + proficiency bonus + magic bonus. */
  hit: number;
  /** Ability modifier + magic bonus, the flat part of its damage. */
  flat: number;
  /** Its damage dice: "1d8". */
  dice: string;
  /** Average of those dice. */
  average: number;
}

export interface PoolNumbers {
  cur: number;
  max: number;
}

export interface Live {
  c: Character;
  d: Derived;
  /** The old sheet's `der` fields under their old names (engine `toLegacyDerivedView`). */
  v: LegacyDerivedView;
  /** Cantrip tier, 1 to 4. */
  t: number;
  /** Sneak Attack dice. */
  sa: number;
  /** The weapon behind the 'rapier-plus-1' entry, and the old texts' `rapHit` ("+8") and `rapDmg` ("1d8+5"). */
  rapier: WeaponNumbers;
  rapHit: string;
  rapDmg: string;
  /** The 'longbow-steady' weapon. */
  bowHit: string;
  bowDmg: string;
  /** The 'silvered-dagger' weapon (the old texts reused the longbow's to-hit for it). */
  dagHit: string;
  dagDmg: string;
  /** Average Booming Blade hit with Sneak Attack, and the same plus the movement dice, one decimal. */
  bbHitAvg: string;
  bbMoveAvg: string;
  /** Save totals without cover, signed: "+6". */
  conSave: string;
  wisSave: string;
  chaSave: string;
  /** The smallest bonus that items and features add to all six saves (the old "stone + gift"). */
  saveBonus: number;
  /** Death save bonus. */
  dthBon: number;
  /** Thieves' tools: total and proficiency rank. */
  thieves: { total: number; rank: ProfRank };
  thvTot: string;
  /**
   * Reliable Talent floors: 10 + ability + proficiency + the bonus to every check, without
   * situational spell bonuses. With Rulings.rulesTextAssumesSkillRanks the proficiency part is the
   * old sheet's: Expertise for Stealth, Persuasion and Perception, at least proficiency for Deception.
   */
  rtStealth: number;
  rtPers: number;
  rtDec: number;
  rtPerc: number;
  rtThv: number;
  /** Proficiency part of passive Perception (the old text always printed Expertise: twice the proficiency bonus). */
  perceptionProf: number;
  /** Investigation and Arcana bonuses for the INT tooltip (the old text always counted both as proficient). */
  investigation: number;
  arcana: number;
  perception: RollVerdict['mode'];
  initiative: RollVerdict['mode'];
  /** Name of the armor that gives the base AC, or "Unarmored". */
  armorName: string;
  /** Base AC of the armor behind the 'serpent-scale' entry. */
  scaleBase: number;
  /** Names of the attuned items, in list order. */
  attuned: string[];
  ring: PoolNumbers;
  lucky: PoolNumbers;
  favored: PoolNumbers;
  slots: PoolNumbers;
  raven: PoolNumbers;
  /** Spell scrolls in stock. */
  scrolls: number;
  /** Weight of what is inside the Bag of Holding, lb. */
  bag: { contents: number };
  /** Features he has, by `special` key. */
  known: { actionSurge: boolean; battleMaster: boolean; panache: boolean };
  /** Hit points Tough adds (or would add) at this level. */
  toughHp: number;
  /** An item or feature in effect gives advantage on rolls with this tag. */
  advantageOn(tag: RollTag): boolean;
}

/** Tool id the 'pouch-thieves' entry and the old "Thieves' Tools" row are about. */
export const THIEVES_TOOLS_ID = 'thieves-tools';

const sumBy = (parts: { key?: string; value: number }[], keep: (key: string | undefined) => boolean): number =>
  parts.reduce((n, p) => (keep(p.key) ? n + p.value : n), 0);

/** The item a glossary key is about: his own record, else the record the default character starts with. */
function itemFor(c: Character, ck: string, has: (item: Item) => boolean): Item | undefined {
  return c.items.find((i) => i.ck === ck && has(i)) ?? Object.values(ITEM_TEMPLATE_BY_ID).find((i) => i.ck === ck && has(i));
}

function attackProfile(item: Item | undefined): AttackProfile | null {
  const effect = item?.effects.find((e) => e.type === 'attack');
  return effect && effect.type === 'attack' ? effect.profile : null;
}

function weaponNumbers(c: Character, d: Derived, ck: string): WeaponNumbers {
  const profile = attackProfile(itemFor(c, ck, (i) => i.effects.some((e) => e.type === 'attack')));
  const damage = profile?.damage.length ? profile.damage : [{ count: 1, sides: 8 }];
  const ability = profile?.ability ?? 'DEX';
  // 'finesse' is the better of STR and DEX, as in the attack rows (src/engine/derive/attacks.ts).
  const key: AbilityKey = ability === 'finesse' ? (d.abilities.STR.mod > d.abilities.DEX.mod ? 'STR' : 'DEX') : ability;
  const mod = d.abilities[key].mod;
  const magic = profile?.magicBonus ?? 0;
  return {
    hit: mod + d.proficiencyBonus + magic,
    flat: mod + magic,
    dice: damage.map(diceText).join(' + '),
    average: averageOfTerms(damage),
  };
}

export function liveNumbers(character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): Live {
  const c = character;
  const d = derived;
  const v = toLegacyDerivedView(d, c);
  const t = d.cantripTier;
  const sa = d.sneakAttack.dice;

  const rapier = weaponNumbers(c, d, 'rapier-plus-1');
  const bow = weaponNumbers(c, d, 'longbow-steady');
  const dagger = weaponNumbers(c, d, 'silvered-dagger');
  // legacy 1862-1863: the cantrip's rider dice are d8s (4.5 each), Sneak Attack dice d6s (3.5 each).
  const bbHitAvg = (rapier.average + rapier.flat + (t - 1) * 4.5 + sa * 3.5).toFixed(1);
  const bbMoveAvg = (parseFloat(bbHitAvg) + t * 4.5).toFixed(1);

  const saveTotal = (k: AbilityKey) => sumBy(d.saves[k].bonus.parts, (key) => key !== 'cover');
  const skillBase = (k: SkillKey) => sumBy(d.skills[k].bonus.parts, (key) => key !== 'concentration');
  // The old texts wrote these ranks in instead of reading them (legacy 1868-1871, 2003, 2304):
  // Stealth, Persuasion and Perception as Expertise, Deception as its rank but never below
  // proficient, Investigation and Arcana as proficient.
  const assumedRanks = rulings.rulesTextAssumesSkillRanks;
  const withRank = (k: SkillKey, rank: number) =>
    assumedRanks ? d.abilities[d.skills[k].ability].mod + rank * d.proficiencyBonus + v.stone : skillBase(k);

  const tool = d.tools.find((x) => x.id === THIEVES_TOOLS_ID);
  const thieves = { total: tool ? tool.bonus.total : v.dexMod + v.stone, rank: tool?.rank ?? (0 as ProfRank) };

  const armorItem = d.ac.armorItemId ? c.items.find((i) => i.id === d.ac.armorItemId) : undefined;
  const scale = itemFor(c, 'serpent-scale', (i) => i.effects.some((e) => e.type === 'ac.base'))?.effects.find((e) => e.type === 'ac.base');

  const pool = (ck: string): PoolNumbers => {
    const r = d.resources.find((x) => x.ck === ck);
    return { cur: r?.cur ?? 0, max: r?.max ?? 0 };
  };
  const bagItem = c.items.find((i) => i.ck === 'bag-of-holding' && i.container);
  const knows = (key: SpecialKey) => c.features.some((f) => f.effects.some((e) => e.type === 'special' && e.key === key));

  let advantageTags: Set<RollTag> | null = null;
  const advantageOn = (tag: RollTag): boolean => {
    advantageTags ??= new Set(effectsOf(buildFacts(c), 'advantage').flatMap((e) => e.effect.on));
    return advantageTags.has(tag);
  };

  return {
    c,
    d,
    v,
    t,
    sa,
    rapier,
    rapHit: signed(rapier.hit),
    rapDmg: `${rapier.dice}${signed(rapier.flat)}`,
    bowHit: signed(bow.hit),
    bowDmg: `${bow.dice}${signed(bow.flat)}`,
    dagHit: signed(dagger.hit),
    dagDmg: `${dagger.dice}${signed(dagger.flat)}`,
    bbHitAvg,
    bbMoveAvg,
    conSave: signed(saveTotal('CON')),
    wisSave: signed(saveTotal('WIS')),
    chaSave: signed(saveTotal('CHA')),
    saveBonus: Math.min(...ABILITY_KEYS.map((k) => sumBy(d.saves[k].bonus.parts, (key) => key === 'save-bonus'))),
    dthBon: d.deathSave.bonus.total,
    thieves,
    thvTot: signed(thieves.total),
    rtStealth: 10 + withRank('stealth', 2),
    rtPers: 10 + withRank('persuasion', 2),
    rtDec: 10 + withRank('deception', d.skills.deception.rank || 1),
    rtPerc: 10 + withRank('perception', 2),
    rtThv: 10 + thieves.total,
    perceptionProf: assumedRanks ? 2 * d.proficiencyBonus : sumBy(d.passives.perception.parts, (key) => key === 'proficiency'),
    investigation: withRank('investigation', 1),
    arcana: withRank('arcana', 1),
    perception: d.skills.perception.roll.mode,
    initiative: d.initiative.roll.mode,
    armorName: armorItem?.name ?? 'Unarmored',
    scaleBase: scale && scale.type === 'ac.base' ? scale.base : v.armorBase,
    attuned: d.attunement.itemIds.map((id) => c.items.find((i) => i.id === id)?.name ?? id),
    ring: { cur: d.ring?.levelsStored ?? 0, max: d.ring?.capacity ?? 0 },
    lucky: pool('lucky-feat'),
    favored: pool('favored-by-gods'),
    slots: pool('sorc-slots'),
    raven: pool('raven-queen'),
    scrolls: c.items.reduce((n, i) => (i.ck === 'spell-scrolls' ? n + i.qty : n), 0),
    bag: { contents: (bagItem && d.load.containers.find((x) => x.id === bagItem.id)?.contents) ?? 0 },
    known: { actionSurge: knows('action-surge'), battleMaster: knows('battle-master'), panache: knows('panache') },
    toughHp: v.lv * (SPECIAL_RULES.tough?.hpPerLevel ?? 2),
    advantageOn,
  };
}
