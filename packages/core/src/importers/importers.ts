/**
 * Universal Multi-Format Character Importer.
 *
 * Accepts and auto-detects:
 *   1. Native App JSON (Schema v3) & Legacy Sheet JSON
 *   2. Portable Single-File HTML (with embedded character JSON)
 *   3. D&D Beyond Character JSON (raw API object or `{ data }` wrapper, any 2014–2023 book or homebrew)
 *   4. Roll20 / VTTES Character Export JSON (`schema_version` / `attribs` envelope or flat)
 *   5. Foundry VTT `dnd5e` Actor Export JSON (`type: 'character'`)
 *   6. Markdown / Plain-Text Character Sheets (AI-DM Markdown, ChatGPT/Claude sheets, PDF copy-paste)
 *
 * Never mutates store state; validates every output strictly through `parseCharacter()` (Zod v3)
 * and returns a preview summary + conversion notes so the player can review before adding to Vault.
 */
import { CLASS_CATALOG, classInfo, classRecord, parseClassLabel } from '../character/model/catalog/classes';
import { SRD_SKILLS, computeSpellSlots } from '../character/model/catalog/srd5e';
import { parseCharacter } from '../character/model/schema';
import { makeCoinItem } from '../character/model/templates';
import { SCHEMA_VERSION } from '../character/model/types';
import type {
  AbilityKey,
  AttackEntry,
  Character,
  CharacterClass,
  DamageType,
  Effect,
  Feature,
  HitDieSize,
  Item,
  ProfRank,
  ResourcePool,
  SkillKey,
  Spell,
} from '../character/model/types';
import { importJson } from '../character/store/persistence';
import { IMPORT_MAX_BYTES, embeddedJsonFromHtml } from '../export/portableHtml';
import type { CharacterFileLike } from '../export/portableHtml';

export type ImportFormat = 'native' | 'legacy' | 'portable-html' | 'dndbeyond' | 'roll20' | 'foundry' | 'markdown';

export interface ImportSummary {
  name: string;
  level: number;
  classLabel: string;
  race: string;
  background: string;
  hpMax: number;
  abilities: Record<AbilityKey, number>;
  itemCount: number;
  spellCount: number;
  featureCount: number;
  attackCount: number;
}

export type UniversalImportResult =
  | {
      ok: true;
      character: Character;
      format: ImportFormat;
      formatLabel: string;
      summary: ImportSummary;
      notes: string[];
    }
  | { ok: false; errors: string[] };

const ABILITIES: readonly AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const DAMAGE_TYPES: readonly DamageType[] = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
];
const SCHOOLS = ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'] as const;

function slug(s: string, fallback = 'rec'): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback;
}

function uniqueId(used: Set<string>, base: string): string {
  let id = slug(base);
  if (!used.has(id)) {
    used.add(id);
    return id;
  }
  let n = 2;
  while (used.has(`${id}-${n}`)) n++;
  const out = `${id}-${n}`;
  used.add(out);
  return out;
}

function stripHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;|&lsquo;/g, '’')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normDamageType(raw: unknown, fallback: DamageType = 'slashing'): DamageType {
  const s = String(raw ?? '').trim().toLowerCase();
  return DAMAGE_TYPES.find((d) => s.includes(d)) ?? fallback;
}

function normSchool(raw: unknown): Spell['school'] | undefined {
  const s = String(raw ?? '').trim().toLowerCase();
  const map: Record<string, NonNullable<Spell['school']>> = {
    abj: 'abjuration',
    con: 'conjuration',
    div: 'divination',
    enc: 'enchantment',
    evo: 'evocation',
    ill: 'illusion',
    nec: 'necromancy',
    trs: 'transmutation',
  };
  if (s in map) return map[s];
  return SCHOOLS.find((sc) => s.startsWith(sc.slice(0, 4)));
}

function normSkill(raw: string): SkillKey | null {
  const k = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  const aliases: Record<string, SkillKey> = {
    acr: 'acrobatics',
    ani: 'animal-handling',
    arc: 'arcana',
    ath: 'athletics',
    dec: 'deception',
    his: 'history',
    ins: 'insight',
    itm: 'intimidation',
    inv: 'investigation',
    med: 'medicine',
    nat: 'nature',
    prc: 'perception',
    prf: 'performance',
    per: 'persuasion',
    rel: 'religion',
    slt: 'sleight-of-hand',
    ste: 'stealth',
    sur: 'survival',
  };
  if (k in aliases) return aliases[k]!;
  return SRD_SKILLS.find((s) => s.key === k || s.name.toLowerCase() === raw.trim().toLowerCase())?.key ?? null;
}

function buildSlotResources(classes: CharacterClass[], primaryId: string): ResourcePool[] {
  const { slots, pact } = computeSpellSlots(classes);
  const out: ResourcePool[] = [];
  for (const [lvStr, count] of Object.entries(slots)) {
    const lv = Number(lvStr);
    out.push({
      id: `slots-${lv}`,
      name: `${ORDINAL[lv] ?? `${lv}th`}-level Slots`,
      owner: { kind: 'feature', id: primaryId },
      max: count,
      cur: count,
      recharge: 'long',
      legacyRest: 'long',
      legacyKey: '',
      ck: null,
      slotLevel: lv,
      territory: 'arcane',
    });
  }
  if (pact && pact.slots > 0) {
    out.push({
      id: 'pact-slots',
      name: `Pact Slots (${ORDINAL[pact.level] ?? `${pact.level}th`})`,
      owner: { kind: 'feature', id: 'warlock' },
      max: pact.slots,
      cur: pact.slots,
      recharge: 'short',
      legacyRest: 'short',
      legacyKey: '',
      ck: null,
      slotLevel: pact.level,
      territory: 'arcane',
    });
  }
  return out;
}

function buildHitDice(classes: CharacterClass[]): Character['vitals']['hitDice'] {
  const hd: Character['vitals']['hitDice'] = {
    d6: { cur: 0, max: 0 },
    d8: { cur: 0, max: 0 },
    d10: { cur: 0, max: 0 },
  };
  for (const cls of classes) {
    const key: HitDieSize = cls.hitDie <= 6 ? 'd6' : cls.hitDie <= 8 ? 'd8' : cls.hitDie <= 10 ? 'd10' : 'd12';
    if (!hd[key]) hd[key] = { cur: 0, max: 0 };
    hd[key]!.cur += cls.level;
    hd[key]!.max += cls.level;
  }
  return hd;
}

function formatClassLabel(classes: CharacterClass[]): string {
  return classes
    .map((c) => (c.subclass ? `${c.subclass} ${c.level}` : `${c.name} ${c.level}`))
    .join(' / ');
}

function summaryOf(c: Character): ImportSummary {
  return {
    name: c.identity.name,
    level: c.level,
    classLabel: c.identity.classLabel || formatClassLabel(c.classes ?? []),
    race: c.identity.race,
    background: c.identity.background,
    hpMax: c.vitals.maxHp,
    abilities: { ...c.abilities },
    itemCount: c.items.length,
    spellCount: c.spells.length,
    featureCount: c.features.length,
    attackCount: c.attacks.length,
  };
}

function parseDiceTerms(expr: string): { count: number; sides: number }[] {
  const m = [...expr.matchAll(/(\d+)\s*d\s*(\d+)/gi)];
  if (!m.length) return [{ count: 1, sides: 6 }];
  return m.map((x) => ({
    count: Math.max(1, Math.min(30, Number(x[1]) || 1)),
    sides: Math.max(2, Math.min(100, Number(x[2]) || 6)),
  }));
}

// -----------------------------------------------------------------------------
// 1. D&D Beyond Character JSON Parser
// -----------------------------------------------------------------------------
const DDB_STAT_MAP: Record<number, AbilityKey> = { 1: 'STR', 2: 'DEX', 3: 'CON', 4: 'INT', 5: 'WIS', 6: 'CHA' };
const DDB_ALIGNMENT: Record<number, string> = {
  1: 'Lawful Good',
  2: 'Neutral Good',
  3: 'Chaotic Good',
  4: 'Lawful Neutral',
  5: 'True Neutral',
  6: 'Chaotic Neutral',
  7: 'Lawful Evil',
  8: 'Neutral Evil',
  9: 'Chaotic Evil',
};

function isDndBeyondObject(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return false;
  const root = (obj as Record<string, unknown>).data && typeof (obj as Record<string, unknown>).data === 'object'
    ? ((obj as Record<string, unknown>).data as Record<string, unknown>)
    : (obj as Record<string, unknown>);
  return (
    typeof root.name === 'string' &&
    Array.isArray(root.stats) &&
    Array.isArray(root.classes) &&
    (typeof root.baseHitPoints === 'number' || typeof root.race === 'object')
  );
}

function parseDndBeyond(rawObj: Record<string, unknown>): UniversalImportResult {
  const d = (rawObj.data && typeof rawObj.data === 'object' ? rawObj.data : rawObj) as Record<string, unknown>;
  const notes: string[] = [];

  // Classes & Subclasses (from ANY official or homebrew book!)
  const rawClasses = Array.isArray(d.classes) ? (d.classes as Record<string, unknown>[]) : [];
  // Put starting class first so starting saving throw proficiencies & Lv1 HP match RAW
  const sortedClasses = [...rawClasses].sort((a, b) => (b.isStartingClass ? 1 : 0) - (a.isStartingClass ? 1 : 0));
  const classes: CharacterClass[] = [];
  for (const rc of sortedClasses) {
    const def = (rc.definition as Record<string, unknown> | undefined) ?? {};
    const subDef = (rc.subclassDefinition as Record<string, unknown> | undefined) ?? undefined;
    const cname = String(def.name ?? rc.name ?? 'Fighter');
    const sub = typeof subDef?.name === 'string' && subDef.name.trim() ? subDef.name.trim() : undefined;
    const lv = Math.max(1, Math.min(20, Number(rc.level) || 1));
    const rec = classRecord(cname, lv, sub);
    if (typeof def.hitDice === 'number' && def.hitDice >= 4 && def.hitDice <= 12) rec.hitDie = def.hitDice;
    classes.push(rec);
  }
  if (classes.length === 0) classes.push(classRecord('Fighter', 1));
  const totalLevel = Math.max(1, Math.min(20, classes.reduce((s, c) => s + c.level, 0)));
  const primary = classes[0]!;

  // Collect all DDB modifiers (race, class, background, item, feat, condition)
  const modGroups = (d.modifiers && typeof d.modifiers === 'object' ? Object.values(d.modifiers as Record<string, unknown>) : []) as unknown[];
  const allMods: Record<string, unknown>[] = [];
  for (const grp of modGroups) {
    if (Array.isArray(grp)) {
      for (const m of grp) {
        if (m && typeof m === 'object') allMods.push(m as Record<string, unknown>);
      }
    }
  }

  // Abilities: base stats + bonusStats + modifiers('bonus' on '*-score') + overrideStats
  const abilities: Record<AbilityKey, number> = { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 };
  const statsArr = Array.isArray(d.stats) ? (d.stats as Record<string, unknown>[]) : [];
  for (const st of statsArr) {
    const k = DDB_STAT_MAP[Number(st.id)];
    if (k && typeof st.value === 'number') abilities[k] = st.value;
  }
  const bonusArr = Array.isArray(d.bonusStats) ? (d.bonusStats as Record<string, unknown>[]) : [];
  for (const st of bonusArr) {
    const k = DDB_STAT_MAP[Number(st.id)];
    if (k && typeof st.value === 'number') abilities[k] += st.value;
  }
  const scoreSubMap: Record<string, AbilityKey> = {
    'strength-score': 'STR',
    'dexterity-score': 'DEX',
    'constitution-score': 'CON',
    'intelligence-score': 'INT',
    'wisdom-score': 'WIS',
    'charisma-score': 'CHA',
  };
  for (const m of allMods) {
    const sub = String(m.subType ?? '').toLowerCase();
    const k = scoreSubMap[sub];
    if (!k) continue;
    if (m.type === 'bonus' && typeof m.value === 'number') abilities[k] += m.value;
  }
  const overrideArr = Array.isArray(d.overrideStats) ? (d.overrideStats as Record<string, unknown>[]) : [];
  for (const st of overrideArr) {
    const k = DDB_STAT_MAP[Number(st.id)];
    if (k && typeof st.value === 'number' && st.value > 0) abilities[k] = st.value;
  }
  for (const m of allMods) {
    const sub = String(m.subType ?? '').toLowerCase();
    const k = scoreSubMap[sub];
    if (k && m.type === 'set' && typeof m.value === 'number' && m.value > abilities[k]) {
      abilities[k] = m.value;
    }
  }

  // HP
  const conMod = Math.floor((abilities.CON - 10) / 2);
  let hpBonusFromMods = 0;
  for (const m of allMods) {
    if (m.type === 'bonus' && String(m.subType ?? '').toLowerCase() === 'hit-points-per-level' && typeof m.value === 'number') {
      hpBonusFromMods += m.value * totalLevel;
    }
  }
  const baseHp = typeof d.baseHitPoints === 'number' ? d.baseHitPoints : primary.hitDie + Math.max(0, totalLevel - 1) * (Math.floor(primary.hitDie / 2) + 1);
  const bonusHp = typeof d.bonusHitPoints === 'number' ? d.bonusHitPoints : 0;
  const overrideHp = typeof d.overrideHitPoints === 'number' && d.overrideHitPoints > 0 ? d.overrideHitPoints : null;
  const maxHp = Math.max(1, overrideHp ?? baseHp + conMod * totalLevel + bonusHp + hpBonusFromMods);
  const removedHp = typeof d.removedHitPoints === 'number' ? d.removedHitPoints : 0;
  const curHp = Math.max(0, Math.min(maxHp, maxHp - removedHp));
  const tempHp = typeof d.temporaryHitPoints === 'number' ? Math.max(0, d.temporaryHitPoints) : 0;

  // Saves, Skills, Languages, Senses, Resistances from modifiers
  const saveSet = new Set<AbilityKey>(primary.saves);
  const skills = Object.fromEntries(SRD_SKILLS.map((s) => [s.key, 0 as ProfRank])) as Record<SkillKey, ProfRank>;
  const languages = new Set<string>(['Common']);
  const senseEffects: Effect[] = [];
  const resSet = new Set<DamageType>();

  const saveSubMap: Record<string, AbilityKey> = {
    'strength-saving-throws': 'STR',
    'dexterity-saving-throws': 'DEX',
    'constitution-saving-throws': 'CON',
    'intelligence-saving-throws': 'INT',
    'wisdom-saving-throws': 'WIS',
    'charisma-saving-throws': 'CHA',
  };

  for (const m of allMods) {
    const type = String(m.type ?? '').toLowerCase();
    const sub = String(m.subType ?? '').toLowerCase();
    if (type === 'proficiency') {
      if (sub in saveSubMap) saveSet.add(saveSubMap[sub]!);
      const sk = normSkill(sub);
      if (sk && skills[sk] < 1) skills[sk] = 1;
    } else if (type === 'expertise') {
      const sk = normSkill(sub);
      if (sk) skills[sk] = 2;
    } else if (type === 'language' && typeof m.friendlySubtypeName === 'string') {
      languages.add(m.friendlySubtypeName);
    } else if (type === 'resistance') {
      const dt = DAMAGE_TYPES.find((x) => sub.includes(x));
      if (dt) resSet.add(dt);
    } else if (type === 'set-base' && (sub === 'darkvision' || sub === 'blindsight' || sub === 'truesight' || sub === 'tremorsense') && typeof m.value === 'number') {
      senseEffects.push({ type: 'sense', sense: sub, range: m.value });
    }
  }

  // Race & Background
  const raceObj = (d.race as Record<string, unknown> | undefined) ?? {};
  const raceName = String(raceObj.fullName ?? raceObj.baseName ?? 'Human');
  const walkSpeed = Number((raceObj.weightSpeeds as Record<string, Record<string, number>> | undefined)?.normal?.walk) || 30;
  const bgObj = (d.background as Record<string, unknown> | undefined) ?? {};
  const bgDef = (bgObj.definition as Record<string, unknown> | undefined) ?? {};
  const bgName = String(bgDef.name ?? 'Adventurer');

  // Items & Weapons
  const usedIds = new Set<string>();
  const items: Item[] = [];
  const attacks: AttackEntry[] = [];
  const rawInv = Array.isArray(d.inventory) ? (d.inventory as Record<string, unknown>[]) : [];
  for (const row of rawInv) {
    const def = (row.definition as Record<string, unknown> | undefined) ?? {};
    const name = String(def.name ?? 'Item').trim();
    const id = uniqueId(usedIds, `ddb-${name}`);
    const qty = Math.max(0, Number(row.quantity) || 1);
    const weight = typeof def.weight === 'number' ? def.weight : null;
    const equipped = row.equipped === true;
    const isAttuned = row.isAttuned === true;
    const canAttune = def.canAttune === true;
    const filterType = String(def.filterType ?? def.type ?? '').toLowerCase();
    const rarityRaw = String(def.rarity ?? 'mundane').toLowerCase().replace(/\s+/g, '-');
    const rarity = (['mundane', 'common', 'uncommon', 'rare', 'very-rare', 'legendary', 'artifact'].includes(rarityRaw)
      ? rarityRaw
      : 'mundane') as Item['rarity'];
    const note = stripHtml(def.snippet || def.description).slice(0, 260) || null;
    const effects: Effect[] = [];

    let kind: Item['kind'] = 'gear';
    let loc: Item['loc'] = { carried: true };

    if (filterType.includes('weapon') || def.attackType === 1 || def.attackType === 2) {
      kind = 'weapon';
      if (equipped) loc = { slot: 'main-hand' };
      const dmgObj = (def.damage as Record<string, unknown> | undefined) ?? {};
      const diceStr = String(dmgObj.diceString ?? '1d6');
      const dt = normDamageType(def.damageType, 'slashing');
      const props = Array.isArray(def.properties)
        ? (def.properties as Record<string, unknown>[]).map((p) => String(p.name ?? '').toLowerCase()).filter(Boolean)
        : [];
      const ranged = def.attackType === 2 || typeof def.range === 'number' && def.range > 10;
      const finesse = props.includes('finesse');
      const magicBonus = Number(def.magicBonus) || 0;
      effects.push({
        type: 'attack',
        profile: {
          ability: finesse ? 'finesse' : ranged ? 'DEX' : 'STR',
          magicBonus,
          damage: parseDiceTerms(diceStr),
          damageType: dt,
          range: ranged
            ? { kind: 'ranged', normal: Number(def.range) || 80, long: Number(def.longRange) || 320 }
            : { kind: 'melee', reach: props.includes('reach') ? 10 : 5 },
          properties: props,
          silvered: false,
          ammunition: null,
        },
      });
      if (equipped || attacks.length < 4) {
        attacks.push({
          id: uniqueId(usedIds, `atk-${name}`),
          name,
          kind: ranged ? 'ranged' : 'melee',
          weapon: id,
          spell: null,
          cost: 'action',
          builtin: null,
          sneak: classes.some((c) => c.id === 'rogue') && (finesse || ranged),
          elven: false,
          ck: null,
          note: props.join(' · '),
          custom: null,
          origin: 'official',
        });
      }
    } else if (filterType.includes('armor') || typeof def.armorClass === 'number') {
      const armorTypeId = Number(def.armorTypeId);
      if (armorTypeId === 4 || /shield/i.test(name)) {
        kind = 'shield';
        if (equipped) loc = { slot: 'off-hand' };
        effects.push({ type: 'ac.bonus', value: Number(def.armorClass) || 2, when: ['held'] });
      } else {
        kind = 'armor';
        if (equipped) loc = { slot: 'armor' };
        const dexCap = armorTypeId === 1 ? null : armorTypeId === 2 ? 2 : 0;
        effects.push({ type: 'ac.base', base: Number(def.armorClass) || 12, dexCap });
      }
    } else if (filterType.includes('potion')) {
      kind = 'potion';
    } else if (filterType.includes('scroll')) {
      kind = 'scroll';
    } else if (filterType.includes('ring')) {
      kind = 'ring';
      if (equipped) loc = { slot: 'finger' };
    } else if (filterType.includes('wondrous')) {
      kind = 'wondrous';
      if (equipped) loc = { slot: 'worn' };
    }

    items.push({
      id,
      name,
      kind,
      qty,
      weight,
      weightSource: weight !== null ? 'sheet' : 'none',
      rarity,
      attunement: canAttune ? { required: true, attuned: isAttuned } : null,
      ck: null,
      note,
      source: 'D&D Beyond',
      loc,
      effects,
      origin: def.isHomebrew === true ? 'homebrew' : 'official',
    });
  }

  // Spells from classSpells + spells.*
  const spells: Spell[] = [];
  const seenSpells = new Set<string>();
  const addDdbSpell = (spRow: Record<string, unknown>, via: string) => {
    const def = (spRow.definition as Record<string, unknown> | undefined) ?? spRow;
    const name = String(def.name ?? '').trim();
    if (!name || seenSpells.has(name.toLowerCase())) return;
    seenSpells.add(name.toLowerCase());
    const lv = Math.max(0, Math.min(9, Number(def.level) || 0));
    const act = def.activation as Record<string, unknown> | undefined;
    const actType = Number(act?.activationType);
    const castingTime: Spell['castingTime'] = actType === 3 ? 'bonus' : actType === 4 ? 'reaction' : actType === 1 ? 'action' : 'long';
    const brief = stripHtml(def.snippet || def.description).slice(0, 260) || null;
    spells.push({
      id: uniqueId(usedIds, `sp-${name}`),
      name,
      level: lv,
      school: normSchool(def.school),
      known: true,
      knownVia: via,
      castingTime,
      concentration: def.concentration === true,
      components: { v: true, s: true, m: false, material: typeof def.componentsDescription === 'string' && def.componentsDescription ? def.componentsDescription : null },
      meta: `${lv === 0 ? 'Cantrip' : `Level ${lv}`}${def.school ? ` ${String(def.school)}` : ''}`,
      ck: null,
      brief,
      detail: brief,
      origin: def.isHomebrew === true ? 'homebrew' : 'official',
    });
  };
  if (Array.isArray(d.classSpells)) {
    for (const cs of d.classSpells as Record<string, unknown>[]) {
      if (Array.isArray(cs.spells)) {
        for (const s of cs.spells as Record<string, unknown>[]) addDdbSpell(s, primary.name);
      }
    }
  }
  if (d.spells && typeof d.spells === 'object') {
    for (const [src, list] of Object.entries(d.spells as Record<string, unknown>)) {
      if (Array.isArray(list)) {
        for (const s of list as Record<string, unknown>[]) addDdbSpell(s, src);
      }
    }
  }

  // Features & Feats
  const features: Feature[] = [];
  if (senseEffects.length > 0 || resSet.size > 0) {
    features.push({
      id: uniqueId(usedIds, 'ddb-heritage'),
      name: `${raceName} Senses & Resistances`,
      source: { kind: 'race', label: raceName },
      ck: null,
      brief: 'Imported racial senses and resistances from D&D Beyond.',
      detail: null,
      effects: [...senseEffects, ...[...resSet].map((damage) => ({ type: 'resistance' as const, damage }))],
      origin: 'official',
    });
  }
  if (Array.isArray(d.feats)) {
    for (const f of d.feats as Record<string, unknown>[]) {
      const def = (f.definition as Record<string, unknown> | undefined) ?? f;
      const name = String(def.name ?? '').trim();
      if (!name) continue;
      features.push({
        id: uniqueId(usedIds, `feat-${name}`),
        name,
        source: { kind: 'feat', label: 'Feat (D&D Beyond)' },
        ck: null,
        brief: stripHtml(def.snippet || def.description).slice(0, 260) || 'Imported feat.',
        detail: null,
        effects: [],
        origin: def.isHomebrew === true ? 'homebrew' : 'official',
      });
    }
  }
  for (const rc of sortedClasses) {
    const cname = String((rc.definition as Record<string, unknown> | undefined)?.name ?? 'Class');
    const cLv = Number(rc.level) || 1;
    const cf = Array.isArray(rc.classFeatures) ? (rc.classFeatures as Record<string, unknown>[]) : [];
    for (const f of cf) {
      const def = (f.definition as Record<string, unknown> | undefined) ?? f;
      const reqLv = Number(def.requiredLevel) || 1;
      if (reqLv > cLv) continue;
      const name = String(def.name ?? '').trim();
      if (!name || /^(Ability Score Improvement|Hit Points|Proficiencies|Spellcasting)$/i.test(name)) continue;
      features.push({
        id: uniqueId(usedIds, `cf-${name}`),
        name,
        source: { kind: 'class', label: cname, level: reqLv },
        ck: null,
        brief: stripHtml(def.snippet || def.description).slice(0, 260) || `${cname} feature.`,
        detail: null,
        effects: [],
        origin: 'official',
      });
    }
  }

  const traitsObj = (d.traits as Record<string, unknown> | undefined) ?? {};
  const notesObj = (d.notes as Record<string, unknown> | undefined) ?? {};
  const resources = buildSlotResources(classes, primary.id);
  const spellLabels = classes.filter((c) => c.spellcasting).map((c) => `${c.name} (${c.spellcasting})`);

  const candidate: Character = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    identity: {
      name: String(d.name ?? 'Imported Hero').trim(),
      player: String(d.username ?? ''),
      alignment: DDB_ALIGNMENT[Number(d.alignmentId)] ?? 'Neutral',
      race: raceName,
      background: bgName,
      classLabel: formatClassLabel(classes),
      experienceLabel: `Lv ${totalLevel}`,
      spellcastingLabel: spellLabels.length ? spellLabels.join(' / ') : 'None',
      details: {
        age: String(d.age ?? ''),
        height: String(d.height ?? ''),
        eyes: String(d.eyes ?? ''),
        skin: String(d.skin ?? ''),
        hair: String(d.hair ?? ''),
        bodyWeightLb: Number(d.weight) || 160,
      },
      roleplay: {
        personality: stripHtml(traitsObj.personalityTraits),
        ideals: stripHtml(traitsObj.ideals),
        bonds: stripHtml(traitsObj.bonds),
        flaws: stripHtml(traitsObj.flaws),
      },
    },
    level: totalLevel,
    classes,
    abilities,
    vitals: {
      hp: curHp,
      maxHp,
      temp: tempHp,
      hitDice: buildHitDice(classes),
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: d.inspiration === true,
    },
    proficiencies: {
      saves: [...saveSet],
      skills,
      tools: [],
      armor: ['Light armor', 'Medium armor', 'Shields'],
      weapons: ['Simple weapons', 'Martial weapons'],
      languages: [...languages],
      tranceTools: ['', ''],
    },
    movement: { mode: 'foot', bootsMode: 'standard', speedOverride: '' },
    combat: {
      cover: 0,
      concentration: null,
      conditions: [],
      selfStates: [],
      targetStates: [],
      rollMode: 'normal',
      economy: { action: false, bonus: false, reaction: false, sneakAttack: false },
      effects: [],
      cloakOn: false,
      sneakAttackOn: classes.some((c) => c.id === 'rogue'),
      critNext: false,
      clockworkArmed: false,
    },
    features,
    attacks,
    spells,
    resources,
    items,
    places: [],
    mount: null,
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: '',
      acqHq: '',
      ledger: '',
      rulings: [],
      sessionNotes: stripHtml(notesObj.otherNotes || notesObj.backstory),
      combatNotes: '',
      journal: [],
    },
    playbook: [],
    progression: [],
    log: [],
    migrationNotes: ['Imported from D&D Beyond JSON'],
    settings: {
      theme: 'grimoire',
      houseRules: { maxHpPerLevel: false },
      manual: { acMisc: 0, sneakDiceOverride: null, ...(walkSpeed !== 30 ? { walkSpeed } : {}) },
      upgrades: [],
    },
  };

  const validated = parseCharacter(candidate);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  notes.push(`Mapped ${classes.length} class(es), ${items.length} items, ${spells.length} spells, and ${features.length} features from D&D Beyond JSON.`);
  return {
    ok: true,
    character: validated.character,
    format: 'dndbeyond',
    formatLabel: 'D&D Beyond Character JSON',
    summary: summaryOf(validated.character),
    notes,
  };
}

// -----------------------------------------------------------------------------
// 2. Foundry VTT `dnd5e` Actor JSON Parser
// -----------------------------------------------------------------------------
function isFoundryObject(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return false;
  const o = obj as Record<string, unknown>;
  const sys = (o.system ?? o.data) as Record<string, unknown> | undefined;
  return typeof o.name === 'string' && !!sys && typeof sys === 'object' && !!sys.abilities && Array.isArray(o.items);
}

function parseFoundry(raw: Record<string, unknown>): UniversalImportResult {
  const sys = ((raw.system ?? raw.data) as Record<string, unknown>) ?? {};
  const rawItems = Array.isArray(raw.items) ? (raw.items as Record<string, unknown>[]) : [];
  const usedIds = new Set<string>();
  const notes: string[] = [];

  // Abilities & Saves
  const abSys = (sys.abilities as Record<string, Record<string, unknown>> | undefined) ?? {};
  const abilities: Record<AbilityKey, number> = { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 };
  const saveSet = new Set<AbilityKey>();
  for (const ab of ABILITIES) {
    const rec = abSys[ab.toLowerCase()];
    if (rec) {
      if (typeof rec.value === 'number') abilities[ab] = rec.value;
      if (Number(rec.proficient) >= 1) saveSet.add(ab);
    }
  }

  // Skills
  const skills = Object.fromEntries(SRD_SKILLS.map((s) => [s.key, 0 as ProfRank])) as Record<SkillKey, ProfRank>;
  const skSys = (sys.skills as Record<string, Record<string, unknown>> | undefined) ?? {};
  for (const [k, v] of Object.entries(skSys)) {
    const sk = normSkill(k);
    if (!sk || !v) continue;
    const val = Number(v.value) || 0;
    skills[sk] = val >= 2 ? 2 : val >= 1 ? 1 : 0;
  }

  // Classes & Subclasses from Foundry items
  const subclassesByParent = new Map<string, string>();
  for (const it of rawItems) {
    if (it.type === 'subclass') {
      const isys = ((it.system ?? it.data) as Record<string, unknown>) ?? {};
      const parent = String(isys.classIdentifier ?? '').toLowerCase();
      if (parent && typeof it.name === 'string') subclassesByParent.set(parent, it.name);
    }
  }
  const classes: CharacterClass[] = [];
  for (const it of rawItems) {
    if (it.type === 'class') {
      const isys = ((it.system ?? it.data) as Record<string, unknown>) ?? {};
      const cname = String(it.name ?? 'Fighter');
      const iden = String(isys.identifier ?? cname).toLowerCase();
      const lv = Math.max(1, Math.min(20, Number(isys.levels) || 1));
      const sub = subclassesByParent.get(iden) ?? (typeof isys.subclass === 'string' && isys.subclass ? isys.subclass : undefined);
      classes.push(classRecord(cname, lv, sub));
    }
  }
  if (classes.length === 0) classes.push(classRecord('Fighter', 1));
  const totalLevel = Math.max(1, Math.min(20, classes.reduce((s, c) => s + c.level, 0)));
  const primary = classes[0]!;
  if (saveSet.size === 0) primary.saves.forEach((s) => saveSet.add(s));

  const details = (sys.details as Record<string, unknown> | undefined) ?? {};
  const raceItem = rawItems.find((i) => i.type === 'race');
  const bgItem = rawItems.find((i) => i.type === 'background');
  const raceName = String(raceItem?.name ?? details.race ?? 'Human');
  const bgName = String(bgItem?.name ?? details.background ?? 'Adventurer');

  const attrs = (sys.attributes as Record<string, unknown> | undefined) ?? {};
  const hpObj = (attrs.hp as Record<string, unknown> | undefined) ?? {};
  const maxHp = Math.max(1, Number(hpObj.max) || Number(hpObj.value) || 10);
  const curHp = Math.max(0, Math.min(maxHp, Number(hpObj.value) ?? maxHp));
  const tempHp = Math.max(0, Number(hpObj.temp) || 0);
  const moveObj = (attrs.movement as Record<string, unknown> | undefined) ?? {};
  const walkSpeed = Number(moveObj.walk) || 30;

  // Items, Spells, Features, Attacks
  const items: Item[] = [];
  const attacks: AttackEntry[] = [];
  const spells: Spell[] = [];
  const features: Feature[] = [];

  for (const it of rawItems) {
    const t = String(it.type ?? '');
    const isys = ((it.system ?? it.data) as Record<string, unknown>) ?? {};
    const name = String(it.name ?? '').trim();
    if (!name || t === 'class' || t === 'subclass' || t === 'race' || t === 'background') continue;
    const desc = stripHtml((isys.description as Record<string, unknown> | undefined)?.value).slice(0, 260) || null;

    if (t === 'spell') {
      const lv = Math.max(0, Math.min(9, Number(isys.level) || 0));
      const act = String((isys.activation as Record<string, unknown> | undefined)?.type ?? 'action').toLowerCase();
      const castingTime: Spell['castingTime'] = act.includes('bonus') ? 'bonus' : act.includes('react') ? 'reaction' : act === 'action' ? 'action' : 'long';
      spells.push({
        id: uniqueId(usedIds, `fsp-${name}`),
        name,
        level: lv,
        school: normSchool(isys.school),
        known: true,
        knownVia: primary.name,
        castingTime,
        concentration: (isys.components as Record<string, unknown> | undefined)?.concentration === true,
        components: { v: true, s: true, m: false, material: null },
        meta: `${lv === 0 ? 'Cantrip' : `Level ${lv}`}`,
        ck: null,
        brief: desc,
        detail: desc,
        origin: 'official',
      });
    } else if (t === 'feat') {
      features.push({
        id: uniqueId(usedIds, `ff-${name}`),
        name,
        source: { kind: 'custom', label: String(isys.requirements || 'Foundry Feature') },
        ck: null,
        brief: desc || 'Imported Foundry feature.',
        detail: desc,
        effects: [],
        origin: 'official',
      });
    } else if (t === 'weapon' || t === 'equipment' || t === 'consumable' || t === 'loot' || t === 'tool' || t === 'backpack') {
      const id = uniqueId(usedIds, `fit-${name}`);
      const equipped = isys.equipped === true;
      const qty = Math.max(0, Number(isys.quantity) || 1);
      const weight = typeof isys.weight === 'number' ? isys.weight : null;
      const effects: Effect[] = [];
      let kind: Item['kind'] = t === 'weapon' ? 'weapon' : t === 'consumable' ? 'potion' : t === 'tool' ? 'tool' : t === 'backpack' ? 'container' : 'gear';
      let loc: Item['loc'] = { carried: true };

      if (t === 'weapon') {
        if (equipped) loc = { slot: 'main-hand' };
        const dmgParts = ((isys.damage as Record<string, unknown> | undefined)?.parts as unknown[]) ?? [];
        const firstPart = Array.isArray(dmgParts[0]) ? dmgParts[0] : ['1d8', 'slashing'];
        const diceExpr = String(firstPart[0] ?? '1d8');
        const dt = normDamageType(firstPart[1], 'slashing');
        const actionType = String(isys.actionType ?? 'mwak');
        const ranged = actionType === 'rwak';
        const propsObj = (isys.properties as Record<string, unknown> | undefined) ?? {};
        const finesse = propsObj.fin === true || (Array.isArray(isys.properties) && isys.properties.includes('fin'));
        effects.push({
          type: 'attack',
          profile: {
            ability: finesse ? 'finesse' : ranged ? 'DEX' : 'STR',
            magicBonus: Number(isys.attackBonus) || 0,
            damage: parseDiceTerms(diceExpr),
            damageType: dt,
            range: ranged ? { kind: 'ranged', normal: 80, long: 320 } : { kind: 'melee', reach: 5 },
            properties: finesse ? ['finesse'] : [],
            silvered: false,
            ammunition: null,
          },
        });
        attacks.push({
          id: uniqueId(usedIds, `fatk-${name}`),
          name,
          kind: ranged ? 'ranged' : 'melee',
          weapon: id,
          spell: null,
          cost: 'action',
          builtin: null,
          sneak: classes.some((c) => c.id === 'rogue') && (finesse || ranged),
          elven: false,
          ck: null,
          note: 'Foundry weapon',
          custom: null,
          origin: 'official',
        });
      } else if (t === 'equipment') {
        const armorObj = (isys.armor as Record<string, unknown> | undefined) ?? {};
        const acVal = Number(armorObj.value) || 0;
        const aType = String(armorObj.type ?? '');
        if (aType === 'shield') {
          kind = 'shield';
          if (equipped) loc = { slot: 'off-hand' };
          effects.push({ type: 'ac.bonus', value: acVal || 2, when: ['held'] });
        } else if (acVal > 0) {
          kind = 'armor';
          if (equipped) loc = { slot: 'armor' };
          const dexCap = aType === 'light' ? null : aType === 'medium' ? 2 : 0;
          effects.push({ type: 'ac.base', base: acVal, dexCap });
        }
      }

      items.push({
        id,
        name,
        kind,
        qty,
        weight,
        weightSource: weight !== null ? 'sheet' : 'none',
        rarity: 'mundane',
        attunement: null,
        ck: null,
        note: desc,
        source: 'Foundry VTT',
        loc,
        effects,
        origin: 'official',
      });
    }
  }

  const resources = buildSlotResources(classes, primary.id);
  const spellLabels = classes.filter((c) => c.spellcasting).map((c) => `${c.name} (${c.spellcasting})`);

  const candidate: Character = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    identity: {
      name: String(raw.name ?? 'Foundry Hero').trim(),
      player: '',
      alignment: String(details.alignment ?? 'Neutral'),
      race: raceName,
      background: bgName,
      classLabel: formatClassLabel(classes),
      experienceLabel: `Lv ${totalLevel}`,
      spellcastingLabel: spellLabels.length ? spellLabels.join(' / ') : 'None',
      details: { age: '', height: '', eyes: '', skin: '', hair: '', bodyWeightLb: 160 },
      roleplay: {
        personality: stripHtml(details.trait),
        ideals: stripHtml(details.ideal),
        bonds: stripHtml(details.bond),
        flaws: stripHtml(details.flaw),
      },
    },
    level: totalLevel,
    classes,
    abilities,
    vitals: {
      hp: curHp,
      maxHp,
      temp: tempHp,
      hitDice: buildHitDice(classes),
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: attrs.inspiration === true,
    },
    proficiencies: {
      saves: [...saveSet],
      skills,
      tools: [],
      armor: ['Light armor', 'Medium armor', 'Shields'],
      weapons: ['Simple weapons', 'Martial weapons'],
      languages: ['Common'],
      tranceTools: ['', ''],
    },
    movement: { mode: 'foot', bootsMode: 'standard', speedOverride: '' },
    combat: {
      cover: 0,
      concentration: null,
      conditions: [],
      selfStates: [],
      targetStates: [],
      rollMode: 'normal',
      economy: { action: false, bonus: false, reaction: false, sneakAttack: false },
      effects: [],
      cloakOn: false,
      sneakAttackOn: classes.some((c) => c.id === 'rogue'),
      critNext: false,
      clockworkArmed: false,
    },
    features,
    attacks,
    spells,
    resources,
    items,
    places: [],
    mount: null,
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: '',
      acqHq: '',
      ledger: '',
      rulings: [],
      sessionNotes: stripHtml((details.biography as Record<string, unknown> | undefined)?.value),
      combatNotes: '',
      journal: [],
    },
    playbook: [],
    progression: [],
    log: [],
    migrationNotes: ['Imported from Foundry VTT dnd5e JSON'],
    settings: {
      theme: 'grimoire',
      houseRules: { maxHpPerLevel: false },
      manual: { acMisc: 0, sneakDiceOverride: null, ...(walkSpeed !== 30 ? { walkSpeed } : {}) },
      upgrades: [],
    },
  };

  const validated = parseCharacter(candidate);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  notes.push(`Mapped ${classes.length} class(es), ${items.length} items, ${spells.length} spells, and ${features.length} features from Foundry VTT.`);
  return {
    ok: true,
    character: validated.character,
    format: 'foundry',
    formatLabel: 'Foundry VTT (dnd5e) Actor JSON',
    summary: summaryOf(validated.character),
    notes,
  };
}

// -----------------------------------------------------------------------------
// 3. Markdown / Plain-Text Character Sheet Parser (AI-DM / ChatGPT / PDF paste)
// -----------------------------------------------------------------------------
function parseMarkdownOrText(rawText: string): UniversalImportResult {
  const text = rawText.trim();
  if (text.length < 15) {
    return { ok: false, errors: ['Text is too short to contain a character sheet.'] };
  }
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const notes: string[] = [];

  // Name: "# Name" or "Name: ..." or first clean non-empty title line
  let name = '';
  const h1 = lines.find((l) => /^#\s+/.test(l));
  if (h1) name = h1.replace(/^#+\s*/, '').replace(/\s*[—–|-].*$/, '').trim();
  if (!name) {
    const m = text.match(/^(?:\*\*)?(?:Character\s+)?Name(?:\*\*)?\s*[:\-]\s*(.+)$/im);
    if (m?.[1]) name = m[1].replace(/\*\*/g, '').trim();
  }
  if (!name) name = lines[0]!.replace(/^#+\s*/, '').replace(/\*\*/g, '').slice(0, 48).trim() || 'Imported Hero';

  // Race & Background
  const raceMatch = text.match(/(?:\*\*)?(?:Race|Ancestry|Species|Lineage)(?:\*\*)?\s*[:\-]\s*([^\n|•]+)/i);
  const bgMatch = text.match(/(?:\*\*)?Background(?:\*\*)?\s*[:\-]\s*([^\n|•]+)/i);
  const alignMatch = text.match(/(?:\*\*)?Alignment(?:\*\*)?\s*[:\-]\s*([^\n|•]+)/i);
  const race = raceMatch?.[1]?.replace(/\*\*/g, '').trim() || 'Human';
  const background = bgMatch?.[1]?.replace(/\*\*/g, '').trim() || 'Adventurer';
  const alignment = alignMatch?.[1]?.replace(/\*\*/g, '').trim() || 'Neutral';

  // Classes & Multiclassing: search known 5e class names paired with levels
  const classes: CharacterClass[] = [];
  const seenCls = new Set<string>();
  for (const info of CLASS_CATALOG) {
    const rx1 = new RegExp(`\\b${info.name}(?:\\s*\\(([^)]+)\\))?\\s+(?:lv\\.?\\s*|level\\s*)?(\\d{1,2})\\b`, 'i');
    const rx2 = new RegExp(`\\b(?:lv\\.?\\s*|level\\s*)(\\d{1,2})\\s+(?:([A-Za-z' -]{3,28})\\s+)?${info.name}\\b`, 'i');
    const m1 = text.match(rx1);
    const m2 = !m1 ? text.match(rx2) : null;
    if (m1 && !seenCls.has(info.id)) {
      seenCls.add(info.id);
      classes.push(classRecord(info.name, Math.max(1, Math.min(20, Number(m1[2]) || 1)), m1[1]?.trim()));
    } else if (m2 && !seenCls.has(info.id)) {
      seenCls.add(info.id);
      const subCandidate = m2[2]?.trim();
      const validSub = subCandidate && !/^(human|elf|dwarf|orc|tiefling|halfling|gnome|dragonborn|aasimar|warforged|level|lv)$/i.test(subCandidate) ? subCandidate : undefined;
      classes.push(classRecord(info.name, Math.max(1, Math.min(20, Number(m2[1]) || 1)), validSub));
    }
  }
  if (classes.length === 0) {
    const lvMatch = text.match(/\b(?:Level|Lv\.?)\s*(\d{1,2})\b/i);
    classes.push(classRecord('Fighter', Math.max(1, Math.min(20, Number(lvMatch?.[1]) || 1))));
    notes.push('Could not detect a specific class name; defaulted to Fighter (editable anytime).');
  }
  const totalLevel = Math.max(1, Math.min(20, classes.reduce((s, c) => s + c.level, 0)));
  const primary = classes[0]!;

  // Abilities (supports "STR 16", "Strength: 16", "| 16 | 14 | 14 | 10 | 12 | 18 |" markdown tables)
  const abilities: Record<AbilityKey, number> = { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 };
  const abNames: Record<AbilityKey, string> = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };
  let parsedAbCount = 0;
  for (const ab of ABILITIES) {
    const rx = new RegExp(`(?:\\*\\*)?(?:${ab}|${abNames[ab]})(?:\\*\\*)?\\s*[:|\\-]?\\s*(\\d{1,2})(?:\\s*\\([+-]?\\d+\\))?`, 'i');
    const m = text.match(rx);
    if (m?.[1]) {
      const v = Number(m[1]);
      if (v >= 1 && v <= 30) {
        abilities[ab] = v;
        parsedAbCount++;
      }
    }
  }
  // Markdown table fallback: header row containing STR|DEX|CON|INT|WIS|CHA followed by values row
  if (parsedAbCount < 4) {
    const idx = lines.findIndex((l) => /STR/i.test(l) && /DEX/i.test(l) && /CON/i.test(l) && l.includes('|'));
    if (idx >= 0) {
      const valLine = lines.slice(idx + 1, idx + 4).find((l) => /\d/.test(l) && l.includes('|'));
      if (valLine) {
        const nums = valLine
          .split('|')
          .map((c) => Number(c.match(/\b(\d{1,2})\b/)?.[1]))
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 30);
        if (nums.length >= 6) {
          ABILITIES.forEach((ab, i) => {
            abilities[ab] = nums[i]!;
          });
          parsedAbCount = 6;
        }
      }
    }
  }
  if (parsedAbCount === 0) notes.push('No ability scores detected; initialized all 6 abilities to 10.');

  // HP & Speed
  const conMod = Math.floor((abilities.CON - 10) / 2);
  const fallbackHp = Math.max(1, primary.hitDie + conMod + Math.max(0, totalLevel - 1) * Math.max(1, Math.floor(primary.hitDie / 2) + 1 + conMod));
  const hpSlash = text.match(/\b(?:HP|Hit Points)\s*[:\-]?\s*(\d{1,3})\s*\/\s*(\d{1,3})\b/i);
  const hpSingle = text.match(/\b(?:Max(?:imum)?\s+HP|Hit Points|HP)\s*[:\-]\s*(\d{1,3})\b/i);
  const maxHp = Math.max(1, Number(hpSlash?.[2] ?? hpSingle?.[1]) || fallbackHp);
  const curHp = Math.max(0, Math.min(maxHp, Number(hpSlash?.[1] ?? maxHp)));
  const speedMatch = text.match(/\bSpeed\s*[:\-]?\s*(\d{2})\s*ft/i);
  const walkSpeed = Number(speedMatch?.[1]) || 30;

  // Skills mentioned with proficiency/expertise markers or "+N"
  const skills = Object.fromEntries(SRD_SKILLS.map((s) => [s.key, 0 as ProfRank])) as Record<SkillKey, ProfRank>;
  for (const sk of SRD_SKILLS) {
    const expRx = new RegExp(`\\b${sk.name}\\b[^\\n]{0,20}(?:expertise|◆|\\(E\\)|2x)`, 'i');
    const profRx = new RegExp(`(?:[•●✓★]|prof(?:icient)?\\s*(?:in|:)[^\\n]*)\\b${sk.name}\\b|\\b${sk.name}\\b\\s*(?:\\(P\\)|●|\\+\\d+)`, 'i');
    if (expRx.test(text)) skills[sk.key] = 2;
    else if (profRx.test(text)) skills[sk.key] = 1;
  }

  // Extract weapons/attacks like "- Rapier (+8 to hit, 1d8+5 piercing)"
  const usedIds = new Set<string>();
  const items: Item[] = [];
  const attacks: AttackEntry[] = [];
  for (const line of lines) {
    const m = line.match(/^[-*•]?\s*\**([A-Za-z0-9' +\-]{2,36})\**\s*(?:\([^)]*\))?\s*[:\-—]\s*.*?(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)/i);
    if (m && attacks.length < 8) {
      const wName = m[1]!.trim();
      const dmg = m[2]!.replace(/\s+/g, '');
      const dt = normDamageType(m[3], 'slashing');
      const wId = uniqueId(usedIds, `md-wpn-${wName}`);
      const ranged = /bow|crossbow|bolt|sling|dart|rifle|pistol|fire bolt|eldritch/i.test(wName);
      const finesse = /rapier|dagger|scimitar|shortsword|whip/i.test(wName);
      const isBattleSmith = classes.some((c) => c.id === 'artificer' && /battle smith/i.test(c.subclass ?? ''));
      const isHexblade = classes.some((c) => c.id === 'warlock' && /hexblade/i.test(c.subclass ?? ''));
      const magicBonus = /\+(\d)/.test(wName) ? Number(wName.match(/\+(\d)/)![1]) : 0;
      const wAbility: AbilityKey | 'finesse' =
        isBattleSmith && (magicBonus > 0 || /infused/i.test(wName))
          ? 'INT'
          : isHexblade && !ranged
            ? 'CHA'
            : finesse
              ? 'finesse'
              : ranged
                ? 'DEX'
                : 'STR';
      items.push({
        id: wId,
        name: wName,
        kind: 'weapon',
        qty: 1,
        weight: 3,
        weightSource: 'none',
        rarity: 'mundane',
        attunement: null,
        ck: null,
        note: line.replace(/^[-*•]\s*/, '').slice(0, 180),
        source: 'Imported Text',
        loc: attacks.length === 0 ? { slot: 'main-hand' } : { carried: true },
        effects: [
          {
            type: 'attack',
            profile: {
              ability: wAbility,
              magicBonus,
              damage: parseDiceTerms(dmg),
              damageType: dt,
              range: ranged ? { kind: 'ranged', normal: 80, long: 320 } : { kind: 'melee', reach: 5 },
              properties: finesse ? ['finesse'] : [],
              silvered: false,
              ammunition: null,
            },
          },
        ],
        origin: 'official',
      });
      attacks.push({
        id: uniqueId(usedIds, `md-atk-${wName}`),
        name: wName,
        kind: ranged ? 'ranged' : 'melee',
        weapon: wId,
        spell: null,
        cost: 'action',
        builtin: null,
        sneak: classes.some((c) => c.id === 'rogue') && (finesse || ranged),
        elven: false,
        ck: null,
        note: `${dmg} ${dt}`,
        custom: null,
        origin: 'official',
      });
    }
  }

  // Extract spell lines inside a Spells section if present
  const spells: Spell[] = [];
  let inSpells = false;
  let currentSpellLv = 0;
  for (const line of lines) {
    if (/^#{1,3}\s*spells?/i.test(line) || /^\**spells?\**$/i.test(line)) {
      inSpells = true;
      continue;
    }
    if (inSpells && /^#{1,2}\s+/.test(line) && !/spell/i.test(line)) {
      inSpells = false;
      continue;
    }
    if (inSpells) {
      const lvHead = line.match(/(?:cantrips?|level\s*(\d)|(\d)(?:st|nd|rd|th)[- ]level)/i);
      if (lvHead) {
        currentSpellLv = /cantrip/i.test(line) ? 0 : Number(lvHead[1] ?? lvHead[2]) || 0;
        const afterColon = line.split(':')[1];
        if (afterColon) {
          for (const part of afterColon.split(/,|;/)) {
            const sname = part.replace(/\*\*/g, '').replace(/\(.*?\)/g, '').trim();
            if (sname.length >= 2 && sname.length <= 42 && spells.length < 40) {
              spells.push({
                id: uniqueId(usedIds, `mdsp-${sname}`),
                name: sname,
                level: currentSpellLv,
                known: true,
                knownVia: primary.name,
                castingTime: 'action',
                concentration: false,
                components: null,
                meta: currentSpellLv === 0 ? 'Cantrip' : `Level ${currentSpellLv}`,
                ck: null,
                brief: null,
                detail: null,
                origin: 'official',
              });
            }
          }
        }
      }
    }
  }

  const resources = buildSlotResources(classes, primary.id);
  const spellLabels = classes.filter((c) => c.spellcasting).map((c) => `${c.name} (${c.spellcasting})`);

  const candidate: Character = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    identity: {
      name,
      player: '',
      alignment,
      race,
      background,
      classLabel: formatClassLabel(classes),
      experienceLabel: `Lv ${totalLevel}`,
      spellcastingLabel: spellLabels.length ? spellLabels.join(' / ') : 'None',
      details: { age: '', height: '', eyes: '', skin: '', hair: '', bodyWeightLb: 160 },
      roleplay: { personality: '', ideals: '', bonds: '', flaws: '' },
    },
    level: totalLevel,
    classes,
    abilities,
    vitals: {
      hp: curHp,
      maxHp,
      temp: 0,
      hitDice: buildHitDice(classes),
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: false,
    },
    proficiencies: {
      saves: [...primary.saves],
      skills,
      tools: [],
      armor: ['Light armor', 'Medium armor', 'Shields'],
      weapons: ['Simple weapons', 'Martial weapons'],
      languages: ['Common'],
      tranceTools: ['', ''],
    },
    movement: { mode: 'foot', bootsMode: 'standard', speedOverride: '' },
    combat: {
      cover: 0,
      concentration: null,
      conditions: [],
      selfStates: [],
      targetStates: [],
      rollMode: 'normal',
      economy: { action: false, bonus: false, reaction: false, sneakAttack: false },
      effects: [],
      cloakOn: false,
      sneakAttackOn: classes.some((c) => c.id === 'rogue'),
      critNext: false,
      clockworkArmed: false,
    },
    features: [],
    attacks,
    spells,
    resources,
    items,
    places: [],
    mount: null,
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: '',
      acqHq: '',
      ledger: '',
      rulings: [],
      sessionNotes: text.slice(0, 6000),
      combatNotes: '',
      journal: [],
    },
    playbook: [],
    progression: [],
    log: [],
    migrationNotes: ['Imported from Markdown / Plain Text sheet'],
    settings: {
      theme: 'grimoire',
      houseRules: { maxHpPerLevel: false },
      manual: { acMisc: 0, sneakDiceOverride: null, ...(walkSpeed !== 30 ? { walkSpeed } : {}) },
      upgrades: [],
    },
  };

  const validated = parseCharacter(candidate);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  notes.push('Parsed sheet text & preserved original full notes in Journal → Session Notes.');
  return {
    ok: true,
    character: validated.character,
    format: 'markdown',
    formatLabel: 'Markdown / Plain-Text Character Sheet',
    summary: summaryOf(validated.character),
    notes,
  };
}

// -----------------------------------------------------------------------------
// 4. Roll20 / VTTES Character JSON Parser (5e OGL Sheet)
// -----------------------------------------------------------------------------

interface Roll20Attrib {
  name: string;
  current: unknown;
  max?: unknown;
  id?: string;
}

interface Roll20Root {
  name?: unknown;
  bio?: unknown;
  avatar?: unknown;
  gmnotes?: unknown;
  attribs: unknown[];
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function extractRoll20Root(obj: unknown): Roll20Root | null {
  if (!isPlainRecord(obj)) return null;
  // Never confuse with Foundry VTT actors (which carry system.abilities + items, never attribs)
  const foundrySys = obj.system ?? obj.data;
  if (isPlainRecord(foundrySys) && foundrySys.abilities && Array.isArray(obj.items) && !Array.isArray(obj.attribs)) {
    return null;
  }

  let root: Record<string, unknown> | null = null;
  if (isPlainRecord(obj.character) && Array.isArray(obj.character.attribs)) {
    root = obj.character;
  } else if (Array.isArray(obj.attribs)) {
    root = obj;
  }
  if (!root || !Array.isArray(root.attribs)) return null;

  const hasEnvelopeMarker = typeof obj.schema_version === 'number' || obj.type === 'character';
  if (root.attribs.length === 0) {
    if (!hasEnvelopeMarker) return null;
    return {
      name: root.name,
      bio: root.bio,
      avatar: root.avatar,
      gmnotes: root.gmnotes,
      attribs: root.attribs,
    };
  }

  const hasValidAttrib = root.attribs.some(
    (entry) => isPlainRecord(entry) && typeof entry.name === 'string' && ('current' in entry || 'max' in entry),
  );
  if (!hasValidAttrib) return null;
  if (!hasEnvelopeMarker && typeof root.name !== 'string') return null;

  return {
    name: root.name,
    bio: root.bio,
    avatar: root.avatar,
    gmnotes: root.gmnotes,
    attribs: root.attribs,
  };
}

function isRoll20Object(obj: unknown): obj is Record<string, unknown> {
  return extractRoll20Root(obj) !== null;
}

function safeDecodeUri(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  if (!raw.includes('%')) return raw;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function normRoll20Ability(raw: string): AbilityKey | null {
  const s = raw.toLowerCase();
  if (s.includes('strength') || s === 'str' || s.includes('@{strength_mod}')) return 'STR';
  if (s.includes('dexterity') || s === 'dex' || s.includes('@{dexterity_mod}')) return 'DEX';
  if (s.includes('constitution') || s === 'con' || s.includes('@{constitution_mod}')) return 'CON';
  if (s.includes('intelligence') || s === 'int' || s.includes('@{intelligence_mod}')) return 'INT';
  if (s.includes('wisdom') || s === 'wis' || s.includes('@{wisdom_mod}')) return 'WIS';
  if (s.includes('charisma') || s === 'cha' || s.includes('@{charisma_mod}')) return 'CHA';
  return null;
}

/**
 * Matches a Roll20 repeating attribute name by known section prefix AND known trailing field suffix,
 * ensuring Firebase push row IDs that contain underscores (e.g. `-M9a_2bC4d_eFg`) never break parsing.
 */
function matchRepeatingField(
  attrName: string,
  sectionPrefix: string,
  knownFields: readonly string[],
): { rowId: string; field: string } | null {
  const lower = attrName.toLowerCase();
  if (!lower.startsWith(sectionPrefix)) return null;
  const rest = lower.slice(sectionPrefix.length);
  for (const field of knownFields) {
    const suffix = `_${field}`;
    if (rest.endsWith(suffix) && rest.length > suffix.length) {
      return { rowId: rest.slice(0, rest.length - suffix.length), field };
    }
  }
  return null;
}

const R20_ATTACK_FIELDS = [
  'atkattr_base',
  'atkname',
  'atkbonus',
  'atkflag',
  'dmgflag',
  'dmgbase',
  'dmgtype',
  'dmgattr',
  'atkrange',
  'atkdesc',
  'saveflag',
  'saveattr',
  'savedc',
] as const;

const R20_SPELL_FIELDS = [
  'spellcomp_materials',
  'spellconcentration',
  'spellcastingtime',
  'spelldescription',
  'spellprepared',
  'spellschool',
  'spellritual',
  'spelloutput',
  'spellcomp_v',
  'spellcomp_s',
  'spellcomp_m',
  'spelllevel',
  'spellrange',
  'spellname',
] as const;

const R20_INVENTORY_FIELDS = [
  'itemproperties',
  'itemmodifiers',
  'itemequipped',
  'itemcontent',
  'itemweight',
  'itemcount',
  'itemname',
  'equipped',
] as const;

const R20_TRAIT_FIELDS = ['source_type', 'description', 'source', 'name'] as const;
const R20_PROF_FIELDS = ['prof_type', 'name'] as const;
const R20_RESOURCE_FIELDS = [
  'resource_left_name',
  'resource_right_name',
  'resource_left',
  'resource_right',
] as const;

const R20_ABILITY_ATTR: Record<AbilityKey, string> = {
  STR: 'strength',
  DEX: 'dexterity',
  CON: 'constitution',
  INT: 'intelligence',
  WIS: 'wisdom',
  CHA: 'charisma',
};

const R20_SKILL_ATTRS: ReadonlyArray<{ key: SkillKey; attr: string }> = [
  { key: 'acrobatics', attr: 'acrobatics' },
  { key: 'animal-handling', attr: 'animal_handling' },
  { key: 'arcana', attr: 'arcana' },
  { key: 'athletics', attr: 'athletics' },
  { key: 'deception', attr: 'deception' },
  { key: 'history', attr: 'history' },
  { key: 'insight', attr: 'insight' },
  { key: 'intimidation', attr: 'intimidation' },
  { key: 'investigation', attr: 'investigation' },
  { key: 'medicine', attr: 'medicine' },
  { key: 'nature', attr: 'nature' },
  { key: 'perception', attr: 'perception' },
  { key: 'performance', attr: 'performance' },
  { key: 'persuasion', attr: 'persuasion' },
  { key: 'religion', attr: 'religion' },
  { key: 'sleight-of-hand', attr: 'sleight_of_hand' },
  { key: 'stealth', attr: 'stealth' },
  { key: 'survival', attr: 'survival' },
];

/** Parses a Roll20 / VTTES 5e OGL Character JSON object (wrapped or flat) into a Schema v3 Character. */
export function parseRoll20Character(raw: unknown): UniversalImportResult {
  const root = extractRoll20Root(raw);
  if (!root) {
    return {
      ok: false,
      errors: ['Input does not match Roll20 / VTTES Character JSON (expected `attribs` array or `{ character: { attribs } }`).'],
    };
  }

  const notes: string[] = [];
  const usedIds = new Set<string>();
  const attribs: Roll20Attrib[] = [];
  const byName = new Map<string, Roll20Attrib>();

  for (const entry of root.attribs) {
    if (!isPlainRecord(entry) || typeof entry.name !== 'string') continue;
    const rec: Roll20Attrib = {
      name: entry.name,
      current: entry.current,
      max: entry.max,
      ...(typeof entry.id === 'string' ? { id: entry.id } : {}),
    };
    attribs.push(rec);
    byName.set(entry.name.toLowerCase(), rec);
  }

  const attrStr = (name: string): string => {
    const rec = byName.get(name.toLowerCase());
    if (!rec || rec.current === null || rec.current === undefined) return '';
    return String(rec.current).trim();
  };
  const attrMaxStr = (name: string): string => {
    const rec = byName.get(name.toLowerCase());
    if (!rec || rec.max === null || rec.max === undefined) return '';
    return String(rec.max).trim();
  };
  const attrNum = (name: string, fallback = 0): number => {
    const s = attrStr(name);
    if (!s) return fallback;
    const m = /[+-]?\d+(?:,\d{3})*(?:\.\d+)?/.exec(s);
    const n = m ? Number(m[0].replace(/,/g, '')) : NaN;
    return Number.isFinite(n) ? n : fallback;
  };
  const attrMaxNum = (name: string, fallback = 0): number => {
    const s = attrMaxStr(name);
    if (!s) return fallback;
    const m = /[+-]?\d+(?:,\d{3})*(?:\.\d+)?/.exec(s);
    const n = m ? Number(m[0].replace(/,/g, '')) : NaN;
    return Number.isFinite(n) ? n : fallback;
  };
  const attrBool = (name: string): boolean => {
    const s = attrStr(name).toLowerCase();
    return s === '1' || s === 'on' || s === 'true' || s === 'yes';
  };
  const isRoll20Prof = (rawVal: string): boolean => {
    const s = rawVal.trim().toLowerCase();
    if (!s || s === '0' || s === 'off' || s === 'false') return false;
    return s.includes('pb') || s === '1' || s === 'on' || s === 'true' || Number(s) > 0;
  };

  // Name & Identity
  const name =
    (typeof root.name === 'string' && root.name.trim()) ||
    attrStr('character_name') ||
    'Roll20 Hero';

  // Classes & Multiclass (Roll20 stores total level in `level`, primary class level in `base_level`)
  const classes: CharacterClass[] = [];
  const primaryClassName = attrStr('class');
  const baseLevelRaw = attrNum('base_level', 0);
  const totalLevelAttr = attrNum('level', 0);
  const primarySub = attrStr('subclass') || undefined;

  if (primaryClassName) {
    const primaryLevel = Math.max(1, Math.min(20, Math.floor(baseLevelRaw > 0 ? baseLevelRaw : totalLevelAttr || 1)));
    classes.push(classRecord(primaryClassName, primaryLevel, primarySub));
  }

  for (let i = 1; i <= 4; i++) {
    const enabled = attrBool(`multiclass${i}_flag`);
    const mcName = attrStr(`multiclass${i}`);
    if (!enabled || !mcName) continue;
    const mcLv = Math.max(1, Math.min(20, Math.floor(attrNum(`multiclass${i}_lvl`, 1))));
    const mcSub = attrStr(`multiclass${i}_subclass`) || undefined;
    classes.push(classRecord(mcName, mcLv, mcSub));
  }

  if (classes.length === 0) {
    const display = attrStr('class_display');
    const parsedFromLabel = display ? parseClassLabel(display) : null;
    if (parsedFromLabel && parsedFromLabel.length > 0) {
      for (const part of parsedFromLabel) {
        classes.push(classRecord(part.name, part.level, part.subclass));
      }
    } else {
      classes.push(classRecord('Fighter', Math.max(1, Math.min(20, Math.floor(totalLevelAttr || 1)))));
    }
  }

  const totalLevel = Math.max(1, Math.min(20, classes.reduce((sum, c) => sum + c.level, 0)));
  const primary = classes[0]!;
  const inferredPb = Math.ceil(totalLevel / 4) + 1;
  const pb = attrNum('pb', inferredPb) || inferredPb;

  // Race / Subrace / Background / Alignment
  const rawRace = attrStr('race_display') || attrStr('race');
  const rawSubrace = attrStr('subrace');
  const raceName =
    rawSubrace && rawRace && !rawRace.toLowerCase().includes(rawSubrace.toLowerCase())
      ? `${rawSubrace} ${rawRace}`
      : rawRace || rawSubrace || 'Human';
  const background = attrStr('background') || 'Adventurer';
  const alignment = attrStr('alignment') || 'Neutral';

  // Abilities & Saving Throws
  const abilities: Record<AbilityKey, number> = { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 };
  const saveSet = new Set<AbilityKey>();
  for (const ab of ABILITIES) {
    const attrName = R20_ABILITY_ATTR[ab];
    const score = attrNum(attrName, attrNum(`${attrName}_base`, 10));
    abilities[ab] = Math.max(1, Math.min(30, Math.floor(score)));
    if (isRoll20Prof(attrStr(`${attrName}_save_prof`))) {
      saveSet.add(ab);
    }
  }
  if (saveSet.size === 0) primary.saves.forEach((s) => saveSet.add(s));

  // Skills & Expertise (`*_type === "2"` or `*_expertise` truthy)
  const skills = Object.fromEntries(SRD_SKILLS.map((s) => [s.key, 0 as ProfRank])) as Record<SkillKey, ProfRank>;
  for (const { key, attr } of R20_SKILL_ATTRS) {
    const prof = isRoll20Prof(attrStr(`${attr}_prof`));
    const typeVal = attrNum(`${attr}_type`, 0);
    const exp = typeVal >= 2 || attrBool(`${attr}_expertise`);
    skills[key] = exp ? 2 : prof ? 1 : 0;
  }

  // Vitals: HP (`hp.current` & `hp.max`), Temp HP, Speed, Hit Dice
  const conMod = Math.floor((abilities.CON - 10) / 2);
  const estMaxHp = Math.max(
    1,
    classes.reduce((sum, c, idx) => {
      const avgPerLv = Math.floor(c.hitDie / 2) + 1;
      const firstLv = idx === 0 ? c.hitDie + conMod + (c.level - 1) * (avgPerLv + conMod) : c.level * (avgPerLv + conMod);
      return sum + Math.max(c.level, firstLv);
    }, 0),
  );
  const maxHpFromAttr = attrMaxNum('hp', 0) || attrNum('hp_max', 0);
  const maxHp = Math.max(1, Math.floor(maxHpFromAttr > 0 ? maxHpFromAttr : attrNum('hp', estMaxHp) || estMaxHp));
  const rawCurHp = attrStr('hp') !== '' ? attrNum('hp', maxHp) : maxHp;
  const curHp = Math.max(0, Math.min(maxHp, Math.floor(rawCurHp)));
  const tempHp = Math.max(0, Math.floor(attrNum('hp_temp', 0)));
  const walkSpeed = Math.max(0, Math.floor(attrNum('speed', 30) || 30));

  const hitDice = buildHitDice(classes);
  const hdCurStr = attrStr('hit_dice');
  if (hdCurStr !== '') {
    const hdCur = Math.max(0, Math.floor(attrNum('hit_dice', 0)));
    const primaryDie: HitDieSize =
      primary.hitDie <= 6 ? 'd6' : primary.hitDie <= 8 ? 'd8' : primary.hitDie <= 10 ? 'd10' : 'd12';
    const pool = hitDice[primaryDie];
    if (pool) pool.cur = Math.min(pool.max, hdCur);
  }

  // Group repeating rows without splitting rowId on `_`
  const attackRows = new Map<string, Record<string, string>>();
  const spellRows = new Map<string, { levelHint: number; fields: Record<string, string> }>();
  const inventoryRows = new Map<string, Record<string, string>>();
  const traitRows = new Map<string, Record<string, string>>();
  const profRows = new Map<string, Record<string, string>>();
  const resourceRows = new Map<string, Record<string, { current: string; max: string }>>();

  for (const rec of attribs) {
    const lname = rec.name.toLowerCase();
    const curVal = rec.current === null || rec.current === undefined ? '' : String(rec.current).trim();
    const maxVal = rec.max === null || rec.max === undefined ? '' : String(rec.max).trim();

    if (lname.startsWith('repeating_attack_')) {
      const m = matchRepeatingField(lname, 'repeating_attack_', R20_ATTACK_FIELDS);
      if (m) {
        const row = attackRows.get(m.rowId) ?? {};
        row[m.field] = curVal;
        attackRows.set(m.rowId, row);
      }
      continue;
    }

    if (lname.startsWith('repeating_spell-')) {
      const prefixMatch = /^repeating_spell-(cantrip|[1-9])_/i.exec(lname);
      if (prefixMatch) {
        const lvToken = prefixMatch[1]!.toLowerCase();
        const levelHint = lvToken === 'cantrip' ? 0 : Number(lvToken);
        const m = matchRepeatingField(lname, prefixMatch[0].toLowerCase(), R20_SPELL_FIELDS);
        if (m) {
          const rowKey = `${lvToken}:${m.rowId}`;
          const row = spellRows.get(rowKey) ?? { levelHint, fields: {} };
          row.fields[m.field] = curVal;
          spellRows.set(rowKey, row);
        }
      }
      continue;
    }

    if (lname.startsWith('repeating_inventory_')) {
      const m = matchRepeatingField(lname, 'repeating_inventory_', R20_INVENTORY_FIELDS);
      if (m) {
        const row = inventoryRows.get(m.rowId) ?? {};
        row[m.field] = curVal;
        inventoryRows.set(m.rowId, row);
      }
      continue;
    }

    if (lname.startsWith('repeating_traits_')) {
      const m = matchRepeatingField(lname, 'repeating_traits_', R20_TRAIT_FIELDS);
      if (m) {
        const row = traitRows.get(m.rowId) ?? {};
        row[m.field] = curVal;
        traitRows.set(m.rowId, row);
      }
      continue;
    }

    if (lname.startsWith('repeating_proficiencies_')) {
      const m = matchRepeatingField(lname, 'repeating_proficiencies_', R20_PROF_FIELDS);
      if (m) {
        const row = profRows.get(m.rowId) ?? {};
        row[m.field] = curVal;
        profRows.set(m.rowId, row);
      }
      continue;
    }

    if (lname.startsWith('repeating_resource_')) {
      const m = matchRepeatingField(lname, 'repeating_resource_', R20_RESOURCE_FIELDS);
      if (m) {
        const row = resourceRows.get(m.rowId) ?? {};
        row[m.field] = { current: curVal, max: maxVal };
        resourceRows.set(m.rowId, row);
      }
    }
  }

  // Items (repeating_inventory + coins)
  const items: Item[] = [];
  let hasEquippedArmor = false;
  let hasEquippedShield = false;
  for (const row of inventoryRows.values()) {
    const itemName = (row.itemname ?? '').trim();
    if (!itemName) continue;
    const qty = Math.max(0, Number(row.itemcount ?? 1) || 1);
    const wRaw = row.itemweight !== undefined && row.itemweight !== '' ? Number(row.itemweight) : NaN;
    const weight = Number.isFinite(wRaw) ? Math.max(0, wRaw) : null;
    const eqRaw = (row.equipped ?? row.itemequipped ?? '').toLowerCase();
    const equipped = eqRaw === '1' || eqRaw === 'on' || eqRaw === 'true';
    const mods = (row.itemmodifiers ?? '').trim();
    const props = (row.itemproperties ?? '').trim();
    const desc = stripHtml(row.itemcontent).slice(0, 260) || null;
    const effects: Effect[] = [];
    let kind: Item['kind'] = 'gear';
    let loc: Item['loc'] = { carried: true };

    const lowerName = itemName.toLowerCase();
    const acMatch = /ac\s*[:+]?\s*(\d+)/i.exec(mods);
    if (lowerName.includes('shield')) {
      kind = 'shield';
      if (equipped) {
        loc = { slot: 'off-hand' };
        hasEquippedShield = true;
      }
      const bonus = acMatch ? Math.max(1, Number(acMatch[1]) || 2) : 2;
      effects.push({ type: 'ac.bonus', value: bonus, when: ['held'] });
    } else if (/armor|plate|mail|leather|breastplate|splint|chain|hide|studded/i.test(lowerName) || /item type:\s*(light|medium|heavy)\s*armor/i.test(mods)) {
      kind = 'armor';
      if (equipped) {
        loc = { slot: 'armor' };
        hasEquippedArmor = true;
      }
      if (acMatch) {
        const baseAc = Number(acMatch[1]) || 11;
        const dexCap = /heavy|plate|splint|chain mail|ring mail/i.test(`${lowerName} ${mods}`)
          ? 0
          : /medium|scale|breastplate|half plate|hide|chain shirt/i.test(`${lowerName} ${mods}`)
            ? 2
            : null;
        effects.push({ type: 'ac.base', base: baseAc, dexCap });
      }
    } else if (/potion/i.test(lowerName)) {
      kind = 'potion';
    } else if (/scroll/i.test(lowerName)) {
      kind = 'scroll';
    } else if (/tools|kit/i.test(lowerName)) {
      kind = 'tool';
    } else if (/sword|bow|dagger|rapier|axe|mace|hammer|spear|staff|crossbow|halberd|glaive|flail|scimitar|whip|sling|javelin/i.test(lowerName)) {
      kind = 'weapon';
      if (equipped) loc = { slot: 'main-hand' };
    } else if (equipped) {
      loc = { slot: 'worn' };
    }

    items.push({
      id: uniqueId(usedIds, `r20it-${itemName}`),
      name: itemName,
      kind,
      qty,
      weight,
      weightSource: weight !== null ? 'sheet' : 'none',
      rarity: 'mundane',
      attunement: null,
      ck: null,
      note: [props, desc].filter(Boolean).join(' · ') || null,
      source: 'Roll20',
      loc,
      effects,
      origin: 'official',
    });
  }

  for (const denom of ['pp', 'gp', 'ep', 'sp', 'cp'] as const) {
    const qty = Math.max(0, Math.floor(attrNum(denom, 0)));
    if (qty > 0) {
      const coinItem = makeCoinItem(denom, qty);
      coinItem.id = uniqueId(usedIds, coinItem.id);
      coinItem.loc = { carried: true };
      items.push(coinItem);
    }
  }

  // Attacks (repeating_attack)
  const attacks: AttackEntry[] = [];
  for (const row of attackRows.values()) {
    const atkName = (row.atkname ?? '').trim();
    if (!atkName) continue;
    const rangeStr = (row.atkrange ?? '').trim();
    const isSave = !!row.saveflag && row.saveflag !== '0';
    const isRanged = !isSave && /\d+\s*\/\s*\d+|ranged|ft\b/i.test(rangeStr) && !/^5\s*ft/i.test(rangeStr);
    const stat = isSave
      ? 'SAVE'
      : normRoll20Ability(row.atkattr_base ?? '') ?? normRoll20Ability(row.dmgattr ?? '') ?? (isRanged ? 'DEX' : 'STR');
    const bonus = Number(String(row.atkbonus ?? '0').replace(/[^\d+-]/g, '')) || 0;
    const dmgBase = (row.dmgbase ?? '').trim() || '1d6';
    const dmgType = normDamageType(row.dmgtype, 'slashing');
    const saveAbility = normRoll20Ability(row.saveattr ?? '') ?? undefined;

    attacks.push({
      id: uniqueId(usedIds, `r20atk-${atkName}`),
      name: atkName,
      kind: isSave ? 'save' : isRanged ? 'ranged' : 'melee',
      weapon: null,
      spell: null,
      cost: 'action',
      builtin: null,
      sneak: classes.some((c) => c.id === 'rogue') && (stat === 'DEX' || isRanged),
      elven: false,
      ck: null,
      note: stripHtml(row.atkdesc).slice(0, 140) || 'Roll20 attack',
      custom: {
        stat,
        bonus,
        damage: dmgBase,
        proficient: true,
        damageTypes: [dmgType],
        ...(rangeStr ? { range: rangeStr } : {}),
        ...(saveAbility ? { saveAbility } : {}),
      },
      origin: 'official',
    });
  }

  // Spells (repeating_spell-cantrip, repeating_spell-1..9)
  const spells: Spell[] = [];
  for (const { levelHint, fields } of spellRows.values()) {
    const spName = (fields.spellname ?? '').trim();
    if (!spName) continue;
    const lv = Math.max(0, Math.min(9, fields.spelllevel ? Number(fields.spelllevel) || levelHint : levelHint));
    const ctRaw = (fields.spellcastingtime ?? '1 action').toLowerCase();
    const castingTime: Spell['castingTime'] = ctRaw.includes('bonus')
      ? 'bonus'
      : ctRaw.includes('react')
        ? 'reaction'
        : ctRaw.includes('action')
          ? 'action'
          : 'long';
    const desc = stripHtml(fields.spelldescription).slice(0, 260) || null;
    const compV = fields.spellcomp_v === undefined ? true : fields.spellcomp_v !== '0' && fields.spellcomp_v !== '';
    const compS = fields.spellcomp_s === undefined ? true : fields.spellcomp_s !== '0' && fields.spellcomp_s !== '';
    const compM = fields.spellcomp_m !== undefined && fields.spellcomp_m !== '0' && fields.spellcomp_m !== '';
    const conc = !!fields.spellconcentration && fields.spellconcentration !== '0';

    spells.push({
      id: uniqueId(usedIds, `r20sp-${spName}`),
      name: spName,
      level: lv,
      school: normSchool(fields.spellschool),
      known: true,
      knownVia: primary.name,
      castingTime,
      concentration: conc,
      components: { v: compV, s: compS, m: compM, material: compM ? (fields.spellcomp_materials || null) : null },
      meta: lv === 0 ? 'Cantrip' : `Level ${lv}`,
      ck: null,
      brief: desc,
      detail: desc,
      origin: 'official',
    });
  }

  // Features / Traits (repeating_traits)
  const features: Feature[] = [];
  for (const row of traitRows.values()) {
    const tName = (row.name ?? '').trim();
    if (!tName) continue;
    const desc = stripHtml(row.description).slice(0, 260) || 'Imported Roll20 trait.';
    const srcLabel = [row.source, row.source_type].filter(Boolean).join(' · ') || 'Roll20 Trait';
    features.push({
      id: uniqueId(usedIds, `r20f-${tName}`),
      name: tName,
      source: { kind: 'custom', label: srcLabel },
      ck: null,
      brief: desc,
      detail: stripHtml(row.description) || null,
      effects: [],
      origin: 'official',
    });
  }

  // Spell Slots (`lvl1..9_slots_total` & `lvl1..9_slots_expended` = remaining on OGL sheet)
  const resources: ResourcePool[] = [];
  let foundExplicitSlots = false;
  for (let lv = 1; lv <= 9; lv++) {
    const total = Math.max(0, Math.floor(attrNum(`lvl${lv}_slots_total`, 0)));
    if (total <= 0) continue;
    foundExplicitSlots = true;
    const remStr = attrStr(`lvl${lv}_slots_expended`);
    const remaining = remStr !== '' ? Math.max(0, Math.min(total, Math.floor(attrNum(`lvl${lv}_slots_expended`, total)))) : total;
    resources.push({
      id: uniqueId(usedIds, `slots-${lv}`),
      name: `${ORDINAL[lv] ?? `${lv}th`}-level Slots`,
      owner: { kind: 'feature', id: primary.id },
      max: total,
      cur: remaining,
      recharge: 'long',
      legacyRest: 'long',
      legacyKey: '',
      ck: null,
      slotLevel: lv,
      territory: 'arcane',
    });
  }
  if (!foundExplicitSlots) {
    resources.push(...buildSlotResources(classes, primary.id));
  }

  // Top-level & repeating class resources
  const addCustomResource = (rName: string, curStr: string, maxStr: string): void => {
    const cleanName = rName.trim();
    const maxVal = Math.max(0, Math.floor(Number(maxStr) || Number(curStr) || 0));
    if (!cleanName || maxVal <= 0) return;
    const curVal = Math.max(0, Math.min(maxVal, Math.floor(curStr !== '' ? Number(curStr) || 0 : maxVal)));
    resources.push({
      id: uniqueId(usedIds, `r20res-${cleanName}`),
      name: cleanName,
      owner: { kind: 'feature', id: primary.id },
      max: maxVal,
      cur: curVal,
      recharge: 'long',
      legacyRest: 'long',
      legacyKey: '',
      ck: null,
    });
  };
  addCustomResource(attrStr('class_resource_name'), attrStr('class_resource'), attrMaxStr('class_resource'));
  addCustomResource(attrStr('other_resource_name'), attrStr('other_resource'), attrMaxStr('other_resource'));
  for (const row of resourceRows.values()) {
    if (row.resource_left_name?.current) {
      addCustomResource(
        row.resource_left_name.current,
        row.resource_left?.current ?? '',
        row.resource_left?.max ?? '',
      );
    }
    if (row.resource_right_name?.current) {
      addCustomResource(
        row.resource_right_name.current,
        row.resource_right?.current ?? '',
        row.resource_right?.max ?? '',
      );
    }
  }

  // Proficiencies (repeating_proficiencies)
  const languages: string[] = [];
  const armorProfs: string[] = [];
  const weaponProfs: string[] = [];
  const toolProfs: Character['proficiencies']['tools'] = [];
  for (const row of profRows.values()) {
    const pName = (row.name ?? '').trim();
    if (!pName) continue;
    const pType = (row.prof_type ?? '').toUpperCase();
    if (pType.includes('LANG')) languages.push(pName);
    else if (pType.includes('ARMOR')) armorProfs.push(pName);
    else if (pType.includes('WEAPON')) weaponProfs.push(pName);
    else toolProfs.push({ id: uniqueId(usedIds, `tool-${pName}`), name: pName, rank: 1 });
  }
  if (languages.length === 0) languages.push('Common');

  // AC preservation: if Roll20 specifies an explicit AC and we didn't import matching armor/shield math, record acMisc delta
  const explicitAc = attrNum('ac', 0);
  const dexMod = Math.floor((abilities.DEX - 10) / 2);
  let acMisc = 0;
  if (explicitAc > 0 && !hasEquippedArmor && !hasEquippedShield) {
    acMisc = explicitAc - (10 + dexMod);
  }

  const bioText = stripHtml(safeDecodeUri(root.bio ?? attrStr('bio')));
  const avatar = typeof root.avatar === 'string' && root.avatar.trim() ? root.avatar.trim() : null;
  const spellLabels = classes.filter((c) => c.spellcasting).map((c) => `${c.name} (${c.spellcasting})`);

  const candidate: Character = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.now(),
    identity: {
      name,
      player: '',
      alignment,
      race: raceName,
      background,
      classLabel: formatClassLabel(classes),
      experienceLabel: `Lv ${totalLevel} (PB +${pb})`,
      spellcastingLabel: spellLabels.length ? spellLabels.join(' / ') : 'None',
      details: {
        age: attrStr('age'),
        height: attrStr('height'),
        eyes: attrStr('eyes'),
        skin: attrStr('skin'),
        hair: attrStr('hair'),
        bodyWeightLb: Math.max(40, attrNum('weight', 160) || 160),
      },
      roleplay: {
        personality: attrStr('personality_traits'),
        ideals: attrStr('ideals'),
        bonds: attrStr('bonds'),
        flaws: attrStr('flaws'),
      },
      ...(avatar ? { portrait: avatar } : {}),
    },
    level: totalLevel,
    classes,
    abilities,
    vitals: {
      hp: curHp,
      maxHp,
      temp: tempHp,
      hitDice,
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: attrBool('inspiration'),
    },
    proficiencies: {
      saves: [...saveSet],
      skills,
      tools: toolProfs,
      armor: armorProfs.length ? armorProfs : ['Light armor', 'Medium armor', 'Shields'],
      weapons: weaponProfs.length ? weaponProfs : ['Simple weapons', 'Martial weapons'],
      languages,
      tranceTools: ['', ''],
    },
    movement: { mode: 'foot', bootsMode: 'standard', speedOverride: '' },
    combat: {
      cover: 0,
      concentration: null,
      conditions: [],
      selfStates: [],
      targetStates: [],
      rollMode: 'normal',
      economy: { action: false, bonus: false, reaction: false, sneakAttack: false },
      effects: [],
      cloakOn: false,
      sneakAttackOn: classes.some((c) => c.id === 'rogue'),
      critNext: false,
      clockworkArmed: false,
    },
    features,
    attacks,
    spells,
    resources,
    items,
    places: [],
    mount: null,
    campaign: {
      rodSegments: [0, 0, 0, 0, 0, 0, 0],
      acqRole: '',
      acqHq: '',
      ledger: '',
      rulings: [],
      sessionNotes: bioText,
      combatNotes: '',
      journal: [],
    },
    playbook: [],
    progression: [],
    log: [],
    migrationNotes: ['Imported from Roll20 / VTTES 5e OGL Character JSON'],
    settings: {
      theme: 'grimoire',
      houseRules: { maxHpPerLevel: false },
      manual: { acMisc, sneakDiceOverride: null, ...(walkSpeed !== 30 ? { walkSpeed } : {}) },
      upgrades: [],
    },
  };

  const validated = parseCharacter(candidate);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  notes.push(
    `Mapped ${classes.length} class(es), ${items.length} items, ${spells.length} spells, ${attacks.length} attacks, and ${features.length} traits from Roll20 JSON.`,
  );
  return {
    ok: true,
    character: validated.character,
    format: 'roll20',
    formatLabel: 'Roll20 / VTTES Character JSON',
    summary: summaryOf(validated.character),
    notes,
  };
}

// -----------------------------------------------------------------------------
// Public Entry Points
// -----------------------------------------------------------------------------

/** Detects the character import format of raw text without mutating state. Returns null on empty/unrecognized JSON. */
export function detectFormat(rawText: string): ImportFormat | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (/^<(!doctype|html)/i.test(trimmed)) {
    return embeddedJsonFromHtml(trimmed) ? 'portable-html' : null;
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
    const native = importJson(trimmed);
    if (native.ok) return native.from === 'legacy' ? 'legacy' : 'native';
    if (isDndBeyondObject(parsed)) return 'dndbeyond';
    if (isRoll20Object(parsed)) return 'roll20';
    if (isFoundryObject(parsed)) return 'foundry';
    return null;
  }

  return trimmed.length >= 15 ? 'markdown' : null;
}

/** Auto-detects and parses raw text (JSON, HTML, D&D Beyond JSON, Roll20 JSON, Foundry JSON, or Markdown/Text). */
export function parseCharacterText(rawText: string): UniversalImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, errors: ['Input is empty. Paste JSON, Markdown, or drop a character file.'] };

  // 1. Portable HTML export
  if (/^<(!doctype|html)/i.test(trimmed)) {
    const embedded = embeddedJsonFromHtml(trimmed);
    if (!embedded) return { ok: false, errors: ['This HTML file does not contain an embedded character record.'] };
    const native = importJson(embedded);
    if (!native.ok) return { ok: false, errors: native.errors };
    return {
      ok: true,
      character: native.character,
      format: 'portable-html',
      formatLabel: 'Portable Single-File HTML',
      summary: summaryOf(native.character),
      notes: native.character.migrationNotes.length
        ? native.character.migrationNotes
        : ['Extracted embedded character directly from portable .html file.'],
    };
  }

  // 2. JSON formats (Native v3, Legacy v1/v2, D&D Beyond, Roll20/VTTES, Foundry VTT)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      return { ok: false, errors: [`Invalid JSON syntax: ${(e as Error).message}`] };
    }

    // Try Native / Legacy first
    const native = importJson(trimmed);
    if (native.ok) {
      return {
        ok: true,
        character: native.character,
        format: native.from === 'legacy' ? 'legacy' : 'native',
        formatLabel: native.from === 'legacy' ? 'Legacy Character Sheet JSON' : 'Native Sheet JSON (v3)',
        summary: summaryOf(native.character),
        notes: native.character.migrationNotes,
      };
    }

    // Try D&D Beyond JSON
    if (isDndBeyondObject(parsed)) {
      return parseDndBeyond(parsed);
    }

    // Try Roll20 / VTTES JSON BEFORE Foundry (both can carry `type: 'character'`)
    if (isRoll20Object(parsed)) {
      return parseRoll20Character(parsed);
    }

    // Try Foundry VTT dnd5e Actor JSON
    if (isFoundryObject(parsed)) {
      return parseFoundry(parsed);
    }

    return {
      ok: false,
      errors: [
        'Recognized JSON syntax, but it does not match Native Sheet JSON, D&D Beyond JSON, Roll20 JSON, or Foundry VTT dnd5e Actor JSON.',
        ...native.errors.slice(0, 3),
      ],
    };
  }

  // 3. Markdown / Plain-Text fallback
  return parseMarkdownOrText(trimmed);
}

/** Reads and auto-parses any uploaded character file (`.json`, `.html`, `.md`, `.txt`). */
export async function parseAnyCharacterFile(file: CharacterFileLike): Promise<UniversalImportResult & { fileName: string }> {
  const fileName = file.name;
  if (file.size > IMPORT_MAX_BYTES) {
    return {
      ok: false,
      fileName,
      errors: [`File is ${Math.round(file.size / 1024)} KB (limit ${Math.round(IMPORT_MAX_BYTES / 1024)} KB). Nothing was changed.`],
    };
  }
  let text: string;
  try {
    text = await file.text();
  } catch (e) {
    return { ok: false, fileName, errors: [`Could not read file: ${(e as Error).message}`] };
  }
  return { ...parseCharacterText(text), fileName };
}
