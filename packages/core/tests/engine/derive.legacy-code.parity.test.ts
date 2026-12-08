/**
 * Parity with the old sheet's own code, beyond the recorded cases.
 *
 * The old engine functions (computeDerived, evaluateRollMods, canSneakAttack, formatAtkDmgLabel,
 * getDynamicAtkNote, calcAtkAvg) do not touch the page, so this test lifts their source text
 * out of legacy/index.html, runs it in Node on old states the fixtures never recorded, migrates
 * the same state and compares. The states are the 161 recorded ones with 2 to 7 random changes
 * each (fixed seed): conditions, self and target states, roll mode, cover, exhaustion,
 * concentration, inspiration, shield, fighting style, luckstone, boots ruling, movement mode,
 * abilities, proficiencies, coins, HP, an extra gear row, armor changes, and attack rows written
 * in the old attack editor (custom stat, kind, bonus and damage formula).
 *
 * Kept out of the random changes, because the new model treats them differently on purpose or
 * the migration does (none of it is in the recorded cases either):
 * - STR above DEX (a finesse weapon now uses the better of the two; the old rows always used DEX);
 * - unequipping the stone or the boots (an item's effects now need the item to be worn);
 * - removing feats or features, or a level without its roadmap features (flags come from features);
 * - a custom attack with stat SAVE and kind melee (the migration files it under kind "save").
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { derive, toLegacyDerivedView, toLegacyDomView, toLegacyRollMods } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { LegacyState } from '../../src/legacy/types';
import { loadFixtures } from '../oracleLoader';

/* eslint-disable @typescript-eslint/no-explicit-any */
type LegacyEngine = {
  computeDerived(s: LegacyState): Record<string, any>;
  evaluateRollMods(s: LegacyState, der: unknown, ctx: Record<string, unknown>): { finalAdv: boolean; finalDis: boolean; canceled: boolean; advReasons: string[]; disReasons: string[] };
  canSneakAttack(s: LegacyState, atk: unknown, rm: unknown): boolean;
  formatAtkDmgLabel(a: unknown, der: unknown): string;
  getDynamicAtkNote(a: unknown, der: unknown): string;
  calcAtkAvg(a: unknown, der: unknown): number;
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** The old engine, bound to one state (its helpers read the global `state`). */
function legacyEngineFactory(): (state: LegacyState) => LegacyEngine {
  const lines = readFileSync(resolve(root, 'legacy/index.html'), 'utf8').split(/\r?\n/);
  const at = (needle: string) => {
    const i = lines.findIndex((l) => l.includes(needle));
    if (i < 0) throw new Error(`legacy/index.html: cannot find "${needle}"`);
    return i;
  };
  const source = [
    lines[at('const mod = s =>')],
    lines[at('const fmt = n =>')],
    lines.slice(at('function inferGearCk(name) {'), at('function migrateAndMergeState(raw) {')).join('\n'),
    // Module 2 and module 4A, up to the comment that opens module 3 (closed again below).
    lines.slice(at('function formatHdPool(pool) {'), at('MODULE 3: DYNAMIC LIVE GLOSSARY')).join('\n'),
    '*/',
    'return { computeDerived, evaluateRollMods, canSneakAttack, formatAtkDmgLabel, getDynamicAtkNote, calcAtkAvg };',
  ].join('\n');
  return new Function('state', source) as (state: LegacyState) => LegacyEngine;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CONDITIONS = ['surprised', 'prone', 'frightened', 'poisoned', 'restrained', 'blinded', 'invisible', 'grappled', 'charmed', 'deafened', 'incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'];
const SELF_STATES = ['hidden', 'steady-aim', 'dodging', 'lightly-obs', 'heavy-fog', 'heavy-obsc-far', 'mounted', 'squeezing', 'silence', 'underwater', 'oil-fom'];
const TARGET_STATES = ['target-adv', 'target-prone-near', 'target-prone-far', 'ally-5ft', 'crowded-melee', 'long-range'];
const FORMULAS = ['1d8+5', '2d6', '1d10 + 3 Fire', '1d8+5 + 2d6', '3d6 - 1', '1d4', '', 'Fire', '+2', '7', '2d8+1d4+2 Cold', '1d6 −1', '1D12 + 4', '1d8 +1d6 - 1d4'];
const mod = (n: number) => Math.floor((n - 10) / 2);

function mutate(s: LegacyState, rnd: () => number): string[] {
  const done: string[] = [];
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)]!;
  const toggle = (arr: string[], id: string) => {
    const i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1);
    else arr.push(id);
  };
  const changes: (() => string)[] = [
    () => { const id = pick(CONDITIONS); toggle(s.combat.conditions, id); return `cond ${id}`; },
    () => { const id = pick(CONDITIONS); toggle(s.combat.conditions, id); return `cond ${id}`; },
    () => { const id = pick(SELF_STATES); toggle(s.combat.states, id); return `state ${id}`; },
    () => { const id = pick(SELF_STATES); toggle(s.combat.states, id); return `state ${id}`; },
    () => { const id = pick(TARGET_STATES); toggle(s.combat.targetStates, id); return `target ${id}`; },
    () => { const id = pick(TARGET_STATES); toggle(s.combat.targetStates, id); return `target ${id}`; },
    () => { s.combat.rollMode = pick(['normal', 'adv2', 'adv', 'disadv']); return `mode ${s.combat.rollMode}`; },
    () => { s.combat.cover = pick([0, 2, 5]); return `cover ${s.combat.cover}`; },
    () => { s.combat.exhaustion = int(0, 6); return `exh ${s.combat.exhaustion}`; },
    () => { s.combat.conc = pick(['none', 'bless', 'guidance', 'wall-of-force', 'greater-invis', 'pass-without-trace', 'ring']); s.combat.guidance = s.combat.conc === 'guidance'; return `conc ${s.combat.conc}`; },
    () => { s.inspiration = !s.inspiration; return `inspiration ${s.inspiration}`; },
    () => { s.combat.sneak = !s.combat.sneak; return `sneak toggle ${s.combat.sneak}`; },
    () => { s.combat.cloakOn = !s.combat.cloakOn; return `cloak ${s.combat.cloakOn}`; },
    () => { s.combat.shield = !s.combat.shield; return `shield spell ${s.combat.shield}`; },
    () => { s.shieldHeld = !s.shieldHeld; return `shield held ${s.shieldHeld}`; },
    () => { s.styleMode = s.styleMode === 'defense' ? 'blind' : 'defense'; return `style ${s.styleMode}`; },
    () => { s.luckstone = !s.luckstone; return `luckstone ${s.luckstone}`; },
    () => { s.bootsMode = pick(['standard', 'sprint50', 'raw-broom']); return `boots ${s.bootsMode}`; },
    () => { s.moveMode = pick(['boots', 'foot', 'pegasus']); return `move ${s.moveMode}`; },
    () => { s.acMisc = int(-2, 3); return `acMisc ${s.acMisc}`; },
    () => {
      const k = pick(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
      s.abilities[k] = int(1, 24);
      if (mod(s.abilities.STR!) > mod(s.abilities.DEX!)) s.abilities.STR = s.abilities.DEX!;
      return `${k} ${s.abilities[k]}`;
    },
    () => { s.bodyWt = int(90, 320); return `bodyWt ${s.bodyWt}`; },
    () => { s.sneakDice = int(1, 8); return `sneakDice ${s.sneakDice}`; },
    () => { s.thievesRank = int(0, 2); return `thievesRank ${s.thievesRank}`; },
    () => { const k = pick(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']); s.saveProf[k] = !s.saveProf[k]; return `saveProf ${k}`; },
    () => { const sk = pick(s.skills); sk.rank = int(0, 2); return `skill ${sk.name} rank ${sk.rank}`; },
    () => { const k = pick(['CP', 'SP', 'EP', 'GP', 'PP']); s.coins[k] = int(0, 900); return `coins ${k} ${s.coins[k]}`; },
    () => { s.maxHp = int(1, 260); s.hp = Math.min(s.hp, s.maxHp); return `maxHp ${s.maxHp}`; },
    () => { s.temp = int(0, 20); return `temp ${s.temp}`; },
    () => { s.trance1 = pick(['Herbalism Kit', "Navigator's Tools", "Smith's Tools", 'Lute', "Carpenter's Tools"]); return `trance1 ${s.trance1}`; },
    () => {
      const stat = pick(['DEX', 'CHA', 'STR', 'INT', 'WIS', 'SAVE']);
      const kind = stat === 'SAVE' ? pick(['save', 'ranged']) : pick(['melee', 'ranged', 'save']);
      const a = { id: `atk-${1700000000000 + s.attacks.length}`, name: `Custom ${s.attacks.length}`, stat, kind, bonus: int(-1, 3), dmg: pick(FORMULAS), note: pick(['', 'my note']), sneak: rnd() < 0.5, elven: stat !== 'STR' && stat !== 'SAVE' };
      s.attacks.push(a);
      return `attack ${JSON.stringify(a)}`;
    },
    () => { const g = s.gear.find((x) => x.id === 'g-armor'); if (g) g.equipped = !g.equipped; return `armor equipped ${g?.equipped}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-armor'); if (g) g.dexCap = pick([null, 0, 2]); return `armor dexCap ${g?.dexCap}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-shield'); if (g) g.equipped = !g.equipped; return `shield equipped ${g?.equipped}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-shield'); if (g) g.acBonus = pick([0, 1, 2, 3]); return `shield acBonus ${g?.acBonus}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-stone'); if (g) g.attuned = !g.attuned; return `stone attuned ${g?.attuned}`; },
    () => {
      const g = { id: `g-x${s.gear.length}`, qty: '1', ck: '', name: pick(['Bracers of Armor', 'Lead Ingot', 'Lantern']), wt: pick([0, 1, 12.5, 40]), attuned: rnd() < 0.3, equipped: rnd() < 0.7, acBase: 0, dexCap: null, acBonus: pick([0, 0, 1, 2]), note: '' };
      s.gear.push(g);
      return `gear ${JSON.stringify(g)}`;
    },
  ];
  const n = int(2, 7);
  for (let i = 0; i < n; i++) done.push(pick(changes)());
  return done;
}

const show = (v: unknown) => JSON.stringify(v);

describe('derive and evaluateRoll: parity with the old code on states that were never recorded', () => {
  const fixtures = loadFixtures();
  const makeEngine = legacyEngineFactory();
  const ROUNDS = 6; // 6 x 161 = 966 states

  it('the lifted old code reproduces the recorded default numbers (the lift itself works)', () => {
    const base = fixtures.cases[0]!;
    const old = makeEngine(base.state).computeDerived(base.state);
    for (const key of ['totalAc', 'acFormula', 'passPerc', 'initBonus', 'speedStr', 'gearWt', 'maxHpRuleHp', 'phbAvgHp', 'stealthBonus']) {
      expect(old[key], key).toEqual(base.derived[key]);
    }
  });

  it.each(Array.from({ length: ROUNDS }, (_, r) => r + 1))('round %i: every recorded state with random changes', (round) => {
    const rnd = mulberry32(977 * round + 20261206);
    const mismatches: string[] = [];
    let states = 0;
    let custom = 0;
    for (const oc of fixtures.cases) {
      const s: LegacyState = JSON.parse(JSON.stringify(oc.state));
      const changes = mutate(s, rnd);
      const tag = `${oc.name} + [${changes.join('; ')}]`;
      const before = JSON.stringify(s);
      const legacy = makeEngine(s);
      const od = legacy.computeDerived(s);
      const character = migrateLegacyState(JSON.parse(before));
      const derived = derive(character);
      const fail = (what: string, expected: unknown, actual: unknown) => {
        if (show(expected) !== show(actual)) mismatches.push(`${tag}\n      ${what}: expected ${show(expected)} got ${show(actual)}`);
      };

      // computeDerived
      const view = toLegacyDerivedView(derived, character) as unknown as Record<string, unknown>;
      for (const key of Object.keys(view)) fail(key, od[key], view[key]);

      // evaluateRollMods, called as scripts/oracle/generate.mjs calls it
      const rm = (ctx: Record<string, unknown>) => {
        const r = legacy.evaluateRollMods(s, od, ctx);
        return { adv: r.finalAdv, dis: r.finalDis, canceled: r.canceled, advReasons: r.advReasons, disReasons: r.disReasons };
      };
      const mine = toLegacyRollMods(character);
      s.attacks.forEach((a, i) => fail(`rollMods attack ${a.id}`, a.stat === 'SAVE' ? { id: a.id, save: true } : { id: a.id, ...rm({ kind: 'attack', atkRef: a }) }, mine.attacks[i]));
      fail('rollMods spellAttack', rm({ kind: 'attack' }), mine.spellAttack);
      for (const k of ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']) fail(`rollMods save ${k}`, rm({ kind: 'save', saveKey: k }), mine.saves[k]);
      for (const sk of s.skills) fail(`rollMods skill ${sk.name}`, rm({ kind: 'skill', skillName: sk.name, forceAdv: sk.name === 'Perception' && od.shieldHeld }), mine.skills[sk.name]);
      fail('rollMods initiative', rm({ kind: 'skill', skillName: 'Initiative', forceAdv: od.shieldHeld }), mine.initiative);
      fail('rollMods thievesTools', rm({ kind: 'skill', skillName: "Thieves' Tools" }), mine.thievesTools);
      fail('rollMods concentrationSave', rm({ kind: 'save', saveKey: 'CON', forceAdv: true }), mine.concentrationSave);
      fail('rollMods death', rm({ kind: 'death' }), mine.death);

      // Attack rows. Hit text and Sneak Attack suffix as renderAttacks builds them (legacy 3104-3107, 3116).
      const dom = toLegacyDomView(derived, character);
      s.attacks.forEach((a, i) => {
        if (!a.id || !['atk-bb', 'atk-gfb', 'atk-oa', 'atk-bm', 'atk-ms', 'atk-bow', 'atk-dag'].includes(a.id)) custom++;
        const isSave = a.stat === 'SAVE';
        const hit = isSave ? `DC ${od.spellDc}` : ((n: number) => (n >= 0 ? `+${n}` : String(n)))(mod(Number(s.abilities[a.stat!]) || 10) + od.pb + (a.bonus || 0));
        const r = isSave ? { finalAdv: false, finalDis: false } : legacy.evaluateRollMods(s, od, { kind: 'attack', atkRef: a });
        const badge = !isSave && r.finalAdv ? (a.elven && s.combat.rollMode !== 'adv2' ? `${hit} 3d20↑` : `${hit} 2d20↑`) : !isSave && r.finalDis ? `${hit} ▼` : hit;
        const m = dom.attacks[i];
        fail(`attack ${a.id} hit`, badge, m?.hit);
        fail(`attack ${a.id} damage`, `${legacy.formatAtkDmgLabel(a, od)}${legacy.canSneakAttack(s, a, r) ? ` +${s.sneakDice}d6` : ''}`.replace(/\s+/g, ' ').trim(), m?.dmg);
        fail(`attack ${a.id} note`, legacy.getDynamicAtkNote(a, od), m?.note);
        fail(`attack ${a.id} average`, legacy.calcAtkAvg(a, od).toFixed(1), m?.avg);
      });

      expect(JSON.stringify(s), 'the old code must not change the state').toBe(before);
      states++;
    }
    expect(states).toBe(161);
    expect(custom).toBeGreaterThan(5);
    expect(mismatches.slice(0, 40), `${mismatches.length} mismatches`).toEqual([]);
  });
});
