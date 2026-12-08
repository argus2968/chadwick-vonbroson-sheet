/**
 * Parity with the old sheet's own code, beyond what the fixtures recorded.
 *
 * The fixtures hold the 80 glossary entries for 24 states and only a hash for the rest, and none
 * of the tooltips the old sheet built outside the glossary (`resolveCk`: abilities, saves, skills,
 * Thieves' Tools, attack hit and damage, conditions, states). The old functions do not touch the
 * page, so this test lifts their source text out of legacy/index.html, runs it in Node and
 * compares, text for text and without any normalising:
 * - the 161 recorded states and the 136 states after the recorded transitions;
 * - the 161 recorded states with 2 to 7 random changes each, four rounds (fixed seed).
 *
 * Mapped, as in glossary.parity.test.ts: the Bag of Holding's weight in the title of
 * 'bag-of-holding' (docs/ARCHITECTURE.md, decision 1).
 *
 * Kept out of the random changes, because the new model differs there on purpose (none of it is
 * in the recorded cases; the derive stage's test leaves out the same):
 * - STR above DEX (a finesse weapon now uses the better of the two);
 * - unequipping the stone or the boots (an item's effects now need the item to be worn);
 * - removing feats or features, or a level without its roadmap features (flags come from features);
 * - a custom attack with stat SAVE and kind melee (the migration files it under kind "save");
 * - the bonus of the built-in attack rows, the armor's base AC, and the free-text ring and scroll
 *   boxes (the item records are the truth now).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RULINGS, derive, withRulings } from '../../src/character/engine';
import type { Rulings } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import type { LegacyState } from '../../src/legacy/types';
import { SKILLS } from '../../src/character/model/catalog/rules';
import { buildGlossary, resolveTerm, termKey } from '../../src/character/rules/glossary';
import type { GlossaryEntry } from '../../src/character/rules/glossary';
import { loadFixtures } from '../oracleLoader';

/* eslint-disable @typescript-eslint/no-explicit-any */
type LegacyRules = {
  computeDerived(s: LegacyState): Record<string, any>;
  buildDynamicGlossary(s: LegacyState, der: unknown): Record<string, GlossaryEntry>;
  resolveCk(el: { dataset: Record<string, string> }): GlossaryEntry | null;
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** The old glossary and tooltip code, bound to one state (its helpers read the global `state`). */
function legacyRulesFactory(): (state: LegacyState) => LegacyRules {
  const lines = readFileSync(resolve(root, 'legacy/index.html'), 'utf8').split(/\r?\n/);
  const at = (needle: string) => {
    const i = lines.findIndex((l) => l.includes(needle));
    if (i < 0) throw new Error(`legacy/index.html: cannot find "${needle}"`);
    return i;
  };
  const source = [
    // ABILITIES, DEFAULT_SKILLS, SKILL_GUIDE, TACTICAL_STATES, TARGET_STATES, CONDITIONS
    lines.slice(at('const ABILITIES = ['), at('const SHADOW_STEP_BOOTS_SVG')).join('\n'),
    lines[at('const mod = s =>')],
    lines[at('const fmt = n =>')],
    lines[at('const esc = s =>')],
    lines.slice(at('function inferGearCk(name) {'), at('function migrateAndMergeState(raw) {')).join('\n'),
    // Module 2 and module 4A, up to the comment that opens module 3 (closed again below).
    lines.slice(at('function formatHdPool(pool) {'), at('MODULE 3: DYNAMIC LIVE GLOSSARY')).join('\n'),
    '*/',
    lines.slice(at('function buildDynamicGlossary(s, der) {'), at('LOCK-SAFE CK3 TOOLTIP ENGINE --')).join('\n'),
    lines.slice(at('function resolveCk(el) {'), at('function closeCkFrom(depth) {')).join('\n'),
    'return { computeDerived, buildDynamicGlossary, resolveCk };',
  ].join('\n');
  return new Function('state', source) as (state: LegacyState) => LegacyRules;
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

const ABILITY_KEYS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;
const CONDITIONS = ['surprised', 'prone', 'frightened', 'poisoned', 'restrained', 'blinded', 'invisible', 'grappled', 'charmed', 'deafened', 'incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'] as const;
const SELF_STATES = ['hidden', 'steady-aim', 'dodging', 'lightly-obs', 'heavy-fog', 'heavy-obsc-far', 'mounted', 'squeezing', 'silence', 'underwater', 'oil-fom'] as const;
const TARGET_STATES = ['target-adv', 'target-prone-near', 'target-prone-far', 'ally-5ft', 'crowded-melee', 'long-range'] as const;
const FORMULAS = ['1d8+5', '2d6', '1d10 + 3 Fire', '1d8+5 + 2d6', '3d6 - 1', '1d4', '', 'Fire', '+2', '7', '2d8+1d4+2 Cold', '1d6 −1', '1D12 + 4', '1d8 <b>Acid</b> & "more"'];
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
  const tracker = (key: string) => (s.trackers as Record<string, { cur: number; max: number } | undefined>)[key];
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
    () => { s.supplies.antitoxinOn = !s.supplies.antitoxinOn; return `antitoxin ${s.supplies.antitoxinOn}`; },
    () => { s.bootsMode = pick(['standard', 'sprint50', 'raw-broom']); return `boots ${s.bootsMode}`; },
    () => { s.moveMode = pick(['boots', 'foot', 'pegasus']); return `move ${s.moveMode}`; },
    () => { s.acMisc = int(-2, 3); return `acMisc ${s.acMisc}`; },
    () => {
      const k = pick(ABILITY_KEYS);
      s.abilities[k] = int(1, 24);
      if (mod(s.abilities.STR!) > mod(s.abilities.DEX!)) s.abilities.STR = s.abilities.DEX!;
      return `${k} ${s.abilities[k]}`;
    },
    () => { s.bodyWt = int(90, 320); return `bodyWt ${s.bodyWt}`; },
    () => { s.sneakDice = int(1, 8); return `sneakDice ${s.sneakDice}`; },
    () => { s.thievesRank = int(0, 2); return `thievesRank ${s.thievesRank}`; },
    () => { const k = pick(ABILITY_KEYS); s.saveProf[k] = !s.saveProf[k]; return `saveProf ${k}`; },
    () => { const sk = pick(s.skills); sk.rank = int(0, 2); return `skill ${sk.name} rank ${sk.rank}`; },
    () => { const k = pick(['CP', 'SP', 'EP', 'GP', 'PP']); s.coins[k] = int(0, 900); return `coins ${k} ${s.coins[k]}`; },
    () => { s.supplies.healPot = int(0, 20); s.supplies.holyWater = int(0, 8); return `supplies ${s.supplies.healPot}/${s.supplies.holyWater}`; },
    () => { s.scrolls.shield = int(0, 9); s.scrolls.bless = int(0, 4); return `scrolls ${s.scrolls.shield}/${s.scrolls.bless}`; },
    () => { s.maxHp = int(1, 260); s.hp = Math.min(s.hp, s.maxHp); return `maxHp ${s.maxHp}`; },
    () => { s.hp = int(0, Math.max(1, Number(s.maxHp))); return `hp ${s.hp}`; },
    () => { s.hdCur.d8 = int(0, Number(s.hdMax.d8)); s.hdCur.d10 = int(0, Number(s.hdMax.d10)); s.hdCur.d6 = int(0, Number(s.hdMax.d6)); return `hit dice ${JSON.stringify(s.hdCur)}`; },
    () => { s.pegasus.hp = int(0, 59); return `pegasus hp ${s.pegasus.hp}`; },
    () => { const k = pick(['lucky', 'favored', 'sorc', 'raven', 'ring']); const t = tracker(k); if (t) t.cur = int(0, Number(t.max)); return `tracker ${k} ${t?.cur}`; },
    () => { s.alignment = pick(['Chaotic Good', 'Lawful <Good> & "Co"', 'Neutral']); return `alignment ${s.alignment}`; },
    () => { s.trance1 = pick(['Herbalism Kit', "Navigator's Tools", "Smith's Tools", 'Lute', "Carpenter's Tools"]); return `trance1 ${s.trance1}`; },
    () => {
      const stat = pick(['DEX', 'CHA', 'STR', 'INT', 'WIS', 'SAVE']);
      const kind = stat === 'SAVE' ? pick(['save', 'ranged']) : pick(['melee', 'ranged', 'save']);
      const a = { id: `atk-${1700000000000 + s.attacks.length}`, name: pick(['Custom', 'Whip & <Chain>']) + ` ${s.attacks.length}`, stat, kind, bonus: int(-1, 3), dmg: pick(FORMULAS), note: pick(['', 'my note', 'a <b>note</b> & more']), sneak: rnd() < 0.5, elven: stat !== 'STR' && stat !== 'SAVE' };
      s.attacks.push(a);
      return `attack ${JSON.stringify(a)}`;
    },
    () => { const g = s.gear.find((x) => x.id === 'g-armor'); if (g) g.equipped = !g.equipped; return `armor equipped ${g?.equipped}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-armor'); if (g) g.dexCap = pick([null, 0, 2]); return `armor dexCap ${g?.dexCap}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-shield'); if (g) g.equipped = !g.equipped; return `shield equipped ${g?.equipped}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-shield'); if (g) g.acBonus = pick([0, 1, 2, 3]); return `shield acBonus ${g?.acBonus}`; },
    () => { const g = s.gear.find((x) => x.id === 'g-stone'); if (g) g.attuned = !g.attuned; return `stone attuned ${g?.attuned}`; },
    () => {
      const g = { id: `g-x${s.gear.length}`, qty: '1', ck: '', name: pick(['Bracers of Armor', 'Lead Ingot', 'Wand <of> "Fun" & Co']), wt: pick([0, 1, 12.5, 40]), attuned: rnd() < 0.4, equipped: rnd() < 0.7, acBase: 0, dexCap: null, acBonus: pick([0, 0, 1, 2]), note: '' };
      s.gear.push(g);
      return `gear ${JSON.stringify(g)}`;
    },
  ];
  const n = int(2, 7);
  for (let i = 0; i < n; i++) done.push(pick(changes)());
  return done;
}

const makeRules = legacyRulesFactory();
const fixtures = loadFixtures();
const FIELDS = ['title', 'tag', 'plain', 'raw'] as const;

/**
 * Compares one state. Returns the mismatches as readable lines, the same as "<what>.<field>"
 * labels (`differs`, without the key a tooltip was asked under), and how many texts were compared.
 */
function compareState(tag: string, state: LegacyState, rulings: Rulings = RULINGS): { mismatches: string[]; differs: string[]; texts: number; tooltips: number } {
  const s: LegacyState = JSON.parse(JSON.stringify(state));
  const before = JSON.stringify(s);
  const legacy = makeRules(s);
  const od = legacy.computeDerived(s);
  const character = migrateLegacyState(JSON.parse(before));
  const derived = derive(character);
  const mismatches: string[] = [];
  const differs = new Set<string>();
  let texts = 0;
  let tooltips = 0;
  const same = (what: string, old: GlossaryEntry | null, mine: GlossaryEntry | null) => {
    texts++;
    if (!old || !mine) {
      if (old !== mine) mismatches.push(`${tag}\n      ${what}: expected ${old ? 'an entry' : 'null'} got ${mine ? 'an entry' : 'null'}`);
      return;
    }
    for (const f of FIELDS) {
      if (old[f] === mine[f]) continue;
      mismatches.push(`${tag}\n      ${what}.${f}:\n        expected ${old[f]}\n        got      ${mine[f]}`);
      differs.add(`${what.replace(/ \(.*\)$/, '')}.${f}`);
    }
    if (Object.keys(mine).join() !== FIELDS.join()) mismatches.push(`${tag}\n      ${what}: fields ${Object.keys(mine).join()}`);
  };

  // The 80 glossary entries.
  const oldGlossary = legacy.buildDynamicGlossary(s, od);
  const glossary = buildGlossary(character, derived, rulings);
  const bag = character.items.find((i) => i.ck === 'bag-of-holding' && i.container);
  const bagNew = derived.load.containers.find((x) => x.id === bag?.id)?.contents ?? 0;
  const bagEntry = glossary['bag-of-holding']!;
  glossary['bag-of-holding'] = { ...bagEntry, title: bagEntry.title.replace(`(~${bagNew} / 500 lb)`, `(~${od.bagEstWt} / 500 lb)`) };
  if (Object.keys(glossary).join() !== Object.keys(oldGlossary).join()) mismatches.push(`${tag}\n      glossary keys differ`);
  for (const key of Object.keys(oldGlossary)) same(`glossary ${key}`, oldGlossary[key]!, glossary[key] ?? null);

  // The tooltips built outside the glossary, each under the old key and under the new one.
  const tip = (what: string, dataset: Record<string, string>, ...keys: string[]) => {
    const old = legacy.resolveCk({ dataset });
    for (const key of keys) {
      tooltips++;
      same(`${what} (${key})`, old, resolveTerm(key, character, derived, rulings));
    }
  };
  for (const k of ABILITY_KEYS) tip(`ability ${k}`, { ckAbility: k }, `ab-${k}`, termKey.ability(k));
  for (const k of ABILITY_KEYS) tip(`save ${k}`, { ckSave: k }, k, termKey.save(k));
  for (const sk of s.skills) {
    const info = SKILLS.find((x) => x.name === sk.name);
    tip(`skill ${sk.name}`, { ckSkill: sk.name }, sk.name, ...(info ? [termKey.skill(info.key)] : []));
  }
  tip('thieves tools', { ckSkill: "Thieves' Tools" }, "Thieves' Tools", termKey.tool('thieves-tools'));
  s.attacks.forEach((a, i) => {
    const id = derived.attacks[i]?.id ?? 'missing';
    tip(`attack hit ${a.id}`, { ckAtkHit: String(i) }, `atkh-${i}`, termKey.attackHit(id));
    tip(`attack damage ${a.id}`, { ckAtkDmg: String(i) }, `atkd-${i}`, termKey.attackDamage(id));
  });
  for (const id of CONDITIONS) tip(`condition ${id}`, { ckCond: id }, termKey.condition(id));
  for (const id of SELF_STATES) tip(`self state ${id}`, { ckState: id }, termKey.selfState(id));
  for (const id of TARGET_STATES) tip(`target state ${id}`, { ckTstate: id }, termKey.targetState(id));

  if (JSON.stringify(s) !== before) mismatches.push(`${tag}\n      the old code changed the state`);
  return { mismatches, differs: [...differs].sort(), texts, tooltips };
}

describe('rules text: parity with the old code on states the fixtures hold no texts for', () => {
  it('the lifted old code reproduces the recorded default glossary (the lift itself works)', () => {
    const base = fixtures.cases[0]!;
    const legacy = makeRules(base.state);
    expect(legacy.buildDynamicGlossary(base.state, legacy.computeDerived(base.state))).toEqual(base.glossary);
    expect(legacy.resolveCk({ dataset: { ckAbility: 'DEX' } })?.title).toBe('Dexterity 18 (+4)');
  });

  it('the 161 recorded states: glossary and every tooltip outside it', () => {
    const mismatches: string[] = [];
    let tooltips = 0;
    for (const oc of fixtures.cases) {
      const r = compareState(oc.name, oc.state);
      mismatches.push(...r.mismatches);
      tooltips += r.tooltips;
    }
    expect(tooltips).toBeGreaterThan(161 * 100);
    expect(mismatches.slice(0, 30), `${mismatches.length} mismatches`).toEqual([]);
  });

  it('the 136 states after the recorded transitions', () => {
    const mismatches: string[] = [];
    for (const t of fixtures.transitions) mismatches.push(...compareState(`after ${t.name}`, t.after.state).mismatches);
    expect(fixtures.transitions).toHaveLength(136);
    expect(mismatches.slice(0, 30), `${mismatches.length} mismatches`).toEqual([]);
  });

  it('Rulings.rulesTextAssumesSkillRanks off: exactly these entries differ from the old sheet, and only when a rank is not the assumed one', () => {
    // The old glossary computed the Reliable Talent floors and the passive Perception line with
    // Expertise written in for Stealth, Persuasion and Perception (legacy 1868-1871, 2003), took
    // Deception as proficient when it was not (1870), and the INT tooltip took Investigation and
    // Arcana as proficient (2304). With the switch on (the default) the port prints the same, so
    // the random rounds below change these ranks freely. With it off the port reads the rank.
    const live = withRulings({ rulesTextAssumesSkillRanks: false });
    const floors = 'glossary reliable-talent.raw';
    const expected: [skill: string, rank: number, differs: string[]][] = [
      ['Stealth', 0, [floors]],
      ['Stealth', 1, [floors]],
      ['Persuasion', 0, ['glossary panache.raw', floors]],
      ['Persuasion', 1, ['glossary panache.raw', floors]],
      ['Perception', 0, ['glossary passive-senses.plain', floors]],
      ['Perception', 1, ['glossary passive-senses.plain', floors]],
      ['Deception', 0, [floors]],
      ['Deception', 1, []],
      ['Investigation', 0, ['ability INT.plain']],
      ['Investigation', 2, ['ability INT.plain']],
      ['Arcana', 0, ['ability INT.plain']],
      ['Arcana', 2, ['ability INT.plain']],
    ];
    for (const name of ['level-15', 'level-17-exh-4-bless', 'level-8']) {
      const base = fixtures.cases.find((c) => c.name === name)!;
      for (const [skill, rank, differs] of expected) {
        const s: LegacyState = JSON.parse(JSON.stringify(base.state));
        s.skills.find((x) => x.name === skill)!.rank = rank;
        expect(compareState(`${name} + ${skill} rank ${rank}`, s, live).differs, `${name}: ${skill} rank ${rank}, switch off`).toEqual(differs);
        expect(compareState(`${name} + ${skill} rank ${rank}`, s).differs, `${name}: ${skill} rank ${rank}, switch on`).toEqual([]);
      }
      // With the ranks the old texts assumed, the switch changes nothing.
      expect(compareState(name, base.state, live).differs, name).toEqual([]);
    }
  });

  it.each([1, 2, 3, 4])('round %i: every recorded state with random changes', (round) => {
    const rnd = mulberry32(613 * round + 20261206);
    const mismatches: string[] = [];
    let states = 0;
    for (const oc of fixtures.cases) {
      const s: LegacyState = JSON.parse(JSON.stringify(oc.state));
      const changes = mutate(s, rnd);
      mismatches.push(...compareState(`${oc.name} + [${changes.join('; ')}]`, s).mismatches);
      states++;
    }
    expect(states).toBe(161);
    expect(mismatches.slice(0, 30), `${mismatches.length} mismatches`).toEqual([]);
  });
});
