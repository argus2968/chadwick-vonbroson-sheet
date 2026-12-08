/**
 * One attack row: to-hit, damage terms, the old sheet's labels, note and average, and where the
 * weapon is. Port of the old `renderAttacks`, `formatAtkDmgLabel`, `getDynamicAtkNote` and
 * `calcAtkAvg` (legacy/index.html 1815-1853, 3101-3127).
 */
import { ABILITIES } from '../../model/catalog/rules';
import { isHeld, isInContainer, isSlot, isStashed, isUnplaced, itemById, locationLabel } from '../../model/inventory';
import type { AbilityKey, AttackEntry, AttackProfile, DiceTerm, Item } from '../../model/types';
import { averageOfTerms, parseDamageFormula, signed } from '../dice';
import { evaluateRollWith, sneakAttackWith } from '../rollmods';
import type { DamageTerm, DerivedAttack, Part, RollVerdict, Total } from '../types';
import { effectsOf, has } from './facts';
import type { Facts } from './facts';
import { attackBehaviour } from './registry';
import type { AttackMath } from './registry';

export function sum(parts: Part[]): Total {
  return { total: parts.reduce((n, p) => n + p.value, 0), parts };
}

const NORMAL_ROLL: Pick<RollVerdict, 'mode'> = { mode: 'normal' };

/** Dice used when a row names no weapon (the old sheet's rows all rolled 1d8 unless told otherwise). */
const FALLBACK_WEAPON_DICE: DiceTerm[] = [{ count: 1, sides: 8 }];

export interface AttackInputs {
  spellDc: number;
  spellMod: number;
  /** A shield is in hand. */
  shieldHeld: boolean;
}

function weaponProfile(item: Item | undefined): AttackProfile | null {
  const effect = item?.effects.find((e) => e.type === 'attack');
  return effect && effect.type === 'attack' ? effect.profile : null;
}

/** Ability a weapon attacks with: 'finesse' is the better of STR and DEX, or DEX under `Rulings.weaponRowsAlwaysUseDex`. */
function weaponAbility(f: Facts, profile: AttackProfile | null): AbilityKey {
  const a = profile?.ability ?? 'DEX';
  if (a === 'finesse') return !f.rulings.weaponRowsAlwaysUseDex && f.mods.STR > f.mods.DEX ? 'STR' : 'DEX';
  return a;
}

/** Die of the pool that the feature with the 'battle-master' behaviour provides, if he has one. */
function superiorityDie(f: Facts): number | null {
  const pools = effectsOf(f, 'resource')
    .filter((e) => e.owner.specials.includes('battle-master'))
    .map((e) => e.effect.pool);
  return f.character.resources.find((r) => pools.includes(r.id) && r.die != null)?.die ?? null;
}

function abilityLabel(key: AbilityKey): string {
  return ABILITIES.find((a) => a.key === key)?.name ?? key;
}

function readiness(f: Facts, attack: AttackEntry, weapon: Item | undefined, profile: AttackProfile | null, shieldHeld: boolean): DerivedAttack['readiness'] {
  const c = f.character;
  if (!attack.weapon) return { ready: true, locationLabel: null, cost: null, note: null };
  if (!weapon) return { ready: false, locationLabel: null, cost: null, note: 'The weapon this row points at is not among his items.' };
  const where = locationLabel(c, weapon.loc);
  const twoHanded = !!profile?.properties.includes('two-handed');
  if (isHeld(weapon)) {
    if (twoHanded && shieldHeld) return { ready: false, locationLabel: where, cost: 'action', note: 'Two-handed: doff the shield first (1 action).' };
    return { ready: true, locationLabel: where, cost: null, note: null };
  }
  const shieldNote = twoHanded && shieldHeld ? ' Two-handed: doff the shield as well (1 action).' : '';
  if (weapon.qty <= 0) return { ready: false, locationLabel: where, cost: null, note: 'None left.' };
  if (isInContainer(weapon.loc)) {
    const container = itemById(c, weapon.loc.container);
    const cost = container?.container?.retrieveCost ?? 'action';
    return { ready: false, locationLabel: where, cost, note: `In ${where}: ${cost === 'action' ? '1 action' : cost} to take out.${shieldNote}` };
  }
  if (isStashed(weapon.loc) || isUnplaced(weapon.loc)) {
    return { ready: false, locationLabel: where, cost: null, note: isUnplaced(weapon.loc) ? 'Not placed: say where it is.' : `Left at ${where}.` };
  }
  // Worn or carried, not in a hand: drawing it is the free object interaction (PHB p. 190).
  return { ready: false, locationLabel: where, cost: 'object', note: `${isSlot(weapon.loc) ? where : 'Carried'}: draw it (object interaction).${shieldNote}` };
}

export function deriveAttack(f: Facts, attack: AttackEntry, inputs: AttackInputs): DerivedAttack {
  const c = f.character;
  const behaviour = attackBehaviour(attack);
  const weapon = attack.weapon ? itemById(c, attack.weapon) : undefined;
  const profile = weaponProfile(weapon);
  const custom = attack.custom;
  const saveBased = custom ? custom.stat === 'SAVE' : !!behaviour.saveBased;

  // --- to hit -----------------------------------------------------------------------------------
  const ability: AbilityKey | null = saveBased
    ? null
    : custom
      ? custom.stat === 'SAVE' || custom.stat === 'none'
        ? null
        : custom.stat
      : weaponAbility(f, profile);
  const magic = custom ? custom.bonus : (profile?.magicBonus ?? 0);
  const abilityMod = ability ? f.mods[ability] : 0;
  const hitParts: Part[] = [];
  const flatParts: Part[] = [];
  if (custom && custom.stat === 'none' && !saveBased) {
    // A row with no ability: only its own bonus, and the proficiency bonus unless it says not.
    if (custom.proficient !== false) hitParts.push({ label: 'Proficiency bonus', value: f.pb, sourceKind: 'proficiency', key: 'proficiency' });
    if (magic) {
      const part: Part = { label: 'Bonus', value: magic, sourceKind: 'manual', key: 'magic' };
      hitParts.push(part);
      flatParts.push(part);
    }
  } else if (ability) {
    hitParts.push({ label: abilityLabel(ability), value: abilityMod, sourceKind: 'ability', key: 'ability' });
    // The old sheet always adds the proficiency bonus to an attack row (legacy 3104).
    if (custom?.proficient !== false) hitParts.push({ label: 'Proficiency bonus', value: f.pb, sourceKind: 'proficiency', key: 'proficiency' });
    flatParts.push({ label: abilityLabel(ability), value: abilityMod, sourceKind: 'ability', key: 'ability' });
    if (magic) {
      const magicPart: Part = custom
        ? { label: 'Bonus', value: magic, sourceKind: 'manual', key: 'magic' }
        : { label: weapon?.name ?? 'Weapon', value: magic, sourceKind: 'item', key: 'magic', ...(weapon ? { sourceId: weapon.id } : {}) };
      hitParts.push(magicPart);
      flatParts.push(magicPart);
    }
    // 5e Fighting Styles (Archery +2 ranged attack, Dueling +2 1H melee dmg, Thrown Weapon +2 thrown dmg)
    if (!custom && profile) {
      const isRanged = profile.range.kind === 'ranged';
      const isThrown = profile.range.kind === 'thrown';
      const isTwoHanded = profile.properties.includes('two-handed');
      const offHandWeapon = c.items.some(
        (i) => i.id !== weapon?.id && i.kind === 'weapon' && 'slot' in i.loc && i.loc.slot === 'off-hand',
      );
      if (isRanged && has(f, 'archery-style')) {
        hitParts.push({ label: 'Archery', value: 2, sourceKind: 'feature', key: 'style' });
      }
      if (!isRanged && !isTwoHanded && !offHandWeapon && has(f, 'dueling-style')) {
        flatParts.push({ label: 'Dueling', value: 2, sourceKind: 'feature', key: 'style' });
      }
      if (isThrown && has(f, 'thrown-weapon-style')) {
        flatParts.push({ label: 'Thrown Weapon', value: 2, sourceKind: 'feature', key: 'style' });
      }
    }
  }
  const toHit = saveBased ? null : sum(hitParts);
  const roll = saveBased ? null : evaluateRollWith(f, { kind: 'attack', attackId: attack.id });

  // --- damage -----------------------------------------------------------------------------------
  let terms: DamageTerm[];
  let flat: Total;
  let damageLabel: string;
  let note: string;
  if (custom) {
    // Rows Charlie wrote himself: the formula is parsed, every die doubles on a crit (legacy 2671-2675).
    const parsed = parseDamageFormula(custom.damage, saveBased ? 0 : abilityMod + custom.bonus);
    const types = custom.damageTypes ?? [];
    terms = parsed.dice.map((dice, i) => ({ dice, label: '', damageType: types[i] ?? types[0] ?? null, doublesOnCrit: true }));
    const extraFlat: Part[] = parsed.flat ? [{ label: 'Formula', value: parsed.flat, sourceKind: 'manual', key: 'manual' }] : [];
    const agonizing = attack.spell === 'eldritch-blast' && has(f, 'agonizing-blast') ? Math.max(0, f.mods.CHA) : 0;
    if (agonizing > 0) {
      extraFlat.push({ label: 'Agonizing Blast', value: agonizing, sourceKind: 'feature', key: 'feature' });
    }
    flat = sum(extraFlat);
    damageLabel = agonizing > 0 ? `${custom.damage || '1d10'}+${agonizing}` : (custom.damage || '1d8');
    note = attack.note;
  } else {
    const flatBonusTotal = flatParts.reduce((n, p) => n + p.value, 0);
    const math: AttackMath = {
      attack,
      tier: f.tier,
      weaponDice: profile?.damage.length ? profile.damage : FALLBACK_WEAPON_DICE,
      weaponType: profile?.damageType ?? null,
      weaponId: weapon?.id ?? null,
      range: profile?.range ?? null,
      silvered: !!profile?.silvered,
      flat: flatBonusTotal,
      spellMod: inputs.spellMod,
      spellDc: inputs.spellDc,
      sneakDice: f.sneakDice,
      shieldHeld: inputs.shieldHeld,
      superiorityDie: superiorityDie(f),
      has: (key) => has(f, key),
      rulings: f.rulings,
    };
    terms = behaviour.terms(math);
    flat = sum(behaviour.addsFlat === false ? [] : flatParts);
    damageLabel = behaviour.label(math);
    note = attack.note || behaviour.note(math);
  }

  // --- Sneak Attack and the average -------------------------------------------------------------
  // The row's badge treats a save-based row as a normal roll (legacy 3105); the average always
  // evaluates the attack roll (legacy 1842).
  const sneakAttack = sneakAttackWith(f, attack, roll ?? NORMAL_ROLL);
  const averageSneak = saveBased ? sneakAttackWith(f, attack, evaluateRollWith(f, { kind: 'attack', attackId: attack.id })) : sneakAttack;
  const average =
    averageOfTerms(terms.map((t) => t.dice)) + flat.total + (averageSneak.eligible ? averageSneak.dice * 3.5 : 0);

  // --- labels -----------------------------------------------------------------------------------
  const hit = saveBased ? `DC ${inputs.spellDc}` : signed(toHit!.total);
  const hitLabel =
    roll?.mode === 'advantage' ? `${hit} ${roll.dice === 3 ? '3d20↑' : '2d20↑'}` : roll?.mode === 'disadvantage' ? `${hit} ▼` : hit;

  return {
    id: attack.id,
    name: attack.name,
    kind: attack.kind,
    cost: attack.cost,
    toHit,
    saveDc: saveBased ? inputs.spellDc : null,
    roll,
    hitLabel,
    damageLabel,
    damage: { terms, flat },
    sneakAttack,
    average: Math.round(average * 10) / 10,
    note,
    readiness: readiness(f, attack, weapon, profile, inputs.shieldHeld),
  };
}
