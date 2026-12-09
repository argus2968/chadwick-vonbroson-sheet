/**
 * Turns a saved game of the old sheet (schema 1 or 2) into a version-3 Character.
 *
 * Rules of this file:
 * - structured fields map directly;
 * - counters (supplies, scrolls, coins, trackers) win over the free text that mirrors them;
 * - free text is parsed into records where it can be, and whatever is left over is kept
 *   verbatim in `migrationNotes`: nothing is dropped silently;
 * - rows Charlie added himself become plain records with no rule effects, except the AC
 *   numbers a gear row carried, which were structured in the old sheet too.
 */
import { LEVEL_11_ATTACK, LEVEL_FEATURES, LEVEL_RESOURCES, ROADMAP, classSplit } from '../character/model/catalog/roadmap';
import { ABILITY_KEYS, CONDITION_IDS, SELF_STATE_IDS, SKILLS, TARGET_STATE_IDS } from '../character/model/catalog/rules';
import { clone, makeDefaultCharacter } from '../character/model/seed';
import {
  ATTACK_TEMPLATE_BY_ID,
  BAG_ID,
  FEATURE_TEMPLATE_BY_ID,
  FIGHTING_STYLE_DEFENSE,
  ITEM_TEMPLATE_BY_ID,
  LEGACY_FEATURE_ROWS,
  LEGACY_FEAT_ROWS,
  LEGACY_SPELL_ROWS,
  PEGASUS_TEMPLATE,
  PLACES,
  RESOURCE_BY_LEGACY_KEY,
  RING_ID,
  SPELL_TEMPLATES,
  SPELL_TEMPLATE_BY_ID,
  makeCoinItem,
} from '../character/model/templates';
import { SCHEMA_VERSION } from '../character/model/types';
import type {
  AbilityKey,
  AttackEntry,
  Character,
  ConditionId,
  Effect,
  Feature,
  Item,
  ProfRank,
  ResourcePool,
  RollMode,
  SelfStateId,
  SkillKey,
  Spell,
  StoredSpell,
  TargetStateId,
  TimedEffect,
  ToolProficiency,
} from '../character/model/types';
import { makeLegacyDefaultState, normalizeLegacyState } from './defaults';
import { parseBagText, parseProfText, parseRingText, parseRulings, parseScrollText, slug } from './parse';
import type { LegacyGear, LegacyState } from './types';

/** Validates structural types on imported legacy saves before normalizing defaults (rejects corrupt payloads cleanly). */
export function validateLegacyImportShape(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['Legacy save must be a JSON object.'];
  }
  const o = raw as Record<string, unknown>;
  const errors: string[] = [];
  const isPlainObj = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  const isNumericLike = (v: unknown): boolean =>
    (typeof v === 'number' && Number.isFinite(v)) ||
    (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));

  if (o.charName !== undefined && (typeof o.charName !== 'string' || !o.charName.trim())) {
    errors.push('charName must be a non-empty string.');
  }
  if (o.abilities !== undefined) {
    if (!isPlainObj(o.abilities)) {
      errors.push('abilities must be an object.');
    } else {
      for (const [k, v] of Object.entries(o.abilities)) {
        if (!isNumericLike(v)) {
          errors.push(`abilities.${k} must be a number.`);
        }
      }
    }
  }
  for (const numField of ['level', 'hp', 'maxHp', 'temp', 'tempHp'] as const) {
    if (o[numField] !== undefined && !isNumericLike(o[numField])) {
      errors.push(`${numField} must be a number.`);
    }
  }
  for (const arrField of ['gear', 'attacks', 'feats', 'consumables', 'features', 'cantrips', 'spellsLv1'] as const) {
    if (o[arrField] !== undefined && !Array.isArray(o[arrField])) {
      errors.push(`${arrField} must be an array.`);
    }
  }
  if (o.skills !== undefined && !Array.isArray(o.skills) && !isPlainObj(o.skills)) {
    errors.push('skills must be an array or skill-rank map.');
  }
  for (const objField of [
    'coins',
    'saveProf',
    'hdMax',
    'hdCur',
    'combat',
    'trackers',
    'details',
    'pegasus',
    'supplies',
    'scrolls',
  ] as const) {
    if (o[objField] !== undefined && !isPlainObj(o[objField])) {
      errors.push(`${objField} must be an object.`);
    }
  }
  return errors;
}

/** True for anything that looks like an old-sheet save rather than a version-3 Character. */
export function isLegacyState(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion === SCHEMA_VERSION) return false;
  return 'charName' in o || 'gear' in o || 'trackers' in o || '_schemaVersion' in o;
}

function rank(n: unknown): ProfRank {
  const v = Number(n) || 0;
  return v >= 2 ? 2 : v >= 1 ? 1 : 0;
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}

// --- gear rows --------------------------------------------------------------------------------

/** ck of the old sheet -> item template id, with the name pattern a row must match to be that item. */
const GEAR_TEMPLATES: Record<string, { id: string; name: RegExp }> = {
  'cloak-displacement': { id: 'cloak-of-displacement', name: /displacement/i },
  'ring-spell-storing': { id: RING_ID, name: /spell storing/i },
  'stone-good-luck': { id: 'stone-of-good-luck', name: /good luck|luckstone/i },
  'serpent-scale': { id: 'serpent-scale-armor', name: /serpent/i },
  'sentinel-shield': { id: 'sentinel-shield', name: /sentinel/i },
  'rapier-plus-1': { id: 'rapier-plus-1', name: /rapier/i },
  'shadow-step-boots': { id: 'shadow-step-boots', name: /shadow-step|boots/i },
  'bag-of-holding': { id: BAG_ID, name: /bag of holding/i },
  'masque-charm': { id: 'masque-charm', name: /masque/i },
  shiftweave: { id: 'shiftweave', name: /shiftweave/i },
};

const BUNDLE_COMMONS = ['clockwork-amulet', 'masque-charm', 'shiftweave'];
const BUNDLE_POUCH = ['component-pouch', 'thieves-tools'];

function acEffects(g: LegacyGear, isShield: boolean): Effect[] {
  const out: Effect[] = [];
  const base = num(g.acBase);
  if (base > 0) out.push({ type: 'ac.base', base, dexCap: g.dexCap == null ? null : num(g.dexCap) });
  if (isShield) out.push({ type: 'ac.bonus', value: num(g.acBonus) || 2, when: ['held'] });
  else if (num(g.acBonus) > 0) out.push({ type: 'ac.bonus', value: num(g.acBonus) });
  return out;
}

function convertGear(s: LegacyState, used: Set<string>): Item[] {
  const items: Item[] = [];
  for (const g of s.gear) {
    const name = String(g.name ?? '').trim();
    const ck = g.ck || '';
    const qty = Math.max(1, parseInt(String(g.qty ?? '1'), 10) || 1);
    const wt = num(g.wt);
    const equipped = g.equipped !== false;

    // The two bundled rows: split into their items, sharing the row's weight equally.
    const bundle =
      /clockwork/i.test(name) && /masque/i.test(name) && /shiftweave/i.test(name)
        ? BUNDLE_COMMONS
        : /pouch/i.test(name) && /thieves/i.test(name)
          ? BUNDLE_POUCH
          : null;
    if (bundle && bundle.every((id) => !used.has(id))) {
      for (const id of bundle) {
        const item = clone(ITEM_TEMPLATE_BY_ID[id]!);
        used.add(id);
        item.qty = qty;
        item.weight = wt / bundle.length;
        item.weightSource = 'split';
        if (g.attuned) item.attunement = { required: true, attuned: true };
        if (!equipped) item.loc = { carried: true };
        item.legacy = { from: `gear:${g.id ?? slug(name)}`, rowName: name, rowWeight: wt, rowNote: g.note ?? '' };
        items.push(item);
      }
      continue;
    }

    // A single known item (the row's ck names it and the row's name still looks like it).
    let templateId: string | null = null;
    const known = GEAR_TEMPLATES[ck];
    if (known && known.name.test(name)) templateId = known.id;
    else if (ck === 'clockwork-amulet' && /clockwork/i.test(name)) templateId = 'clockwork-amulet';
    else if (ck === 'pouch-thieves') templateId = /thieves/i.test(name) ? 'thieves-tools' : /pouch/i.test(name) ? 'component-pouch' : null;

    if (templateId && !used.has(templateId)) {
      const item = clone(ITEM_TEMPLATE_BY_ID[templateId]!);
      used.add(templateId);
      item.name = name;
      item.qty = qty;
      item.weight = wt;
      item.weightSource = 'sheet';
      item.note = g.note ?? null;
      if (item.attunement) item.attunement.attuned = !!g.attuned;
      else if (g.attuned) item.attunement = { required: true, attuned: true };
      if (!equipped && !('carried' in item.loc)) item.loc = { carried: true };
      const isShield = templateId === 'sentinel-shield';
      if (templateId === 'serpent-scale-armor' || isShield || num(g.acBase) > 0 || num(g.acBonus) > 0) {
        item.effects = [...acEffects(g, isShield), ...item.effects.filter((e) => e.type !== 'ac.base' && e.type !== 'ac.bonus')];
      }
      item.legacy = { from: `gear:${g.id ?? slug(name)}` };
      items.push(item);
      continue;
    }

    // A row Charlie added (or renamed past recognition).
    items.push({
      id: uniqueId(slug(name), used),
      name,
      kind: num(g.acBase) > 0 ? 'armor' : 'gear',
      qty,
      weight: wt,
      weightSource: 'sheet',
      rarity: null,
      attunement: g.attuned ? { required: true, attuned: true } : null,
      ck: null,
      note: g.note ?? null,
      source: null,
      loc: equipped ? { slot: 'worn' } : { carried: true },
      effects: acEffects(g, false),
      legacy: { from: `gear:${g.id ?? slug(name)}` },
    });
  }

  const stone = items.find((i) => i.id === 'stone-of-good-luck');
  if (stone?.attunement && s.luckstone === false) stone.attunement.attuned = false;
  const shield = items.find((i) => i.id === 'sentinel-shield');
  if (shield && s.shieldHeld === false) shield.loc = { carried: true };
  return items;
}

// --- consumables, bag, scrolls, coins ---------------------------------------------------------

const CONSUMABLE_TEMPLATES: Record<string, string> = {
  'cs-peg': 'tattoo-find-greater-steed',
  'cs-wof': 'tattoo-wall-of-force',
  'cs-dw1': 'tattoo-death-ward',
  'cs-dw2': 'tattoo-death-ward',
  'cs-gr': 'tattoo-greater-restoration',
  'cs-inv': 'potion-of-invulnerability',
  'cs-sup': 'potion-of-superior-healing',
  'cs-oil': 'oil-of-slipperiness',
};

function convertConsumables(s: LegacyState, used: Set<string>): Item[] {
  const def = makeLegacyDefaultState();
  const items: Item[] = [];
  for (const c of s.consumables) {
    const templateId = c.id ? CONSUMABLE_TEMPLATES[c.id] : undefined;
    const left = c.used ? 0 : 1;
    if (templateId) {
      const existing = items.find((i) => i.id === templateId);
      if (existing) {
        // Second Death Ward row.
        existing.qty += left;
        existing.legacy = {
          from: 'consumables:cs-dw1+cs-dw2',
          notes: [...(existing.legacy?.notes ?? [existing.note ?? '']), c.note ?? ''],
        };
        continue;
      }
      const item = clone(ITEM_TEMPLATE_BY_ID[templateId]!);
      used.add(templateId);
      item.qty = left;
      item.note = c.note ?? null;
      const defaultName = def.consumables.find((d) => d.id === c.id)?.name;
      if (defaultName && c.name !== defaultName) item.name = c.name;
      if (templateId === 'tattoo-death-ward') item.legacy = { from: `consumables:${c.id}`, notes: [c.note ?? ''] };
      else item.legacy = { from: `consumables:${c.id}` };
      items.push(item);
      continue;
    }
    items.push({
      id: uniqueId(slug(c.name), used),
      name: c.name,
      kind: 'gear',
      qty: left,
      weight: null,
      weightSource: 'none',
      rarity: null,
      attunement: null,
      ck: null,
      note: c.note ?? null,
      source: null,
      loc: { unplaced: true },
      effects: [],
      legacy: { from: `consumables:${c.id ?? slug(c.name)}` },
    });
  }
  // The seed shape for two unused Death Ward rows.
  const dw = items.find((i) => i.id === 'tattoo-death-ward');
  if (dw && dw.legacy?.notes?.length === 2) dw.legacy.from = 'consumables:cs-dw1+cs-dw2';
  return items;
}

const BAG_ALIASES: [RegExp, string][] = [
  [/^potions? of healing$/i, 'potion-of-healing'],
  [/^antitoxins?$/i, 'antitoxin'],
  [/^holy water$/i, 'holy-water'],
  [/^longbow$/i, 'longbow'],
  [/^silvered arrows?$/i, 'silvered-arrows'],
  [/^arrows?$/i, 'arrows'],
  [/^silvered daggers?$/i, 'silvered-dagger'],
  [/^disguise kit$/i, 'disguise-kit'],
  [/^forgery kit$/i, 'forgery-kit'],
  [/^herbalism kit$/i, 'herbalism-kit'],
  [/^poisoner'?s kit$/i, 'poisoners-kit'],
  [/silk rope$/i, 'silk-rope'],
  [/^grappling hook$/i, 'grappling-hook'],
  [/^crowbar$/i, 'crowbar'],
  [/^steel mirror$/i, 'steel-mirror'],
  [/^ball bearings$/i, 'ball-bearings'],
  [/^fine clothes$/i, 'fine-clothes'],
];

const SUPPLY_ITEMS: [keyof LegacyState['supplies'], string][] = [
  ['healPot', 'potion-of-healing'],
  ['antitoxin', 'antitoxin'],
  ['holyWater', 'holy-water'],
  ['silverArrows', 'silvered-arrows'],
];

function convertBag(s: LegacyState, used: Set<string>, hasBag: boolean, notes: string[]): Item[] {
  const loc = hasBag ? ({ container: BAG_ID } as const) : ({ unplaced: true } as const);
  const parsed = parseBagText(s.bagHolding);
  const items: Item[] = [];

  for (const t of parsed.things) {
    const alias = BAG_ALIASES.find(([re]) => re.test(t.name));
    if (alias && !used.has(alias[1])) {
      const item = clone(ITEM_TEMPLATE_BY_ID[alias[1]]!);
      used.add(item.id);
      item.qty = t.qty;
      if (item.id === 'silk-rope') item.name = t.name;
      if (t.note != null) item.note = t.note;
      item.loc = loc;
      items.push(item);
    } else {
      items.push({
        id: uniqueId(slug(t.name), used),
        name: t.name,
        kind: 'gear',
        qty: t.qty,
        weight: null,
        weightSource: 'none',
        rarity: null,
        attunement: null,
        ck: null,
        note: t.note,
        source: null,
        loc,
        effects: [],
        legacy: { from: 'bagHolding' },
      });
    }
  }

  // The four counted supplies: the counters are what the old sheet's buttons changed.
  for (const [key, id] of SUPPLY_ITEMS) {
    const qty = Math.max(0, Math.floor(num(s.supplies[key])));
    let item = items.find((i) => i.id === id);
    if (!item && qty > 0) {
      item = clone(ITEM_TEMPLATE_BY_ID[id]!);
      used.add(id);
      item.loc = loc;
      items.push(item);
    }
    if (item) item.qty = qty;
  }
  // A used-up supply keeps its record at qty 0 (docs/ARCHITECTURE.md, decision 5): the old sheet kept
  // the row and its counter, and its buttons answered "none left" instead of losing the item.
  const withoutEmptySupplies = items;

  // Scrolls: counters for the three known ones, the text for anything else.
  const scrollTemplates: [keyof LegacyState['scrolls'], string][] = [
    ['shield', 'spell-scroll-shield'],
    ['absorb', 'spell-scroll-absorb-elements'],
    ['bless', 'spell-scroll-bless'],
  ];
  for (const [key, id] of scrollTemplates) {
    const raw = s.scrolls?.[key];
    const qty = Math.max(0, Math.floor(num(raw)));
    // An empty counter keeps its record at qty 0 (decision 5); a save without the counter gets none.
    if (qty <= 0 && raw == null) continue;
    const item = clone(ITEM_TEMPLATE_BY_ID[id]!);
    used.add(id);
    item.qty = qty;
    item.loc = loc;
    withoutEmptySupplies.push(item);
  }
  const scrollText = parseScrollText(s.scrollStock);
  for (const sc of scrollText.scrolls) {
    if (/shield|absorb|bless/i.test(sc.spell)) continue;
    withoutEmptySupplies.push({
      id: uniqueId(`spell-scroll-${slug(sc.spell)}`, used),
      name: `Spell Scroll: ${sc.spell}`,
      kind: 'scroll',
      qty: sc.qty,
      weight: null,
      weightSource: 'none',
      rarity: null,
      attunement: null,
      ck: 'spell-scrolls',
      note: sc.level,
      source: null,
      loc,
      effects: [],
      legacy: { from: 'scrollStock' },
    });
  }
  for (const line of scrollText.unparsed) notes.push(`Scroll stock text: ${line}`);

  // Coins: the old sheet counts them as inside the Bag ("Reserve Wealth").
  for (const d of ['pp', 'gp', 'ep', 'sp', 'cp'] as const) {
    const qty = Math.max(0, Math.floor(num(s.coins[d.toUpperCase()])));
    if (qty <= 0) continue;
    const item = makeCoinItem(d, qty);
    used.add(item.id);
    item.loc = loc;
    withoutEmptySupplies.push(item);
  }

  // Things the bag text says are kept somewhere else.
  for (const chunk of parsed.elsewhere) {
    if (/riding horse/i.test(chunk) && /waterdeep/i.test(chunk) && !used.has('riding-horse')) {
      used.add('riding-horse');
      withoutEmptySupplies.push(clone(ITEM_TEMPLATE_BY_ID['riding-horse']!));
    } else notes.push(`Bag of Holding text: ${chunk}`);
  }
  return withoutEmptySupplies;
}

// --- ring -------------------------------------------------------------------------------------

function convertRing(s: LegacyState, ring: Item | undefined, notes: string[]): void {
  if (!ring) {
    if (s.ringSpells.trim()) notes.push(`Ring of Spell Storing text (no ring item found): ${s.ringSpells}`);
    return;
  }
  const parsed = parseRingText(s.ringSpells);
  const stored: StoredSpell[] = parsed.stored.map((p) => {
    const known = SPELL_TEMPLATES.find((t) => t.name.toLowerCase() === p.name.toLowerCase());
    return { spell: known?.id ?? slug(p.name), name: known?.name ?? p.name, level: p.level };
  });
  for (const u of parsed.unparsed) notes.push(`Ring of Spell Storing text: ${u}`);

  const tracker = s.trackers.ring;
  const capacity = Math.max(0, Math.floor(num(tracker?.max, 5))) || 5;
  const levelsLeft = Math.max(0, Math.floor(num(tracker?.cur, capacity)));
  const total = () => stored.reduce((n, x) => n + x.level, 0);
  const dropped: StoredSpell[] = [];
  while (total() > levelsLeft && stored.length) dropped.push(stored.pop()!);
  if (dropped.length) {
    notes.push(
      `Ring of Spell Storing: the tracker showed ${levelsLeft}/${capacity} levels but the text listed more. ` +
        `Kept the list up to ${levelsLeft} levels and left out: ${dropped.map((d) => `${d.name} (${d.level})`).join(', ')}. ` +
        'Put back whichever are really still in the ring.',
    );
  } else if (total() < levelsLeft) {
    notes.push(
      `Ring of Spell Storing: the tracker showed ${levelsLeft}/${capacity} levels but the text listed only ${total()}. ` +
        'Add the missing stored spells.',
    );
  }
  ring.storage = { capacityLevels: capacity, stored, note: parsed.notes.length ? parsed.notes.join('\n') : null };
}

// --- features, feats, spells, attacks, resources ----------------------------------------------

const LEVEL_FEATURE_BY_LEGACY_ID: Record<string, string> = {
  'f-evasion': 'evasion',
  'f-surge': 'action-surge',
  'f-bm': 'battle-master',
  'f-student': 'student-of-war',
  'f-panache': 'panache',
  'f-rt': 'reliable-talent',
  'f-elegant': 'elegant-maneuver',
  'ft-alert': 'alert',
  'ft-tough': 'tough',
};

function levelFeature(id: string): Feature {
  return clone(LEVEL_FEATURES.find((l) => l.feature.id === id)!.feature);
}

function convertFeatures(s: LegacyState, notes: string[]): Feature[] {
  const used = new Set<string>();
  const out: Feature[] = [];
  const push = (f: Feature) => {
    if (used.has(f.id)) return;
    used.add(f.id);
    out.push(f);
  };

  for (const row of s.features) {
    const split = row.id ? LEGACY_FEATURE_ROWS[row.id] : undefined;
    if (split) {
      for (const id of split) push(clone(FEATURE_TEMPLATE_BY_ID[id]!));
      // The old editor cleared labelCk when a row was edited by hand: keep that text.
      if (!row.labelCk) notes.push(`Feature row edited in the old sheet: "${row.name}" (${row.src ?? ''}): ${row.brief ?? ''}`);
      continue;
    }
    const lvId = row.id ? LEVEL_FEATURE_BY_LEGACY_ID[row.id] : undefined;
    if (lvId) {
      push(levelFeature(lvId));
      continue;
    }
    out.push({
      id: uniqueId(slug(row.name), used),
      name: row.name,
      source: { kind: 'custom', label: row.src ?? '' },
      ck: null,
      brief: row.brief ?? '',
      detail: row.raw ?? null,
      effects: [],
      legacy: { from: `features:${row.id ?? slug(row.name)}` },
    });
  }

  if (s.styleMode === 'defense') {
    const style = out.find((f) => f.id === 'fighting-style');
    if (style) Object.assign(style, clone(FIGHTING_STYLE_DEFENSE));
  }

  for (const row of s.feats) {
    const id = row.id ? (LEGACY_FEAT_ROWS[row.id] ?? LEVEL_FEATURE_BY_LEGACY_ID[row.id]) : undefined;
    if (id && FEATURE_TEMPLATE_BY_ID[id]) push(clone(FEATURE_TEMPLATE_BY_ID[id]));
    else if (id) push(levelFeature(id));
    else
      out.push({
        id: uniqueId(slug(row.name), used),
        name: row.name,
        source: { kind: 'feat', label: row.src ?? '' },
        ck: null,
        brief: row.desc ?? '',
        detail: null,
        effects: [],
        legacy: { from: `feats:${row.id ?? slug(row.name)}` },
      });
  }

  if (/rewarded/i.test(s.background)) push(clone(FEATURE_TEMPLATE_BY_ID['rewarded']!));
  return out;
}

function convertSpells(s: LegacyState): Spell[] {
  const def = makeLegacyDefaultState();
  const used = new Set<string>();
  const out: Spell[] = [];
  const rows = [
    ...s.cantrips.map((r) => ({ r, level: 0, list: 'cantrips', defaults: def.cantrips })),
    ...s.spellsLv1.map((r) => ({ r, level: 1, list: 'spellsLv1', defaults: def.spellsLv1 })),
  ];
  for (const { r, level, list, defaults } of rows) {
    const templateId = r.id ? LEGACY_SPELL_ROWS[r.id] : undefined;
    if (templateId && !used.has(templateId)) {
      const sp = clone(SPELL_TEMPLATE_BY_ID[templateId]!);
      used.add(templateId);
      const d = defaults.find((x) => x.id === r.id);
      if (d && r.name !== d.name) sp.name = r.name;
      sp.meta = r.meta ?? sp.meta;
      if (level === 1) sp.brief = r.brief ?? sp.brief;
      sp.detail = r.raw ?? sp.detail;
      out.push(sp);
      continue;
    }
    out.push({
      id: uniqueId(slug(r.name), used),
      name: r.name,
      level,
      known: true,
      knownVia: null,
      castingTime: null,
      concentration: /conc/i.test(r.meta ?? ''),
      components: null,
      meta: r.meta ?? null,
      ck: null,
      brief: r.brief ?? null,
      detail: r.raw ?? null,
      legacy: { from: `${list}:${r.id ?? slug(r.name)}` },
    });
  }
  for (const t of SPELL_TEMPLATES) if (!t.known && !used.has(t.id)) out.push(clone(t));
  return out;
}

function convertAttacks(s: LegacyState, notes: string[]): AttackEntry[] {
  const def = makeLegacyDefaultState();
  const used = new Set<string>();
  const out: AttackEntry[] = [];
  s.attacks.forEach((a, idx) => {
    const template = a.id === 'atk-bm' ? LEVEL_11_ATTACK : a.id ? ATTACK_TEMPLATE_BY_ID[a.id] : undefined;
    if (template && !used.has(template.id)) {
      const atk = clone(template);
      used.add(atk.id);
      atk.name = a.name;
      atk.sneak = !!a.sneak;
      atk.elven = !!a.elven;
      atk.note = a.note ?? '';
      const d = def.attacks.find((x) => x.id === a.id);
      if (d && a.dmg != null && a.dmg !== d.dmg) {
        notes.push(`Attack "${a.name}": damage text "${a.dmg}" (the old sheet computed this attack's damage itself and ignored the text).`);
      }
      out.push(atk);
      return;
    }
    const stat = (a.stat ?? 'DEX').toUpperCase();
    const kind = a.kind === 'ranged' ? 'ranged' : a.kind === 'save' || stat === 'SAVE' ? 'save' : 'melee';
    out.push({
      id: uniqueId(a.id && !used.has(a.id) ? a.id : `atk-custom-${idx + 1}`, used),
      name: a.name,
      kind,
      weapon: null,
      spell: null,
      cost: 'action',
      builtin: null,
      sneak: !!a.sneak,
      elven: !!a.elven,
      ck: null,
      note: a.note ?? '',
      custom: {
        stat: stat === 'SAVE' ? 'SAVE' : ((ABILITY_KEYS as string[]).includes(stat) ? (stat as AbilityKey) : 'DEX'),
        bonus: num(a.bonus),
        damage: a.dmg ?? (a as unknown as { damage?: string }).damage ?? '1d8',
      },
      legacy: { from: `attacks:${a.id ?? idx}` },
    });
  });
  return out;
}

function convertResources(s: LegacyState): ResourcePool[] {
  const out: ResourcePool[] = [];
  for (const [key, t] of Object.entries(s.trackers)) {
    if (key === 'ring') continue; // the ring's stored spells are the truth
    const template = RESOURCE_BY_LEGACY_KEY[key] ?? LEVEL_RESOURCES.find((l) => l.pool.legacyKey === key)?.pool;
    if (!template) continue;
    const pool = clone(template);
    if (typeof pool.max === 'number' && Number.isFinite(Number(t.max))) pool.max = Math.max(0, Math.floor(Number(t.max)));
    pool.cur = Math.max(0, Math.floor(num(t.cur)));
    out.push(pool);
  }
  return out;
}

// --- everything else --------------------------------------------------------------------------

function convertProficiencies(s: LegacyState, notes: string[]): Character['proficiencies'] {
  const seed = makeDefaultCharacter().proficiencies;
  const parsed = parseProfText(s.profLang);
  for (const u of parsed.unparsed) notes.push(`Proficiencies text: ${u}`);
  if (parsed.senses != null && parsed.senses !== 'Blindsight 10 ft, Darkvision 60 ft') {
    notes.push(`Senses text: ${parsed.senses}`);
  }

  const skills = {} as Record<SkillKey, ProfRank>;
  for (const info of SKILLS) {
    const row = s.skills.find((x) => x.name === info.name);
    skills[info.key] = rank(row?.rank);
  }
  for (const row of s.skills) {
    if (!SKILLS.some((i) => i.name === row.name)) notes.push(`Skill row: ${row.name} (${row.stat}) rank ${row.rank}`);
  }

  const toolNames = parsed.tools ?? seed.tools.map((t) => t.name);
  const tools: ToolProficiency[] = toolNames.map((name) => ({ id: slug(name), name, rank: 1 as ProfRank }));
  let thieves = tools.find((t) => t.id === 'thieves-tools');
  if (!thieves) {
    thieves = { id: 'thieves-tools', name: "Thieves' Tools", rank: 0 };
    tools.unshift(thieves);
  }
  thieves.rank = rank(s.thievesRank);

  return {
    saves: ABILITY_KEYS.filter((k) => !!s.saveProf[k]),
    skills,
    tools,
    armor: parsed.armor ?? seed.armor,
    weapons: parsed.weapons ?? seed.weapons,
    languages: parsed.languages ?? seed.languages,
    tranceTools: [s.trance1 ?? '', s.trance2 ?? ''],
  };
}

function convertEffects(s: LegacyState): TimedEffect[] {
  const fx: TimedEffect[] = [];
  if (s.combat.shield) {
    fx.push({ id: 'fx-shield-spell', key: 'shield-spell', sourceId: 'shield', duration: { kind: 'until-next-turn' } });
  }
  if (s.combat.resist) {
    const potionUsed = s.consumables.some((c) => c.id === 'cs-inv' && c.used);
    fx.push(
      potionUsed
        ? {
            id: 'fx-potion-of-invulnerability',
            key: 'potion-of-invulnerability',
            sourceId: 'potion-of-invulnerability',
            duration: { kind: 'rounds', total: 10, left: 10 },
          }
        : { id: 'fx-resistance-all-unknown', key: 'resistance-all-unknown', sourceId: null, duration: { kind: 'until-next-turn' } },
    );
  }
  if (s.combat.absorb) {
    fx.push({ id: 'fx-absorb-elements', key: 'absorb-elements', sourceId: 'absorb-elements', duration: { kind: 'until-triggered' } });
  }
  if (s.deathWard) {
    fx.push({ id: 'fx-death-ward', key: 'death-ward', sourceId: 'tattoo-death-ward', duration: { kind: 'hours', total: 8 } });
  }
  if (s.supplies.antitoxinOn) {
    fx.push({ id: 'fx-antitoxin', key: 'antitoxin', sourceId: 'antitoxin', duration: { kind: 'hours', total: 1 } });
  }
  return fx;
}

function countTrue(arr: unknown): number {
  return Array.isArray(arr) ? Math.min(3, arr.filter(Boolean).length) : 0;
}

/** Sneak Attack dice the roadmap (or the Rogue level) gives at a level. */
export function expectedSneakDice(level: number): number {
  return ROADMAP.find((r) => r.level === level)?.sneakDice ?? Math.ceil(classSplit(level).rogue / 2);
}

/**
 * Converts any old save. Never throws on odd input: unknown or missing parts fall back to the
 * old sheet's defaults, exactly as the old sheet itself did when loading.
 */
export function migrateLegacyState(raw: unknown): Character {
  const s = normalizeLegacyState(raw);
  const notes: string[] = [];
  const usedItemIds = new Set<string>();

  const gearItems = convertGear(s, usedItemIds);
  const consumables = convertConsumables(s, usedItemIds);
  const hasBag = gearItems.some((i) => i.id === BAG_ID);
  const bagItems = convertBag(s, usedItemIds, hasBag, notes);
  if (!hasBag && bagItems.length) {
    notes.push('The save has no Bag of Holding row, so its listed contents were left unplaced.');
  }
  const items = [...gearItems, ...consumables, ...bagItems];
  convertRing(s, items.find((i) => i.id === RING_ID), notes);

  const level = Math.max(1, Math.min(20, Math.floor(num(s.level, 7)) || 7));
  const cover = num(s.combat.cover);
  const rulings = parseRulings(s.sessionNotes);
  const conc = s.combat.guidance && (!s.combat.conc || s.combat.conc === 'none') ? 'guidance' : s.combat.conc;
  const moveMode = s.moveMode === 'broom' ? 'boots' : s.moveMode;
  const pegTattoo = s.consumables.find((c) => c.id === 'cs-peg');
  const sneakDice = Math.floor(num(s.sneakDice, 3));
  const hd = (k: 'd6' | 'd8' | 'd10') => ({
    cur: Math.max(0, Math.floor(num(s.hdCur[k]))),
    max: Math.max(0, Math.floor(num(s.hdMax[k]))),
  });

  const character: Character = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Number(s._updatedAt) || 0,
    identity: {
      name: s.charName,
      player: s.playerName,
      alignment: s.alignment,
      race: s.race,
      background: s.background,
      classLabel: s.classLevel,
      experienceLabel: s.xp,
      spellcastingLabel: s.spellClass,
      details: {
        age: s.details.age,
        height: s.details.height,
        eyes: s.details.eyes,
        skin: s.details.skin,
        hair: s.details.hair,
        bodyWeightLb: num(s.bodyWt, 190) || 190,
      },
      roleplay: { personality: s.personality, ideals: s.ideals, bonds: s.bonds, flaws: s.flaws },
    },
    level,
    abilities: Object.fromEntries(ABILITY_KEYS.map((k) => [k, num(s.abilities[k], 10) || 10])) as Record<AbilityKey, number>,
    proficiencies: convertProficiencies(s, notes),
    items,
    places: clone(PLACES),
    features: convertFeatures(s, notes),
    spells: convertSpells(s),
    attacks: convertAttacks(s, notes),
    resources: convertResources(s),
    vitals: {
      hp: Math.max(0, Math.floor(num(s.hp))),
      maxHp: Math.max(1, Math.floor(num(s.maxHp, 70)) || 70),
      temp: Math.max(0, Math.floor(num(s.temp))),
      hitDice: { d8: hd('d8'), d10: hd('d10'), d6: hd('d6') },
      deathSaves: { successes: countTrue(s.dsSuccess), failures: countTrue(s.dsFailure) },
      exhaustion: Math.max(0, Math.min(6, Math.floor(num(s.combat.exhaustion)))),
      inspiration: !!s.inspiration,
    },
    combat: {
      conditions: s.combat.conditions.filter((c): c is ConditionId => (CONDITION_IDS as string[]).includes(c)),
      selfStates: s.combat.states.filter((c): c is SelfStateId => (SELF_STATE_IDS as string[]).includes(c)),
      targetStates: s.combat.targetStates.filter((c): c is TargetStateId => (TARGET_STATE_IDS as string[]).includes(c)),
      cover: cover === 2 || cover === 5 ? cover : 0,
      concentration: !conc || conc === 'none' ? null : conc,
      economy: {
        action: !!s.combat.econ.action,
        bonus: !!s.combat.econ.ba,
        reaction: !!s.combat.econ.reaction,
        sneakAttack: !!s.combat.econ.sneak,
      },
      rollMode: (['normal', 'adv2', 'adv', 'disadv'].includes(s.combat.rollMode) ? s.combat.rollMode : 'normal') as RollMode,
      effects: convertEffects(s),
      cloakOn: !!s.combat.cloakOn,
      sneakAttackOn: s.combat.sneak !== false,
      critNext: !!s.combat.critNext,
      clockworkArmed: !!s.combat.clockwork,
    },
    movement: {
      mode: moveMode === 'foot' ? 'foot' : moveMode === 'pegasus' ? 'mount' : 'boots',
      bootsMode: s.bootsMode === 'sprint50' || s.bootsMode === 'raw-broom' ? s.bootsMode : 'standard',
      speedOverride: s.speedOverride ?? '',
    },
    mount: {
      ...clone(PEGASUS_TEMPLATE),
      hp: Math.max(0, Math.floor(num(s.pegasus.hp, 59))),
      maxHp: Math.max(1, Math.floor(num(s.pegasus.maxHp, 59)) || 59),
      summoned: !!pegTattoo?.used || moveMode === 'pegasus' || s.combat.states.includes('mounted'),
    },
    campaign: {
      rodSegments: s.rodSegments.map((x) => Math.max(0, Math.min(2, Math.floor(num(x))))),
      acqRole: s.acqRole,
      acqHq: s.acqHq,
      ledger: s.backstory ?? '',
      rulings: rulings ?? [],
      sessionNotes: rulings ? '' : (s.sessionNotes ?? ''),
      combatNotes: s.combatNotes ?? '',
      journal: [],
    },
    progression: clone(ROADMAP),
    settings: {
      theme: 'dark',
      houseRules: { maxHpPerLevel: true },
      manual: {
        acMisc: num(s.acMisc),
        sneakDiceOverride: sneakDice === expectedSneakDice(level) ? null : sneakDice,
      },
    },
    log: [],
    migrationNotes: notes,
  };

  for (const state of s.combat.conditions) {
    if (!(CONDITION_IDS as string[]).includes(state)) notes.push(`Condition not recognised: ${state}`);
  }
  return character;
}
