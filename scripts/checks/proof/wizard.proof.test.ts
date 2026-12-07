/**
 * Reviewer proof (lens: nothing is Chadwick-only). Builds a level 3 wizard from the default
 * character with nothing but registered commands, the way a remote caller would, then reads every
 * panel-data function, derive() and the play view, and records what still assumes Chadwick.
 * Writes docs/design/shots/m3/proof/generic/wizard-report.json and wizard.json (the character).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { it } from 'vitest';
import { listCommands, run } from '../../../src/engine/registry';
import {
  derive,
  ruleWarnings,
  listRulings,
  listHouseRules,
  levelRoadmap,
  previewLevel,
  playbookView,
  campaignView,
  featureGroups,
  poolViews,
} from '../../../src/engine';
import { createSheetStore, memoryStorage } from '../../../src/store';
import { createPlayAdapter } from '../../../src/ui/view/adapter';
import { parseCharacter } from '../../../src/model/schema';

const OUT = 'docs/design/shots/m3/proof/generic';

it('builds a level 3 wizard with commands only', () => {
  mkdirSync(OUT, { recursive: true });
  const storage = memoryStorage();
  const store = createSheetStore({ storage, now: () => 1_000, rng: () => 0.5 });
  const steps: { name: string; args: unknown; ok: boolean; text?: string | null; error?: string; warnings?: unknown }[] = [];
  const call = (name: string, args?: unknown) => {
    const r = run(name, args, store.getState());
    steps.push({ name, args, ok: r.ok, ...(r.ok ? { text: r.text, warnings: r.warnings } : { error: r.error }) });
    return r;
  };
  const c = () => store.getState().character;

  // 1. identity
  call('updateIdentity', {
    patch: {
      name: 'Ysolde Varn',
      player: 'Test',
      alignment: 'Lawful Neutral',
      race: 'High Elf',
      background: 'Sage',
      classLabel: 'Wizard 3 (School of Evocation)',
      experienceLabel: '900 XP',
      spellcastingLabel: 'Wizard (INT)',
      details: { age: '120', height: "5'6\"", eyes: 'Grey', skin: 'Pale', hair: 'Black', bodyWeightLb: 120 },
    },
  });
  // 2. abilities
  for (const [ability, score] of Object.entries({ STR: 8, DEX: 14, CON: 13, INT: 16, WIS: 12, CHA: 10 })) call('setAbilityScore', { ability, score });
  // 3. strip Chadwick's records
  for (const a of [...c().attacks]) call('remove:attacks', { id: a.id });
  for (const f of [...c().features]) call('remove:features', { id: f.id });
  for (const s of [...c().spells]) call('remove:spells', { id: s.id });
  for (const p of [...c().resources]) call('remove:resources', { id: p.id });
  for (const i of [...c().items]) call('removeItem', { id: i.id });
  for (const p of [...(c().playbook ?? [])]) call('remove:playbook', { id: p.id });
  // proficiencies
  for (const t of [...c().proficiencies.tools]) call('removeTool', { toolId: t.id });
  for (const sk of Object.keys(c().proficiencies.skills)) call('setSkillRank', { skill: sk, rank: 0 });
  call('setSkillRank', { skill: 'arcana', rank: 1 });
  call('setSkillRank', { skill: 'history', rank: 1 });
  call('setSkillRank', { skill: 'investigation', rank: 1 });
  call('setSkillRank', { skill: 'perception', rank: 1 });
  for (const ab of ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']) call('setSaveProficiency', { ability: ab, proficient: ab === 'INT' || ab === 'WIS' });
  call('setProficiencyList', { list: 'weapons', values: ['Daggers', 'Darts', 'Slings', 'Quarterstaffs', 'Light crossbows', 'Longswords', 'Shortswords', 'Shortbows', 'Longbows'] });
  call('setProficiencyList', { list: 'armor', values: [] });
  call('setProficiencyList', { list: 'languages', values: ['Common', 'Elvish', 'Draconic', 'Dwarvish'] });

  // 4. level: there is no "set level" or "set class levels" command; try the two routes a caller has
  const applyLevel3 = call('applyLevel', { level: 3 });
  const setLevel = call('setField', { path: ['level'], value: 3, text: 'Level 3.' });

  // 5. features
  const feat = (id: string, name: string, kind: string, label: string, level: number, brief: string, effects: unknown[] = []) =>
    call('add:features', { value: { id, name, source: { kind, label, level }, ck: null, brief, detail: null, effects, origin: 'official' } });
  feat('arcane-recovery', 'Arcane Recovery', 'class', 'Wizard', 1, 'Once a day after a short rest, recover spell slots totalling up to half your wizard level.', [{ type: 'resource', pool: 'arcane-recovery' }]);
  feat('sculpt-spells', 'Sculpt Spells', 'subclass', 'School of Evocation', 2, 'Protect 1 + spell level creatures from your evocation spells.');
  feat('fey-ancestry-elf', 'Fey Ancestry', 'race', 'High Elf', 1, 'Advantage on saves against being charmed; magic cannot put you to sleep.');
  feat('darkvision-elf', 'Darkvision', 'race', 'High Elf', 1, 'See 60 ft in dim light as bright.', [{ type: 'sense', sense: 'darkvision', range: 60 }]);
  feat('researcher', 'Researcher', 'background', 'Sage', 1, 'You know where to find lore you do not know.');

  // 6. pools: spell slots and Arcane Recovery
  call('add:resources', { value: { id: 'wizard-slots-1', name: '1st-level slots', owner: { kind: 'feature', id: 'arcane-recovery' }, max: 4, cur: 4, recharge: 'long', legacyRest: 'long', legacyKey: 'wiz1', ck: null } });
  call('add:resources', { value: { id: 'wizard-slots-2', name: '2nd-level slots', owner: { kind: 'feature', id: 'arcane-recovery' }, max: 2, cur: 2, recharge: 'long', legacyRest: 'long', legacyKey: 'wiz2', ck: null } });
  call('add:resources', { value: { id: 'arcane-recovery', name: 'Arcane Recovery', owner: { kind: 'feature', id: 'arcane-recovery' }, max: 1, cur: 1, recharge: 'long', legacyRest: 'long', legacyKey: 'arcrec', ck: null } });

  // 7. items
  const item = (id: string, name: string, kind: string, weight: number, loc: unknown, extra: Record<string, unknown> = {}) =>
    call('addItem', { item: { id, name, kind, qty: 1, weight, weightSource: 'user', rarity: 'mundane', attunement: null, ck: null, note: null, source: 'PHB', loc, effects: [], ...extra } });
  item('quarterstaff', 'Quarterstaff', 'weapon', 4, { slot: 'main-hand' });
  item('spellbook', 'Spellbook', 'gear', 3, { carried: true });
  item('component-pouch', 'Component pouch', 'gear', 2, { slot: 'belt' });
  item('robes', 'Scholar robes', 'clothing', 4, { slot: 'worn' });
  item('ink', 'Bottle of ink', 'gear', 0, { carried: true });

  // 8. spells
  const spell = (id: string, name: string, level: number, school: string, castingTime: string, conc: boolean, v: boolean, s: boolean, m: boolean, brief: string) =>
    call('add:spells', { value: { id, name, level, school, known: true, knownVia: 'Wizard 3', castingTime, concentration: conc, components: { v, s, m, material: null }, meta: null, ck: null, brief, detail: null } });
  spell('fire-bolt', 'Fire Bolt', 0, 'evocation', 'action', false, true, true, false, 'Ranged spell attack, 120 ft, 1d10 fire.');
  spell('magic-missile', 'Magic Missile', 1, 'evocation', 'action', false, true, true, false, 'Three darts, 1d4+1 force each, never miss.');
  spell('shatter', 'Shatter', 2, 'evocation', 'action', false, true, true, true, '3d8 thunder, 10 ft sphere, CON save half.');

  // 9. attacks (custom rows)
  call('add:attacks', { value: { id: 'atk-staff', name: 'Quarterstaff', kind: 'melee', weapon: 'quarterstaff', spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: 'Versatile (1d8)', custom: { stat: 'STR', bonus: 0, damage: '1d6', damageTypes: ['bludgeoning'], range: '5 ft', properties: ['versatile'] } } });
  call('add:attacks', { value: { id: 'atk-firebolt', name: 'Fire Bolt', kind: 'ranged', weapon: null, spell: 'fire-bolt', cost: 'action', builtin: null, sneak: false, elven: true, ck: null, note: '', custom: { stat: 'INT', bonus: 0, damage: '1d10', damageTypes: ['fire'], range: '120 ft' } } });

  // 10. hit dice: only d6/d8/d10 exist; set d6 3/3 and zero the others via setField (the only route)
  call('setField', { path: ['vitals', 'hitDice', 'd6'], value: { cur: 3, max: 3 } });
  call('setField', { path: ['vitals', 'hitDice', 'd8'], value: { cur: 0, max: 0 } });
  call('setField', { path: ['vitals', 'hitDice', 'd10'], value: { cur: 0, max: 0 } });
  call('setHouseRule', { id: 'maxHpPerLevel', on: false });
  call('resetMaxHp', {});
  call('setHp', { hp: 999 });
  call('setCoins', { denomination: 'gp', qty: 10 });

  const ch = c();
  const parsed = parseCharacter(ch);
  const d = derive(ch);
  const adapter = createPlayAdapter({ store, uiStorage: memoryStorage(), rng: () => 0.5, clipboard: { writeText: async () => {} }, now: () => 1_000 });
  const ctl = adapter.getController();
  const v = ctl.view as any;
  const live = ctl.live as any;
  const report = {
    steps: steps.filter((s) => !s.ok || (s.warnings && (s.warnings as unknown[]).length) || ['applyLevel', 'setField', 'resetMaxHp', 'setHouseRule'].includes(s.name)),
    failedSteps: steps.filter((s) => !s.ok),
    schemaValid: parsed.ok,
    level: ch.level,
    derived: {
      classes: (d as any).classes,
      level: (d as any).level,
      pb: (d as any).proficiencyBonus ?? (d as any).pb,
      hp: d.hp,
      sneakAttack: (d as any).sneakAttack,
      spellcasting: { ability: d.spellcasting.ability, dc: d.spellcasting.saveDc.total, atk: d.spellcasting.attackBonus.total },
      ac: (d as any).ac?.total,
      initiative: (d as any).initiative?.total,
      speed: (d as any).movement,
      cloak: (d as any).cloak,
      resources: d.resources.map((r: any) => ({ id: r.id, name: r.name, max: r.max, cur: r.cur })),
    },
    view: {
      name: v.identity ?? v.name,
      classLine: v.classLine ?? v.identity?.classLabel,
      attacks: v.attacks.map((a: any) => ({ name: a.name, weapon: a.weapon, toHit: a.toHit?.bonus, dmg: a.damage, sneak: a.sneak, hotkey: a.hotkey })),
      bonusActions: v.bonusActions,
      reactions: v.reactions,
      rollBoosts: v.rollBoosts,
      moveModes: v.vitals?.moveModes,
      mount: v.mount ? { name: v.mount.name, hpMax: v.mount.hpMax } : null,
      ring: v.ring,
      heal: v.heal,
      spells: v.spells?.map((s: any) => ({ name: s.name, sources: s.sources })),
      pools: live.pools,
      rollBar: live.rollBar,
      economy: live.economy,
      states: v.states,
      hitDice: v.vitals?.hitDice ?? live.hitDice,
    },
    warnings: ruleWarnings(ch),
    houseRules: listHouseRules(ch),
    rulingsCount: listRulings(ch).length,
    rulingTitles: listRulings(ch).map((r: any) => r.title),
    roadmap: levelRoadmap(ch).map((r: any) => ({ level: r.level, cls: r.classLabel, current: r.current })),
    preview4: (() => { try { return previewLevel(ch, 4); } catch (e) { return String(e); } })(),
    playbook: playbookView(ch),
    campaign: campaignView(ch),
    featureGroups: featureGroups(ch).map((g: any) => ({ id: g.id, label: g.label, n: g.features?.length ?? g.items?.length })),
    poolViews: poolViews(ch),
    commandCount: listCommands().length,
    commandsWithoutSchema: listCommands().filter((x) => x.args == null).map((x) => x.name),
    viewKeys: Object.keys(v),
    liveKeys: Object.keys(live),
  };
  writeFileSync(`${OUT}/wizard-report.json`, JSON.stringify(report, null, 2));
  writeFileSync(`${OUT}/wizard.json`, JSON.stringify(ch, null, 2));
  writeFileSync(`${OUT}/view-full.json`, JSON.stringify({ view: v, live }, null, 2));
  writeFileSync(`${OUT}/commands.json`, JSON.stringify(listCommands(), null, 2));
  adapter.destroy();
});
