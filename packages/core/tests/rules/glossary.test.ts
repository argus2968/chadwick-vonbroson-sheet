/**
 * The rules texts as a whole: every link opens something, every key the old sheet could open
 * resolves, nothing forbidden is in them, the numbers follow the data, and the inputs are never
 * changed. Parity with the old texts is in glossary.parity.test.ts and
 * glossary.legacy-code.parity.test.ts.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { derive, withRulings } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { ABILITY_KEYS, CONDITIONS, CONDITION_IDS, SELF_STATES, SELF_STATE_IDS, SKILLS, TARGET_STATES, TARGET_STATE_IDS } from '../../src/character/model/catalog/rules';
import { makeDefaultCharacter } from '../../src/character/model/seed';
import type { Character } from '../../src/character/model/types';
import {
  GLOSSARY_KEYS,
  abilityEntry,
  attackDamageEntry,
  attackHitEntry,
  buildAllTerms,
  buildGlossary,
  conditionEntry,
  glossaryEntry,
  isGlossaryKey,
  resolveTerm,
  saveEntry,
  selfStateEntry,
  sheetTerms,
  skillEntry,
  targetStateEntry,
  termKey,
  toolEntry,
} from '../../src/character/rules/glossary';
import type { GlossaryEntry } from '../../src/character/rules/glossary';
import { parseRich, termKeysIn } from '../../src/character/rules/richtext';
import { buildSearchDocs } from '../../src/character/rules/search';
import { loadFixtures } from '../oracleLoader';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const fixtures = loadFixtures();

/** CLAUDE.md, hard rule 2: campaign spoilers that must never appear. */
const FORBIDDEN = ['Spyder-Fiend', 'Vaati', '2e dungeon traps'];

const FIELDS = ['title', 'tag', 'plain', 'raw'] as const;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** Texts stored on the character that may carry {{key|label}} links. */
function characterTexts(c: Character): string[] {
  return [
    ...c.items.flatMap((i) => [i.note, i.legacy?.rowNote, ...(i.legacy?.notes ?? [])]),
    ...c.features.flatMap((f) => [f.brief, f.detail]),
    ...c.spells.flatMap((s) => [s.brief, s.detail]),
    ...c.attacks.map((a) => a.note),
    ...c.progression.map((r) => r.description),
  ].filter((t): t is string => !!t);
}

const defaultCharacter = () => migrateLegacyState(fixtures.cases[0]!.state);

describe('glossary: shape', () => {
  it('has 80 entries with four text fields each, keyed in the old order', () => {
    const c = defaultCharacter();
    const g = buildGlossary(c, derive(c));
    expect(Object.keys(g)).toEqual([...GLOSSARY_KEYS]);
    expect(GLOSSARY_KEYS).toHaveLength(80);
    for (const [key, entry] of Object.entries(g)) {
      expect(Object.keys(entry), key).toEqual([...FIELDS]);
      for (const f of FIELDS) expect(typeof entry[f], `${key}.${f}`).toBe('string');
      expect(entry.title, key).not.toBe('');
      expect(entry.plain, key).not.toBe('');
    }
  });

  it('gives the same entry through buildGlossary, glossaryEntry and resolveTerm', () => {
    const c = defaultCharacter();
    const d = derive(c);
    const g = buildGlossary(c, d);
    for (const key of GLOSSARY_KEYS) {
      expect(glossaryEntry(key, c, d), key).toEqual(g[key]);
      expect(resolveTerm(key, c, d), key).toEqual(g[key]);
    }
    expect(glossaryEntry('no-such-entry', c, d)).toBeNull();
    expect(isGlossaryKey('toString')).toBe(false);
    expect(isGlossaryKey('sneak-attack')).toBe(true);
  });

  it('never changes the character or the derived data', () => {
    const c = deepFreeze(defaultCharacter());
    const d = deepFreeze(derive(c));
    expect(() => buildAllTerms(c, d)).not.toThrow();
    expect(() => buildSearchDocs(c, d)).not.toThrow();
  });

  it('is the same text on every call for the same state', () => {
    const c = defaultCharacter();
    const d = derive(c);
    expect(JSON.stringify(buildAllTerms(c, d))).toBe(JSON.stringify(buildAllTerms(c, d)));
  });
});

describe('glossary: every {{key|label}} link opens an entry', () => {
  it.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_name, oc) => {
    const c = migrateLegacyState(oc.state);
    const d = derive(c);
    const all = buildAllTerms(c, d);
    const broken: string[] = [];
    let links = 0;
    const check = (where: string, text: string) => {
      for (const key of termKeysIn(text)) {
        links++;
        if (!resolveTerm(key, c, d)) broken.push(`${where} -> ${key}`);
      }
    };
    for (const [key, entry] of Object.entries(all)) for (const f of FIELDS) check(`${key}.${f}`, entry[f]);
    characterTexts(c).forEach((t, i) => check(`character text ${i}`, t));
    for (const s of [...CONDITIONS, ...SELF_STATES, ...TARGET_STATES]) check(`state ${s.id}`, s.text);
    expect(broken).toEqual([]);
    expect(links).toBeGreaterThan(120);
  });

  it('a link inside a label is still found, and a link to nothing is reported as null', () => {
    const c = defaultCharacter();
    const d = derive(c);
    expect(termKeysIn(buildGlossary(c, d)['ac-shield']!.plain)).toEqual(['serpent-scale', 'sentinel-shield', 'blessing-protection']);
    expect(resolveTerm('not-a-key', c, d)).toBeNull();
    expect(resolveTerm('', c, d)).toBeNull();
  });
});

describe('glossary: none of the forbidden strings appear', () => {
  it.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_name, oc) => {
    const c = migrateLegacyState(oc.state);
    const d = derive(c);
    const hay = [JSON.stringify(buildAllTerms(c, d)), JSON.stringify(buildSearchDocs(c, d))].join('\n').toLowerCase();
    for (const word of FORBIDDEN) expect(hay.includes(word.toLowerCase()), word).toBe(false);
  });

  it('nor in the source files of the rules texts', () => {
    for (const file of [
      'packages/core/src/character/rules/glossary.ts',
      'packages/core/src/character/rules/glossary/entries.ts',
      'packages/core/src/character/rules/glossary/sheet.ts',
      'packages/core/src/character/rules/glossary/live.ts',
      'packages/core/src/character/rules/richtext.ts',
      'packages/core/src/character/rules/search.ts',
    ]) {
      const source = readFileSync(resolve(root, file), 'utf8').toLowerCase();
      for (const word of FORBIDDEN) expect(source.includes(word.toLowerCase()), `${file}: ${word}`).toBe(false);
    }
  });
});

describe('resolveTerm: every key the old sheet could open', () => {
  const html = readFileSync(resolve(root, 'legacy/index.html'), 'utf8');

  it('every key written in the old source resolves: data-ck attributes, ck fields and {{key|...}} links', () => {
    const keys = new Set<string>();
    for (const m of html.matchAll(/data-ck="([a-z0-9-]+)"/g)) keys.add(m[1]!);
    for (const m of html.matchAll(/\bck: '([a-z0-9-]+)'/g)) keys.add(m[1]!);
    for (const m of html.matchAll(/\{\{([a-z0-9-]+)\|/g)) keys.add(m[1]!);
    expect(keys.size).toBe(80);
    const c = defaultCharacter();
    const d = derive(c);
    for (const key of keys) expect(resolveTerm(key, c, d), key).not.toBeNull();
  });

  it('every ck on the character resolves, at level 7 and at level 17', () => {
    for (const name of ['default', 'level-17']) {
      const c = migrateLegacyState(fixtures.cases.find((x) => x.name === name)!.state);
      const d = derive(c);
      const cks = [...c.items, ...c.features, ...c.spells, ...c.attacks, ...c.resources].map((x) => x.ck).filter((k): k is string => !!k);
      expect(cks.length).toBeGreaterThan(60);
      for (const ck of cks) expect(resolveTerm(ck, c, d), `${name}: ${ck}`).not.toBeNull();
    }
  });

  it('the old row keys: ab-, cond-, st-, tst-, atkh-<n>, atkd-<n>, a bare save key, a skill name', () => {
    const c = migrateLegacyState(fixtures.cases.find((x) => x.name === 'level-11')!.state);
    const d = derive(c);
    for (const k of ABILITY_KEYS) {
      expect(resolveTerm(`ab-${k}`, c, d), k).toEqual(abilityEntry(k, c, d));
      expect(resolveTerm(k, c, d), k).toEqual(saveEntry(k, c, d));
      expect(resolveTerm(termKey.save(k), c, d), k).toEqual(saveEntry(k, c, d));
      expect(resolveTerm(`ab-${k.toLowerCase()}`, c, d), k).toEqual(abilityEntry(k, c, d));
    }
    for (const id of CONDITION_IDS) expect(resolveTerm(`cond-${id}`, c, d), id).toEqual(conditionEntry(id));
    for (const id of SELF_STATE_IDS) expect(resolveTerm(`st-${id}`, c, d), id).toEqual(selfStateEntry(id));
    for (const id of TARGET_STATE_IDS) expect(resolveTerm(`tst-${id}`, c, d), id).toEqual(targetStateEntry(id));
    for (const s of SKILLS) {
      expect(resolveTerm(s.name, c, d), s.name).toEqual(skillEntry(s.key, c, d));
      expect(resolveTerm(termKey.skill(s.key), c, d), s.name).toEqual(skillEntry(s.key, c, d));
    }
    expect(resolveTerm("Thieves' Tools", c, d)).toEqual(toolEntry('thieves-tools', c, d));
    expect(resolveTerm('tool-thieves-tools', c, d)?.title).toBe("Thieves' Tools (DEX)");
    expect(d.attacks).toHaveLength(7);
    d.attacks.forEach((a, i) => {
      expect(resolveTerm(`atkh-${i}`, c, d), a.id).toEqual(attackHitEntry(a.id, c, d));
      expect(resolveTerm(`atkd-${i}`, c, d), a.id).toEqual(attackDamageEntry(a.id, c, d));
      expect(resolveTerm(termKey.attackHit(a.id), c, d), a.id).toEqual(attackHitEntry(a.id, c, d));
      expect(resolveTerm(termKey.attackDamage(a.id), c, d), a.id).toEqual(attackDamageEntry(a.id, c, d));
      expect(attackHitEntry(a.id, c, d), a.id).not.toBeNull();
    });
  });

  it('sheetTerms lists a key for every row, and each one resolves', () => {
    const c = defaultCharacter();
    const d = derive(c);
    const terms = sheetTerms(d);
    // 6 abilities, 6 saves, 18 skills, 6 tools (4 permanent, 2 trance), 6 attacks twice, 15 + 11 + 6 states
    expect(terms).toHaveLength(6 + 6 + 18 + 6 + 12 + 15 + 11 + 6);
    expect(new Set(terms.map((t) => t.key)).size).toBe(terms.length);
    for (const t of terms) expect(resolveTerm(t.key, c, d), t.key).not.toBeNull();
    for (const t of terms) expect(isGlossaryKey(t.key), t.key).toBe(false);
  });

  it('answers null for what is not there', () => {
    const c = defaultCharacter();
    const d = derive(c);
    for (const key of ['atkh-99', 'atkd-nope', 'ab-LUK', 'cond-hungry', 'st-flying', 'tst-far', 'skill-cooking', 'tool-anvil', 'save-LUK', 'Cooking', 'atkh-', 'ab-']) {
      expect(resolveTerm(key, c, d), key).toBeNull();
    }
    expect(resolveTerm(undefined as unknown as string, c, d)).toBeNull();
  });
});

describe('glossary: the numbers come from the character and derive', () => {
  const entry = (c: Character, key: string): GlossaryEntry => resolveTerm(key, c, derive(c))!;

  it('default state, a few known lines', () => {
    const c = defaultCharacter();
    expect(entry(c, 'rapier-plus-1').plain).toContain('Rolls <strong>+8 to hit</strong>, <code>1d8+5</code> magical piercing');
    expect(entry(c, 'ac-shield').title).toBe('Armor Class (21 Passive / 26 w/ Shield)');
    expect(entry(c, 'sneak-attack').title).toBe('Sneak Attack (3d6 · Avg 10.5)');
    expect(entry(c, 'pegasus-steed').title).toBe('Pegasus Steed (59/59 HP · AC 12)');
    expect(entry(c, 'ab-DEX').title).toBe('Dexterity 18 (+4)');
    expect(entry(c, 'save-CON').title).toBe('CON Saving Throw (+7)');
    expect(entry(c, 'skill-stealth').tag).toBe('Click row to roll +11 (1d20)');
    expect(entry(c, 'atkh-atk-bb').title).toBe('+1 Rapier + Boom. Blade — +8 (1d20 Normal)');
    expect(entry(c, 'atkd-atk-bb').title).toBe('+1 Rapier + Boom. Blade — Avg 24.5 Dmg');
  });

  it('the seed character reads the same as the migrated default save', () => {
    const seed = makeDefaultCharacter();
    const migrated = defaultCharacter();
    expect(buildGlossary(seed, derive(seed))).toEqual(buildGlossary(migrated, derive(migrated)));
  });

  it('a +2 rapier changes every text that prints the rapier', () => {
    const c = defaultCharacter();
    const rapier = c.items.find((i) => i.ck === 'rapier-plus-1')!;
    for (const e of rapier.effects) if (e.type === 'attack') e.profile.magicBonus = 2;
    expect(entry(c, 'rapier-plus-1').plain).toContain('<strong>+9 to hit</strong>, <code>1d8+6</code>');
    expect(entry(c, 'booming-blade').title).toBe('Booming Blade (Tier 2 · Avg 25.5 / 34.5)');
    expect(entry(c, 'clockwork-amulet').plain).toContain('<code>10 + 9 = 19</code>');
    expect(entry(c, 'critical-hit').plain).toContain('6d6 SA +6</code>');
    expect(entry(c, 'ab-DEX').plain).toContain('+9 Rapier');
  });

  it('pools, the ring, the scrolls, hit points and the mount are read live', () => {
    const c = defaultCharacter();
    c.resources.find((r) => r.ck === 'lucky-feat')!.cur = 1;
    c.resources.find((r) => r.ck === 'favored-by-gods')!.cur = 0;
    c.resources.find((r) => r.ck === 'sorc-slots')!.cur = 0;
    c.resources.find((r) => r.ck === 'raven-queen')!.cur = 2;
    c.items.find((i) => i.storage)!.storage!.stored.pop();
    c.items.find((i) => i.id === 'spell-scroll-shield')!.qty = 1;
    c.vitals.hp = 33;
    c.mount!.hp = 20;
    expect(entry(c, 'lucky-feat').title).toBe('Lucky (1/3 · LR)');
    expect(entry(c, 'favored-by-gods').title).toBe('Favored by the Gods (+2d4 · 0/1 SR)');
    expect(entry(c, 'sorc-slots').title).toBe('Sorcerer 1st-Lv Slots (0/2 · LR)');
    expect(entry(c, 'raven-queen').title).toBe('Blessing of the Raven Queen (2/3 · LR)');
    expect(entry(c, 'ring-spell-storing').title).toBe('Ring of Spell Storing (4/5 Lvls)');
    expect(entry(c, 'spell-scrolls').title).toBe('Scribed 1st-Lv Scrolls (7 Stocked)');
    expect(entry(c, 'hp-breakdown').title).toBe('Hit Points (33/70)');
    expect(entry(c, 'pegasus-steed').title).toBe('Pegasus Steed (20/59 HP · AC 12)');
  });

  it("the Bag of Holding's weight is the sum of what is in it", () => {
    const c = defaultCharacter();
    c.items.find((i) => i.id === 'potion-of-healing')!.qty = 5; // 10 potions fewer, 0.5 lb each
    expect(entry(c, 'bag-of-holding').title).toBe('Bag of Holding (~62 / 500 lb)');
  });

  it('the skill ranks the old texts wrote in stay written in, until Rulings.rulesTextAssumesSkillRanks is switched off', () => {
    const c = migrateLegacyState(fixtures.cases.find((x) => x.name === 'level-15')!.state);
    const live = withRulings({ rulesTextAssumesSkillRanks: false });
    const liveEntry = (key: string) => resolveTerm(key, c, derive(c), live)!;
    expect(entry(c, 'reliable-talent').raw).toContain('<strong>26 Stealth</strong>, <strong>24 Persuasion</strong>');
    expect(liveEntry('reliable-talent')).toEqual(entry(c, 'reliable-talent'));
    c.proficiencies.skills.stealth = 1;
    c.proficiencies.skills.arcana = 2;
    c.proficiencies.skills.perception = 0;
    // As the old sheet: Expertise on Stealth and Perception, Arcana proficient, whatever the ranks are.
    expect(entry(c, 'reliable-talent').raw).toContain('<strong>26 Stealth</strong>, <strong>24 Persuasion</strong>');
    expect(entry(c, 'reliable-talent').raw).toContain('<strong>23 Perception</strong>');
    expect(entry(c, 'passive-senses').plain).toContain('<strong>Passive Perception 18:</strong> 10 + 2 WIS + 10 Exp + 1 Stone + 5 Adv.');
    expect(entry(c, 'ab-INT').plain).toContain('Investigation (+6)');
    expect(entry(c, 'ab-INT').plain).toContain('Arcana (+6)');
    // Switched off: the ranks on the sheet. Arcana with Expertise at PB +5: INT +0, +10, +1 stone.
    expect(liveEntry('reliable-talent').raw).toContain('<strong>21 Stealth</strong>, <strong>24 Persuasion</strong>');
    expect(liveEntry('reliable-talent').raw).toContain('<strong>13 Perception</strong>');
    expect(liveEntry('passive-senses').plain).toContain('<strong>Passive Perception 18:</strong> 10 + 2 WIS + 0 Exp + 1 Stone + 5 Adv.');
    expect(liveEntry('ab-INT').plain).toContain('Investigation (+6)');
    expect(liveEntry('ab-INT').plain).toContain('Arcana (+11)');
  });

  it('Pass without Trace is in the live Stealth bonus and not in the Reliable Talent floor', () => {
    const c = migrateLegacyState(fixtures.cases.find((x) => x.name === 'level-15-pass-without-trace')!.state);
    expect(entry(c, 'serpent-scale').plain).toContain('live Stealth +26');
    expect(entry(c, 'reliable-talent').raw).toContain('<strong>26 Stealth</strong>');
    expect(entry(c, 'skill-stealth').plain).toContain('+ Pass w/o Trace (+10) = <strong>+26</strong> · Passive <strong>36</strong> · <strong>Min 36</strong> (RT).');
  });

  it('a save names an advantage only when a feature or effect gives it', () => {
    const c = defaultCharacter();
    expect(entry(c, 'save-CON').plain).toMatch(/Adv<\/strong> on \{\{concentration\|Concentration\}\} \(\{\{war-caster\|War Caster\}\}\)!$/);
    expect(entry(c, 'save-WIS').plain).toMatch(/vs\. Charmed<\/strong> \(\{\{fey-ancestry\|Fey Ancestry\}\}\)!$/);
    expect(entry(c, 'save-STR').plain).toMatch(/<strong>\+1<\/strong>\.$/);
    c.features = c.features.filter((f) => f.id !== 'war-caster' && f.id !== 'fey-ancestry');
    expect(entry(c, 'save-CON').plain).toMatch(/<strong>\+7<\/strong>\.$/);
    expect(entry(c, 'save-WIS').plain).toMatch(/<strong>\+7<\/strong>\.$/);
    c.combat.effects.push({ id: 'fx-antitoxin', key: 'antitoxin', sourceId: 'antitoxin', duration: { kind: 'hours', total: 1 } });
    expect(entry(c, 'save-CON').plain).toMatch(/ <strong>2d20↑ Adv<\/strong> on <strong>Poison<\/strong> \(Antitoxin ON\)!$/);
  });

  it('user text is escaped where the old sheet escaped it', () => {
    const c = defaultCharacter();
    c.identity.alignment = 'Lawful <Good> & "Co"';
    c.items.find((i) => i.ck === 'serpent-scale')!.name = 'Scale <b>mail</b>';
    c.items.find((i) => i.ck === 'cloak-displacement')!.name = 'Cloak & "Dagger"';
    c.attacks[0]!.note = 'a <script>alert(1)</script> note';
    expect(entry(c, 'alignment-law').plain).toContain('<code>Lawful &lt;Good&gt; &amp; &quot;Co&quot;</code>');
    expect(entry(c, 'ac-shield').plain).toContain('{{serpent-scale|Scale &lt;b&gt;mail&lt;/b&gt;}}');
    expect(entry(c, 'attunement-3').plain).toContain('1) <strong>Cloak &amp; &quot;Dagger&quot;</strong>');
    expect(entry(c, 'atkd-atk-bb').plain).toContain('a &lt;script&gt;alert(1)&lt;/script&gt; note');
    // Parsed, none of it becomes markup.
    const nodes = parseRich(entry(c, 'ac-shield').plain);
    expect(JSON.stringify(nodes)).toContain('Scale <b>mail</b>');
  });

  it('a character with nothing on the sheet still gets every text', () => {
    const c = makeDefaultCharacter();
    c.items = [];
    c.features = [];
    c.spells = [];
    c.attacks = [];
    c.resources = [];
    c.proficiencies.tools = [];
    c.proficiencies.tranceTools = ['', ''];
    const d = derive(c);
    const g = buildGlossary(c, d);
    expect(Object.keys(g)).toHaveLength(80);
    expect(g['ac-shield']!.plain).toContain('{{serpent-scale|Unarmored}} (10+4) + Shield Doffed (+0)');
    expect(g['attunement-3']!.plain).toBe('No attuned items equipped.');
    expect(g['lucky-feat']!.title).toBe('Lucky (0/0 · LR)');
    expect(g['ring-spell-storing']!.title).toBe('Ring of Spell Storing (0/0 Lvls)');
    expect(g['bag-of-holding']!.title).toBe('Bag of Holding (~0 / 500 lb)');
    // The weapon entries fall back to the records the default character starts with.
    expect(g['rapier-plus-1']!.plain).toContain('<strong>+8 to hit</strong>');
    expect(resolveTerm('tool-thieves-tools', c, d)).toBeNull();
    expect(resolveTerm('atkh-0', c, d)).toBeNull();
    expect(Object.keys(buildAllTerms(c, d))).toHaveLength(80 + 6 + 6 + 18 + 15 + 11 + 6);
  });
});
