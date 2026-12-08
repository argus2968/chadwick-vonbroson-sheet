/**
 * Search over the rules texts, items, features, spells, conditions and states: what is indexed,
 * how matches are ranked, and that nothing the old sheet's search found is lost.
 */
import { describe, expect, it } from 'vitest';
import { derive } from '../../src/character/engine';
import { migrateLegacyState } from '../../src/legacy/migrate';
import { CONDITIONS, SELF_STATES, TARGET_STATES } from '../../src/character/model/catalog/rules';
import { makeDefaultCharacter } from '../../src/character/model/seed';
import { GLOSSARY_KEYS, resolveTerm } from '../../src/character/rules/glossary';
import { DEFAULT_SEARCH_LIMIT, buildSearchDocs, buildSearchIndex, foldForSearch, indexDocs, search, searchRules } from '../../src/character/rules/search';
import type { SearchDoc, SearchResult } from '../../src/character/rules/search';
import { loadFixtures } from '../oracleLoader';

const fixtures = loadFixtures();
const character = makeDefaultCharacter();
const derived = derive(character);
const index = buildSearchIndex(character, derived);
const ALL = { limit: 1000 };
const ids = (results: SearchResult[]) => results.map((r) => `${r.kind}:${r.id}`);

describe('search index', () => {
  it('holds the glossary, the three state tables, every item, feature, spell, attack and pool, the play guide, the rulings and house rules', () => {
    const count = (kind: string) => index.docs.filter((d) => d.kind === kind).length;
    expect(count('glossary')).toBe(80);
    expect(count('self-state')).toBe(11);
    expect(count('target-state')).toBe(6);
    expect(count('condition')).toBe(15);
    expect(count('item')).toBe(character.items.length);
    expect(count('feature')).toBe(character.features.length);
    expect(count('spell')).toBe(character.spells.length);
    expect(count('attack')).toBe(character.attacks.length);
    expect(count('pool')).toBe(character.resources.length);
    expect(count('playbook')).toBe(12);
    expect(count('ruling')).toBe(38);
    expect(count('house-rule')).toBe(2);
    expect(index.docs).toHaveLength(80 + 11 + 6 + 15 + 43 + 25 + 12 + character.attacks.length + character.resources.length + 12 + 38 + 2);
    expect(index.folded).toHaveLength(index.docs.length);
  });

  it('keeps the old sheet list order first: glossary, self states, target states, conditions', () => {
    expect(index.docs.slice(0, 80).map((d) => d.id)).toEqual([...GLOSSARY_KEYS]);
    expect(index.docs.slice(80, 112).map((d) => d.id)).toEqual([...SELF_STATES, ...TARGET_STATES, ...CONDITIONS].map((s) => s.id));
  });

  it('has a unique id per kind, a title for each, and plain text without markup', () => {
    const seen = new Set<string>();
    for (const d of index.docs) {
      const key = `${d.kind}:${d.id}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
      expect(d.title, key).not.toBe('');
      for (const part of [d.title, d.text, ...d.tags]) {
        expect(part, key).not.toMatch(/<\/?(strong|em|code|br)\b|\{\{[a-z0-9-]+\||&(amp|lt|gt|quot);/i);
      }
    }
  });

  it('every termKey opens a rules text; things without one say null', () => {
    for (const d of index.docs) {
      if (d.termKey) expect(resolveTerm(d.termKey, character, derived), `${d.kind}:${d.id}`).not.toBeNull();
    }
    const doc = (kind: string, id: string) => index.docs.find((d) => d.kind === kind && d.id === id)!;
    expect(doc('item', 'cloak-of-displacement').termKey).toBe('cloak-displacement');
    expect(doc('item', 'crowbar').termKey).toBeNull();
    expect(doc('feature', 'sneak-attack').termKey).toBe('sneak-attack');
    expect(doc('spell', 'shield').termKey).toBe('shield-spell');
    expect(doc('condition', 'prone').termKey).toBe('cond-prone');
    expect(doc('self-state', 'hidden').termKey).toBe('st-hidden');
    expect(doc('target-state', 'ally-5ft').termKey).toBe('tst-ally-5ft');
    expect(doc('glossary', 'bless').termKey).toBe('bless');
  });

  it('tags say where an item is and what it is', () => {
    const cloak = index.docs.find((d) => d.kind === 'item' && d.id === 'cloak-of-displacement')!;
    expect(cloak.tags).toEqual(['Cloak', 'wondrous', 'rare', 'attuned', 'DMG p. 158']);
    const ring = index.docs.find((d) => d.kind === 'item' && d.id === 'ring-of-spell-storing')!;
    expect(ring.text).toContain('Stored: Shield, Shield, Shield, Absorb Elements, Bless');
    const bless = index.docs.find((d) => d.kind === 'spell' && d.id === 'bless')!;
    expect(bless.tags).toEqual(['Level 1 spell', 'Concentration', 'Divine Magic (Law)']);
  });

  it('reads the live state: titles carry the current numbers', () => {
    const c = migrateLegacyState(fixtures.cases.find((x) => x.name === 'level-17')!.state);
    const docs = buildSearchDocs(c, derive(c));
    expect(docs.find((d) => d.id === 'sneak-attack' && d.kind === 'glossary')!.title).toBe('Sneak Attack (7d6 · Avg 24.5)');
    expect(docs.filter((d) => d.kind === 'feature').map((d) => d.id)).toContain('elegant-maneuver');
  });
});

describe('search ranking', () => {
  it('an exact title comes first, then titles that start with the words, then other titles, tags, text', () => {
    const r = search(index, 'shield', ALL);
    expect(ids(r).slice(0, 2)).toEqual(['spell:shield', 'glossary:shield-spell']);
    const score = (id: string) => r.find((x) => `${x.kind}:${x.id}` === id)!.score;
    expect(score('spell:shield')).toBeGreaterThan(score('glossary:shield-spell'));
    expect(score('glossary:shield-spell')).toBeGreaterThan(score('item:sentinel-shield'));
    expect(score('item:sentinel-shield')).toBeGreaterThan(score('glossary:blessing-protection'));
    // Scores never rise down the list.
    for (let i = 1; i < r.length; i++) expect(r[i]!.score).toBeLessThanOrEqual(r[i - 1]!.score);
  });

  it('a tag match outranks a text match', () => {
    const r = search(index, 'cantrip', ALL);
    const firstTextOnly = r.findIndex((x) => !x.matched.includes('tag') && !x.matched.includes('title'));
    const lastTag = r.map((x) => x.matched.includes('tag')).lastIndexOf(true);
    expect(lastTag).toBeGreaterThanOrEqual(7);
    if (firstTextOnly >= 0) expect(firstTextOnly).toBeGreaterThan(lastTag);
  });

  it('every word has to be found, in any field and any order', () => {
    const r = search(index, 'displacement cloak', ALL);
    expect(ids(r).slice(0, 2)).toEqual(['glossary:cloak-displacement', 'item:cloak-of-displacement']);
    expect(search(index, 'cloak xyzzy', ALL)).toEqual([]);
    // "attuned" is a tag of the item, "ring" its title.
    expect(ids(search(index, 'ring attuned', ALL))).toContain('item:ring-of-spell-storing');
  });

  it('ignores case and typographic apostrophes', () => {
    expect(ids(search(index, 'SNEAK ATTACK', ALL))).toEqual(ids(search(index, 'sneak attack', ALL)));
    expect(ids(search(index, 'thieves’ tools', ALL))).toEqual(ids(search(index, "thieves' tools", ALL)));
    expect(ids(search(index, "thieves' tools", ALL))[0]).toBe('item:thieves-tools');
    expect(foldForSearch('  Thieves’  Tools — “Café” ')).toBe('thieves\' tools - "cafe"');
  });

  it('finds states, conditions, items, features and spells by name', () => {
    expect(ids(search(index, 'prone', ALL)).slice(0, 3)).toEqual(['condition:prone', 'target-state:target-prone-near', 'target-state:target-prone-far']);
    expect(ids(search(index, 'hidden', ALL))[0]).toBe('self-state:hidden');
    expect(ids(search(index, 'crowbar', ALL))).toEqual(['item:crowbar']);
    expect(ids(search(index, 'uncanny dodge', ALL)).slice(0, 2)).toEqual(['glossary:uncanny-dodge', 'feature:uncanny-dodge']);
    expect(ids(search(index, 'mind sliver', ALL)).slice(0, 2)).toContain('spell:mind-sliver');
  });

  it('limits to 28 by default, as the old sheet did, and can be limited to kinds', () => {
    expect(DEFAULT_SEARCH_LIMIT).toBe(28);
    expect(search(index, 'a')).toHaveLength(28);
    expect(search(index, 'a', { limit: 5 })).toHaveLength(5);
    expect(search(index, 'a', { limit: 0 })).toEqual([]);
    const onlyItems = search(index, 'shield', { ...ALL, kinds: ['item'] });
    // The two with "Shield" in the title, then the ring that stores the spell and the tattoo whose note names it.
    expect(ids(onlyItems)).toEqual(['item:sentinel-shield', 'item:spell-scroll-shield', 'item:ring-of-spell-storing', 'item:tattoo-find-greater-steed']);
  });

  it('an empty query lists everything in index order, unranked', () => {
    const r = search(index, '   ', ALL);
    expect(r).toHaveLength(index.docs.length);
    expect(ids(r)).toEqual(index.docs.map((d) => `${d.kind}:${d.id}`));
    expect(r.every((x) => x.score === 0 && x.matched.length === 0)).toBe(true);
    expect(ids(search(index, ''))).toEqual(GLOSSARY_KEYS.slice(0, 28).map((k) => `glossary:${k}`));
  });

  it('a result carries the kind, the id, a tag, the term key and a snippet around the match', () => {
    const [first] = search(index, 'counterspelled', ALL);
    expect(first).toMatchObject({ kind: 'glossary', id: 'ring-spell-storing', termKey: 'ring-spell-storing', tag: 'Rare · Attunement · DMG p. 192', matched: ['text'] });
    expect(first!.snippet.toLowerCase()).toContain('counterspelled');
    expect(first!.snippet.length).toBeLessThanOrEqual(150);
    expect(Object.keys(first!).sort()).toEqual(['id', 'kind', 'matched', 'score', 'snippet', 'tag', 'termKey', 'title']);
  });

  it('is the same list on every call, and searchRules is the one-call form', () => {
    expect(search(index, 'attack', ALL)).toEqual(search(index, 'attack', ALL));
    expect(searchRules(character, derived, 'attack', ALL)).toEqual(search(index, 'attack', ALL));
  });

  it('works on documents built by hand', () => {
    const docs: SearchDoc[] = [
      { kind: 'item', id: 'a', title: 'Rope', tags: ['gear'], text: 'Fifty feet of hemp.', termKey: null },
      { kind: 'item', id: 'b', title: 'Grappling Hook', tags: ['gear'], text: 'Ties to a rope.', termKey: null },
      { kind: 'spell', id: 'c', title: 'Rope Trick', tags: ['Level 2 spell'], text: '', termKey: null },
    ];
    expect(ids(search(indexDocs(docs), 'rope'))).toEqual(['item:a', 'spell:c', 'item:b']);
    expect(ids(search(indexDocs(docs), 'gear rope'))).toEqual(['item:a', 'item:b']);
  });
});

describe('search: nothing the old sheet found is lost', () => {
  /** The old renderSearch filter (legacy/index.html 4594-4600) over the rows the fixtures and the catalog hold. */
  const parseCk = (str: string) => str.replace(/\{\{([a-z0-9-]+)\|([^}]+)\}\}/gi, (_m, k: string, lbl: string) => `<span class="ck-term" tabindex="0" data-ck="${k}">${lbl}</span>`);
  const oldRows: { key: string; title: string; cat: string; body: string }[] = [];
  for (const [key, g] of Object.entries(fixtures.cases[0]!.glossary!)) {
    oldRows.push({ key: `glossary:${key}`, cat: g.tag || '2014 RAW', title: g.title, body: parseCk(g.plain) + (g.raw ? '<br>' + parseCk(g.raw) : '') });
  }
  for (const s of SELF_STATES) oldRows.push({ key: `self-state:${s.id}`, cat: 'Env / Self State', title: s.label, body: s.text });
  for (const s of TARGET_STATES) oldRows.push({ key: `target-state:${s.id}`, cat: 'Target State', title: s.label, body: s.text });
  for (const s of CONDITIONS) oldRows.push({ key: `condition:${s.id}`, cat: 'Condition', title: s.label, body: s.text });
  const oldSearch = (q: string) => {
    const term = q.trim().toLowerCase();
    return oldRows.filter((x) => (x.title + ' ' + x.cat + ' ' + x.body.replace(/<[^>]*>/g, ' ')).toLowerCase().includes(term)).map((x) => x.key);
  };

  const migrated = migrateLegacyState(fixtures.cases[0]!.state);
  const migratedIndex = buildSearchIndex(migrated, derive(migrated));

  it.each(['shield', 'cloak', 'sneak', '2d20', 'darkvision', 'poison', 'invisible', 'hover', 'tattoo', 'rest', 'phb p. 96', 'dmg', 'reaction', 'bonus action', 'crit', 'waterdeep', 'grapple'])(
    'every old hit for "%s" is found',
    (q) => {
      const old = oldSearch(q);
      const mine = ids(search(migratedIndex, q, ALL));
      expect(old.length, q).toBeGreaterThan(0);
      for (const key of old) expect(mine, `${q}: ${key}`).toContain(key);
    },
  );

  it('the old consumables are found as items', () => {
    for (const row of fixtures.cases[0]!.state.consumables) {
      const name = String(row.name).replace(/^Spellwrought Tattoo: /, '').replace(/ #\d| \(.*$/g, '');
      const hits = search(migratedIndex, name, { ...ALL, kinds: ['item'] });
      expect(hits.length, name).toBeGreaterThan(0);
    }
  });
});
