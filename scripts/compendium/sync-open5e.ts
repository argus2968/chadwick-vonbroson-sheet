#!/usr/bin/env tsx
/**
 * Deterministic SRD 5.1 Core Pack Sync & Normalizer Script.
 *
 * Supports TWO sources:
 * 1. `--from-5e-database <dir>` — Reads official 2014 SRD 5.1 English JSON files from a local
 *    `5e-bits/5e-database` checkout (`<dir>/src/2014/en/5e-SRD-*.json`) and deterministically
 *    generates normalized offline JSON files in `packages/compendium/data/`.
 * 2. `--from-open5e` — Fetches live 2014 SRD 5.1 datasets from `https://api.open5e.com/v1/`
 *    with clean offline error handling if the network is unreachable.
 *
 * Usage:
 *   pnpm exec tsx scripts/compendium/sync-open5e.ts --from-5e-database /tmp/5e-database
 *   pnpm exec tsx scripts/compendium/sync-open5e.ts --from-open5e [--out packages/compendium/data]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AbilityKey,
  CombatantActionDamage,
  CombatantTrait,
  ConditionId,
  CreatureSize,
  DamageQualifier,
  DamageTrait,
  DamageType,
  MonsterStatblock,
  SkillKey,
  StatblockActionInput,
} from '../../packages/core/src/index';
import {
  formatCompendiumSummary,
  normalizeClassTags,
  normalizeRarity,
  slugifyCompendiumId,
  xpForCr,
} from '../../packages/compendium/src/index';
import type {
  CompendiumCondition,
  CompendiumEntry,
  CompendiumItem,
  CompendiumRule,
  CompendiumSpell,
} from '../../packages/compendium/src/index';

const SRD_PACK_ID = 'srd-5.1-core';
const SRD_SOURCE = 'SRD 5.1';

const VALID_DAMAGE_TYPES = new Set<DamageType>([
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
]);

const VALID_CONDITIONS = new Set<ConditionId>([
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'surprised',
  'unconscious',
]);

const ABILITY_MAP: Readonly<Record<string, AbilityKey>> = {
  str: 'STR',
  strength: 'STR',
  dex: 'DEX',
  dexterity: 'DEX',
  con: 'CON',
  constitution: 'CON',
  int: 'INT',
  intelligence: 'INT',
  wis: 'WIS',
  wisdom: 'WIS',
  cha: 'CHA',
  charisma: 'CHA',
};

const SKILL_MAP: Readonly<Record<string, SkillKey>> = {
  acrobatics: 'acrobatics',
  'animal-handling': 'animal-handling',
  'animal handling': 'animal-handling',
  arcana: 'arcana',
  athletics: 'athletics',
  deception: 'deception',
  history: 'history',
  insight: 'insight',
  intimidation: 'intimidation',
  investigation: 'investigation',
  medicine: 'medicine',
  nature: 'nature',
  perception: 'perception',
  performance: 'performance',
  persuasion: 'persuasion',
  religion: 'religion',
  'sleight-of-hand': 'sleight-of-hand',
  'sleight of hand': 'sleight-of-hand',
  stealth: 'stealth',
  survival: 'survival',
};

function parseFeet(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const m = /(\d+)/.exec(val);
    if (m) return Number.parseInt(m[1]!, 10);
  }
  return undefined;
}

function parseDamageTraitStrings(rawList: unknown): DamageTrait[] {
  if (!Array.isArray(rawList)) return [];
  const out: DamageTrait[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const raw = item.trim();
    if (!raw) continue;
    const low = raw.toLowerCase();

    let qualifier: DamageQualifier | undefined;
    if (low.includes('silver')) qualifier = 'non-silvered';
    else if (low.includes('adamantine')) qualifier = 'non-adamantine';
    else if (low.includes('nonmagical')) qualifier = 'nonmagical';

    const matchedTypes: DamageType[] = [];
    for (const dt of VALID_DAMAGE_TYPES) {
      if (new RegExp(`\\b${dt}\\b`, 'i').test(low)) {
        matchedTypes.push(dt);
      }
    }

    if (matchedTypes.length > 0) {
      for (const dt of matchedTypes) {
        out.push({
          type: dt,
          ...(qualifier ? { qualifier } : {}),
          ...(raw !== dt ? { label: raw } : {}),
        });
      }
    } else if (low.includes('damage')) {
      out.push({ type: 'all', label: raw });
    }
  }
  return out;
}

function normalizeSrdSize(raw: unknown): CreatureSize {
  const low = String(raw ?? 'medium').trim().toLowerCase();
  if (low === 'tiny' || low === 'small' || low === 'medium' || low === 'large' || low === 'huge' || low === 'gargantuan') {
    return low;
  }
  return 'medium';
}

function normalizeSrdCreatureType(rawType: unknown, rawSubtype: unknown): { creatureType: string; subtype?: string } {
  const raw = String(rawType ?? 'monstrosity').trim();
  const sub = typeof rawSubtype === 'string' && rawSubtype.trim() ? rawSubtype.trim() : undefined;
  const swarmMatch = /^swarm of\s+\w+\s+(\w+)/i.exec(raw);
  if (swarmMatch) {
    const basePlural = swarmMatch[1]!.toLowerCase();
    const base = basePlural.endsWith('s') ? basePlural.slice(0, -1) : basePlural;
    return { creatureType: base, subtype: raw };
  }
  return { creatureType: raw.toLowerCase(), ...(sub ? { subtype: sub } : {}) };
}

function parseSrdAction(raw: Record<string, unknown>, isLegendary = false): StatblockActionInput {
  const rawName = String(raw.name ?? 'Action').trim();
  const desc = String(raw.desc ?? '').trim();
  const cleanName = rawName.replace(/\s*\(Costs\s+\d+\s+Actions?\)/i, '').trim() || rawName;
  const id = slugifyCompendiumId(cleanName, 'action');

  const isMultiattack = /^multiattack$/i.test(cleanName) || Boolean(raw.multiattack_type);
  const attackBonus = typeof raw.attack_bonus === 'number' ? raw.attack_bonus : undefined;

  let kind: StatblockActionInput['kind'] = 'utility';
  if (isMultiattack) {
    kind = 'multiattack';
  } else if (/spell attack/i.test(desc)) {
    kind = 'spell';
  } else if (/ranged weapon attack/i.test(desc)) {
    kind = 'ranged';
  } else if (/melee weapon attack/i.test(desc) || attackBonus !== undefined) {
    kind = /ranged/i.test(desc) && !/melee/i.test(desc) ? 'ranged' : 'melee';
  } else if (raw.dc || /\bDC\s+\d+\b/.test(desc)) {
    kind = 'save';
  }

  // Damage terms
  const damage: CombatantActionDamage[] = [];
  if (Array.isArray(raw.damage)) {
    for (const d of raw.damage) {
      if (!d || typeof d !== 'object') continue;
      const dRec = d as Record<string, unknown>;
      const dice = typeof dRec.damage_dice === 'string' ? dRec.damage_dice.replace(/\s+/g, '') : '';
      const dtIdx = (dRec.damage_type as Record<string, unknown> | undefined)?.index;
      const dt = typeof dtIdx === 'string' && VALID_DAMAGE_TYPES.has(dtIdx as DamageType) ? (dtIdx as DamageType) : 'bludgeoning';
      if (dice) {
        damage.push({ formula: dice, damageType: dt });
      }
    }
  }

  // Save DC
  let save: StatblockActionInput['save'];
  if (raw.dc && typeof raw.dc === 'object') {
    const dcObj = raw.dc as Record<string, unknown>;
    const abIdx = String((dcObj.dc_type as Record<string, unknown> | undefined)?.index ?? 'dex').toLowerCase();
    const dcVal = typeof dcObj.dc_value === 'number' ? dcObj.dc_value : undefined;
    if (dcVal !== undefined) {
      save = {
        ability: ABILITY_MAP[abIdx] ?? 'DEX',
        dc: dcVal,
        halfOnSuccess: dcObj.success_type === 'half' || /half as much damage/i.test(desc),
      };
    }
  }

  // Recharge & usesPerDay
  let recharge: StatblockActionInput['recharge'];
  let usesPerDay: StatblockActionInput['usesPerDay'];
  if (raw.usage && typeof raw.usage === 'object') {
    const usage = raw.usage as Record<string, unknown>;
    if (usage.type === 'recharge on roll' && typeof usage.min_value === 'number') {
      recharge = { min: usage.min_value, max: 6, ready: true };
    } else if (usage.type === 'per day' && typeof usage.times === 'number') {
      usesPerDay = { cur: usage.times, max: usage.times };
    }
  }

  // Multiattack sequence
  let multiattack: StatblockActionInput['multiattack'];
  if (isMultiattack) {
    const seq: Array<{ actionId: string; count: number }> = [];
    if (Array.isArray(raw.actions)) {
      for (const step of raw.actions) {
        if (!step || typeof step !== 'object') continue;
        const sRec = step as Record<string, unknown>;
        const actName = typeof sRec.action_name === 'string' ? sRec.action_name : '';
        const count =
          typeof sRec.count === 'number'
            ? sRec.count
            : typeof sRec.count === 'string'
              ? Number.parseInt(sRec.count, 10) || 1
              : 1;
        if (actName) {
          seq.push({ actionId: slugifyCompendiumId(actName, 'action'), count: Math.max(1, count) });
        }
      }
    }
    multiattack = { text: desc, sequence: seq };
  }

  const reachMatch = /reach\s+(\d+)\s*ft/i.exec(desc);
  const rangeMatch = /range\s+(\d+)(?:\s*\/\s*(\d+))?\s*ft/i.exec(desc);
  const legCostMatch = /costs\s+(\d+)\s+actions?/i.exec(rawName) ?? /costs\s+(\d+)\s+actions?/i.exec(desc);

  return {
    id,
    name: cleanName,
    kind,
    ...(attackBonus !== undefined ? { toHit: attackBonus } : {}),
    ...(reachMatch ? { reachFt: Number.parseInt(reachMatch[1]!, 10) } : {}),
    ...(rangeMatch ? { rangeNormalFt: Number.parseInt(rangeMatch[1]!, 10) } : {}),
    ...(rangeMatch?.[2] ? { rangeLongFt: Number.parseInt(rangeMatch[2], 10) } : {}),
    ...(damage.length > 0 ? { damage } : {}),
    ...(save ? { save } : {}),
    ...(multiattack ? { multiattack } : {}),
    ...(recharge ? { recharge } : {}),
    ...(usesPerDay ? { usesPerDay } : {}),
    ...(isLegendary ? { legendaryCost: legCostMatch ? Number.parseInt(legCostMatch[1]!, 10) : 1 } : {}),
    description: desc,
  };
}

function normalize5eDatabaseMonsters(rawMonsters: Record<string, unknown>[]): CompendiumEntry[] {
  const entries: CompendiumEntry[] = [];

  for (const m of rawMonsters) {
    const id = String(m.index ?? slugifyCompendiumId(String(m.name ?? 'monster')));
    const name = String(m.name ?? id).trim();
    const size = normalizeSrdSize(m.size);
    const { creatureType, subtype } = normalizeSrdCreatureType(m.type, m.subtype);
    const cr = typeof m.challenge_rating === 'number' ? m.challenge_rating : 0;
    const xp = typeof m.xp === 'number' ? m.xp : xpForCr(cr);

    // AC
    let ac = 10;
    let acNote: string | undefined;
    if (Array.isArray(m.armor_class) && m.armor_class[0] && typeof m.armor_class[0] === 'object') {
      const firstAc = m.armor_class[0] as Record<string, unknown>;
      if (typeof firstAc.value === 'number') ac = firstAc.value;
      if (Array.isArray(firstAc.armor) && firstAc.armor.length > 0) {
        acNote = firstAc.armor
          .map((a) => String((a as Record<string, unknown>).name ?? ''))
          .filter(Boolean)
          .join(', ');
      } else if (typeof firstAc.type === 'string' && firstAc.type !== 'dex') {
        acNote = firstAc.type === 'natural' ? 'natural armor' : firstAc.type;
      }
    } else if (typeof m.armor_class === 'number') {
      ac = m.armor_class;
    }

    const hp = Math.max(1, typeof m.hit_points === 'number' ? m.hit_points : 1);
    const hitDice =
      typeof m.hit_points_roll === 'string' && m.hit_points_roll.trim()
        ? m.hit_points_roll.trim()
        : typeof m.hit_dice === 'string'
          ? m.hit_dice.trim()
          : undefined;

    // Speed
    const rawSpeed = (m.speed && typeof m.speed === 'object' ? m.speed : {}) as Record<string, unknown>;
    const speed: MonsterStatblock['speed'] = {
      walk: parseFeet(rawSpeed.walk) ?? 0,
      ...(parseFeet(rawSpeed.fly) !== undefined ? { fly: parseFeet(rawSpeed.fly) } : {}),
      ...(parseFeet(rawSpeed.swim) !== undefined ? { swim: parseFeet(rawSpeed.swim) } : {}),
      ...(parseFeet(rawSpeed.climb) !== undefined ? { climb: parseFeet(rawSpeed.climb) } : {}),
      ...(parseFeet(rawSpeed.burrow) !== undefined ? { burrow: parseFeet(rawSpeed.burrow) } : {}),
      ...(rawSpeed.hover === true ? { hover: true } : {}),
    };

    const abilities: Record<AbilityKey, number> = {
      STR: typeof m.strength === 'number' ? m.strength : 10,
      DEX: typeof m.dexterity === 'number' ? m.dexterity : 10,
      CON: typeof m.constitution === 'number' ? m.constitution : 10,
      INT: typeof m.intelligence === 'number' ? m.intelligence : 10,
      WIS: typeof m.wisdom === 'number' ? m.wisdom : 10,
      CHA: typeof m.charisma === 'number' ? m.charisma : 10,
    };

    // Proficiencies -> saves & skills
    const saves: Partial<Record<AbilityKey, number>> = {};
    const skills: Partial<Record<SkillKey, number>> = {};
    if (Array.isArray(m.proficiencies)) {
      for (const p of m.proficiencies) {
        if (!p || typeof p !== 'object') continue;
        const pRec = p as Record<string, unknown>;
        const val = typeof pRec.value === 'number' ? pRec.value : undefined;
        const idx = String((pRec.proficiency as Record<string, unknown> | undefined)?.index ?? '').toLowerCase();
        if (val === undefined) continue;
        if (idx.startsWith('saving-throw-')) {
          const ab = ABILITY_MAP[idx.replace('saving-throw-', '')];
          if (ab) saves[ab] = val;
        } else if (idx.startsWith('skill-')) {
          const sk = SKILL_MAP[idx.replace('skill-', '')];
          if (sk) skills[sk] = val;
        }
      }
    }

    // Condition immunities
    const conditionImmunities: ConditionId[] = [];
    if (Array.isArray(m.condition_immunities)) {
      for (const c of m.condition_immunities) {
        const idx = typeof c === 'string' ? c.toLowerCase() : String((c as Record<string, unknown>)?.index ?? '').toLowerCase();
        if (VALID_CONDITIONS.has(idx as ConditionId)) {
          conditionImmunities.push(idx as ConditionId);
        }
      }
    }

    // Senses
    const rawSenses = (m.senses && typeof m.senses === 'object' ? m.senses : {}) as Record<string, unknown>;
    const senses: NonNullable<MonsterStatblock['senses']> = {
      ...(parseFeet(rawSenses.darkvision) !== undefined ? { darkvision: parseFeet(rawSenses.darkvision) } : {}),
      ...(parseFeet(rawSenses.blindsight) !== undefined ? { blindsight: parseFeet(rawSenses.blindsight) } : {}),
      ...(parseFeet(rawSenses.tremorsense) !== undefined ? { tremorsense: parseFeet(rawSenses.tremorsense) } : {}),
      ...(parseFeet(rawSenses.truesight) !== undefined ? { truesight: parseFeet(rawSenses.truesight) } : {}),
      ...(typeof rawSenses.passive_perception === 'number' ? { passivePerception: rawSenses.passive_perception } : {}),
    };

    const languages =
      typeof m.languages === 'string' && m.languages.trim()
        ? m.languages
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    // Special abilities -> traits + spellcasting
    const traits: CombatantTrait[] = [];
    let spellcasting: MonsterStatblock['spellcasting'];
    if (Array.isArray(m.special_abilities)) {
      for (const sa of m.special_abilities) {
        if (!sa || typeof sa !== 'object') continue;
        const saRec = sa as Record<string, unknown>;
        const tName = String(saRec.name ?? 'Trait').trim();
        const tDesc = String(saRec.desc ?? '').trim();
        traits.push({
          id: slugifyCompendiumId(tName, 'trait'),
          name: tName,
          text: tDesc,
        });
        if (saRec.spellcasting && typeof saRec.spellcasting === 'object') {
          const sc = saRec.spellcasting as Record<string, unknown>;
          const abIdx = String((sc.ability as Record<string, unknown> | undefined)?.index ?? 'int').toLowerCase();
          const slots: Record<string, number> = {};
          if (sc.slots && typeof sc.slots === 'object') {
            for (const [k, v] of Object.entries(sc.slots as Record<string, unknown>)) {
              if (typeof v === 'number') slots[k] = v;
            }
          }
          const spells: string[] = Array.isArray(sc.spells)
            ? sc.spells
                .map((sp) => String((sp as Record<string, unknown>).name ?? ''))
                .filter(Boolean)
            : [];
          spellcasting = {
            ability: ABILITY_MAP[abIdx] ?? 'INT',
            saveDc: typeof sc.dc === 'number' ? sc.dc : 13,
            attackBonus: typeof sc.modifier === 'number' ? sc.modifier : 5,
            ...(Object.keys(slots).length > 0 ? { slots } : {}),
            ...(spells.length > 0 ? { spells } : {}),
          };
        }
      }
    }

    const actions: StatblockActionInput[] = Array.isArray(m.actions)
      ? m.actions.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map((a) => parseSrdAction(a, false))
      : [];

    const reactions: StatblockActionInput[] = Array.isArray(m.reactions)
      ? m.reactions.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map((a) => parseSrdAction(a, false))
      : [];

    const legActions: StatblockActionInput[] = Array.isArray(m.legendary_actions)
      ? m.legendary_actions.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map((a) => parseSrdAction(a, true))
      : [];

    const statblock: MonsterStatblock = {
      id,
      name,
      size,
      creatureType,
      ...(subtype ? { subtype } : {}),
      ...(typeof m.alignment === 'string' && m.alignment ? { alignment: m.alignment } : {}),
      source: SRD_SOURCE,
      cr,
      xp,
      ac,
      ...(acNote ? { acNote } : {}),
      hp,
      ...(hitDice ? { hitDice } : {}),
      speed,
      abilities,
      ...(Object.keys(saves).length > 0 ? { saves } : {}),
      ...(Object.keys(skills).length > 0 ? { skills } : {}),
      damageResistances: parseDamageTraitStrings(m.damage_resistances),
      damageImmunities: parseDamageTraitStrings(m.damage_immunities),
      damageVulnerabilities: parseDamageTraitStrings(m.damage_vulnerabilities),
      conditionImmunities,
      ...(Object.keys(senses).length > 0 ? { senses } : {}),
      ...(languages.length > 0 ? { languages } : {}),
      traits,
      actions,
      ...(reactions.length > 0 ? { reactions } : {}),
      ...(legActions.length > 0 ? { legendaryActions: { perRound: 3, actions: legActions } } : {}),
      ...(spellcasting ? { spellcasting } : {}),
    };

    const summary = formatCompendiumSummary({
      kind: 'monster',
      name,
      source: SRD_SOURCE,
      cr,
      creatureType,
      data: statblock as unknown as Record<string, unknown>,
    });

    entries.push({
      id,
      kind: 'monster',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary,
      cr,
      creatureType,
      searchText: [
        name,
        size,
        creatureType,
        subtype ?? '',
        statblock.alignment ?? '',
        ...traits.map((t) => `${t.name} ${t.text}`),
        ...actions.map((a) => `${a.name} ${a.description ?? ''}`),
        ...legActions.map((a) => `${a.name} ${a.description ?? ''}`),
      ]
        .filter(Boolean)
        .join(' '),
      data: statblock as unknown as Record<string, unknown>,
    });
  }

  return entries;
}

function normalize5eDatabaseSpells(rawSpells: Record<string, unknown>[]): CompendiumEntry[] {
  const entries: CompendiumEntry[] = [];

  for (const s of rawSpells) {
    const id = String(s.index ?? slugifyCompendiumId(String(s.name ?? 'spell')));
    const name = String(s.name ?? id).trim();
    const level = typeof s.level === 'number' ? s.level : 0;
    const school = String((s.school as Record<string, unknown> | undefined)?.index ?? 'evocation').toLowerCase();
    const classes = Array.isArray(s.classes)
      ? s.classes.map((c) => String((c as Record<string, unknown>).name ?? '')).filter(Boolean)
      : [];
    const subclasses = Array.isArray(s.subclasses)
      ? s.subclasses.map((c) => String((c as Record<string, unknown>).name ?? '')).filter(Boolean)
      : [];
    const descArr = Array.isArray(s.desc) ? s.desc.map(String) : [];
    const higherArr = Array.isArray(s.higher_level) ? s.higher_level.map(String) : [];

    // Damage block (note: 5e-database can store `damage` as object OR array)
    let damage: CompendiumSpell['damage'];
    const rawDmg = Array.isArray(s.damage) ? s.damage[0] : s.damage;
    if (rawDmg && typeof rawDmg === 'object') {
      const dObj = rawDmg as Record<string, unknown>;
      const dtIdx = (dObj.damage_type as Record<string, unknown> | undefined)?.index;
      const atSlot = dObj.damage_at_slot_level as Record<string, string> | undefined;
      const atChar = dObj.damage_at_character_level as Record<string, string> | undefined;
      const baseDice = atSlot?.[String(level)] ?? atChar?.['1'];
      damage = {
        ...(baseDice ? { dice: baseDice } : {}),
        ...(typeof dtIdx === 'string' ? { type: dtIdx } : {}),
        ...(atSlot ? { atSlotLevel: atSlot } : {}),
        ...(atChar ? { atCharacterLevel: atChar } : {}),
      };
    }

    let save: CompendiumSpell['save'];
    if (s.dc && typeof s.dc === 'object') {
      const dcObj = s.dc as Record<string, unknown>;
      const abIdx = String((dcObj.dc_type as Record<string, unknown> | undefined)?.index ?? '').toLowerCase();
      const ab = ABILITY_MAP[abIdx];
      if (ab) {
        save = {
          ability: ab,
          ...(typeof dcObj.dc_success === 'string' ? { onSuccess: dcObj.dc_success } : {}),
        };
      }
    }

    const aoeRaw = s.area_of_effect as Record<string, unknown> | undefined;
    const areaOfEffect =
      aoeRaw && typeof aoeRaw.type === 'string' && typeof aoeRaw.size === 'number'
        ? { type: aoeRaw.type, size: aoeRaw.size }
        : undefined;

    const spell: CompendiumSpell = {
      id,
      name,
      level,
      school,
      castingTime: String(s.casting_time ?? '1 action'),
      range: String(s.range ?? 'Self'),
      components: Array.isArray(s.components) ? s.components.map(String) : [],
      ...(typeof s.material === 'string' && s.material ? { material: s.material } : {}),
      duration: String(s.duration ?? 'Instantaneous'),
      concentration: s.concentration === true,
      ritual: s.ritual === true,
      classes,
      ...(subclasses.length > 0 ? { subclasses } : {}),
      description: descArr.join('\n\n'),
      ...(higherArr.length > 0 ? { higherLevel: higherArr.join('\n\n') } : {}),
      ...(s.attack_type === 'melee' || s.attack_type === 'ranged' ? { attackType: s.attack_type } : {}),
      ...(save ? { save } : {}),
      ...(damage ? { damage } : {}),
      ...(areaOfEffect ? { areaOfEffect } : {}),
      source: SRD_SOURCE,
    };

    const classTags = normalizeClassTags(classes);
    const summary = formatCompendiumSummary({
      kind: 'spell',
      name,
      source: SRD_SOURCE,
      spellLevel: level,
      school,
      data: spell as unknown as Record<string, unknown>,
    });

    entries.push({
      id,
      kind: 'spell',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary,
      spellLevel: level,
      school,
      classTags,
      searchText: [name, school, ...classes, spell.castingTime, spell.range, spell.description, spell.higherLevel ?? ''].join(' '),
      data: spell as unknown as Record<string, unknown>,
    });
  }

  return entries;
}

function costToGp(cost: unknown): number | undefined {
  if (!cost || typeof cost !== 'object') return undefined;
  const c = cost as Record<string, unknown>;
  const qty = typeof c.quantity === 'number' ? c.quantity : 0;
  const unit = String(c.unit ?? 'gp').toLowerCase();
  const factor = unit === 'pp' ? 10 : unit === 'gp' ? 1 : unit === 'ep' ? 0.5 : unit === 'sp' ? 0.1 : 0.01;
  return Math.round(qty * factor * 100) / 100;
}

function normalize5eDatabaseItems(
  rawEquipment: Record<string, unknown>[],
  rawMagicItems: Record<string, unknown>[],
): CompendiumEntry[] {
  const byId = new Map<string, CompendiumEntry>();

  for (const eq of rawEquipment) {
    const id = String(eq.index ?? slugifyCompendiumId(String(eq.name ?? 'item')));
    const name = String(eq.name ?? id).trim();
    const catIdx = String((eq.equipment_category as Record<string, unknown> | undefined)?.index ?? 'gear');
    const category =
      catIdx === 'weapon'
        ? 'weapon'
        : catIdx === 'armor'
          ? 'armor'
          : catIdx === 'tools'
            ? 'tool'
            : catIdx === 'mounts-and-vehicles'
              ? 'mount'
              : 'gear';

    const dmgObj = eq.damage as Record<string, unknown> | undefined;
    const dmg2Obj = eq.two_handed_damage as Record<string, unknown> | undefined;
    const acObj = eq.armor_class as Record<string, unknown> | undefined;
    const rangeObj = eq.range as Record<string, unknown> | undefined;
    const props = Array.isArray(eq.properties)
      ? eq.properties.map((p) => String((p as Record<string, unknown>).name ?? '')).filter(Boolean)
      : [];
    const descArr = Array.isArray(eq.desc) ? eq.desc.map(String) : [];

    const item: CompendiumItem = {
      id,
      name,
      category,
      rarity: 'mundane',
      ...(costToGp(eq.cost) !== undefined ? { costGp: costToGp(eq.cost) } : {}),
      ...(typeof eq.weight === 'number' ? { weight: eq.weight } : {}),
      ...(typeof eq.category_range === 'string' ? { weaponCategory: eq.category_range } : {}),
      ...(typeof dmgObj?.damage_dice === 'string' ? { damage: dmgObj.damage_dice } : {}),
      ...(typeof (dmgObj?.damage_type as Record<string, unknown> | undefined)?.index === 'string'
        ? { damageType: String((dmgObj?.damage_type as Record<string, unknown>).index) }
        : {}),
      ...(typeof dmg2Obj?.damage_dice === 'string' ? { versatileDamage: dmg2Obj.damage_dice } : {}),
      ...(props.length > 0 ? { properties: props } : {}),
      ...(typeof rangeObj?.normal === 'number'
        ? { range: { normal: rangeObj.normal, ...(typeof rangeObj.long === 'number' ? { long: rangeObj.long } : {}) } }
        : {}),
      ...(typeof eq.armor_category === 'string' ? { armorCategory: eq.armor_category } : {}),
      ...(typeof acObj?.base === 'number' ? { acBase: acObj.base } : {}),
      ...(typeof acObj?.dex_bonus === 'boolean' ? { dexBonus: acObj.dex_bonus } : {}),
      ...(acObj?.max_bonus !== undefined ? { maxDexBonus: typeof acObj.max_bonus === 'number' ? acObj.max_bonus : null } : {}),
      ...(typeof eq.str_minimum === 'number' && eq.str_minimum > 0 ? { strMinimum: eq.str_minimum } : {}),
      ...(eq.stealth_disadvantage === true ? { stealthDisadvantage: true } : {}),
      description:
        descArr.join('\n\n') ||
        [eq.category_range, eq.armor_category ? `${eq.armor_category} armor` : '', props.join(', ')].filter(Boolean).join(' · ') ||
        `${name} (${category}).`,
      source: SRD_SOURCE,
    };

    byId.set(id, {
      id,
      kind: 'item',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary: formatCompendiumSummary({
        kind: 'item',
        name,
        source: SRD_SOURCE,
        rarity: 'mundane',
        data: item as unknown as Record<string, unknown>,
      }),
      rarity: 'mundane',
      searchText: [name, category, item.weaponCategory ?? '', item.armorCategory ?? '', ...props, item.description].join(' '),
      data: item as unknown as Record<string, unknown>,
    });
  }

  for (const mi of rawMagicItems) {
    const baseId = String(mi.index ?? slugifyCompendiumId(String(mi.name ?? 'magic-item')));
    const id = byId.has(baseId) ? `magic-${baseId}` : baseId;
    const name = String(mi.name ?? id).trim();
    const catIdx = String((mi.equipment_category as Record<string, unknown> | undefined)?.index ?? 'wondrous-items');
    const category = catIdx.replace(/-items?$/, '').replace(/s$/, '') || 'wondrous';
    const rawRarity = String((mi.rarity as Record<string, unknown> | undefined)?.name ?? 'uncommon');
    const rarity = normalizeRarity(rawRarity) ?? 'uncommon';
    const descArr = Array.isArray(mi.desc) ? mi.desc.map(String) : [];
    const headerLine = descArr[0] ?? '';
    const attuneMatch = /\(requires attunement([^)]*)\)/i.exec(headerLine);
    const attunement: boolean | string | undefined = attuneMatch
      ? attuneMatch[1]?.trim()
        ? `requires attunement ${attuneMatch[1].trim()}`
        : true
      : undefined;
    const bodyDesc = descArr.length > 1 ? descArr.slice(1).join('\n\n') : descArr.join('\n\n');

    const item: CompendiumItem = {
      id,
      name,
      category,
      rarity,
      ...(attunement !== undefined ? { attunement } : {}),
      description: bodyDesc || headerLine || name,
      source: SRD_SOURCE,
    };

    byId.set(id, {
      id,
      kind: 'item',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary: formatCompendiumSummary({
        kind: 'item',
        name,
        source: SRD_SOURCE,
        rarity,
        data: item as unknown as Record<string, unknown>,
      }),
      rarity,
      searchText: [name, category, rarity, attunement ? 'attunement' : '', headerLine, item.description].join(' '),
      data: item as unknown as Record<string, unknown>,
    });
  }

  return [...byId.values()];
}

function normalize5eDatabaseConditions(rawConditions: Record<string, unknown>[]): CompendiumEntry[] {
  return rawConditions.map((c) => {
    const id = String(c.index ?? slugifyCompendiumId(String(c.name ?? 'condition')));
    const name = String(c.name ?? id).trim();
    const bullets = Array.isArray(c.desc) ? c.desc.map((s) => String(s).replace(/^-\s*/, '').trim()).filter(Boolean) : [];
    const description = bullets.join(' ');
    const data: CompendiumCondition = { id, name, description, bullets, source: SRD_SOURCE };
    return {
      id,
      kind: 'condition',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary: formatCompendiumSummary({ kind: 'condition', name, source: SRD_SOURCE, data: data as unknown as Record<string, unknown> }),
      searchText: `${name} condition ${description}`,
      data: data as unknown as Record<string, unknown>,
    };
  });
}

function normalize5eDatabaseRules(
  rawRules: Record<string, unknown>[],
  rawSections: Record<string, unknown>[],
): CompendiumEntry[] {
  const entries: CompendiumEntry[] = [];
  const sectionToParent = new Map<string, string>();

  for (const r of rawRules) {
    const id = `rule-${String(r.index ?? slugifyCompendiumId(String(r.name ?? 'rule')))}`;
    const name = String(r.name ?? id).trim();
    const subsections = Array.isArray(r.subsections)
      ? r.subsections.map((s) => {
          const sRec = s as Record<string, unknown>;
          const sIdx = String(sRec.index ?? '');
          if (sIdx) sectionToParent.set(sIdx, name);
          return String(sRec.name ?? sIdx);
        })
      : [];
    const description = String(r.desc ?? '').replace(/^#+\s*/gm, '').trim();
    const data: CompendiumRule = { id, name, category: 'SRD Rule', description, subsections, source: SRD_SOURCE };
    entries.push({
      id,
      kind: 'rule',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary: formatCompendiumSummary({ kind: 'rule', name, source: SRD_SOURCE, data: data as unknown as Record<string, unknown> }),
      searchText: `${name} rule ${subsections.join(' ')} ${description}`,
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const sec of rawSections) {
    const rawIdx = String(sec.index ?? slugifyCompendiumId(String(sec.name ?? 'rule-section')));
    const id = `section-${rawIdx}`;
    const name = String(sec.name ?? id).trim();
    const parentRule = sectionToParent.get(rawIdx);
    const description = String(sec.desc ?? '').replace(/^#+\s*/gm, '').trim();
    const data: CompendiumRule = {
      id,
      name,
      category: parentRule ?? 'SRD Rule Section',
      ...(parentRule ? { parentRule } : {}),
      description,
      source: SRD_SOURCE,
    };
    entries.push({
      id,
      kind: 'rule',
      packId: SRD_PACK_ID,
      name,
      source: SRD_SOURCE,
      summary: formatCompendiumSummary({ kind: 'rule', name, source: SRD_SOURCE, data: data as unknown as Record<string, unknown> }),
      searchText: `${name} ${parentRule ?? ''} ${description}`,
      data: data as unknown as Record<string, unknown>,
    });
  }

  return entries;
}

// -----------------------------------------------------------------------------
// Open5e Live API Mode (with Clean Offline Handling)
// -----------------------------------------------------------------------------

async function fetchOpen5ePaginated(endpoint: string): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let nextUrl: string | null = `https://api.open5e.com/v1/${endpoint}/?document__slug=wotc-srd&limit=100`;
  while (nextUrl) {
    const res = await fetch(nextUrl, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
      throw new Error(`Open5e HTTP ${res.status} for ${nextUrl}`);
    }
    const page = (await res.json()) as { results?: Record<string, unknown>[]; next?: string | null };
    if (Array.isArray(page.results)) results.push(...page.results);
    nextUrl = page.next ?? null;
  }
  return results;
}

async function syncFromOpen5e(outDir: string): Promise<void> {
  try {
    console.log('Fetching SRD 5.1 datasets from Open5e API (wotc-srd)...');
    const [rawMonsters, rawSpells, rawMagicItems, rawConditions] = await Promise.all([
      fetchOpen5ePaginated('monsters'),
      fetchOpen5ePaginated('spells'),
      fetchOpen5ePaginated('magicitems'),
      fetchOpen5ePaginated('conditions'),
    ]);

    const monsters: CompendiumEntry[] = rawMonsters.map((m) => {
      const id = String(m.slug ?? slugifyCompendiumId(String(m.name ?? 'monster')));
      const name = String(m.name ?? id);
      const cr = typeof m.cr === 'number' ? m.cr : Number(m.challenge_rating ?? 0) || 0;
      const creatureType = String(m.type ?? 'monstrosity').toLowerCase();
      const speedRaw = (m.speed && typeof m.speed === 'object' ? m.speed : {}) as Record<string, unknown>;
      const statblock: MonsterStatblock = {
        id,
        name,
        size: normalizeSrdSize(m.size),
        creatureType,
        ...(typeof m.subtype === 'string' && m.subtype ? { subtype: m.subtype } : {}),
        source: SRD_SOURCE,
        cr,
        xp: xpForCr(cr),
        ac: typeof m.armor_class === 'number' ? m.armor_class : 10,
        ...(typeof m.armor_desc === 'string' && m.armor_desc ? { acNote: m.armor_desc } : {}),
        hp: Math.max(1, typeof m.hit_points === 'number' ? m.hit_points : 1),
        ...(typeof m.hit_dice === 'string' ? { hitDice: m.hit_dice } : {}),
        speed: {
          walk: typeof speedRaw.walk === 'number' ? speedRaw.walk : 30,
          ...(typeof speedRaw.fly === 'number' ? { fly: speedRaw.fly } : {}),
          ...(typeof speedRaw.swim === 'number' ? { swim: speedRaw.swim } : {}),
          ...(typeof speedRaw.climb === 'number' ? { climb: speedRaw.climb } : {}),
          ...(typeof speedRaw.burrow === 'number' ? { burrow: speedRaw.burrow } : {}),
        },
        abilities: {
          STR: Number(m.strength ?? 10),
          DEX: Number(m.dexterity ?? 10),
          CON: Number(m.constitution ?? 10),
          INT: Number(m.intelligence ?? 10),
          WIS: Number(m.wisdom ?? 10),
          CHA: Number(m.charisma ?? 10),
        },
        traits: Array.isArray(m.special_abilities)
          ? m.special_abilities.map((t) => {
              const rec = t as Record<string, unknown>;
              return { id: slugifyCompendiumId(String(rec.name ?? 'trait')), name: String(rec.name ?? 'Trait'), text: String(rec.desc ?? '') };
            })
          : [],
        actions: Array.isArray(m.actions)
          ? m.actions.map((a) => parseSrdAction(a as Record<string, unknown>, false))
          : [],
      };
      return {
        id,
        kind: 'monster',
        packId: SRD_PACK_ID,
        name,
        source: SRD_SOURCE,
        summary: formatCompendiumSummary({ kind: 'monster', name, source: SRD_SOURCE, cr, creatureType, data: statblock as unknown as Record<string, unknown> }),
        cr,
        creatureType,
        searchText: `${name} ${creatureType} ${statblock.traits?.map((t) => t.name).join(' ') ?? ''}`,
        data: statblock as unknown as Record<string, unknown>,
      };
    });

    const spells: CompendiumEntry[] = rawSpells.map((s) => {
      const id = String(s.slug ?? slugifyCompendiumId(String(s.name ?? 'spell')));
      const name = String(s.name ?? id);
      const level = typeof s.level_int === 'number' ? s.level_int : 0;
      const school = String(s.school ?? 'evocation').toLowerCase();
      const classes = String(s.dnd_class ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      const spell: CompendiumSpell = {
        id,
        name,
        level,
        school,
        castingTime: String(s.casting_time ?? '1 action'),
        range: String(s.range ?? 'Self'),
        components: String(s.components ?? '')
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        ...(typeof s.material === 'string' && s.material ? { material: s.material } : {}),
        duration: String(s.duration ?? 'Instantaneous'),
        concentration: String(s.concentration ?? '').toLowerCase() === 'yes',
        ritual: String(s.ritual ?? '').toLowerCase() === 'yes',
        classes,
        description: String(s.desc ?? ''),
        ...(typeof s.higher_level === 'string' && s.higher_level ? { higherLevel: s.higher_level } : {}),
        source: SRD_SOURCE,
      };
      return {
        id,
        kind: 'spell',
        packId: SRD_PACK_ID,
        name,
        source: SRD_SOURCE,
        summary: formatCompendiumSummary({ kind: 'spell', name, source: SRD_SOURCE, spellLevel: level, school, data: spell as unknown as Record<string, unknown> }),
        spellLevel: level,
        school,
        classTags: normalizeClassTags(classes),
        searchText: `${name} ${school} ${classes.join(' ')} ${spell.description}`,
        data: spell as unknown as Record<string, unknown>,
      };
    });

    const items: CompendiumEntry[] = rawMagicItems.map((mi) => {
      const id = String(mi.slug ?? slugifyCompendiumId(String(mi.name ?? 'item')));
      const name = String(mi.name ?? id);
      const rarity = normalizeRarity(String(mi.rarity ?? 'uncommon')) ?? 'uncommon';
      const item: CompendiumItem = {
        id,
        name,
        category: String(mi.type ?? 'wondrous').toLowerCase(),
        rarity,
        ...(mi.requires_attunement ? { attunement: String(mi.requires_attunement) } : {}),
        description: String(mi.desc ?? ''),
        source: SRD_SOURCE,
      };
      return {
        id,
        kind: 'item',
        packId: SRD_PACK_ID,
        name,
        source: SRD_SOURCE,
        summary: formatCompendiumSummary({ kind: 'item', name, source: SRD_SOURCE, rarity, data: item as unknown as Record<string, unknown> }),
        rarity,
        searchText: `${name} ${rarity} ${item.description}`,
        data: item as unknown as Record<string, unknown>,
      };
    });

    const conditions: CompendiumEntry[] = rawConditions.map((c) => {
      const id = String(c.slug ?? slugifyCompendiumId(String(c.name ?? 'condition')));
      const name = String(c.name ?? id);
      const cond: CompendiumCondition = { id, name, description: String(c.desc ?? ''), source: SRD_SOURCE };
      return {
        id,
        kind: 'condition',
        packId: SRD_PACK_ID,
        name,
        source: SRD_SOURCE,
        summary: formatCompendiumSummary({ kind: 'condition', name, source: SRD_SOURCE, data: cond as unknown as Record<string, unknown> }),
        searchText: `${name} ${cond.description}`,
        data: cond as unknown as Record<string, unknown>,
      };
    });

    mkdirSync(outDir, { recursive: true });
    writeFileSync(resolve(outDir, 'srd51-monsters.json'), JSON.stringify(monsters));
    writeFileSync(resolve(outDir, 'srd51-spells.json'), JSON.stringify(spells));
    writeFileSync(resolve(outDir, 'srd51-items.json'), JSON.stringify(items));
    writeFileSync(resolve(outDir, 'srd51-conditions.json'), JSON.stringify(conditions));
    console.log(`Synced Open5e SRD 5.1 -> ${outDir}: ${monsters.length} monsters, ${spells.length} spells, ${items.length} items, ${conditions.length} conditions.`);
  } catch (err) {
    console.error(`[sync-open5e] Open5e API unavailable (${err instanceof Error ? err.message : String(err)}).`);
    console.error('Hint: Use --from-5e-database <dir> with a local 5e-bits/5e-database checkout for offline sync.');
    process.exitCode = 1;
  }
}

function syncFrom5eDatabase(dbDir: string, outDir: string): void {
  const enDir = resolve(dbDir, 'src/2014/en');
  const readJson = (file: string): Record<string, unknown>[] =>
    JSON.parse(readFileSync(resolve(enDir, file), 'utf8')) as Record<string, unknown>[];

  const monsters = normalize5eDatabaseMonsters(readJson('5e-SRD-Monsters.json'));
  const spells = normalize5eDatabaseSpells(readJson('5e-SRD-Spells.json'));
  const items = normalize5eDatabaseItems(readJson('5e-SRD-Equipment.json'), readJson('5e-SRD-Magic-Items.json'));
  const conditions = normalize5eDatabaseConditions(readJson('5e-SRD-Conditions.json'));
  const rules = normalize5eDatabaseRules(readJson('5e-SRD-Rules.json'), readJson('5e-SRD-Rule-Sections.json'));

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'srd51-monsters.json'), JSON.stringify(monsters));
  writeFileSync(resolve(outDir, 'srd51-spells.json'), JSON.stringify(spells));
  writeFileSync(resolve(outDir, 'srd51-items.json'), JSON.stringify(items));
  writeFileSync(resolve(outDir, 'srd51-conditions.json'), JSON.stringify(conditions));
  writeFileSync(resolve(outDir, 'srd51-rules.json'), JSON.stringify(rules));

  console.log(
    `Generated SRD 5.1 Core Pack in ${outDir}:\n` +
      `  - monsters:   ${monsters.length}\n` +
      `  - spells:     ${spells.length}\n` +
      `  - items:      ${items.length}\n` +
      `  - conditions: ${conditions.length}\n` +
      `  - rules:      ${rules.length}\n` +
      `  - TOTAL:      ${monsters.length + spells.length + items.length + conditions.length + rules.length}`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const defaultOutDir = resolve(scriptDir, '../../packages/compendium/data');

  let fromDbDir: string | null = null;
  let fromOpen5e = false;
  let outDir = defaultOutDir;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--from-5e-database' && args[i + 1]) {
      fromDbDir = args[++i]!;
    } else if (arg === '--from-open5e') {
      fromOpen5e = true;
    } else if (arg === '--out' && args[i + 1]) {
      outDir = resolve(args[++i]!);
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage:\n' +
          '  tsx scripts/compendium/sync-open5e.ts --from-5e-database <dir> [--out <dir>]\n' +
          '  tsx scripts/compendium/sync-open5e.ts --from-open5e [--out <dir>]',
      );
      return;
    }
  }

  if (fromDbDir) {
    syncFrom5eDatabase(fromDbDir, outDir);
  } else if (fromOpen5e) {
    await syncFromOpen5e(outDir);
  } else {
    console.error('Error: specify either --from-5e-database <dir> or --from-open5e');
    process.exitCode = 1;
  }
}

void main();
