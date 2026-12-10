// Builds the hand and the sheet from engine data. Nothing here decides a rule:
// to-hit, odds, Sneak Attack and advantage all come from @chadwick/core.
import * as C from '@chadwick/core';
import { ATTACK_CARDS } from './content';
import { HERO, BALCONY, FLOOR, CELLAR } from './setup';
import type { CardView, HeroView, PoolView, TargetInfo, Tab } from './types';
import type { Referee } from './referee';

type Any = any;
const strip = (s: string | null | undefined) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\{\{[^|}]*\|([^}]*)\}\}/g, '$1').replace(/\{=[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function d20Mode(plan: Any): 'normal' | 'advantage' | 'disadvantage' | 'elven-accuracy' {
  if (plan.mode === 'advantage') return plan.dice === 3 ? 'elven-accuracy' : 'advantage';
  if (plan.mode === 'disadvantage') return 'disadvantage';
  return 'normal';
}

function targetInfoAttack(ref: Referee, row: Any, targetId: string): TargetInfo {
  const t = ref.comb(targetId);
  const melee = row.kind === 'melee';
  const sameZone = ref.zoneOf(HERO) === ref.zoneOf(targetId);
  const base: TargetInfo = { id: targetId, legal: true, odds: null, oddsRange: null, advantage: [], disadvantage: [], dice: 1, mode: 'normal', sneak: null, reactions: [], cover: null };
  if (!ref.alive(targetId)) return { ...base, legal: false, reason: 'Out of the fight' };
  if (melee && !sameZone) return { ...base, legal: false, reason: `Out of reach: ${ref.zoneOf(targetId) === BALCONY ? 'up on the balcony' : 'down on the floor'}` };
  if (ref.zoneOf(targetId) === CELLAR || ref.zoneOf(HERO) === CELLAR) if (!sameZone) return { ...base, legal: false, reason: 'No line of sight' };
  const engaged = ref.engaged(HERO).includes(targetId);
  if (melee && !engaged) {
    if (ref.aux.moveLeft < 15) return { ...base, legal: false, reason: 'No movement left to reach' };
    base.needsMove = 'step in 15 ft';
  }
  const { hero, notes } = ref.heroAgainst(targetId, row.id);
  const plan: Any = (C as Any).planRoll(hero, { kind: 'attack', attackId: row.id });
  const ac = ref.ac(targetId);
  const known = !!t.visibility?.acVisible;
  const mode = d20Mode(plan);
  const extraDice = (plan.extraDice as Any[]).map((e) => ({ count: e.dice.count, sides: e.dice.sides }));
  const oddsFor = (a: number) => Math.round((C as Any).estimateHitOdds({ toHitBonus: plan.bonus.total, targetAc: a, mode, extraDice }).hitPercent);
  base.toHit = plan.bonus.total;
  base.dice = plan.dice;
  base.mode = plan.mode === 'advantage' ? 'advantage' : plan.mode === 'disadvantage' ? 'disadvantage' : 'normal';
  base.advantage = [...new Set([...(plan.advantageReasons as string[]), ...notes.adv])];
  base.disadvantage = [...new Set([...(plan.disadvantageReasons as string[]), ...notes.dis])];
  if (known) base.odds = oddsFor(ac);
  else {
    const lo = ref.aux.acLo[targetId], hi = ref.aux.acHi[targetId];
    if (lo != null || hi != null) base.oddsRange = [oddsFor(hi ?? 22), oddsFor(lo ?? 10)];
  }
  const sv = plan.sneakAttack;
  if (sv) base.sneak = { eligible: !!sv.eligible, reason: String(sv.reason ?? ''), dice: sv.dice ?? 0 };
  if ((t.reactions as Any[]).some((r) => r.id === 'parry') && melee && !ref.aux.foeReaction[targetId]) base.reactions.push('He can still parry');
  if (t.cover && t.cover !== 'none') base.cover = t.cover === 'half' ? 'Half cover: +2 AC' : t.cover === 'three-quarters' ? 'Three-quarters cover: +5 AC' : 'Total cover';
  return base;
}

function targetInfoSave(ref: Referee, row: Any, targetId: string): TargetInfo {
  const base: TargetInfo = { id: targetId, legal: true, odds: null, oddsRange: null, advantage: [], disadvantage: [], dice: 1, mode: 'normal', sneak: null, reactions: [], cover: null, dc: row.saveDc ?? 14, saveAbility: 'INT' };
  if (!ref.alive(targetId)) return { ...base, legal: false, reason: 'Out of the fight' };
  if (ref.zoneOf(targetId) === CELLAR && ref.zoneOf(HERO) !== CELLAR) return { ...base, legal: false, reason: 'No line of sight' };
  if (ref.aux.sliver[targetId]) base.advantage.push('−1d4 on its save from the last sliver');
  return base;
}

function attackCard(ref: Referee, row: Any, econ: Any): CardView | null {
  const def = ATTACK_CARDS[row.id] ?? { name: row.name, art: row.kind === 'ranged' ? 'longbow' : row.kind === 'save' ? 'mindsliver' : 'rapier', tabs: ['attacks'] as Tab[], cost: (row.cost ?? 'action') as Any, tags: [row.kind] };
  const isReaction = row.cost === 'reaction' || def.cost === 'reaction';
  const targets: Record<string, TargetInfo> = {};
  for (const f of ref.ids('hostile')) {
    if (!ref.alive(f)) continue;
    targets[f] = row.kind === 'save' ? targetInfoSave(ref, row, f) : targetInfoAttack(ref, row, f);
  }
  const dmg: Any = (() => { try { return (C as Any).planDamage(ref.hero(), row.id, {}); } catch { return null; } })();
  const terms: string[] = dmg ? (dmg.terms as Any[]).map((t, i) => `${t.dice.count}d${t.dice.sides}${i === Math.max(0, dmg.flatAfter - 1) && dmg.flat.total ? ` + ${dmg.flat.total}` : ''} ${t.label === 'SA' ? 'Sneak Attack' : t.damageType ?? ''}`.trim()) : [];
  let enabled = true, why = '';
  if (isReaction) { enabled = false; why = def.note ?? 'A reaction: it comes up when it can be used'; }
  else if (econ.action) { enabled = false; why = 'Your action is spent'; }
  else if (row.readiness && row.readiness.ready === false) { enabled = false; why = strip(row.readiness.note) || 'Not in hand'; }
  else if (!Object.values(targets).some((t) => t.legal)) { enabled = false; why = Object.values(targets)[0]?.reason ?? 'No target'; }
  const big = row.kind === 'save' ? `DC ${row.saveDc}` : signed(row.toHit?.total ?? 0);
  return {
    id: `atk:${row.id}`, name: def.name, art: def.art, cost: isReaction ? 'reaction' : 'action', tabs: def.tabs, kind: row.kind === 'save' ? 'save' : row.kind === 'ranged' ? 'ranged' : 'melee',
    big, small: row.kind === 'save' ? 'Int save' : 'to hit', note: isReaction ? (def.note ?? '') : row.kind === 'melee' ? 'Action · 5 ft' : row.kind === 'save' ? 'Action · 60 ft' : `Action · ${/\((.*)\)/.exec(row.name)?.[1] ?? 'ranged'}`,
    detail: [...terms.filter((t) => !/Sneak Attack/.test(t)), ...(def.detail ?? [])], tags: def.tags, enabled, disabledReason: why, needsTarget: !isReaction, targets, options: null, uses: null, hotkey: def.hotkey,
  };
}

const simple = (id: string, name: string, art: string, cost: CardView['cost'], tabs: Tab[], big: string, small: string, note: string, detail: string[], tags: string[], enabled: boolean, why: string, extra: Partial<CardView> = {}): CardView => ({
  id, name, art, cost, tabs, kind: 'utility', big, small, note, detail, tags, enabled, disabledReason: why, needsTarget: false, targets: {}, options: null, uses: null, ...extra,
});

export function buildCards(ref: Referee): CardView[] {
  const hero = ref.hero();
  if (!hero) return [];
  const der: Any = C.derive(hero);
  const econ = hero.combat.economy;
  const myTurn = ref.activeId() === HERO;
  const pool = (id: string) => (der.resources as Any[]).find((r) => r.id === id);
  const cards: CardView[] = [];
  const order = ['atk-rapier', 'atk-bb', 'atk-gfb', 'atk-ms', 'atk-bow', 'atk-dag', 'atk-dag-melee', 'atk-oa'];
  const rows = [...(der.attacks as Any[])].sort((a, b) => (order.indexOf(a.id) + 99) % 99 - (order.indexOf(b.id) + 99) % 99);
  for (const row of rows) { const c = attackCard(ref, row, econ); if (c) cards.push(c); }

  const bonusSpent = econ.bonus, actionSpent = econ.action;
  const inMelee = ref.engaged(HERO).length > 0;
  const feats = new Set((hero.features as Any[]).map((f) => f.id));

  if (feats.has('cunning-action')) cards.push(simple('feat:cunning-action', 'Cunning Action', 'cunning', 'bonus', ['ready', 'bonus'], '', '', 'Bonus · Dash, Disengage, Hide', ['Dash: 30 ft more this turn', 'Disengage: leave melee safely', 'Hide: Stealth against their Perception'], ['rogue', 'move'], !bonusSpent, 'Your bonus action is spent', { options: ['Dash', 'Disengage', 'Hide'], hotkey: 'T' }));
  if (feats.has('steady-aim')) cards.push(simple('feat:steady-aim', 'Steady Aim', 'steadyaim', 'bonus', ['bonus'], '', '', 'Bonus · advantage, no moving', ['Advantage on your next attack this turn', 'Your speed is 0 until the turn ends', ref.aux.moveLeft < ref.comb(HERO).speed.walk ? 'You have already moved this turn' : ''].filter(Boolean), ['rogue', 'aim'], !bonusSpent && ref.aux.moveLeft >= ref.comb(HERO).speed.walk && !ref.aux.aimed, bonusSpent ? 'Your bonus action is spent' : 'Only before you move'));
  const sw = pool('second-wind');
  if (feats.has('second-wind') && sw) cards.push(simple('feat:second-wind', 'Second Wind', 'secondwind', 'bonus', ['bonus'], '1d10+1', 'heal', 'Bonus · once per short rest', ['Regain 1d10 + 1 hit points'], ['fighter', 'heal'], !bonusSpent && sw.cur > 0 && ref.comb(HERO).hp < ref.comb(HERO).maxHp, bonusSpent ? 'Your bonus action is spent' : sw.cur <= 0 ? 'Used. Back after a short rest' : 'You are at full health', { kind: 'heal', uses: { cur: sw.cur, max: sw.max, label: 'short rest' } }));
  const rq = pool('raven-queen');
  if (feats.has('blessing-of-the-raven-queen') && rq) cards.push(simple('feat:raven-queen', 'Raven Queen’s Step', 'raven', 'bonus', ['bonus', 'moves'], '30 ft', 'teleport', 'Bonus · teleport, resist all', ['Teleport up to 30 ft, out of melee, no opportunity attacks', 'Resistance to all damage until your next turn'], ['teleport', 'shadow'], !bonusSpent && rq.cur > 0, bonusSpent ? 'Your bonus action is spent' : 'None left until a long rest', { options: ref.zoneOf(HERO) === FLOOR ? ['Stay on the floor', 'To the balcony'] : ['Stay on the balcony', 'To the floor'], uses: { cur: rq.cur, max: rq.max, label: 'long rest' } }));

  // reactions: shown so the player knows what is armed
  const casting = (id: string) => (der.casting as Any[]).find((c) => c.spell === id);
  const charges = (id: string) => (casting(id)?.sources as Any[] | undefined)?.filter((s) => s.kind !== 'scroll').reduce((n, s) => n + (s.available > 99 ? 0 : s.available), 0) ?? 0;
  const reactSpent = econ.reaction;
  const armed = (ok: boolean, none: string) => (reactSpent ? 'Your reaction is spent this round' : ok ? '' : none);
  if (casting('shield')) cards.push(simple('spell:shield', 'Shield', 'shield', 'reaction', ['ready', 'reactions', 'spells'], '+5', 'AC', 'Reaction · when you are hit', ['+5 AC until your next turn, including against the hit that triggered it', `${charges('shield')} casts ready (ring and slots)`], ['abjuration', 'reaction'], false, armed(charges('shield') > 0, 'No charges or slots left') || 'It comes up when you are hit', { kind: 'reaction', hotkey: 'Y', uses: { cur: charges('shield'), max: charges('shield'), label: 'casts' } }));
  if (feats.has('uncanny-dodge')) cards.push(simple('react:uncanny-dodge', 'Uncanny Dodge', 'uncanny', 'reaction', ['reactions'], '½', '', 'Reaction · when an attacker you see hits', ['Halve the damage of that attack'], ['rogue', 'reaction'], false, armed(true, '') || 'It comes up when you are hit', { kind: 'reaction' }));
  if (casting('absorb-elements')) cards.push(simple('spell:absorb-elements', 'Absorb Elements', 'absorb', 'reaction', ['reactions', 'spells'], 'Resist', '', 'Reaction · fire, cold, lightning, acid, thunder', ['Resistance to that damage until your next turn', 'Your next melee hit deals +1d6 of it'], ['abjuration', 'reaction'], false, armed(charges('absorb-elements') > 0, 'No charges or slots left') || 'It comes up when the right damage hits you', { kind: 'reaction', uses: { cur: charges('absorb-elements'), max: charges('absorb-elements'), label: 'casts' } }));

  // spells that take an action
  const conc = ref.comb(HERO)?.concentration?.spellId;
  if (casting('bless')) cards.push(simple('spell:bless', 'Bless', 'bless', 'action', ['spells'], '+1d4', '', 'Action · you and two allies · concentration', ['+1d4 on attack rolls and saving throws', 'Lasts while you concentrate'], ['enchantment', 'buff'], !actionSpent && conc !== 'bless' && charges('bless') > 0, actionSpent ? 'Your action is spent' : conc === 'bless' ? 'Already up' : 'No charges or slots left', { uses: { cur: charges('bless'), max: charges('bless'), label: 'casts' } }));
  if (casting('guidance')) cards.push(simple('spell:guidance', 'Guidance', 'guidance', 'action', ['spells'], '+1d4', '', 'Action · your next ability check · concentration', ['+1d4 on one ability check of your choice'], ['divination', 'buff'], !actionSpent && conc !== 'guidance', actionSpent ? 'Your action is spent' : 'Already up'));

  // consumables straight from the item list
  for (const item of hero.items as Any[]) {
    const use = (item.effects as Any[] | undefined)?.find((e) => e.type === 'consumable');
    if (!use || !/potion|oil/i.test(item.name)) continue;
    const heal = use.use?.kind === 'heal';
    const dice = use.use?.dice?.[0];
    const qty = item.qty ?? 0;
    const card = simple(`item:${item.id}`, item.name, 'potion', 'action', ['items'], heal && dice ? `${dice.count}d${dice.sides}+${use.use.flat ?? 0}` : `×${qty}`, heal ? 'heal' : '', `Action · ${qty} left`, [strip(item.note)], ['item', heal ? 'heal' : 'buff'], !actionSpent && qty > 0, actionSpent ? 'Your action is spent' : 'None left', { kind: heal ? 'heal' : 'utility', uses: { cur: qty, max: qty, label: 'left' } });
    if (heal) {
      card.needsTarget = true;
      for (const p of ref.ids('party')) {
        if (!ref.alive(p)) continue;
        const c = ref.comb(p);
        const near = ref.zoneOf(p) === ref.zoneOf(HERO);
        card.targets[p] = { id: p, legal: near && c.hp < c.maxHp, reason: !near ? 'Too far away' : 'At full health', odds: null, oddsRange: null, advantage: [], disadvantage: [], dice: 1, mode: 'normal', sneak: null, reactions: [], cover: null };
      }
      if (!Object.values(card.targets).some((t) => t.legal) && card.enabled) { card.enabled = false; card.disabledReason = 'Nobody here is hurt'; }
    }
    cards.push(card);
  }

  // what anyone can do
  const foesHere = ref.foes().filter((f) => ref.zoneOf(f) === ref.zoneOf(HERO));
  cards.push(simple('act:dash', 'Dash', 'dash', 'action', ['moves'], '+30', 'ft', 'Action · move again', ['Your movement for the turn is doubled'], ['move'], !actionSpent, 'Your action is spent'));
  cards.push(simple('act:disengage', 'Disengage', 'disengage', 'action', ['moves'], '', '', 'Action · leave melee safely', ['Moving does not provoke opportunity attacks this turn'], ['move'], !actionSpent && inMelee, actionSpent ? 'Your action is spent' : 'You are not in melee'));
  cards.push(simple('act:dodge', 'Dodge', 'dodge', 'action', ['moves'], '', '', 'Action · attacks against you have disadvantage', ['Until your next turn, while you can see the attacker'], ['defend'], !actionSpent && !ref.comb(HERO).dodging, actionSpent ? 'Your action is spent' : 'Already dodging'));
  cards.push(simple('act:hide', 'Hide', 'hide', 'action', ['moves'], signed(der.skills.stealth.bonus.total), 'Stealth', 'Action · against their Perception', ['Hidden: advantage on your next attack', 'Cunning Action does the same as a bonus action'], ['stealth'], !actionSpent && !inMelee, actionSpent ? 'Your action is spent' : 'Not with a blade in your face'));
  const help = simple('act:help', 'Help', 'help', 'action', ['moves'], '', '', 'Action · call an opening for an ally', ['The next ally to attack that foe has advantage'], ['help'], !actionSpent && foesHere.length > 0, actionSpent ? 'Your action is spent' : 'Nobody close enough');
  help.needsTarget = true;
  for (const f of foesHere) help.targets[f] = { id: f, legal: true, odds: null, oddsRange: null, advantage: [], disadvantage: [], dice: 1, mode: 'normal', sneak: null, reactions: [], cover: null };
  cards.push(help);

  // moving between the places of this scene
  const fly = ref.comb(HERO).speed.fly > 0;
  const zcost = fly ? 15 : 30;
  for (const z of Object.values(ref.spatial.zones as Record<string, Any>)) {
    if (z.id === ref.zoneOf(HERO)) continue;
    const locked = z.id === CELLAR;
    const name = z.id === BALCONY ? 'Up to the balcony' : z.id === FLOOR ? 'Down to the floor' : 'The cellar trapdoor';
    const leaving = ref.engaged(HERO).filter((f) => !ref.aux.attackedThisTurn.includes(f) && !ref.aux.foeReaction[f]);
    const detail = locked ? ['Locked. DC 14 to open, and nobody has the time.'] : [fly ? 'Shadow-Step Boots: fly 15 ft' : 'By the stairs: 30 ft', leaving.length ? `${leaving.map((f) => ref.short(f)).join(' and ')} may strike as you go` : inMelee ? 'Fancy Footwork: the foe you attacked cannot strike as you go' : 'Nobody is close enough to stop you'];
    cards.push(simple(`move:zone:${z.id}`, name, z.id === CELLAR ? 'hide' : 'boots', 'free', ['moves'], `${zcost}`, 'ft', locked ? 'Locked' : `Move · ${fly ? 'fly' : 'stairs'}`, detail, ['move', 'zone'], !locked && ref.aux.moveLeft >= zcost, locked ? 'The trapdoor is locked' : 'Not enough movement left'));
  }
  if (inMelee) cards.push(simple('move:back', 'Step back', 'disengage', 'free', ['moves'], '10', 'ft', 'Move · out of melee', [ref.engaged(HERO).filter((f) => !ref.aux.attackedThisTurn.includes(f) && !ref.aux.foeReaction[f]).length ? 'Anyone you did not attack may strike as you go' : 'Fancy Footwork: nobody gets a swing'], ['move'], ref.aux.moveLeft >= 10, 'Not enough movement left'));

  if (!myTurn) for (const c of cards) if (c.enabled) { c.enabled = false; c.disabledReason = 'Not your turn'; }
  return cards;
}

export function buildHeroView(ref: Referee): HeroView {
  const hero: Any = ref.hero();
  const c: Any = ref.comb(HERO);
  const der: Any = C.derive(hero);
  const keys = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
  const pools: PoolView[] = [];
  const want: [string, string, PoolView['shape']][] = [['lucky', 'Lucky', 'dot'], ['sorcerer-slots-1', 'Slots', 'diamond'], ['ring-levels', 'Ring', 'diamond'], ['second-wind', 'Second Wind', 'dot'], ['raven-queen', 'Raven Queen', 'dot'], ['favored-by-the-gods', 'Favored', 'dot']];
  for (const [id, name, shape] of want) { const r = (der.resources as Any[]).find((x) => x.id === id); if (r) pools.push({ id, name, cur: r.cur, max: r.max, shape }); }
  const states: HeroView['states'] = [];
  if (c.displaced) states.push({ label: 'Displaced', tone: 'good' });
  const self: string[] = hero.combat.selfStates ?? [];
  if (self.includes('hidden')) states.push({ label: 'Hidden', tone: 'good' });
  if (self.includes('steady-aim')) states.push({ label: 'Steady Aim', tone: 'good' });
  if (c.dodging) states.push({ label: 'Dodging', tone: 'good' });
  if (!hero.combat.economy.sneakAttack) states.push({ label: 'Sneak Attack ready', tone: 'info' });
  for (const e of hero.combat.effects as Any[]) states.push({ label: String(e.key).replace(/-/g, ' ').replace(/^\w/, (m) => m.toUpperCase()), tone: 'good' });
  for (const cond of c.conditions as string[]) states.push({ label: cond[0].toUpperCase() + cond.slice(1), tone: 'bad' });
  const features = ((C as Any).featureGroups(hero) as Any[]).map((g) => ({ group: g.label, items: (g.features as Any[]).map((f) => ({ id: f.id, name: f.name, text: strip(f.brief) || strip(f.detail) })) }));
  const spells = (hero.spells as Any[]).filter((s) => s.known !== false).map((s) => ({
    id: s.id, name: s.name, level: s.level, meta: strip(s.meta), detail: strip(s.detail) || strip(s.brief),
    sources: ((der.casting as Any[]).find((x) => x.spell === s.id)?.sources as Any[] | undefined)?.map((src) => (src.available > 99 ? src.label : `${src.label}: ${src.available}`)) ?? [],
  }));
  const items = (hero.items as Any[]).map((i) => ({ id: i.id, name: i.name, qty: i.qty ?? 1, note: strip(i.note), attuned: !!(i.attunement && (i.attunement.attuned ?? i.attunement === true)), usable: !!(i.effects as Any[] | undefined)?.some((e) => e.type === 'consumable') }));
  const coins = (() => { const k: Any = hero.vitals?.coins ?? hero.coins ?? (hero as Any).wealth; if (!k) return ''; return Object.entries(k).filter(([, v]) => Number(v) > 0).map(([n, v]) => `${v} ${String(n).toUpperCase()}`).join(' · '); })();
  const idn = hero.identity;
  return {
    id: HERO, name: idn.name, classLine: idn.classLabel, hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp, ac: ref.ac(HERO), conditions: [...c.conditions], states,
    economy: { action: !!hero.combat.economy.action, bonus: !!hero.combat.economy.bonus, reaction: !!hero.combat.economy.reaction, sneak: !!hero.combat.economy.sneakAttack },
    move: { walk: ref.aux.moveLeft, fly: der.movement?.fly ?? 0, text: der.movement?.text ?? '' }, pools,
    abilities: keys.map((k) => ({ key: k, mod: der.abilities[k].mod, save: der.saves[k].bonus.total, proficient: !!der.saves[k].proficient })),
    skills: Object.values(der.skills as Record<string, Any>).map((s) => ({ key: s.skill, name: s.name, bonus: s.bonus.total, rank: s.rank, ability: s.ability })),
    passives: { perception: der.passives.perception.total, insight: der.passives.insight.total, investigation: der.passives.investigation.total },
    spellDc: der.spellcasting?.saveDc?.total ?? 0, spellAttack: der.spellcasting?.attackBonus?.total ?? 0, initiative: der.initiative.bonus.total, speedText: der.movement?.text ?? '',
    senses: (der.senses as Any[]).map((s) => `${s.sense[0].toUpperCase()}${s.sense.slice(1)} ${s.range} ft`), resistances: (der.resistances as Any[]).map((r) => r.label),
    features, spells, items, coins,
    identity: { race: idn.race, background: idn.background, alignment: idn.alignment, details: `Age ${idn.details.age} · ${idn.details.height} · ${idn.details.bodyWeightLb} lb · ${idn.details.eyes} eyes · ${idn.details.hair} hair`, roleplay: [idn.roleplay.personality, idn.roleplay.ideals, idn.roleplay.flaws].filter(Boolean) },
    concentration: c.concentration?.spellName ?? null, deathSaves: { successes: hero.vitals.deathSaves.successes, failures: hero.vitals.deathSaves.failures }, down: c.hp <= 0,
  };
}
