/**
 * Search over the rules texts and the things on the sheet, for the app's command search.
 *
 * The old sheet's search (legacy/index.html `renderSearch`, 4593-4603) listed the 80 glossary
 * entries, the self states, the target states, the conditions and the consumables, and kept the
 * rows whose title, category or text contained the typed text. This index holds the same rows,
 * plus every item, feature and spell record, and ranks the matches instead of only filtering.
 *
 * Pure: `buildSearchIndex` reads (character, derived); `search` reads the index.
 */
import { rulingsOf } from '../engine';
import { listHouseRules, listRulings } from '../engine/rulingsCatalog';
import { playbookView } from '../engine/playbook';
import { poolMax } from '../store/commands';
import type { Derived, Rulings } from '../engine';
import { locationLabel } from '../model/inventory';
import { CONDITIONS, SELF_STATES, TARGET_STATES } from '../model/catalog/rules';
import type { Character } from '../model/types';
import { DEFAULT_TAG, buildGlossary, isGlossaryKey, termKey } from './glossary';
import { decodeEntities, plainText } from './richtext';

export type SearchKind =
  | 'glossary'
  | 'self-state'
  | 'target-state'
  | 'condition'
  | 'item'
  | 'feature'
  | 'spell'
  | 'attack'
  | 'pool'
  | 'playbook'
  | 'ruling'
  | 'house-rule';

/** One searchable thing. */
export interface SearchDoc {
  kind: SearchKind;
  /** Glossary key, state id, the id of the record (item, feature, spell, attack, pool, card), or the ruling's id. */
  id: string;
  /** Plain text, no markup. */
  title: string;
  /** Short labels: the source line, the category, where an item is. The first one is what a result row shows. */
  tags: string[];
  /** The body as plain text. */
  text: string;
  /** Key for `resolveTerm` that opens the rules text of this thing, when it has one. */
  termKey: string | null;
}

export interface SearchIndex {
  docs: SearchDoc[];
  /** The same docs folded for matching (lower case, plain apostrophes and dashes). */
  folded: { title: string; tags: string; text: string }[];
}

export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
  /** The doc's first tag. */
  tag: string;
  termKey: string | null;
  /** Higher is better. 0 for the unranked list an empty query returns. */
  score: number;
  /** Where the query matched, best field first. */
  matched: ('title' | 'tag' | 'text')[];
  /** A stretch of the text around the first match in it, or the start of the text. */
  snippet: string;
}

export interface SearchOptions {
  /** Most results to return. The old sheet showed 28. */
  limit?: number;
  /** Only these kinds. */
  kinds?: SearchKind[];
}

/** The old sheet's cap on the result list. */
export const DEFAULT_SEARCH_LIMIT = 28;

/** The old sheet's category labels for the three state tables. */
const STATE_TAG = { 'self-state': 'Env / Self State', 'target-state': 'Target State', condition: 'Condition' } as const;

/** Lower case, without accents, with typographic apostrophes, quotes and dashes made plain, and spaces collapsed. */
export function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201c\u201d\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const text = (markup: string | null | undefined): string => plainText(markup ?? '').replace(/\s+/g, ' ').trim();
const join = (...parts: (string | null | undefined)[]): string => parts.filter((p): p is string => !!p).join(' ');

/** Every searchable thing for this state, in the old sheet's list order, then items, features, spells, attacks, pools, play guide cards, rulings and house rules. */
export function buildSearchDocs(character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): SearchDoc[] {
  const c = character;
  const docs: SearchDoc[] = [];
  const link = (ck: string | null): string | null => (ck && isGlossaryKey(ck) ? ck : null);

  for (const [key, entry] of Object.entries(buildGlossary(c, derived, rulings))) {
    docs.push({
      kind: 'glossary',
      id: key,
      title: decodeEntities(entry.title),
      tags: [decodeEntities(entry.tag || DEFAULT_TAG)],
      text: join(text(entry.plain), text(entry.raw)),
      termKey: key,
    });
  }
  for (const s of SELF_STATES) {
    docs.push({ kind: 'self-state', id: s.id, title: decodeEntities(s.label), tags: [STATE_TAG['self-state']], text: text(s.text), termKey: termKey.selfState(s.id) });
  }
  for (const s of TARGET_STATES) {
    docs.push({ kind: 'target-state', id: s.id, title: decodeEntities(s.label), tags: [STATE_TAG['target-state']], text: text(s.text), termKey: termKey.targetState(s.id) });
  }
  for (const s of CONDITIONS) {
    docs.push({ kind: 'condition', id: s.id, title: decodeEntities(s.label), tags: [STATE_TAG.condition], text: text(s.text), termKey: termKey.condition(s.id) });
  }

  for (const item of c.items) {
    const tags = [locationLabel(c, item.loc), item.kind];
    if (item.rarity) tags.push(item.rarity);
    if (item.attunement?.attuned) tags.push('attuned');
    else if (item.attunement?.required) tags.push('requires attunement');
    if (item.source) tags.push(item.source);
    const stored = item.storage?.stored.map((s) => s.name).join(', ');
    docs.push({
      kind: 'item',
      id: item.id,
      title: item.name,
      tags,
      // Notes may carry the old sheet's {{key|label}} links.
      text: join(text(item.note), stored ? `Stored: ${stored}` : null, item.storage?.note),
      termKey: link(item.ck),
    });
  }
  for (const f of c.features) {
    docs.push({
      kind: 'feature',
      id: f.id,
      title: f.name,
      tags: [f.source.label, f.source.kind].filter(Boolean),
      text: join(f.brief, text(f.detail)),
      termKey: link(f.ck),
    });
  }
  for (const s of c.spells) {
    const tags = [s.level === 0 ? 'Cantrip' : `Level ${s.level} spell`];
    if (s.concentration) tags.push('Concentration');
    if (s.knownVia) tags.push(s.knownVia);
    if (!s.known) tags.push('Item only');
    docs.push({ kind: 'spell', id: s.id, title: s.name, tags, text: join(s.meta, s.brief, text(s.detail)), termKey: link(s.ck) });
  }
  for (const a of c.attacks) {
    const tags = [a.kind === 'save' ? 'Save attack' : a.kind === 'melee' ? 'Melee attack' : 'Ranged attack'];
    if (a.cost === 'reaction') tags.push('Reaction');
    if (a.custom) tags.push(a.origin === 'homebrew' ? 'Homebrew' : 'Custom');
    const custom = a.custom ? join(a.custom.damage, a.custom.damageTypes?.join(' '), a.custom.range, a.custom.properties?.join(' '), a.custom.riders?.map((r) => `${r.name} ${r.dice}`).join(' ')) : null;
    docs.push({ kind: 'attack', id: a.id, title: a.name, tags, text: join(text(a.note), custom), termKey: link(a.ck) });
  }
  for (const p of c.resources) {
    const recharge = { short: 'Short or long rest', long: 'Long rest', dawn: 'Dawn', dusk: 'Dusk', manual: 'By hand' }[p.recharge];
    docs.push({ kind: 'pool', id: p.id, title: p.name, tags: ['Limited use', recharge], text: `${p.cur}/${poolMax(c, p)}${p.die ? ` d${p.die}` : ''}`, termKey: link(p.ck) });
  }
  for (const card of playbookView(c, derived).cards) {
    docs.push({
      kind: 'playbook',
      id: card.id,
      title: card.name,
      tags: [card.categoryLabel, text(card.badge)],
      text: join(text(card.when), ...card.steps.map(text), text(card.payoff), text(card.raw)),
      termKey: null,
    });
  }
  for (const r of listRulings(c)) {
    docs.push({
      kind: 'ruling',
      id: r.id,
      title: r.title,
      tags: ['Ruling', r.value ? 'Old sheet behaviour' : 'The books', r.source],
      text: join(r.oldSheet, r.books),
      termKey: null,
    });
  }
  for (const h of listHouseRules(c)) {
    docs.push({ kind: 'house-rule', id: h.id, title: h.title, tags: ['House rule', h.source], text: join(h.text, h.books), termKey: null });
  }
  return docs;
}

export function indexDocs(docs: SearchDoc[]): SearchIndex {
  return { docs, folded: docs.map((d) => ({ title: foldForSearch(d.title), tags: foldForSearch(d.tags.join(' · ')), text: foldForSearch(d.text) })) };
}

export function buildSearchIndex(character: Character, derived: Derived, rulings: Rulings = rulingsOf(character)): SearchIndex {
  return indexDocs(buildSearchDocs(character, derived, rulings));
}

const WORD_CHAR = /[a-z0-9]/;

/** Where `token` is in `hay`: 3 the whole text, 2 at the start of a word, 1 inside a word, 0 not there. */
function hit(hay: string, token: string): 0 | 1 | 2 | 3 {
  if (!hay) return 0;
  if (hay === token) return 3;
  let best: 0 | 1 | 2 = 0;
  for (let i = hay.indexOf(token); i >= 0; i = hay.indexOf(token, i + 1)) {
    if (i === 0 || !WORD_CHAR.test(hay[i - 1]!)) return 2;
    best = 1;
  }
  return best;
}

// Points for one query word, by field and by how it matched (inside a word, at a word start, the whole field).
const POINTS = { title: [0, 40, 70, 90], tag: [0, 12, 20, 24], text: [0, 4, 8, 8] } as const;

function snippetOf(doc: SearchDoc, folded: string, tokens: string[]): string {
  const WIDTH = 140;
  if (doc.text.length <= WIDTH) return doc.text;
  // Folding keeps the length for these texts except where a compatibility character expands; fall back to the start then.
  const at = folded.length === doc.text.length ? Math.min(...tokens.map((t) => folded.indexOf(t)).filter((i) => i >= 0), Infinity) : Infinity;
  if (!Number.isFinite(at) || at < WIDTH - 40) return `${doc.text.slice(0, WIDTH).trimEnd()}…`;
  const from = Math.max(0, at - 40);
  return `…${doc.text.slice(from, from + WIDTH).trim()}${from + WIDTH < doc.text.length ? '…' : ''}`;
}

/**
 * Ranked matches. Every word of the query has to be found in the title, the tags or the text.
 * Title matches outrank tag matches, which outrank text matches; a word start outranks the middle
 * of a word; an exact title comes first. Equal scores keep the index order. An empty query
 * returns the index order unranked, as the old sheet listed everything.
 */
export function search(index: SearchIndex, query: string, options: SearchOptions = {}): SearchResult[] {
  const limit = options.limit ?? DEFAULT_SEARCH_LIMIT;
  const kinds = options.kinds;
  const phrase = foldForSearch(query ?? '');
  const tokens = phrase ? phrase.split(' ') : [];
  const out: (SearchResult & { order: number })[] = [];

  index.docs.forEach((doc, order) => {
    if (kinds && !kinds.includes(doc.kind)) return;
    const f = index.folded[order]!;
    let score = 0;
    const matched = new Set<'title' | 'tag' | 'text'>();
    for (const token of tokens) {
      const inTitle = hit(f.title, token);
      const inTag = hit(f.tags, token);
      const inText = hit(f.text, token);
      if (!inTitle && !inTag && !inText) return;
      if (inTitle) matched.add('title');
      if (inTag) matched.add('tag');
      if (inText) matched.add('text');
      score += Math.max(POINTS.title[inTitle], POINTS.tag[inTag], POINTS.text[inText]);
    }
    if (tokens.length) {
      // The words together, in order.
      if (f.title === phrase) score += 200;
      else if (f.title.startsWith(phrase)) score += 60;
      else if (tokens.length > 1 && f.title.includes(phrase)) score += 30;
      else if (tokens.length > 1 && f.text.includes(phrase)) score += 6;
    }
    out.push({
      kind: doc.kind,
      id: doc.id,
      title: doc.title,
      tag: doc.tags[0] ?? '',
      termKey: doc.termKey,
      score,
      matched: (['title', 'tag', 'text'] as const).filter((m) => matched.has(m)),
      snippet: snippetOf(doc, f.text, tokens),
      order,
    });
  });

  out.sort((a, b) => b.score - a.score || a.order - b.order);
  return out.slice(0, Math.max(0, limit)).map(({ order: _order, ...result }) => result);
}

/** `buildSearchIndex` and `search` in one call, for a single lookup. */
export function searchRules(character: Character, derived: Derived, query: string, options?: SearchOptions): SearchResult[] {
  return search(buildSearchIndex(character, derived), query, options);
}
