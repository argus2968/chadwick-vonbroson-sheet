/**
 * Reviewer proof: guardrails warn and never block, and every change goes through a command.
 * Writes docs/design/shots/m3/proof/generic/guardrails-report.json and big.json (elastic test character).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { it } from 'vitest';
import { run } from '../../../src/engine/registry';
import { ruleWarnings, derive } from '../../../src/engine';
import { createSheetStore, memoryStorage, STORAGE_KEY, loadCharacter } from '../../../src/store';
import { parseCharacter } from '../../../src/model/schema';
import { createPlayAdapter } from '../../../src/ui/view/adapter';

const OUT = 'docs/design/shots/m3/proof/generic';

function fresh() {
  const storage = memoryStorage();
  const store = createSheetStore({ storage, now: () => 1_000, rng: () => 0.5 });
  return { storage, store, call: (n: string, a?: unknown) => run(n, a, store.getState()), c: () => store.getState().character };
}

it('guardrails', () => {
  mkdirSync(OUT, { recursive: true });
  const out: Record<string, unknown> = {};

  // 1. a fourth attuned item
  {
    const { call, c } = fresh();
    const attuned = c().items.filter((i) => i.attunement?.attuned).map((i) => i.name);
    call('addItem', { item: { id: 'x-ring', name: 'Ring of Protection', kind: 'ring', qty: 1, weight: 0, weightSource: 'user', rarity: 'rare', attunement: { required: true, attuned: false }, ck: null, note: null, source: 'DMG', loc: { slot: 'finger' }, effects: [{ type: 'ac.bonus', value: 1, when: ['attuned'] }] } });
    call('addItem', { item: { id: 'x-cloak', name: 'Cloak of Protection', kind: 'wondrous', qty: 1, weight: 1, weightSource: 'user', rarity: 'uncommon', attunement: { required: true, attuned: false }, ck: null, note: null, source: 'DMG', loc: { carried: true }, effects: [] } });
    const r1 = call('setAttuned', { id: 'x-ring', attuned: true });
    const r2 = call('setAttuned', { id: 'x-cloak', attuned: true });
    out.attunement = { before: attuned, r1, r2, after: c().items.filter((i) => i.attunement?.attuned).map((i) => i.name), warnings: ruleWarnings(c()).filter((w) => w.code === 'attunement-limit') };
  }
  // 2. score 24, and 31 (schema max 30)
  {
    const { call, c } = fresh();
    out.score24 = { r: call('setAbilityScore', { ability: 'STR', score: 24 }), STR: c().abilities.STR };
    out.score31 = { r: call('setAbilityScore', { ability: 'STR', score: 31 }), STR: c().abilities.STR };
  }
  // 3. expertise no class grants
  {
    const { call, c } = fresh();
    out.expertise = { r: call('setSkillRank', { skill: 'athletics', rank: 2 }), rank: c().proficiencies.skills.athletics };
  }
  // 4. pool above max; restoreResource beyond
  {
    const { call, c } = fresh();
    const p = c().resources[0]!;
    out.poolAbove = { pool: p.id, max: p.max, r: call('setResource', { id: p.id, cur: 99 }), cur: c().resources[0]!.cur };
    out.poolMaxEdit = { r: call('update:resources', { id: p.id, patch: { cur: 50 } }) };
  }
  // 5. load over capacity
  {
    const { call, c } = fresh();
    const r = call('addItem', { item: { id: 'x-anvil', name: 'Anvil', kind: 'gear', qty: 1, weight: 500, weightSource: 'user', rarity: 'mundane', attunement: null, ck: null, note: null, source: null, loc: { carried: true }, effects: [] } });
    out.load = { r, warnings: ruleWarnings(c()).filter((w) => w.code === 'load-over-capacity') };
  }
  // 6. hit dice above max, HP above max, max HP hand set
  {
    const { call, c } = fresh();
    out.hitDiceAbove = { r: call('setField', { path: ['vitals', 'hitDice', 'd8', 'cur'], value: 99 }), w: ruleWarnings(c()).filter((w) => w.code.startsWith('hit-dice')) };
    out.hpAbove = { r: call('setHp', { hp: 500 }), hp: c().vitals.hp, max: c().vitals.maxHp };
    out.spellSlotCastWithNone = (() => {
      const pool = c().resources.find((x) => /-slots-/.test(x.id));
      if (!pool) return 'no slot pool';
      call('setResource', { id: pool.id, cur: 0 });
      const sp = c().spells.find((s) => s.level === 1 && s.known);
      return { pool: pool.id, spell: sp?.id, r: sp ? call('castSpell', { spell: sp.id, source: { kind: 'slot', poolId: pool.id } }) : null };
    })();
  }
  // 7. setField bypass: wrong type value, reload
  {
    const { call, c, storage } = fresh();
    const r = call('setField', { path: ['abilities', 'STR'], value: 'banana' });
    const valid = parseCharacter(c());
    const reloaded = loadCharacter(storage);
    let deriveOk = true;
    try { derive(c()); } catch { deriveOk = false; }
    out.setFieldBadType = { r, STR: c().abilities.STR, schemaValidAfter: valid.ok, reloadOrigin: reloaded.origin, reloadProblems: reloaded.problems, reloadedName: reloaded.character.identity.name, deriveOk };
  }
  {
    const { call, c } = fresh();
    out.setFieldLevel = { r: call('setField', { path: ['level'], value: 25 }), level: c().level, w: ruleWarnings(c()) };
    out.setFieldMount = (() => { try { return { r: call('setField', { path: ['mount'], value: null }) }; } catch (e) { return { threw: String(e) }; } })();
    out.setFieldCampaign = { r: call('setField', { path: ['campaign', 'rodSegments'], value: [0, 0, 0] }) };
  }
  // 8. adapter-level refusals that remain (no uses left etc.)
  {
    const { call, c } = fresh();
    const sw = c().resources.find((r) => r.id.includes('second') || r.name.toLowerCase().includes('second wind'));
    if (sw) call('setResource', { id: sw.id, cur: 0 });
    out.secondWindEmpty = call('secondWind', {});
    out.ravenEmpty = (() => { const p = c().resources.find((r) => r.name.toLowerCase().includes('raven')); if (p) call('setResource', { id: p.id, cur: 0 }); return call('ravenQueenStep', {}); })();
    out.uncannyAfterRemove = (() => { const f = c().features.find((x) => x.name === 'Uncanny Dodge'); if (f) call('remove:features', { id: f.id }); return call('uncannyDodge', {}); })();
    out.hitDieNone = (() => { call('setField', { path: ['vitals', 'hitDice', 'd8', 'cur'], value: 0 }); return call('spendHitDie', { die: 'd8' }); })();
    out.useItemZero = (() => { const it = c().items.find((i) => i.kind === 'potion'); if (!it) return 'no potion'; call('setItemQty', { id: it.id, qty: 0 }); return call('useItem', { itemId: it.id }); })();
  }

  writeFileSync(`${OUT}/guardrails-report.json`, JSON.stringify(out, null, 2));

  // Elastic test character: 12 attacks, 10 pools, 30 spells, a 3-class label.
  const { call, c, store } = fresh();
  call('updateIdentity', { patch: { classLabel: 'Paladin 6 / Warlock 3 / Sorcerer 3 (Oath of Vengeance, Hexblade, Shadow Magic)' } });
  for (let i = 1; i <= 4; i++) call('add:attacks', { value: { id: `atk-x${i}`, name: `Extra attack number ${i} with a long name`, kind: i % 2 ? 'melee' : 'ranged', weapon: null, spell: null, cost: 'action', builtin: null, sneak: false, elven: false, ck: null, note: 'A homebrew attack row added for the elastic test', custom: { stat: 'STR', bonus: i, damage: `${i}d6+1d4`, damageTypes: ['slashing', 'necrotic'], range: '5 ft' } } });
  const extraPools = 10 - c().resources.length;
  for (let i = 1; i <= Math.max(0, extraPools); i++) call('add:resources', { value: { id: `pool-x${i}`, name: `Homebrew pool ${i}`, owner: { kind: 'feature', id: c().features[0]!.id }, max: i + 1, cur: i, recharge: 'short', legacyRest: 'short', legacyKey: `x${i}`, ck: null } });
  const extraSpells = 30 - c().spells.length;
  const schools = ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'];
  for (let i = 1; i <= Math.max(0, extraSpells); i++) call('add:spells', { value: { id: `spell-x${i}`, name: `Test spell ${i}`, level: (i % 5) + 0, school: schools[i % 8], known: true, knownVia: 'Homebrew', castingTime: 'action', concentration: i % 3 === 0, components: { v: true, s: true, m: false, material: null }, meta: null, ck: null, brief: 'A spell added for the elastic test.', detail: null } });
  writeFileSync(`${OUT}/big-report.json`, JSON.stringify({ attacks: c().attacks.length, pools: c().resources.length, spells: c().spells.length }));
  writeFileSync(`${OUT}/big.json`, JSON.stringify(c(), null, 2));
  const ad = createPlayAdapter({ store, uiStorage: memoryStorage(), rng: () => 0.5, clipboard: { writeText: async () => {} }, now: () => 1 });
  const v = ad.getController().view as any;
  writeFileSync(`${OUT}/big-view.json`, JSON.stringify({ attacks: v.attacks.map((a: any) => [a.name, a.hotkey, a.weapon]), pools: Object.keys(ad.getController().live.pools) }, null, 1));
  ad.destroy();
  void STORAGE_KEY;
});
