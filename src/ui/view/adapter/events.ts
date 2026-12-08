/**
 * Play events from a change of the Character: whatever made the change (a click, an undo, a
 * remote caller), comparing the Character before and after says what happened. Rolls add their
 * own events in the adapter, because only the roll knows its natural 20 or its damage types.
 */
import type { Derived } from '../../../engine/types';
import type { Character } from '../../../model/types';
import type { PlayEvent, PlayState } from '../feedback';

export function eventsBetween(before: Character, after: Character, at: number): PlayEvent[] {
  if (before.identity.name !== after.identity.name) return [];
  const out: PlayEvent[] = [];
  const push = (e: Omit<PlayEvent, 'at'>) => out.push({ at, ...e });
  const vb = before.vitals;
  const va = after.vitals;

  if (va.hp < vb.hp || va.temp < vb.temp) {
    const lost = vb.hp - va.hp + Math.max(0, vb.temp - va.temp);
    if (lost > 0) push({ kind: 'damage-taken', tags: {}, amount: lost });
  }
  if (va.hp > vb.hp) push({ kind: vb.hp === 0 ? 'revived' : 'healing', tags: {}, amount: va.hp - vb.hp });
  if (va.temp > vb.temp) push({ kind: 'temp-hp', tags: {}, amount: va.temp - vb.temp });
  if (vb.hp > 0 && va.hp === 0) push({ kind: 'dropped-to-zero', tags: {} });

  for (const id of after.combat.conditions) if (!before.combat.conditions.includes(id)) push({ kind: 'condition-gained', tags: { condition: id } });
  for (const id of before.combat.conditions) if (!after.combat.conditions.includes(id)) push({ kind: 'condition-lost', tags: { condition: id } });
  for (const id of after.combat.selfStates) if (!before.combat.selfStates.includes(id)) push({ kind: 'state-gained', tags: { condition: id } });
  for (const id of before.combat.selfStates) if (!after.combat.selfStates.includes(id)) push({ kind: 'state-lost', tags: { condition: id } });

  for (const pool of after.resources) {
    const was = before.resources.find((r) => r.id === pool.id);
    if (!was) continue;
    if (pool.cur < was.cur) push({ kind: 'pool-spent', tags: { pool: pool.id }, amount: was.cur - pool.cur, sourceId: pool.id });
    if (pool.cur > was.cur) push({ kind: 'pool-restored', tags: { pool: pool.id }, amount: pool.cur - was.cur, sourceId: pool.id });
  }
  for (const item of after.items) {
    const was = before.items.find((i) => i.id === item.id);
    if (!was) continue;
    const lv = (i: typeof item) => (i.storage?.stored ?? []).reduce((n, s) => n + s.level, 0);
    if (item.storage && was.storage && lv(item) < lv(was)) push({ kind: 'pool-spent', tags: { pool: item.id }, amount: lv(was) - lv(item), sourceId: item.id });
    if (item.storage && was.storage && lv(item) > lv(was)) push({ kind: 'pool-restored', tags: { pool: item.id }, amount: lv(item) - lv(was), sourceId: item.id });
    if (item.qty < was.qty && item.effects.some((e) => e.type === 'consumable' || e.type === 'cast')) push({ kind: 'item-used', tags: {}, amount: was.qty - item.qty, sourceId: item.id });
  }

  const ds = va.deathSaves;
  const dsb = vb.deathSaves;
  if (ds.successes > dsb.successes) push({ kind: 'death-save', tags: { deathSave: 'success' }, amount: ds.successes - dsb.successes });
  if (ds.failures > dsb.failures) push({ kind: 'death-save', tags: { deathSave: ds.failures - dsb.failures >= 2 ? 'two-failures' : 'failure' }, amount: ds.failures - dsb.failures });

  // A rest or a new turn: read from the log line the command wrote.
  const last = after.log.at(-1);
  if (last && last !== before.log.at(-1)) {
    if (last.command === 'shortRest') push({ kind: 'rest', tags: { rest: 'short' }, text: last.text });
    else if (last.command === 'longRest') push({ kind: 'rest', tags: { rest: 'long' }, text: last.text });
    else if (last.command === 'rechargeAt') push({ kind: 'rest', tags: { rest: /^Dawn/.test(last.text) ? 'dawn' : 'dusk' }, text: last.text });
    else if (last.command === 'newTurn') push({ kind: 'new-turn', tags: {}, text: last.text });
    else if (last.command === 'castSpell') push({ kind: 'spell-cast', tags: {}, text: last.text });
  }
  return out;
}

export function playStateOf(c: Character, d: Derived): PlayState {
  const max = Math.max(1, d.hp.effectiveMax);
  const hp = c.vitals.hp;
  return {
    hidden: c.combat.selfStates.includes('hidden'),
    lowHp: hp > 0 && hp <= max / 4,
    hpFraction: Math.max(0, Math.min(1, hp / max)),
    concentrating: !!c.combat.concentration,
    mounted: c.combat.selfStates.includes('mounted') || c.movement.mode === 'mount',
    atZero: hp === 0,
    conditions: [...c.combat.conditions],
    states: [...c.combat.selfStates],
  };
}
