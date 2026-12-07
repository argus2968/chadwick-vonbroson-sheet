/**
 * The two one-line texts for the AI DM chat: the "[ROLL] ..." receipt of a roll and the
 * "[STATE] ..." snapshot. Ports of the old sheet's `buildRollReceipt` (legacy/index.html
 * 2500-2508) and `buildDmStateSnapshot` (4359-4378); the wording and the order are the old ones,
 * because the recorded fixtures compare both lines character by character.
 *
 * Pure: reads the Character and a finished roll, returns a string.
 */
import type { Character, ResourcePool } from '../model/types';
import { derive, slotLevelOfPool } from './derive';
import { SPECIAL_RULES, TIMED_EFFECT_RULES } from './derive/registry';
import { signed } from './dice';
import { isD20Result, isDamageResult } from './rolls/types';
import type { RollOutcome } from './rolls/types';
import { rulingsOf } from './rulings';
import type { Rulings } from './rulings';
import type { DamageResult, Derived, RollEngine, RollResult } from './types';

/**
 * Pools the DM lines list, by the pool's `legacyKey`, with the old sheet's short labels and in its
 * order (legacy 4374-4376). Other pools (Second Wind, Clockwork Amulet, Masque Charm) are left
 * out, as the old sheet left them out; pools of spell slots are always listed.
 */
export const DM_POOLS: { legacyKey: string; label: string }[] = [
  { legacyKey: 'sorc', label: 'Sorc' },
  { legacyKey: 'lucky', label: 'Lucky' },
  { legacyKey: 'raven', label: 'Raven' },
  { legacyKey: 'favored', label: 'Favored' },
  { legacyKey: 'surge', label: 'Surge' },
  { legacyKey: 'bm', label: 'BM' },
];

/** The old sheet's short label of the item that stores spells. */
const SPELL_STORE_LABEL = 'Ring';

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

function poolText(d: Derived, pool: ResourcePool): string {
  const label = DM_POOLS.find((p) => p.legacyKey === pool.legacyKey)?.label ?? pool.name;
  const r = d.resources.find((x) => x.id === pool.id);
  return `${label} ${r?.cur ?? pool.cur}/${r?.max ?? 0}`;
}

/** He owns a Cloak of Displacement (the old lines always name it; another character's lines leave it out). */
function ownsCloak(c: Character): boolean {
  return c.items.some((i) => i.effects.some((e) => e.type === 'special' && e.key === 'cloak-of-displacement'));
}

/** The old `cloakEffectiveOn`: the switch is on and nothing suppresses it (legacy 1638; it does not ask whether the cloak is worn). */
function cloakWorking(c: Character, d: Derived): boolean {
  return c.combat.cloakOn && !d.cloak.suppressed;
}

/**
 * The status in square brackets at the end of a receipt:
 * "[HP 70/70 · AC 21 Cloak ON · Ring 5/5 · Sorc 2/2]" (legacy 2504).
 */
export function rollStatus(character: Character, rulings: Rulings = rulingsOf(character)): string {
  const c = character;
  const d = derive(c, rulings);
  const cloak = ownsCloak(c) ? (cloakWorking(c, d) ? ' Cloak ON' : ' Cloak OFF') : '';
  const parts = [
    `HP ${c.vitals.hp}/${d.hp.effectiveMax}${c.vitals.temp ? `+${c.vitals.temp}thp` : ''}`,
    `AC ${d.ac.total.total}${d.ac.cover ? ` (+${d.ac.cover} cov)` : ''}${cloak}`,
  ];
  if (c.vitals.exhaustion) parts.push(`Exh ${c.vitals.exhaustion}`);
  if (d.ring) parts.push(`${SPELL_STORE_LABEL} ${d.ring.levelsStored}/${d.ring.capacity}`);
  for (const pool of c.resources) if (slotLevelOfPool(pool) != null) parts.push(poolText(d, pool));
  return `[${parts.join(' · ')}]`;
}

const tagged = (o: { detail: string; tag: string }): string => `${o.detail}${o.tag ? ` · ${o.tag}` : ''}`;

/**
 * One line for the AI DM about an action that is not a roll (damage taken, healing, a spell cast,
 * an item used, a rest, a condition): `[ACTION] <what happened> [status]`. `text` is the command's
 * log line; pass the Character after the action.
 */
export function actionReceipt(character: Character, text: string, rulings: Rulings = rulingsOf(character)): string {
  return `[ACTION] ${text} ${rollStatus(character, rulings)}`;
}

/**
 * One line for the AI DM (legacy 2505-2507):
 * - a roll: `[ROLL] <title>: <total> (<breakdown> · <tag>) [status]`;
 * - damage after the attack roll of the same row:
 *   `[ROLL] <attack>: <n> to hit (<breakdown> · <tag>) -> <total> dmg (<breakdown>) [status]`.
 *
 * `roll` may be any finished roll. Pass `damage` with its attack roll, or pass a damage result
 * alone: one that was planned after its attack roll (`plan.paired`) is written as the pair.
 * The status is the Character's as it is given here, so pass the Character after the roll's
 * changes were applied.
 */
export function rollReceipt(character: Character, roll: RollOutcome, damage?: DamageResult, rulings: Rulings = rulingsOf(character)): string {
  const status = rollStatus(character, rulings);
  const dmg = damage ?? (isDamageResult(roll) ? roll : undefined);
  const attack: RollResult | null = damage ? (isD20Result(roll) ? roll : null) : (dmg?.plan.paired ?? null);
  if (dmg && attack) {
    return `[ROLL] ${attack.title}: ${attack.total} to hit (${tagged(attack)}) -> ${dmg.total} dmg (${dmg.detail}) ${status}`;
  }
  const one = dmg ?? roll;
  return `[ROLL] ${one.title}: ${one.total} (${tagged(one)}) ${status}`;
}

/** A receipt without its "[ROLL] " / "[ACTION] " tag and without the status block at its end. */
export function receiptBody(line: string): string {
  return line
    .replace(/^\[(?:ROLL|ACTION|TURN)\]\s*/, '')
    .replace(/\s*\[HP [^\]]*\]\s*$/, '')
    .trim();
}

/**
 * One line for the AI DM about a whole turn: `[TURN] <what happened> | <what happened> [status]`.
 * `lines` are the receipts of the turn in order (rollReceipt, actionReceipt); each is written once,
 * without its own tag and status, and the status is the Character's as it stands at the end.
 */
export function turnReceipt(character: Character, lines: readonly string[], rulings: Rulings = rulingsOf(character)): string {
  const body = lines.map(receiptBody).filter(Boolean);
  return `[TURN] ${body.length ? body.join(' | ') : 'No action taken.'} ${rollStatus(character, rulings)}`;
}

/** ", Blindsight 10', Darkvision 60'": his senses in alphabetical order, the longest range of each. */
function sensesText(d: Derived): string {
  const best = new Map<string, number>();
  for (const s of d.senses) best.set(s.sense, Math.max(best.get(s.sense) ?? 0, s.range));
  return [...best.keys()]
    .sort()
    .map((sense) => `, ${cap(sense)} ${best.get(sense)}'`)
    .join('');
}

/** "Sentinel Shld Doffed": the shield he owns is not in his hand (legacy 4362). */
function shieldDoffedText(c: Character, d: Derived): string | null {
  if (d.ac.shieldHeld || !d.ac.shieldItemId) return null;
  const shield = c.items.find((i) => i.id === d.ac.shieldItemId);
  if (!shield) return null;
  const short = shield.effects.flatMap((e) => (e.type === 'special' ? [SPECIAL_RULES[e.key]?.advantageReason] : [])).find(Boolean);
  return `${short ?? shield.name.replace(/Shield/g, 'Shld')} Doffed`;
}

/** One-line "[STATE] ..." snapshot for the AI DM (legacy 4359-4378). */
export function stateSnapshot(character: Character, rulings: Rulings = rulingsOf(character)): string {
  const c = character;
  const d = derive(c, rulings);

  const buffs: string[] = [];
  if (ownsCloak(c)) buffs.push(cloakWorking(c, d) ? 'Cloak ON (Disadv vs me)' : d.cloak.suppressed ? 'Cloak SUPP' : 'Cloak OFF');
  const doffed = shieldDoffedText(c, d);
  if (doffed) buffs.push(doffed);
  if (d.ac.cover) buffs.push(`Cover +${d.ac.cover}`);
  // Timed effects in the old line's order (Shield, Resist, Absorb, Death Ward, Antitoxin), each text once.
  for (const key of Object.keys(TIMED_EFFECT_RULES) as (keyof typeof TIMED_EFFECT_RULES)[]) {
    const label = TIMED_EFFECT_RULES[key].label;
    if (c.combat.effects.some((e) => e.key === key) && !buffs.includes(label)) buffs.push(label);
  }
  if (c.combat.concentration) buffs.push(`Conc: ${c.combat.concentration}`);
  if (c.combat.selfStates.length) buffs.push(`Env: ${c.combat.selfStates.join(',')}`);
  if (c.combat.targetStates.length) buffs.push(`Target: ${c.combat.targetStates.join(',')}`);
  if (c.combat.conditions.length) buffs.push(`Cond: ${c.combat.conditions.join(',')}`);
  if (c.vitals.exhaustion) buffs.push(`Exh ${c.vitals.exhaustion}`);

  const pools: string[] = [];
  if (d.ring) pools.push(`${SPELL_STORE_LABEL} ${d.ring.levelsStored}/${d.ring.capacity}`);
  for (const { legacyKey } of DM_POOLS) for (const pool of c.resources) if (pool.legacyKey === legacyKey) pools.push(poolText(d, pool));
  for (const pool of c.resources) {
    if (slotLevelOfPool(pool) != null && !DM_POOLS.some((p) => p.legacyKey === pool.legacyKey)) pools.push(poolText(d, pool));
  }

  const segments = [
    `[STATE] ${c.identity.name} (Lv ${d.level})`,
    `HP ${c.vitals.hp}/${d.hp.effectiveMax}${c.vitals.temp ? ` (+${c.vitals.temp} THP)` : ''}`,
    `AC ${d.ac.total.total} (Base ${d.ac.base.total}/${d.ac.withShieldSpell} Shld)`,
    `Speed ${c.movement.speedOverride || d.movement.text}`,
    `Init ${signed(d.initiative.bonus.total)}${d.initiative.roll.mode === 'advantage' ? ' 2d20↑' : ''}`,
    `PassPerc ${d.passives.perception.total}${sensesText(d)}`,
    pools.join(', '),
    buffs.join(' · '),
  ];
  return segments.filter((s) => s !== '').join(' | ');
}

// Compile-time checks against the contract in types.ts.
rollReceipt satisfies RollEngine['rollReceipt'];
stateSnapshot satisfies RollEngine['stateSnapshot'];
