import * as C from '../engine-core/index.ts';
let camp = C.createTavernAmbushCampaign();
const gm = { role: 'gm' } as const;
let seed = 12345; const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function d(cmd: any, quiet = false) {
  const o = C.dispatchAction(camp, gm, cmd, rng);
  if (!o.ok) { console.log('ERR', cmd.type, (o as any).error); return o as any; }
  camp = o.campaign; if (!quiet) console.log('>', cmd.type, '|', o.summary, '| ev:', o.events.map(e => e.kind).join(','), o.data ? JSON.stringify(o.data).slice(0, 200) : '');
  return o as any;
}
d({ type: 'party:remove_hero', heroId: 'hero-vesper' });
d({ type: 'encounter:remove_combatant', combatantId: 'foe-hidden-lookout' });
d({ type: 'encounter:remove_combatant', combatantId: 'foe-captain-vane' });
d({ type: 'party:add_hero', heroId: 'chadwick', character: C.makeDefaultCharacter(), addToEncounter: true });
const sb = { ...C.CAPTAIN_VANE_STATBLOCK, id: 'captain-harker-brass', name: 'Captain Harker Brass' };
const sp = d({ type: 'encounter:spawn', statblock: sb, zoneId: 'zone-tavern-floor', visibility: { hidden: false, hpVisibility: 'bloodied', acVisible: false }, rollInitiative: true });
const capId = sp.data.spawnedIds[0];
d({ type: 'spatial:move_combatant', move: { kind: 'engage', combatantId: capId, targetCombatantId: 'hero-garrick' } });
d({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: 'chadwick', cover: 'none' } });
const ri = d({ type: 'encounter:roll_initiative', rerollAll: true });
console.log('rolls', JSON.stringify(ri.data));
console.log('order', camp.encounter!.order.map(e => `${e.combatantId}:${e.initiative}`).join(' '), 'turn', camp.encounter!.turnIndex);
// hero attack via character engine
d({ type: 'spatial:move_combatant', move: { kind: 'engage', combatantId: 'chadwick', targetCombatantId: capId } });
let hero = camp.party['chadwick'];
const plan = C.planRoll(hero, { kind: 'attack', attackId: 'atk-bb' });
console.log('plan', JSON.stringify({ mode: plan.mode, dice: plan.dice, adv: plan.advantageReasons, dis: plan.disadvantageReasons, bonus: plan.bonus.total, extra: plan.extraDice, sneak: plan.sneakAttack, marks: plan.marks, title: plan.title, consumes: plan.consumes }));
const res = C.rollD20(plan, rng);
console.log('res', JSON.stringify({ d20s: res.d20s, kept: res.kept, total: res.total, crit: res.critical, nat1: res.natural1, tag: res.tag, canLucky: res.canLucky, canFavored: res.canFavored, detail: res.detail, changes: res.changes }));
const dp = C.planDamage(hero, 'atk-bb', { afterRoll: res });
console.log('dplan', JSON.stringify({ crit: dp.crit, terms: dp.terms, flat: dp.flat.total, sneak: dp.sneakAttack, follow: dp.followUps, save: dp.save, flatAfter: dp.flatAfter }));
const dr = C.rollDamage(dp, rng);
console.log('dres', JSON.stringify({ rolls: dr.rolls, total: dr.total, detail: dr.detail, tag: dr.tag, changes: dr.changes }));
const m = d({ type: 'combatant:mutate', combatantId: capId, damage: { amount: dr.total, damageType: 'piercing', isMagical: true } });
console.log('dmg ev', JSON.stringify(m.events));
const cr = d({ type: 'party:character_command', heroId: 'chadwick', commandName: 'commitRoll', args: { roll: res, damage: dr } });
console.log('econ after', JSON.stringify(camp.encounter!.combatants['chadwick'].economy), JSON.stringify(camp.party['chadwick'].combat.economy));
const fu = C.rollFollowUp(camp.party['chadwick'], 'booming-blade-move', rng);
console.log('followup', JSON.stringify(fu));
// lucky
try { const l = C.applyLucky(res, camp.party['chadwick'], rng); console.log('lucky', JSON.stringify({ d20s: l.d20s, kept: l.kept, total: l.total, title: l.title, boosts: l.boosts, changes: l.changes })); } catch (e: any) { console.log('lucky err', e.message); }
// monster attacks hero with pause
for (let i = 0; i < 12; i++) {
  const a = d({ type: 'combat:resolve_attack', attackerId: capId, targetId: 'chadwick', actionId: 'corsair-sabre', pauseForReactions: true }, true);
  const ev = a.events.find((e: any) => e.kind === 'combat:attack');
  console.log('atk', JSON.stringify({ mode: ev.rollMode, d20s: ev.d20s, kept: ev.keptD20, total: ev.attackTotal, ac: ev.targetAc, hit: ev.isHit, crit: ev.isCrit, dmg: ev.damagePopped, bd: ev.damageBreakdown, prompt: ev.promptId, trig: ev.reactionTriggers.map((t: any) => `${t.combatantId}:${t.reactionId}:${t.eligible}:${t.verdict}`) }));
  if (ev.promptId) {
    const pr = camp.pendingPrompts.find(p => p.id === ev.promptId)!;
    console.log('prompt', JSON.stringify(pr).slice(0, 700));
    const r = d({ type: 'prompt:respond', promptId: ev.promptId, responderHeroId: 'chadwick', action: 'reaction', reactionId: 'shield' });
    console.log('resp ev', JSON.stringify(r.events).slice(0, 600));
    console.log('hero hp', camp.encounter!.combatants['chadwick'].hp, 'effects', JSON.stringify(camp.encounter!.timedEffects).slice(0, 400));
    break;
  }
}
const adv = d({ type: 'encounter:advance_turn' });
console.log('adv ev', JSON.stringify(adv.events));
const chk = d({ type: 'combat:resolve_check', combatantId: capId, checkKind: 'save', ability: 'INT', dc: 14 });
console.log('chk', JSON.stringify(chk.events), JSON.stringify(chk.data));
console.log('undoCursor', camp.undoCursor, 'log', camp.eventLog.length);
