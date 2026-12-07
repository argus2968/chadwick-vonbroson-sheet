/**
 * Pure derived projections for the PlayAdapter controller:
 * Stateless view/outlook/stage-plan/fact/shown-name calculations separated from
 * adapter.ts's stateful dispatch & subscription coordinator.
 */
import { derive } from '../../../engine/derive';
import { buildFacts } from '../../../engine/derive/facts';
import { CONDITION_RULES, TIMED_EFFECT_RULES } from '../../../engine/derive/registry';
import { runOn } from '../../../engine/registry';
import { evaluateRoll, sneakAttackVerdict } from '../../../engine/rollmods';
import { planDamage } from '../../../engine/rolls';
import type { Rulings } from '../../../engine/rulings';
import type { RollResult as EngineRoll } from '../../../engine/types';
import { rollBarValue } from '../../../engine/commands';
import type { Character } from '../../../model/types';
import type { SheetState } from '../../../store/store';
import type {
  FactView,
  LiveState,
  LoadSummary,
  RollBarOptionView,
  RollOutlook,
  SneakOutlook,
  SpeedNow,
  StagePlan,
  VerdictView,
} from '../controller';
import type { AttackView, PlayView, RollSpec, StateDef } from '../types';
import { contextOf } from './context';
import type { UiState } from './ui';

export const SCRATCH = { now: 0, rng: () => 0.5 };
const lower = (s: string): string => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

export function cloakSuppressedBy(c: Character, view: PlayView, rulings: Rulings): string | null {
  const f = buildFacts(c, rulings);
  const id = f.cloakSuppressors[0];
  if (id) return view.states.conditions.find((x) => x.id === id)?.name ?? id;
  return null;
}

export function speedOf(c: Character, d: ReturnType<typeof derive>, view: PlayView): SpeedNow {
  const m = d.movement;
  if (m.immobilized) {
    const cond = c.combat.conditions.find((id) => CONDITION_RULES[id]?.stopsMovement);
    const reason = cond
      ? (view.states.conditions.find((x) => x.id === cond)?.name ?? cond)
      : c.combat.selfStates.includes('steady-aim')
        ? (view.states.self.find((x) => x.id === 'steady-aim')?.name ?? 'Steady Aim')
        : c.vitals.exhaustion >= 5
          ? `Exhaustion ${c.vitals.exhaustion}`
          : 'Immobilized';
    return { value: 0, unit: 'ft', zero: true, reason };
  }
  const halvedReason = m.halved ? `Exhaustion ${c.vitals.exhaustion}: halved` : undefined;
  if (m.mode === 'mount') return { value: m.mountFly, unit: 'ft fly, mounted', zero: false, ...(halvedReason ? { reason: halvedReason } : {}) };
  if (m.mode === 'boots') {
    if (m.fly > 0) return { value: m.fly, unit: m.hover ? 'ft fly, hover' : 'ft fly', zero: false, ...(halvedReason ? { reason: halvedReason } : {}) };
    return { value: m.walk, unit: 'ft on foot', zero: false, reason: d.load.withinCapacity ? 'No flight now' : 'Load over carrying capacity: no flight.' };
  }
  return { value: m.walk, unit: 'ft on foot', zero: false, ...(halvedReason ? { reason: halvedReason } : {}) };
}

export function loadOf(c: Character, d: ReturnType<typeof derive>): LoadSummary {
  const carried = Math.round(d.load.carried * 100) / 100;
  if (c.combat.conditions.includes('petrified')) return { carried, capacity: d.load.capacity, canFly: false, reason: 'Petrified: no flight.' };
  const canFly = d.load.withinCapacity;
  return { carried, capacity: d.load.capacity, canFly, reason: canFly ? 'Load within carrying capacity: flight available.' : 'Load over carrying capacity: no flight.' };
}

export function outlookFor(c: Character, spec: RollSpec, rulings: Rulings): RollOutlook {
  const ctx = contextOf(spec.id);
  if (!ctx) return { pool: 1, mode: 'normal', adv: [], dis: [], canceled: false };
  try {
    const v = evaluateRoll(c, ctx, rulings);
    const flat10 =
      ctx.kind === 'attack' &&
      c.combat.clockworkArmed &&
      c.resources.some(
        (r) =>
          r.cur > 0 &&
          c.items.some(
            (i) =>
              i.effects.some((e) => e.type === 'resource' && e.pool === r.id) &&
              i.effects.some((e) => e.type === 'special' && e.key === 'clockwork-amulet'),
          ),
      );
    return {
      pool: flat10 ? 1 : v.dice,
      mode: v.mode === 'advantage' ? 'adv' : v.mode === 'disadvantage' ? 'dis' : 'normal',
      adv: [...v.advantageReasons],
      dis: [...v.disadvantageReasons],
      canceled: v.canceled,
      ...(flat10 ? { flat10: true } : {}),
    };
  } catch {
    return { pool: 1, mode: 'normal', adv: [], dis: [], canceled: false };
  }
}

export function sneakFor(c: Character, attack: AttackView, rulings: Rulings): SneakOutlook | null {
  if (!attack.sneak) return null;
  const row = c.attacks.find((a) => a.id === attack.id);
  if (!row) return null;
  if (!c.combat.sneakAttackOn) return { applies: false, reason: 'Sneak Attack held for later' };
  const v = sneakAttackVerdict(c, attack.id, undefined, rulings);
  if (!v.eligible && c.combat.sneakAttackForce) return { applies: true, reason: `Sneak Attack applied by hand (rules: ${lower(v.reason)})` };
  return v.eligible ? { applies: true, reason: `Sneak Attack applies: ${lower(v.reason)}` } : { applies: false, reason: `No Sneak Attack: ${lower(v.reason)}` };
}

export function rollBarOf(c: Character, d: ReturnType<typeof derive>, rulings: Rulings): LiveState['rollBar'] {
  const amulet = c.items.find((i) => i.effects.some((e) => e.type === 'special' && e.key === 'clockwork-amulet'));
  const amuletPool = amulet ? d.resources.find((r) => amulet.effects.some((e) => e.type === 'resource' && e.pool === r.id)) : undefined;
  const options: RollBarOptionView[] = [
    { id: 'dis', label: 'Disadvantage', available: true },
    { id: 'normal', label: 'Normal', available: true },
    { id: 'adv', label: 'Advantage', available: true },
    {
      id: 'clockwork',
      label: amulet ? `${amulet.name} (d20 = 10)` : 'Clockwork d20 = 10',
      available: !!amulet && (amuletPool?.cur ?? 0) > 0,
      ...(!amulet ? { reason: 'No Clockwork Amulet', absent: true } : (amuletPool?.cur ?? 0) <= 0 ? { reason: 'No charge left: it recharges at dawn' } : {}),
      note: 'Next attack roll only',
    },
    {
      id: 'inspiration',
      label: 'Spend Inspiration',
      available: c.vitals.inspiration,
      ...(c.vitals.inspiration ? {} : { reason: 'No Inspiration' }),
      note: rulings.inspirationAppliesAutomatically ? 'Applied to the next attack, check or save automatically' : 'Advantage on the next attack, check or save',
      ...(rulings.inspirationAppliesAutomatically ? { sticky: true } : {}),
    },
  ];
  return { value: rollBarValue(c, rulings), options };
}

export function rollForDamage(u: UiState, rulings: Rulings): EngineRoll | null {
  const r = u.engineRoll;
  const v = u.lastRoll;
  if (!r) return null;
  if (
    !rulings.luckyFavoredForgetAdvantage &&
    r.pairedMode === 'normal' &&
    v?.kind === 'd20' &&
    (v.boosts?.length ?? 0) > 0 &&
    v.outlook.mode === 'adv' &&
    !v.outlook.canceled
  ) {
    return { ...r, pairedMode: 'advantage' };
  }
  return r;
}

export function endTurnIsNext(u: UiState, st: SheetState): boolean {
  return !!u.ended && u.phase === 'theirs' && st.past.length === u.ended.depth;
}

export function verdictOf(u: UiState): VerdictView | null {
  const r = u.lastRoll;
  if (!r || r.kind !== 'd20' || r.spec.kind !== 'attack') return null;
  if (r.nat20) return { result: 'hit', by: 'dice' };
  if (r.nat1) return { result: 'miss', by: 'dice' };
  const said = u.verdicts[r.seq];
  if (said) return { result: said, by: 'answer' };
  const t = u.target;
  if (t.ac !== null) return { result: r.total >= t.ac ? 'hit' : 'miss', by: 'ac' };
  if (t.hitAt !== null && r.total >= t.hitAt) return { result: 'hit', by: 'ac' };
  if (t.missAt !== null && r.total <= t.missAt) return { result: 'miss', by: 'ac' };
  return null;
}

export function stagePlanOf(c: Character, u: UiState, view: PlayView, rulings: Rulings): StagePlan | null {
  const r = u.lastRoll;
  if (!r || r.kind !== 'd20' || r.spec.kind !== 'attack' || !r.spec.attack || !u.engineRoll) return null;
  const attackId = r.spec.attack.id;
  const attack = view.attacks.find((a) => a.id === attackId);
  if (!attack) return null;
  try {
    const base = rollForDamage(u, rulings) ?? u.engineRoll;
    const after = { afterRoll: base };
    const p = planDamage(c, attackId, after, rulings);
    const terms = p.terms
      .filter((t) => t.dice.count > 0)
      .map((t) => {
        const doubled = p.crit && !!t.doublesOnCrit;
        return { count: t.dice.count * (doubled ? 2 : 1), sides: t.dice.sides, label: t.label, type: t.damageType ?? null, sneak: t.sourceId === 'sneak-attack', doubled };
      });
    let sneak: StagePlan['sneak'] = null;
    const asks: FactView[] = [];
    const denies: FactView[] = [];
    if (attack.sneak) {
      const held = !c.combat.sneakAttackOn;
      const applies = p.sneakAttack.eligible;
      sneak = {
        applies,
        dice: p.sneakAttack.dice || attack.sneak.dice,
        usedThisTurn: c.combat.economy.sneakAttack,
        reason: held ? 'Sneak Attack held back by you' : applies ? `Sneak Attack applies: ${lower(p.sneakAttack.reason)}` : `No Sneak Attack: ${lower(p.sneakAttack.reason)}`,
        boostCost: null,
      };
      if (!held && rulings.luckyFavoredForgetAdvantage) {
        const boosted = (r.boosts?.length ?? 0) > 0;
        if (applies && base.pairedMode === 'advantage' && !planDamage(c, attackId, { afterRoll: { ...base, pairedMode: 'normal' } }, rulings).sneakAttack.eligible) sneak.boostCost = 'would';
        else if (!applies && boosted && r.outlook.mode === 'adv' && !r.outlook.canceled && planDamage(c, attackId, { afterRoll: { ...base, pairedMode: 'advantage' } }, rulings).sneakAttack.eligible) sneak.boostCost = 'did';
      }
      if (!applies && !held) {
        const tryFact = (group: 'states' | 'targetStates', def: StateDef, command: string) => {
          const res = runOn(c, command, { id: def.id }, SCRATCH);
          if (!res.ok) return;
          if (planDamage(res.character, attackId, after, rulings).sneakAttack.eligible)
            asks.push({ group, id: def.id, name: def.name, short: def.short ?? def.name, tag: def.tag, on: false, lead: !!def.lead, ...(def.valence ? { valence: def.valence } : {}), roll: null, sneak: { applies: true, reason: '' } });
        };
        for (const def of view.states.target) if (!c.combat.targetStates.includes(def.id as never)) tryFact('targetStates', def, 'toggleTargetState');
      }
      if (applies && !held) {
        for (const def of view.states.target) {
          if (!def.lead || c.combat.targetStates.includes(def.id as never)) continue;
          const res = runOn(c, 'toggleTargetState', { id: def.id }, SCRATCH);
          if (res.ok && !planDamage(res.character, attackId, after, rulings).sneakAttack.eligible)
            denies.push({ group: 'targetStates', id: def.id, name: def.name, short: def.short ?? def.name, tag: def.tag, on: false, lead: true, ...(def.valence ? { valence: def.valence } : {}), roll: null, sneak: { applies: false, reason: '' } });
        }
      }
    }
    return { attackId, crit: p.crit, terms, flat: p.flat.total, sneak, asks, denies };
  } catch {
    return null;
  }
}

const factsCache = new WeakMap<Character, Map<string, FactView[]>>();

export function factsOf(c: Character, view: PlayView, attackId: string, rulings: Rulings): FactView[] {
  let byAttack = factsCache.get(c);
  if (!byAttack) factsCache.set(c, (byAttack = new Map()));
  const cached = byAttack.get(attackId);
  if (cached) return cached;
  const attack = view.attacks.find((a) => a.id === attackId);
  const out: FactView[] = [];
  if (attack) {
    const spec = attack.toHit;
    const nowRoll = spec ? outlookFor(c, spec, rulings) : null;
    const nowSneak = sneakFor(c, attack, rulings);
    const consider = (group: 'states' | 'targetStates', def: StateDef, command: string, on: boolean) => {
      const res = runOn(c, command, { id: def.id }, SCRATCH);
      if (!res.ok) return;
      const thenRoll = spec ? outlookFor(res.character, spec, rulings) : null;
      const thenSneak = sneakFor(res.character, attack, rulings);
      const roll = nowRoll && thenRoll && (nowRoll.mode !== thenRoll.mode || nowRoll.pool !== thenRoll.pool || !!nowRoll.flat10 !== !!thenRoll.flat10) ? thenRoll : null;
      const sneak = thenSneak && nowSneak?.applies !== thenSneak.applies ? thenSneak : null;
      if (!on && !roll && !sneak) return;
      out.push({ group, id: def.id, name: def.name, short: def.short ?? def.name, tag: def.tag, on, lead: !!def.lead, ...(def.valence ? { valence: def.valence } : {}), roll, sneak });
    };
    for (const def of view.states.target) consider('targetStates', def, 'toggleTargetState', c.combat.targetStates.includes(def.id as never));
    for (const def of view.states.self) consider('states', def, 'toggleSelfState', c.combat.selfStates.includes(def.id as never));
  }
  byAttack.set(attackId, out);
  return out;
}

export interface ShownNames {
  text(s: string): string;
  lines(lines: string[]): string[];
  roll<T extends { title: string } | null>(r: T): T;
}

const shownCache = new WeakMap<PlayView, ShownNames>();
const linesCache = new WeakMap<string[], { names: ShownNames; out: string[] }>();
const rollCache = new WeakMap<object, { names: ShownNames; out: object }>();

export function shownNames(c: Character, view: PlayView): ShownNames {
  const hit = shownCache.get(view);
  if (hit) return hit;
  const pairs: [string, string][] = [];
  for (const a of view.attacks) {
    const stored = c.attacks.find((x) => x.id === a.recordId)?.name;
    if (stored && stored !== a.name && !pairs.some(([s]) => s === stored)) pairs.push([stored, a.name]);
  }
  pairs.sort((x, y) => y[0].length - x[0].length);
  const text = (s: string): string => {
    if (!pairs.length || !s) return s;
    let out = s;
    for (const [from, to] of pairs) if (out.includes(from)) out = out.split(from).join(to);
    return out;
  };
  const names: ShownNames = {
    text,
    lines(lines) {
      const cached = linesCache.get(lines);
      if (cached && cached.names === names) return cached.out;
      const out = pairs.length ? lines.map(text) : lines;
      linesCache.set(lines, { names, out });
      return out;
    },
    roll(r) {
      if (!r || !pairs.length) return r;
      const cached = rollCache.get(r);
      if (cached && cached.names === names) return cached.out as typeof r;
      const title = text(r.title);
      const out = title === r.title ? r : { ...r, title };
      rollCache.set(r, { names, out });
      return out;
    },
  };
  shownCache.set(view, names);
  return names;
}

export function effectsOfSpell(spellId: string): boolean {
  return Object.values(TIMED_EFFECT_RULES).some((r) => r.spell === spellId && !!r.acBonus);
}

export function acEffectKeys(spellId: string): string[] {
  return (Object.keys(TIMED_EFFECT_RULES) as (keyof typeof TIMED_EFFECT_RULES)[]).filter(
    (k) => TIMED_EFFECT_RULES[k].spell === spellId && !!TIMED_EFFECT_RULES[k].acBonus,
  );
}
