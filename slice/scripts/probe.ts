import * as C from '../engine-core/index.ts';
const camp0 = C.createTavernAmbushCampaign();
const gm = { role: 'gm' } as const;
let camp = camp0;
function d(cmd: any, rng?: any) {
  const o = C.dispatchAction(camp, gm, cmd, rng);
  if (!o.ok) { console.log('ERR', cmd.type, (o as any).error); return o; }
  camp = o.campaign; return o;
}
d({ type: 'party:remove_hero', heroId: 'hero-vesper' });
const o = d({ type: 'party:add_hero', heroId: 'chadwick', character: C.makeDefaultCharacter(), addToEncounter: true });
console.log('add', o.ok, o.summary);
const enc = camp.encounter!;
console.log('order', enc.order.map(e => `${e.combatantId}:${e.initiative}`).join(' '));
for (const c of Object.values(enc.combatants)) {
  console.log(`\n== ${c.id} | ${c.name} | ${c.side} hp ${c.hp}/${c.maxHp} ac ${c.ac.total} vis ${JSON.stringify(c.visibility)} hidden ${c.hidden} cond ${c.conditions} react ${c.reactionAbilities} speed ${JSON.stringify(c.speed)}`);
  console.log('  actions:', c.actions.map(a => `${a.id}[${a.kind}] ${a.toHit?.total ?? ''} ${(a.damage||[]).map(x=>x.formula+' '+x.damageType).join('+')}${a.save?` save ${a.save.ability} ${a.save.dc}`:''}`).join(' | '));
  console.log('  bonus:', c.bonusActions.map(a => a.id).join(','), ' reactions:', c.reactions.map(a => a.id).join(','));
  console.log('  res:', c.resources.map(r => `${r.id} ${r.cur}/${r.max}`).join(', '), ' econ', JSON.stringify(c.economy));
}
const sp: any = camp.scenes[camp.activeSceneId].spatial;
console.log('\nplacements', JSON.stringify(sp.placements));
const hero = camp.party['chadwick'];
const der = C.derive(hero);
console.log('\nattacks', der.attacks.map(a => `${a.id} | ${a.name} | ${a.kind} | cost ${a.cost} | hit ${a.toHit?.total} | dc ${a.saveDc} | ${a.hitLabel} | ${a.damageLabel} | sneak ${JSON.stringify(a.sneakAttack)} | ready ${JSON.stringify(a.readiness)}`).join('\n'));
console.log('\nresources', der.resources.map(r => `${r.id} ${r.cur}/${r.max} ${r.recharge}`).join(', '));
console.log('\nhero.combat', JSON.stringify(hero.combat));
console.log('\nfeatures', C.featureGroups(hero).map(g => `${g.label}: ` + g.features.map((f: any) => `${f.id}(${f.name})`).join(', ')).join('\n'));
console.log('\npools', C.poolViews(hero).map(p => `${p.id} ${p.cur}/${p.max}`).join(', '));
console.log('\ncommands', C.COMMAND_NAMES.join(' '));
console.log('\nspells', JSON.stringify(hero.spells?.slice?.(0, 3) ?? Object.keys(hero as any)));
console.log('\nitems', (hero as any).items.map((i: any) => `${i.id}:${i.name}x${i.qty ?? ''}`).join(' | '));
console.log('\ncasting', JSON.stringify(der.casting).slice(0, 1500));
console.log('\nmovement', JSON.stringify(der.movement), 'init', JSON.stringify(der.initiative).slice(0, 300));
console.log('\nkeys of hero', Object.keys(hero));
