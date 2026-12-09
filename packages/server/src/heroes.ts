import {
  createInitialDraft,
  derive,
  draftToForgeSpec,
  forgeCharacter,
  parseCharacter,
  pruneDraftForClasses,
  type AbilityKey,
  type Character,
} from '@chadwick/core';
import { parseCharacterText } from '@chadwick/core/importers';
import { parseHeroBundle, type HeroVaultRecord } from '@chadwick/storage';

const ABILITY_KEYS: AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

export type DerivedCharacterResult = ReturnType<typeof derive>;

export interface NormalizedHeroPayload {
  id: string;
  character: Character;
  derived: DerivedCharacterResult;
  portraitUrl?: string;
  warnings: string[];
}

export interface FormattedHeroResponse {
  ok: true;
  id: string;
  hero: Character & {
    id: string;
    name: string;
    portraitUrl?: string;
    hp: { current: number; max: number; temp: number };
  };
  derived: DerivedCharacterResult;
  record: HeroVaultRecord;
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : undefined;
}

function extractAbilityScore(raw: unknown, fallback = 10): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(1, Math.min(30, Math.round(raw)));
  }
  const obj = asRecord(raw);
  if (obj && typeof obj.score === 'number' && Number.isFinite(obj.score)) {
    return Math.max(1, Math.min(30, Math.round(obj.score)));
  }
  return fallback;
}

function normalizeClasses(
  rawClasses: unknown,
): Array<{ className: string; level: number; subclass?: string; hitDie?: string }> {
  if (!Array.isArray(rawClasses) || rawClasses.length === 0) {
    return [{ className: 'Fighter', level: 1, hitDie: 'd10' }];
  }
  const result: Array<{ className: string; level: number; subclass?: string; hitDie?: string }> = [];
  for (const item of rawClasses) {
    const obj = asRecord(item);
    if (!obj) continue;
    const className =
      (typeof obj.className === 'string' && obj.className.trim()) ||
      (typeof obj.name === 'string' && obj.name.trim()) ||
      'Fighter';
    const levelRaw = typeof obj.level === 'number' && Number.isFinite(obj.level) ? Math.round(obj.level) : 1;
    const level = Math.max(1, Math.min(20, levelRaw));
    const entry: { className: string; level: number; subclass?: string; hitDie?: string } = {
      className,
      level,
    };
    if (typeof obj.subclass === 'string' && obj.subclass.trim()) {
      entry.subclass = obj.subclass.trim();
    }
    if (typeof obj.hitDie === 'string' && obj.hitDie.trim()) {
      entry.hitDie = obj.hitDie.trim();
    }
    result.push(entry);
  }
  return result.length > 0 ? result : [{ className: 'Fighter', level: 1, hitDie: 'd10' }];
}

function generateHeroId(name?: string): string {
  const slug = (name ?? 'hero')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return `${slug || 'hero'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function forgeFromMinimalSpec(opts: {
  name: string;
  background?: string;
  alignment?: string;
  classes: Array<{ className: string; level: number; subclass?: string }>;
  baseAbilities: Record<AbilityKey, number>;
}): Character {
  const draft = createInitialDraft();
  const draftRecord = draft as unknown as Record<string, unknown>;
  draftRecord.name = opts.name;
  if (opts.background) draftRecord.background = opts.background;
  if (opts.alignment) draftRecord.alignment = opts.alignment;
  draftRecord.classes = opts.classes;
  draftRecord.classSelections = opts.classes;
  draftRecord.baseAbilities = opts.baseAbilities;
  const pruned = pruneDraftForClasses(draft);
  const spec = draftToForgeSpec(pruned);
  const specWithOverrides = {
    ...spec,
    name: opts.name,
    classes: opts.classes,
    baseAbilities: opts.baseAbilities,
  };
  return forgeCharacter(specWithOverrides);
}

const VALID_ITEM_KINDS = new Set([
  'weapon',
  'armor',
  'shield',
  'wondrous',
  'ring',
  'potion',
  'scroll',
  'tattoo',
  'tool',
  'gear',
  'ammo',
  'coin',
  'container',
  'clothing',
  'mount',
]);

const VALID_ITEM_SLOTS = new Set([
  'main-hand',
  'off-hand',
  'armor',
  'cloak',
  'neck',
  'finger',
  'feet',
  'belt',
  'pocket',
  'worn',
  'skin',
]);

const VALID_WEIGHT_SOURCES = new Set(['sheet', 'phb', 'split', 'user', 'none']);

const VALID_RARITIES = new Set([
  'mundane',
  'common',
  'uncommon',
  'rare',
  'very-rare',
  'legendary',
  'artifact',
]);

function normalizeItemKind(rawKind: unknown): string {
  if (typeof rawKind !== 'string') return 'gear';
  const low = rawKind.trim().toLowerCase();
  if (VALID_ITEM_KINDS.has(low)) return low;
  if (['cloak', 'neck', 'amulet', 'belt', 'boots', 'feet', 'gloves', 'bracers', 'helm', 'head', 'rod', 'staff', 'wand'].includes(low)) {
    return 'wondrous';
  }
  return 'gear';
}

function normalizeItemSlot(rawSlot: unknown): string {
  if (typeof rawSlot !== 'string') return 'worn';
  const low = rawSlot.trim().toLowerCase();
  if (VALID_ITEM_SLOTS.has(low)) return low;
  if (low === 'ring' || low.startsWith('ring-') || low.startsWith('finger')) return 'finger';
  if (low === 'main' || low === 'mainhand' || low === 'primary') return 'main-hand';
  if (low === 'off' || low === 'offhand' || low === 'shield') return 'off-hand';
  if (low === 'amulet' || low === 'collar') return 'neck';
  if (low === 'boots' || low === 'shoes') return 'feet';
  if (low === 'waist') return 'belt';
  if (low === 'cape' || low === 'mantle' || low === 'shoulders') return 'cloak';
  return 'worn';
}

function normalizeItemLoc(rawLoc: unknown, equippedHint: unknown): Record<string, unknown> {
  const obj = asRecord(rawLoc);
  if (obj) {
    if (typeof obj.slot === 'string') {
      return { slot: normalizeItemSlot(obj.slot) };
    }
    if (obj.carried === true) return { carried: true };
    if (typeof obj.container === 'string') return { container: obj.container };
    if (obj.stash === true) return { stash: true };
    if (obj.unplaced === true) return { unplaced: true };
  }
  if (equippedHint === true) {
    return { slot: 'worn' };
  }
  return { carried: true };
}

function normalizeItemEffects(rawEffects: unknown): unknown[] {
  if (!Array.isArray(rawEffects)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const raw of rawEffects) {
    const obj = asRecord(raw);
    if (!obj) continue;
    const effectType =
      typeof obj.type === 'string'
        ? obj.type
        : typeof obj.kind === 'string'
          ? obj.kind
          : undefined;
    if (!effectType) continue;
    const { kind: _droppedKind, ...rest } = obj;
    out.push({ ...rest, type: effectType });
  }
  return out;
}

function normalizeItemAttunement(raw: unknown): Record<string, unknown> | null {
  if (raw === true) return { required: true, attuned: false };
  const obj = asRecord(raw);
  if (obj) {
    return {
      ...obj,
      required: Boolean(obj.required ?? true),
      attuned: Boolean(obj.attuned ?? false),
    };
  }
  return null;
}

function normalizeSimplifiedItems(rawItems: unknown): unknown[] {
  if (!Array.isArray(rawItems)) return [];
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i];
    if (typeof raw === 'string') {
      out.push({
        id: `item-${i + 1}`,
        name: raw,
        kind: 'gear',
        qty: 1,
        weight: null,
        weightSource: 'none',
        rarity: 'mundane',
        attunement: null,
        ck: null,
        note: null,
        source: 'Custom',
        loc: { carried: true },
        effects: [],
      });
      continue;
    }
    const obj = asRecord(raw);
    if (!obj) continue;
    const rawRarity = typeof obj.rarity === 'string' ? obj.rarity.trim().toLowerCase().replace(/\s+/g, '-') : 'mundane';
    const rarity = VALID_RARITIES.has(rawRarity) ? rawRarity : 'mundane';
    const rawWs = typeof obj.weightSource === 'string' ? obj.weightSource : 'none';
    const weightSource = VALID_WEIGHT_SOURCES.has(rawWs) ? rawWs : 'none';
    out.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `item-${i + 1}`,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `Item ${i + 1}`,
      kind: normalizeItemKind(obj.kind),
      qty: typeof obj.qty === 'number' && Number.isFinite(obj.qty) ? Math.max(0, obj.qty) : 1,
      weight: typeof obj.weight === 'number' && Number.isFinite(obj.weight) ? obj.weight : null,
      weightSource,
      rarity,
      attunement: normalizeItemAttunement(obj.attunement),
      ck: typeof obj.ck === 'string' || obj.ck === null ? obj.ck : null,
      note:
        typeof obj.note === 'string'
          ? obj.note
          : typeof obj.description === 'string'
            ? obj.description
            : null,
      source: typeof obj.source === 'string' ? obj.source : 'Custom',
      loc: normalizeItemLoc(obj.loc, obj.equipped),
      effects: normalizeItemEffects(obj.effects),
      ...(obj.container !== undefined ? { container: obj.container } : {}),
      ...(obj.storage !== undefined ? { storage: obj.storage } : {}),
      ...(obj.coin !== undefined ? { coin: obj.coin } : {}),
      ...(obj.image !== undefined ? { image: obj.image } : {}),
      ...(obj.territory !== undefined ? { territory: obj.territory } : {}),
      ...(obj.origin !== undefined ? { origin: obj.origin } : {}),
      ...(obj.legacy !== undefined ? { legacy: obj.legacy } : {}),
    });
  }
  return out;
}

function coerceSimplifiedHeroToCharacter(input: Record<string, unknown>): Character {
  const identityRaw = asRecord(input.identity) ?? {};
  const nameRaw =
    (typeof identityRaw.name === 'string' && identityRaw.name.trim()) ||
    (typeof input.name === 'string' && input.name.trim()) ||
    'Unnamed Adventurer';

  const classes = normalizeClasses(identityRaw.classes ?? input.classes);
  const race =
    (typeof identityRaw.race === 'string' && identityRaw.race.trim()) ||
    (typeof input.race === 'string' && input.race.trim()) ||
    'Human';
  const background =
    (typeof identityRaw.background === 'string' && identityRaw.background.trim()) ||
    (typeof input.background === 'string' && input.background.trim()) ||
    'Folk Hero';
  const alignment =
    (typeof identityRaw.alignment === 'string' && identityRaw.alignment.trim()) ||
    (typeof input.alignment === 'string' && input.alignment.trim()) ||
    'Neutral';

  const abilitiesRaw = asRecord(input.abilities) ?? {};
  const baseAbilities: Record<AbilityKey, number> = {
    STR: extractAbilityScore(abilitiesRaw.STR ?? abilitiesRaw.str, 10),
    DEX: extractAbilityScore(abilitiesRaw.DEX ?? abilitiesRaw.dex, 10),
    CON: extractAbilityScore(abilitiesRaw.CON ?? abilitiesRaw.con, 10),
    INT: extractAbilityScore(abilitiesRaw.INT ?? abilitiesRaw.int, 10),
    WIS: extractAbilityScore(abilitiesRaw.WIS ?? abilitiesRaw.wis, 10),
    CHA: extractAbilityScore(abilitiesRaw.CHA ?? abilitiesRaw.cha, 10),
  };

  const forged = forgeFromMinimalSpec({
    name: nameRaw,
    background,
    alignment,
    classes: classes.map((c) => ({
      className: c.className,
      level: c.level,
      ...(c.subclass ? { subclass: c.subclass } : {}),
    })),
    baseAbilities,
  });

  const hpObj = asRecord(input.hp);
  const vitalsRaw = asRecord(input.vitals);
  const maxHp =
    (typeof vitalsRaw?.maxHp === 'number' && Number.isFinite(vitalsRaw.maxHp) ? vitalsRaw.maxHp : undefined) ??
    (typeof hpObj?.max === 'number' && Number.isFinite(hpObj.max) ? hpObj.max : undefined) ??
    forged.vitals.maxHp;
  const curHp =
    (typeof vitalsRaw?.hp === 'number' && Number.isFinite(vitalsRaw.hp) ? vitalsRaw.hp : undefined) ??
    (typeof hpObj?.current === 'number' && Number.isFinite(hpObj.current) ? hpObj.current : undefined) ??
    maxHp;
  const tempHp =
    (typeof vitalsRaw?.temp === 'number' && Number.isFinite(vitalsRaw.temp) ? vitalsRaw.temp : undefined) ??
    (typeof hpObj?.temp === 'number' && Number.isFinite(hpObj.temp) ? hpObj.temp : undefined) ??
    forged.vitals.temp;

  const mergedAbilities: Record<AbilityKey, unknown> = { ...forged.abilities };
  for (const key of ABILITY_KEYS) {
    const existingVal = forged.abilities[key];
    if (existingVal && typeof existingVal === 'object') {
      mergedAbilities[key] = {
        ...(existingVal as Record<string, unknown>),
        ...(asRecord(abilitiesRaw[key]) ?? {}),
        score: baseAbilities[key],
      };
    } else {
      mergedAbilities[key] = baseAbilities[key];
    }
  }

  const merged: Record<string, unknown> = {
    ...forged,
    identity: {
      ...forged.identity,
      ...identityRaw,
      name: nameRaw,
      race,
      background,
      alignment,
      classes: classes.map((c) => ({
        name: c.className,
        level: c.level,
        ...(c.subclass ? { subclass: c.subclass } : {}),
        ...(c.hitDie ? { hitDie: c.hitDie } : {}),
      })),
    },
    abilities: mergedAbilities,
    vitals: {
      ...forged.vitals,
      ...(vitalsRaw ?? {}),
      hp: Math.max(0, Math.round(curHp)),
      maxHp: Math.max(1, Math.round(maxHp)),
      temp: Math.max(0, Math.round(tempHp)),
    },
    combat: {
      ...forged.combat,
      ...(asRecord(input.combat) ?? {}),
    },
  };

  if (input.items !== undefined) {
    const normalizedItems = normalizeSimplifiedItems(input.items);
    const itemsCheck = parseCharacter({ ...merged, items: normalizedItems });
    if (itemsCheck.ok) {
      merged.items = itemsCheck.character.items;
    }
  }

  const rawProfs = asRecord(input.proficiencies);
  if (rawProfs) {
    const mergedProfs = {
      ...forged.proficiencies,
      ...(Array.isArray(rawProfs.saves) ? { saves: rawProfs.saves } : {}),
      ...(asRecord(rawProfs.skills)
        ? { skills: { ...forged.proficiencies.skills, ...asRecord(rawProfs.skills) } }
        : {}),
      ...(Array.isArray(rawProfs.armor) ? { armor: rawProfs.armor } : {}),
      ...(Array.isArray(rawProfs.weapons) ? { weapons: rawProfs.weapons } : {}),
      ...(Array.isArray(rawProfs.tools) ? { tools: rawProfs.tools } : {}),
      ...(Array.isArray(rawProfs.languages) ? { languages: rawProfs.languages } : {}),
      ...(Array.isArray(rawProfs.tranceTools) ? { tranceTools: rawProfs.tranceTools } : {}),
    };
    const profsCheck = parseCharacter({ ...merged, proficiencies: mergedProfs });
    if (profsCheck.ok) {
      merged.proficiencies = profsCheck.character.proficiencies;
    }
  }

  for (const optKey of ['spells', 'features', 'resources'] as const) {
    if (input[optKey] !== undefined) {
      const candidate = { ...merged, [optKey]: input[optKey] };
      const check = parseCharacter(candidate);
      if (check.ok) {
        merged[optKey] = check.character[optKey];
      }
    }
  }

  const parsed = parseCharacter(merged);
  if (parsed.ok) {
    return parsed.character;
  }
  return forged;
}

function buildFromDraftOrForgeSpec(raw: Record<string, unknown>): Character {
  if (
    raw.kind === 'builderDraft' ||
    raw.builderDraft !== undefined ||
    raw.selectedRace !== undefined ||
    raw.classSelections !== undefined
  ) {
    const draftSource = asRecord(raw.builderDraft) ?? raw;
    const base = createInitialDraft();
    const mergedDraft = {
      ...base,
      ...draftSource,
    };
    const pruned = pruneDraftForClasses(mergedDraft);
    const spec = draftToForgeSpec(pruned);
    return forgeCharacter(spec);
  }

  const specSource = asRecord(raw.forgeSpec) ?? raw;
  const specAbilities = asRecord(specSource.baseAbilities) ?? asRecord(specSource.abilities);
  const baseAbilities: Record<AbilityKey, number> = {
    STR: extractAbilityScore(specAbilities?.STR, 15),
    DEX: extractAbilityScore(specAbilities?.DEX, 14),
    CON: extractAbilityScore(specAbilities?.CON, 13),
    INT: extractAbilityScore(specAbilities?.INT, 12),
    WIS: extractAbilityScore(specAbilities?.WIS, 10),
    CHA: extractAbilityScore(specAbilities?.CHA, 8),
  };

  return forgeFromMinimalSpec({
    name: typeof specSource.name === 'string' && specSource.name.trim() ? specSource.name.trim() : 'Forged Hero',
    background: typeof specSource.background === 'string' ? specSource.background : undefined,
    alignment: typeof specSource.alignment === 'string' ? specSource.alignment : undefined,
    classes: normalizeClasses(specSource.classes).map((c) => ({
      className: c.className,
      level: c.level,
      ...(c.subclass ? { subclass: c.subclass } : {}),
    })),
    baseAbilities,
  });
}

export function normalizeHeroInput(
  body: unknown,
  idOverride?: string,
): { ok: true; value: NormalizedHeroPayload } | { ok: false; error: string } {
  const raw = asRecord(body);
  if (!raw) {
    return { ok: false, error: 'Hero payload must be a JSON object.' };
  }

  const explicitId =
    idOverride ??
    (typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined);

  if (typeof raw.rawText === 'string') {
    const text = raw.rawText.trim();
    if (!text) {
      return { ok: false, error: 'rawText cannot be empty.' };
    }
    const imported = parseCharacterText(text);
    if (!imported.ok) {
      return { ok: false, error: imported.errors.join('; ') };
    }
    const portraitUrl = typeof raw.portraitUrl === 'string' ? raw.portraitUrl : undefined;
    const id = explicitId ?? generateHeroId(imported.character.identity.name);
    return {
      ok: true,
      value: {
        id,
        character: imported.character,
        derived: derive(imported.character),
        portraitUrl,
        warnings: imported.notes ?? [],
      },
    };
  }

  if (raw.kind === 'chadwick.hero' || (raw.hero !== undefined && raw.schemaVersion !== undefined)) {
    const bundleParsed = parseHeroBundle(raw);
    if (!bundleParsed.ok) {
      return { ok: false, error: bundleParsed.error };
    }
    const char = bundleParsed.bundle.hero;
    const id = explicitId ?? generateHeroId(char.identity.name);
    const portraitUrl =
      (typeof raw.portraitUrl === 'string' ? raw.portraitUrl : undefined) ??
      (typeof bundleParsed.bundle.portraitUrl === 'string' ? bundleParsed.bundle.portraitUrl : undefined);
    return {
      ok: true,
      value: {
        id,
        character: char,
        derived: derive(char),
        portraitUrl,
        warnings: [],
      },
    };
  }

  const unwrapped = asRecord(raw.hero) ?? asRecord(raw.character) ?? raw;
  const resolvedId =
    explicitId ??
    (typeof unwrapped.id === 'string' && unwrapped.id.trim() ? unwrapped.id.trim() : undefined);
  const portraitUrl =
    (typeof raw.portraitUrl === 'string' && raw.portraitUrl) ||
    (typeof unwrapped.portraitUrl === 'string' && unwrapped.portraitUrl) ||
    undefined;

  if (
    unwrapped.builderDraft !== undefined ||
    unwrapped.forgeSpec !== undefined ||
    unwrapped.baseAbilities !== undefined ||
    unwrapped.classSelections !== undefined ||
    unwrapped.selectedRace !== undefined ||
    (Array.isArray(unwrapped.classes) && !unwrapped.vitals && !unwrapped.identity)
  ) {
    const char = buildFromDraftOrForgeSpec(unwrapped);
    return {
      ok: true,
      value: {
        id: resolvedId ?? generateHeroId(char.identity.name),
        character: char,
        derived: derive(char),
        portraitUrl,
        warnings: [],
      },
    };
  }

  const strictParsed = parseCharacter(unwrapped);
  if (strictParsed.ok) {
    return {
      ok: true,
      value: {
        id: resolvedId ?? generateHeroId(strictParsed.character.identity.name),
        character: strictParsed.character,
        derived: derive(strictParsed.character),
        portraitUrl,
        warnings: [],
      },
    };
  }

  if (
    typeof unwrapped.name === 'string' ||
    asRecord(unwrapped.identity) !== undefined ||
    asRecord(unwrapped.abilities) !== undefined
  ) {
    const coerced = coerceSimplifiedHeroToCharacter(unwrapped);
    return {
      ok: true,
      value: {
        id: resolvedId ?? generateHeroId(coerced.identity.name),
        character: coerced,
        derived: derive(coerced),
        portraitUrl,
        warnings: [],
      },
    };
  }

  return { ok: false, error: `Invalid hero payload: ${strictParsed.errors.join('; ')}` };
}

export function formatHeroResponse(record: HeroVaultRecord): FormattedHeroResponse {
  const char = record.character;
  const derived = derive(char);
  const portraitUrl = record.portraitUrl ?? undefined;

  return {
    ok: true,
    id: record.id,
    hero: {
      ...char,
      id: record.id,
      name: char.identity.name,
      ...(portraitUrl ? { portraitUrl } : {}),
      hp: {
        current: char.vitals.hp,
        max: char.vitals.maxHp,
        temp: char.vitals.temp,
      },
    },
    derived,
    record,
  };
}

export function getHeroAbilityKeys(): AbilityKey[] {
  return [...ABILITY_KEYS];
}
