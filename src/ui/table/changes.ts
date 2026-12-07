/**
 * What would change: the difference between the sheet now and the sheet after a command, in plain
 * lines, for showing before he commits. Both sides are controllers (the live one, and the one the
 * adapter builds for a copy with `after()`), so every number is the engine's own; nothing here
 * knows a rule. The lines are in order of weight: what protects him, how he moves, what he can
 * play, then the smaller numbers.
 */
import type { PlayController } from '../view/controller';
import { signed } from '../view/format';
import { buildHand, type TableCard } from './hand';

export interface ChangeLine {
  text: string;
  tone: 'good' | 'bad' | 'plain';
}

const list = (names: string[], max = 4): string => (names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`);
const diceOf = (k: TableCard): string | null => (k.roll ? (k.roll.outlook.flat10 ? 'counts as 10' : `${k.roll.outlook.pool}d20${k.roll.outlook.mode === 'dis' ? ', lowest' : k.roll.outlook.pool > 1 ? ', highest' : ''}`) : null);

/** All values of a list moved by the same amount: that amount, else null. */
function common(pairs: [number, number][]): number | null {
  const deltas = pairs.map(([x, y]) => y - x);
  if (deltas.length === 0 || deltas.some((d) => d !== deltas[0]) || deltas[0] === 0) return null;
  return deltas[0]!;
}

export function changesBetween(a: PlayController, b: PlayController): ChangeLine[] {
  const out: ChangeLine[] = [];
  const say = (text: string, tone: ChangeLine['tone'] = 'plain') => out.push({ text, tone });
  const A = a.live;
  const B = b.live;

  // ---- what protects him
  if (a.ac !== b.ac) say(`Armor class ${a.ac} → ${b.ac}`, b.ac > a.ac ? 'good' : 'bad');
  if (A.cloakOn !== B.cloakOn) say(B.cloakOn ? 'Attackers have disadvantage against you' : 'Attackers no longer have disadvantage against you', B.cloakOn ? 'good' : 'bad');
  if (A.hp !== B.hp) say(`Hit points ${A.hp} → ${B.hp}`, B.hp > A.hp ? 'good' : 'bad');
  if (A.tempHp !== B.tempHp) say(`Temporary hit points ${A.tempHp} → ${B.tempHp}`, B.tempHp > A.tempHp ? 'good' : 'bad');
  if (A.resistAll !== B.resistAll) say(B.resistAll ? 'Resistance to all damage' : 'No more resistance to all damage', B.resistAll ? 'good' : 'bad');
  if (A.shieldUp !== B.shieldUp) say(B.shieldUp ? 'The Shield spell is up' : 'The Shield spell ends', B.shieldUp ? 'good' : 'plain');
  if (A.ward !== B.ward) say(B.ward ? `${b.view.vitals.ward.name}: ${b.view.vitals.ward.effect}` : `${a.view.vitals.ward.name} ends`, B.ward ? 'good' : 'bad');

  // ---- how he moves
  if (a.speed.value !== b.speed.value || a.speed.unit !== b.speed.unit) say(`Speed ${a.speed.value} ${a.speed.unit} → ${b.speed.value} ${b.speed.unit}`, b.speed.value >= a.speed.value && !b.speed.zero ? 'plain' : 'bad');
  if (a.load.carried !== b.load.carried) say(`Carried ${a.load.carried} lb → ${b.load.carried} lb of ${b.load.capacity}`);
  if (a.load.canFly !== b.load.canFly) say(b.load.reason, b.load.canFly ? 'good' : 'bad');

  // ---- states
  const names = (c: PlayController) => new Map(c.live.active.map((x) => [`${x.group}:${x.id}`, x.name]));
  const [an, bn] = [names(a), names(b)];
  for (const [k, name] of bn) if (!an.has(k)) say(k.startsWith('concentration') ? `Concentrating on ${name}` : `${name}: on`);
  for (const [k, name] of an) if (!bn.has(k)) say(k.startsWith('concentration') ? `Concentration on ${name} ends` : `${name}: ends`, k.startsWith('concentration') ? 'bad' : 'plain');
  if (A.exhaustion !== B.exhaustion) say(`Exhaustion ${A.exhaustion} → ${B.exhaustion}`, B.exhaustion < A.exhaustion ? 'good' : 'bad');
  if (A.inspiration !== B.inspiration) say(B.inspiration ? 'You hold Inspiration' : 'Inspiration is gone');
  if (A.clockworkArmed !== B.clockworkArmed) say(B.clockworkArmed ? 'Your next attack roll counts as 10, no die' : 'Your next attack roll is rolled as usual');
  if (A.rollMode !== B.rollMode) say(B.rollMode === 'adv' ? 'Advantage by hand on every roll until you take it off' : B.rollMode === 'dis' ? 'Disadvantage by hand on every roll until you take it off' : 'Rolls go back to what the rules say');

  // ---- the turn and the pools
  for (const t of ['action', 'bonus', 'reaction'] as const) if (A.economy[t] !== B.economy[t]) say(`${t === 'bonus' ? 'Bonus action' : t === 'action' ? 'Action' : 'Reaction'}: ${B.economy[t] ? 'used' : 'back'}`, B.economy[t] ? 'plain' : 'good');
  for (const p of a.view.pools) {
    const [x, y] = [A.pools[p.id], B.pools[p.id]];
    if (x !== undefined && y !== undefined && x !== y && !(p.kind === 'pool' && a.view.pools.some((q) => q.pips && q.term === p.term))) say(`${p.name} ${x} → ${y} of ${p.max}`, y > x ? 'good' : 'plain');
  }
  if (a.attunedCount !== b.attunedCount) say(`Attuned items ${a.attunedCount} → ${b.attunedCount} of ${b.view.inventory.attunement.max}`);

  // ---- the hand
  const [ha, hb] = [buildHand(a), buildHand(b)];
  const before = new Map(ha.map((k) => [k.id, k]));
  const after = new Map(hb.map((k) => [k.id, k]));
  const gained = hb.filter((k) => !before.has(k.id)).map((k) => k.name);
  const lost = ha.filter((k) => !after.has(k.id)).map((k) => k.name);
  if (gained.length) say(`New in your hand: ${list(gained)}`, 'good');
  if (lost.length) say(`Leaves your hand: ${list(lost)}`, 'bad');
  const nowOk: string[] = [];
  const stillNot: string[] = [];
  const nowNot = new Map<string, string[]>();
  const dice: string[] = [];
  const sneakOn: string[] = [];
  const sneakOff: string[] = [];
  const sources: string[] = [];
  for (const k of hb) {
    const was = before.get(k.id);
    if (!was) continue;
    if (!was.playable && k.playable) nowOk.push(k.name);
    if (was.playable && !k.playable) nowNot.set(k.why ?? 'not now', [...(nowNot.get(k.why ?? 'not now') ?? []), k.name]);
    // still out of reach, for a new reason of its own (the bow is drawn; the shield is in the way)
    if (was.dimBy === 'own' && k.dimBy === 'own' && was.why !== k.why && k.whyLong) stillNot.push(`${k.name}, still not: ${k.whyLong.replace(/\.$/, '')}`);
    const [d0, d1] = [diceOf(was), diceOf(k)];
    if (d0 && d1 && d0 !== d1 && k.group !== 'check') dice.push(`${k.name}: ${d0} → ${d1}`);
    if (was.sneak && k.sneak && was.sneak.applies !== k.sneak.applies) (k.sneak.applies ? sneakOn : sneakOff).push(k.name);
    if (was.stat && k.stat && was.stat.value !== k.stat.value) say(`${k.name}: ${was.stat.value} → ${k.stat.value} ${k.stat.label}`);
    else if (was.aside !== k.aside && was.aside && k.aside) say(`${k.name}: ${was.aside} → ${k.aside}`);
    for (const s of was.sources) {
      const s2 = k.sources.find((q) => q.id === s.id);
      if (!s2 && s.left > 0) sources.push(`${k.name}: no longer from ${s.label.toLowerCase()}`);
      else if (s2 && !s.blocked && s2.blocked) sources.push(`${k.name}: ${s.label.toLowerCase()} out of reach`);
    }
  }
  if (nowOk.length) say(`You can play: ${list(nowOk)}`, 'good');
  for (const s of stillNot.slice(0, 2)) say(s, 'bad');
  for (const [why, cards] of nowNot) say(`Cannot be played (${why.toLowerCase()}): ${list(cards)}`, 'bad');
  // attack cards usually change dice together: say it once when they do
  if (dice.length > 2 && new Set(dice.map((d) => d.replace(/^[^:]*: /, ''))).size === 1) say(`Attack rolls: ${dice[0]!.replace(/^[^:]*: /, '')}`);
  else for (const d of dice.slice(0, 3)) say(d);
  if (sneakOn.length) say(`Sneak Attack applies: ${list(sneakOn, 3)}`, 'good');
  if (sneakOff.length) say(`No Sneak Attack: ${list(sneakOff, 3)}`, 'bad');
  for (const s of sources.slice(0, 3)) say(s, 'bad');

  // ---- the smaller numbers
  const [va, vb] = [a.view, b.view];
  if (va.vitals.initiative.bonus !== vb.vitals.initiative.bonus) say(`Initiative ${signed(va.vitals.initiative.bonus)} → ${signed(vb.vitals.initiative.bonus)}`);
  const initAdv = [a, b].map((c) => c.outlook(c.view.vitals.initiative).mode);
  if (initAdv[0] !== initAdv[1]) say(initAdv[1] === 'adv' ? 'Advantage on initiative' : 'No more advantage on initiative', initAdv[1] === 'adv' ? 'good' : 'bad');
  for (const p of va.vitals.passives) {
    const q = vb.vitals.passives.find((x) => x.label === p.label);
    if (q && q.value !== p.value) say(`Passive ${p.label} ${p.value} → ${q.value}`, q.value > p.value ? 'good' : 'bad');
  }
  const savePairs = va.saves.map((s): [number, number] => [s.roll.bonus, vb.saves.find((x) => x.key === s.key)?.roll.bonus ?? s.roll.bonus]);
  const saveAll = common(savePairs);
  if (saveAll !== null) say(`Every saving throw ${signed(saveAll)}`, saveAll > 0 ? 'good' : 'bad');
  else va.saves.forEach((s, i) => savePairs[i]![0] !== savePairs[i]![1] && say(`${s.key} save ${signed(savePairs[i]![0])} → ${signed(savePairs[i]![1])}`));
  const skillPairs = va.skills.map((s): [number, number] => [s.roll.bonus, vb.skills.find((x) => x.name === s.name)?.roll.bonus ?? s.roll.bonus]);
  const skillAll = common(skillPairs);
  if (skillAll !== null) say(`Every ability check ${signed(skillAll)}`, skillAll > 0 ? 'good' : 'bad');
  else {
    const moved = va.skills.filter((_, i) => skillPairs[i]![0] !== skillPairs[i]![1]);
    for (const s of moved.slice(0, 3)) {
      const i = va.skills.indexOf(s);
      say(`${s.name} ${signed(skillPairs[i]![0])} → ${signed(skillPairs[i]![1])}`);
    }
    if (moved.length > 3) say(`${moved.length - 3} more skills change`);
  }
  if (va.vitals.spellSaveDc !== vb.vitals.spellSaveDc) say(`Spell save DC ${va.vitals.spellSaveDc} → ${vb.vitals.spellSaveDc}`);
  const [sa, sb] = [va.vitals.senses.map((s) => `${s.name} ${s.range}`), vb.vitals.senses.map((s) => `${s.name} ${s.range}`)];
  for (const s of sa) if (!sb.includes(s)) say(`You lose ${s.toLowerCase()}`, 'bad');
  for (const s of sb) if (!sa.includes(s)) say(`You gain ${s.toLowerCase()}`, 'good');
  return out;
}
