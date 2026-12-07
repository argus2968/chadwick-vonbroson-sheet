/**
 * Engine roll results as the view's roll results (D20Result, AmountResult), and their DM lines.
 * The DM line always comes from the engine's receipts (src/engine/receipts.ts).
 */
import { isD20Result, isDamageResult, rollReceipt } from '../../../engine/rolls';
import type { RollOutcome, SimpleRoll } from '../../../engine/rolls';
import type { Rulings } from '../../../engine/rulings';
import type { DamageResult, RollResult as EngineRoll } from '../../../engine/types';
import type { Character } from '../../../model/types';
import type { CommandRoll } from '../../../store/commands';
import type { AmountResult, D20Result, DiceGroup, RollOutlook } from '../controller';
import type { DamageType, RollSpec } from '../types';

const DAMAGE_TYPES = new Set(['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder']);
const asType = (s: string | null | undefined): DamageType | undefined => (s && DAMAGE_TYPES.has(s) ? (s as DamageType) : undefined);

export function outlookOf(r: EngineRoll): RollOutlook {
  const p = r.plan;
  return {
    pool: p.flat10 ? 1 : p.dice,
    mode: p.mode === 'advantage' ? 'adv' : p.mode === 'disadvantage' ? 'dis' : 'normal',
    adv: [...p.advantageReasons],
    dis: [...p.disadvantageReasons],
    canceled: p.canceled,
    ...(p.flat10 ? { flat10: true } : {}),
  };
}

/** Whether natural 20 / natural 1 mean anything for this roll (2014: attack rolls and death saves only). */
function naturalCounts(r: EngineRoll): boolean {
  const k = r.plan.context.kind;
  return k === 'attack' || k === 'spell-attack' || k === 'mount-attack' || k === 'death-save';
}

export function d20View(r: EngineRoll, spec: RollSpec, seq: number, boostNames: Record<string, string>): D20Result {
  const favored = r.boosts.filter((b) => b.kind === 'favored').reduce((n, b) => n + b.rolls.reduce((a, x) => a + x, 0), 0);
  const counts = naturalCounts(r);
  const result: D20Result = {
    kind: 'd20',
    seq,
    title: r.title,
    spec,
    dice: r.d20s.length ? [...r.d20s] : [r.used],
    kept: r.used,
    outlook: outlookOf(r),
    bonus: r.total - r.used - favored,
    total: r.total,
    nat20: counts && r.natural20,
    nat1: counts && r.natural1,
  };
  result.can = { lucky: r.canLucky, favored: r.canFavored };
  const also = /→ (Hit deals [^·]+)/.exec(r.detail ?? '');
  if (also) result.note = also[1]!.trim();
  const extras = r.extra.filter((e) => e.rolls.length > 0);
  if (extras.length) result.extras = extras.map((e) => ({ label: e.label, sides: r.plan.extraDice.find((x) => x.label === e.label)?.dice.sides ?? 4, dice: [...e.rolls] }));
  if (r.boosts.length) {
    result.boosts = r.boosts.map((b) => ({
      name: boostNames[b.kind] ?? (b.kind === 'lucky' ? 'Lucky' : 'Favored by the Gods'),
      sides: b.sides,
      dice: [...b.rolls],
      kind: b.kind === 'lucky' ? 'extra-d20' : 'add-dice',
    }));
  }
  return result;
}

export function damageView(r: DamageResult, seq: number): AmountResult {
  const groups: DiceGroup[] = r.rolls
    .map((roll, i) => {
      const term = r.plan.terms[i];
      const sneak = term?.sourceId === 'sneak-attack';
      const type = asType(term?.damageType);
      const g: DiceGroup = {
        label: sneak ? 'Sneak Attack' : (term?.damageType ?? term?.label ?? roll.label) || 'damage',
        kind: sneak ? 'sneak' : type === 'thunder' ? 'thunder' : type === 'fire' ? 'fire' : type === 'psychic' ? 'psychic' : 'weapon',
        sides: roll.sides,
        dice: [...roll.rolls],
        ...(type ? { type } : {}),
        ...(r.plan.crit ? { doubled: !!term?.doublesOnCrit } : {}),
      };
      return g;
    })
    .filter((g) => g.dice.length > 0);
  return {
    kind: 'damage',
    seq,
    title: r.title,
    groups,
    flat: r.plan.flat.total,
    total: r.total,
    crit: r.plan.crit,
    type: r.plan.terms[0]?.damageType ?? 'damage',
    attackId: r.plan.attackId,
  };
}

/** A simple roll (dice pad, follow-up, hit die) or a command's roll (potion, Second Wind). */
export function simpleView(r: SimpleRoll | CommandRoll, seq: number, opts: { attackId?: string; type?: string } = {}): AmountResult {
  const healing = r.kind === 'healing' || r.kind === 'hit-die';
  const sum = r.rolls.reduce((n, g) => n + g.total, 0);
  const type = asType(opts.type ?? r.rolls[0]?.label);
  return {
    kind: healing ? 'healing' : 'damage',
    seq,
    title: r.title,
    groups: r.rolls.map((g) => ({
      label: g.label || (healing ? 'healing' : `d${g.sides}`),
      kind: healing ? 'healing' : type === 'thunder' ? 'thunder' : type === 'fire' ? 'fire' : type === 'psychic' ? 'psychic' : 'weapon',
      sides: g.sides,
      dice: [...g.rolls],
      ...(type && !healing ? { type } : {}),
    })),
    flat: r.total - sum,
    total: r.total,
    crit: false,
    type: healing ? 'healing' : (opts.type ?? 'dice'),
    ...(opts.attackId ? { attackId: opts.attackId } : {}),
  };
}

/** The "[ROLL] ..." line of any roll, with the Character after the roll's changes. */
export function receiptOf(character: Character, outcome: RollOutcome | CommandRoll, rulings: Rulings, damage?: DamageResult): string {
  return rollReceipt(character, outcome as RollOutcome, damage, rulings);
}

export { isD20Result, isDamageResult };
