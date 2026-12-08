/**
 * What a rest would change, before it is taken. The screen shows this on the rest sheet so the
 * player confirms a Long Rest knowing what it restores, and a remote caller can ask the same
 * question. It is found by running the real command on a copy and comparing, so it cannot drift
 * from what the command does. Pure: any character, no dice (rests throw none), no store.
 */
import { STATE_PRESENTATION } from '../model/catalog/presentation';
import { CONCENTRATION_OPTIONS } from '../model/catalog/rules';
import { storedSpellLevels } from '../model/inventory';
import type { Character, HitDieSize, Recharge } from '../model/types';
import { poolMax } from '../store/commands';
import { derive } from './derive';
import { TIMED_EFFECT_RULES } from './derive/registry';
import { runOn } from './registry';
import { rulingsOf } from './rulings';

export type RestKind = 'short' | 'long' | 'dawn' | 'dusk';

/** The registered command of each rest and trigger, as a JSON call. */
export const REST_CALL: Record<RestKind, { name: string; args?: unknown }> = {
  short: { name: 'shortRest' },
  long: { name: 'longRest' },
  dawn: { name: 'rechargeAt', args: { when: 'dawn' } },
  dusk: { name: 'rechargeAt', args: { when: 'dusk' } },
};

export interface RestPoolChange {
  id: string;
  name: string;
  from: number;
  to: number;
  max: number;
  recharge: Recharge;
}

export interface RestPreview {
  kind: RestKind;
  call: { name: string; args?: unknown };
  /** Nothing on the character would change. */
  nothing: boolean;
  hp: { from: number; to: number; max: number };
  tempHp: { from: number; to: number };
  /** Every hit die size he has, with what it would be after. */
  hitDice: { die: HitDieSize; from: number; to: number; max: number }[];
  exhaustion: { from: number; to: number };
  /** Pools whose uses would change. */
  pools: RestPoolChange[];
  /** The spell-storing item, when what it holds would change. */
  storage: { itemId: string; name: string; from: number; to: number; capacity: number; added: { name: string; level: number }[] } | null;
  /** What would end: concentration, states, timed effects, the turn's used tokens. In plain words. */
  ends: string[];
  deathSavesCleared: boolean;
  /** The log line the command would write, or null when it would do nothing. */
  text: string | null;
}

const SCRATCH = { now: 0, rng: () => 0.5 };

const stateName = (id: string): string =>
  [...STATE_PRESENTATION.self, ...STATE_PRESENTATION.target, ...STATE_PRESENTATION.conditions].find((s) => s.id === id)?.name ?? id;

function concentrationName(c: Character, id: string): string {
  return c.spells.find((s) => s.id === id)?.name ?? CONCENTRATION_OPTIONS.find((o) => o.id === id)?.name ?? id;
}

/** What `kind` would change on this character right now. */
export function previewRest(character: Character, kind: RestKind): RestPreview {
  const call = REST_CALL[kind];
  const rulings = rulingsOf(character);
  const res = runOn(character, call.name, call.args, SCRATCH);
  const after = res.ok ? res.character : character;
  const max = derive(after, rulings).hp.effectiveMax;

  const pools: RestPoolChange[] = [];
  for (const pool of character.resources) {
    const then = after.resources.find((r) => r.id === pool.id);
    if (!then || then.cur === pool.cur) continue;
    pools.push({ id: pool.id, name: pool.name, from: pool.cur, to: then.cur, max: poolMax(after, then), recharge: pool.recharge });
  }

  const hitDice = (Object.keys(character.vitals.hitDice) as HitDieSize[])
    .filter((die) => (character.vitals.hitDice[die]?.max ?? 0) > 0)
    .map((die) => ({
      die,
      from: character.vitals.hitDice[die]?.cur ?? 0,
      to: after.vitals.hitDice[die]?.cur ?? 0,
      max: after.vitals.hitDice[die]?.max ?? 0,
    }));

  let storage: RestPreview['storage'] = null;
  for (const item of character.items) {
    if (!item.storage) continue;
    const then = after.items.find((i) => i.id === item.id);
    if (!then?.storage) continue;
    const from = storedSpellLevels(item);
    const to = storedSpellLevels(then);
    if (from === to && JSON.stringify(item.storage.stored) === JSON.stringify(then.storage.stored)) continue;
    // what was put in: the entries after the ones that were there already
    const added = then.storage.stored.slice(item.storage.stored.length).map((s) => ({ name: s.name, level: s.level }));
    storage = { itemId: item.id, name: item.name, from, to, capacity: then.storage.capacityLevels, added };
    break;
  }

  const ends: string[] = [];
  if (character.combat.concentration && !after.combat.concentration) ends.push(`Concentration on ${concentrationName(character, character.combat.concentration)}`);
  for (const id of character.combat.selfStates) if (!after.combat.selfStates.includes(id)) ends.push(stateName(id));
  for (const id of character.combat.targetStates) if (!after.combat.targetStates.includes(id)) ends.push(stateName(id));
  for (const id of character.combat.conditions) if (!after.combat.conditions.includes(id)) ends.push(stateName(id));
  for (const e of character.combat.effects) if (!after.combat.effects.some((x) => x.id === e.id)) ends.push(TIMED_EFFECT_RULES[e.key]?.label ?? e.key);
  const usedTokens = Object.values(character.combat.economy).some(Boolean) && !Object.values(after.combat.economy).some(Boolean);
  if (usedTokens) ends.push("This turn's used action, bonus action and reaction");

  const ds = character.vitals.deathSaves;
  const deathSavesCleared = ds.successes + ds.failures > 0 && after.vitals.deathSaves.successes + after.vitals.deathSaves.failures === 0;

  const text = res.ok ? res.text : null;
  const changed =
    pools.length > 0 ||
    storage !== null ||
    ends.length > 0 ||
    deathSavesCleared ||
    after.vitals.hp !== character.vitals.hp ||
    after.vitals.temp !== character.vitals.temp ||
    after.vitals.exhaustion !== character.vitals.exhaustion ||
    hitDice.some((h) => h.from !== h.to) ||
    (!character.combat.cloakOn && after.combat.cloakOn);

  return {
    kind,
    call,
    nothing: !changed,
    hp: { from: character.vitals.hp, to: after.vitals.hp, max },
    tempHp: { from: character.vitals.temp, to: after.vitals.temp },
    hitDice,
    exhaustion: { from: character.vitals.exhaustion, to: after.vitals.exhaustion },
    pools,
    storage,
    ends,
    deathSavesCleared,
    text,
  };
}
