/**
 * Programmatic 18-Book 2014–2023 Built-In Player Options Indexer.
 *
 * Indexes the already-salvaged catalogs in `@chadwick/core` programmatically —
 * ZERO hand-typed duplicate catalogs!
 */
import {
  ARTIFICER_INFUSIONS,
  BACKGROUND_CATALOG,
  CLASS_BUILD_RULES,
  CLASS_CATALOG,
  CLASS_CASTER_KIND,
  CLASS_ROADMAP_FEATURES,
  CONDITION_ROWS,
  ELDRITCH_INVOCATIONS,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  RACE_CATALOG,
  SELF_STATE_ROWS,
  SHOP_CATALOG,
  SRD_SKILLS,
  SUBCLASS_CATALOG,
  TARGET_STATE_ROWS,
} from '@chadwick/core';
import { formatCompendiumSummary } from '../search/summary';
import {
  normalizeClassTags,
  normalizeRarity,
  slugifyCompendiumId,
} from '../types';
import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumClassOption,
  CompendiumCondition,
  CompendiumEntry,
  CompendiumFeat,
  CompendiumItem,
  CompendiumPackBundle,
  CompendiumRace,
  CompendiumRule,
  CompendiumSpell,
  CompendiumSubclass,
} from '../types';

export const BUILTIN_PLAYER_OPTIONS_PACK_ID = 'builtin-18book-5e' as const;
export const BUILTIN_PLAYER_OPTIONS_PACK_VERSION = '2.0.0' as const;

/**
 * Builds the complete 18-book 2014–2023 Player Options `CompendiumPackBundle`
 * programmatically from `@chadwick/core` catalogs.
 */
export function buildBuiltinPlayerOptionsPack(): CompendiumPackBundle {
  const packId = BUILTIN_PLAYER_OPTIONS_PACK_ID;
  const entries: CompendiumEntry[] = [];

  // 1. Classes (13 official 2014–2023 classes with Lv 1–20 roadmaps)
  for (const cls of CLASS_CATALOG) {
    const rule = CLASS_BUILD_RULES[cls.name];
    const roadmap = CLASS_ROADMAP_FEATURES[cls.id] ?? CLASS_ROADMAP_FEATURES[cls.name] ?? [];
    const data: CompendiumClass = {
      id: cls.id,
      name: cls.name,
      hitDie: cls.hitDie,
      saves: [...cls.saves],
      ...(rule?.primaryStats ? { primaryStats: [...rule.primaryStats] } : {}),
      casterKind: CLASS_CASTER_KIND[cls.id] ?? 'none',
      ...(rule?.subclassLevel !== undefined ? { subclassLevel: rule.subclassLevel } : {}),
      ...(rule?.subclassTitle ? { subclassTitle: rule.subclassTitle } : {}),
      ...(rule?.armorProfs ? { armorProfs: [...rule.armorProfs] } : {}),
      ...(rule?.weaponProfs ? { weaponProfs: [...rule.weaponProfs] } : {}),
      ...(rule?.toolProfs ? { toolProfs: [...rule.toolProfs] } : {}),
      ...(rule?.skillCount !== undefined ? { skillCount: rule.skillCount } : {}),
      ...(rule?.allowedSkills ? { allowedSkills: [...rule.allowedSkills] } : {}),
      ...(rule?.asiLevels ? { asiLevels: [...rule.asiLevels] } : {}),
      ...(rule?.startingGoldFormula ? { startingGoldFormula: rule.startingGoldFormula } : {}),
      features: roadmap.map((m) => ({ level: m.level, name: m.name, summary: m.brief })),
      source: cls.id === 'artificer' ? 'TCoE' : 'PHB',
    };
    const source = data.source ?? 'PHB';
    const summary = formatCompendiumSummary({
      kind: 'class',
      name: data.name,
      source,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: cls.id,
      kind: 'class',
      packId,
      name: cls.name,
      source,
      summary,
      classTags: [cls.id.toLowerCase()],
      searchText: [
        cls.name,
        `d${cls.hitDie}`,
        ...cls.saves,
        rule?.subclassTitle ?? '',
        ...roadmap.map((m) => `${m.name} ${m.brief}`),
      ].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 2. Subclasses (124+ official 2014–2023 subclasses across 13 classes)
  for (const [className, subclasses] of Object.entries(SUBCLASS_CATALOG)) {
    const classId = slugifyCompendiumId(className, 'class');
    for (const sub of subclasses) {
      const id = `${classId}-${slugifyCompendiumId(sub.name, 'subclass')}`;
      const data: CompendiumSubclass = {
        id,
        name: sub.name,
        className,
        classId,
        brief: sub.brief,
        source: sub.book,
      };
      const summary = formatCompendiumSummary({
        kind: 'subclass',
        name: data.name,
        source: sub.book,
        data: data as unknown as Record<string, unknown>,
      });
      entries.push({
        id,
        kind: 'subclass',
        packId,
        name: sub.name,
        source: sub.book,
        summary,
        classTags: normalizeClassTags([className, classId]),
        searchText: `${sub.name} ${className} ${sub.book} ${sub.brief}`,
        data: data as unknown as Record<string, unknown>,
      });
    }
  }

  // 3. Races / Species (52 official 2014–2023 races & lineages)
  for (const race of RACE_CATALOG) {
    const data: CompendiumRace = {
      id: race.id,
      name: race.name,
      walkSpeed: race.walkSpeed,
      ...(race.flySpeed !== undefined ? { flySpeed: race.flySpeed } : {}),
      ...(race.swimSpeed !== undefined ? { swimSpeed: race.swimSpeed } : {}),
      ...(race.climbSpeed !== undefined ? { climbSpeed: race.climbSpeed } : {}),
      ...(race.darkvision !== undefined ? { darkvision: race.darkvision } : {}),
      ...(race.resistances ? { resistances: [...race.resistances] } : {}),
      languages: [...race.languages],
      traits: [...race.traits],
      ...(race.grantsBonusFeat ? { grantsBonusFeat: true } : {}),
      ...(race.flexibleByDefault ? { flexibleByDefault: true } : {}),
      source: race.book,
    };
    const summary = formatCompendiumSummary({
      kind: 'race',
      name: race.name,
      source: race.book,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: race.id,
      kind: 'race',
      packId,
      name: race.name,
      source: race.book,
      summary,
      searchText: [race.name, race.book, ...race.languages, ...(race.resistances ?? []), ...race.traits].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 4. Backgrounds (34 official 2014–2023 backgrounds)
  for (const bg of BACKGROUND_CATALOG) {
    const data: CompendiumBackground = {
      id: bg.id,
      name: bg.name,
      skills: [...bg.skills],
      ...(bg.tools ? { tools: [...bg.tools] } : {}),
      ...(bg.extraLanguages !== undefined ? { extraLanguages: bg.extraLanguages } : {}),
      ...(bg.startingGoldGp !== undefined ? { startingGoldGp: bg.startingGoldGp } : {}),
      ...(bg.grantsOriginFeat ? { grantsOriginFeat: [...bg.grantsOriginFeat] } : {}),
      brief: bg.brief,
      source: bg.book,
    };
    const summary = formatCompendiumSummary({
      kind: 'background',
      name: bg.name,
      source: bg.book,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: bg.id,
      kind: 'background',
      packId,
      name: bg.name,
      source: bg.book,
      summary,
      searchText: [bg.name, bg.book, ...bg.skills, ...(bg.tools ?? []), bg.brief].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 5. Feats (48+ official 2014–2023 feats)
  for (const feat of FEAT_CATALOG) {
    const data: CompendiumFeat = {
      id: feat.id,
      name: feat.name,
      brief: feat.brief,
      ...(feat.asiChoices ? { asiChoices: [...feat.asiChoices] } : {}),
      ...(feat.grantsSpells ? { grantsSpells: [...feat.grantsSpells] } : {}),
      ...(feat.effects ? { effects: [...feat.effects] } : {}),
      source: feat.book,
    };
    const summary = formatCompendiumSummary({
      kind: 'feat',
      name: feat.name,
      source: feat.book,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: feat.id,
      kind: 'feat',
      packId,
      name: feat.name,
      source: feat.book,
      summary,
      searchText: [feat.name, feat.book, ...(feat.asiChoices ?? []), ...(feat.grantsSpells ?? []), feat.brief].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 6. Expanded Multi-Book Spells (116+ iconic Lv 0–9 spells)
  for (const spell of EXPANDED_SPELLS) {
    const castingTime =
      spell.castingTime === 'action'
        ? '1 action'
        : spell.castingTime === 'bonus'
          ? '1 bonus action'
          : spell.castingTime === 'reaction'
            ? '1 reaction'
            : '1 minute+';
    const classTags = normalizeClassTags(spell.classes);
    const data: CompendiumSpell = {
      id: spell.id,
      name: spell.name,
      level: spell.level,
      school: spell.school,
      castingTime,
      range: spell.attack?.range ?? 'Self',
      components: ['V', 'S'],
      duration: spell.concentration ? 'Concentration' : 'Instantaneous',
      concentration: spell.concentration,
      ritual: false,
      classes: [...spell.classes],
      description: spell.brief,
      ...(spell.attack?.kind === 'melee' || spell.attack?.kind === 'ranged' ? { attackType: spell.attack.kind } : {}),
      ...(spell.attack?.saveAbility ? { save: { ability: spell.attack.saveAbility } } : {}),
      ...(spell.attack ? { damage: { dice: spell.attack.damage, type: spell.attack.damageType } } : {}),
      source: spell.book,
    };
    const summary = formatCompendiumSummary({
      kind: 'spell',
      name: spell.name,
      source: spell.book,
      spellLevel: spell.level,
      school: spell.school,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: spell.id,
      kind: 'spell',
      packId,
      name: spell.name,
      source: spell.book,
      summary,
      spellLevel: spell.level,
      school: spell.school.toLowerCase(),
      classTags,
      searchText: [spell.name, spell.school, spell.book, ...spell.classes, spell.brief].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 7. Fighting Styles, Eldritch Invocations, Metamagic Options, Artificer Infusions
  const optionGroups: Array<{
    kind: 'fighting_style' | 'invocation' | 'metamagic' | 'infusion';
    className: string;
    classTags: string[];
    options: readonly (typeof FIGHTING_STYLES)[number][];
  }> = [
    { kind: 'fighting_style', className: 'Fighter', classTags: ['fighter', 'paladin', 'ranger'], options: FIGHTING_STYLES },
    { kind: 'invocation', className: 'Warlock', classTags: ['warlock'], options: ELDRITCH_INVOCATIONS },
    { kind: 'metamagic', className: 'Sorcerer', classTags: ['sorcerer'], options: METAMAGIC_OPTIONS },
    { kind: 'infusion', className: 'Artificer', classTags: ['artificer'], options: ARTIFICER_INFUSIONS },
  ];

  for (const group of optionGroups) {
    for (const opt of group.options) {
      const data: CompendiumClassOption = {
        id: opt.id,
        name: opt.name,
        optionKind: group.kind,
        className: group.className,
        ...(opt.minLevel !== undefined ? { minLevel: opt.minLevel } : {}),
        ...(opt.reqPact ? { reqPact: opt.reqPact } : {}),
        brief: opt.brief,
        ...(opt.effects ? { effects: [...opt.effects] } : {}),
        source: opt.book,
      };
      const summary = formatCompendiumSummary({
        kind: group.kind,
        name: opt.name,
        source: opt.book,
        data: data as unknown as Record<string, unknown>,
      });
      entries.push({
        id: opt.id,
        kind: group.kind,
        packId,
        name: opt.name,
        source: opt.book,
        summary,
        classTags: group.classTags,
        searchText: [opt.name, group.className, opt.book, opt.brief].join(' '),
        data: data as unknown as Record<string, unknown>,
      });
    }
  }

  // 8. Pact Boons -> indexed as Warlock rules
  for (const boon of PACT_BOONS) {
    const data: CompendiumRule = {
      id: boon.id,
      name: boon.name,
      category: 'Warlock Pact Boon',
      description: boon.brief,
      source: boon.book,
    };
    const summary = formatCompendiumSummary({
      kind: 'rule',
      name: boon.name,
      source: boon.book,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: boon.id,
      kind: 'rule',
      packId,
      name: boon.name,
      source: boon.book,
      summary,
      classTags: ['warlock'],
      searchText: `${boon.name} warlock pact boon ${boon.book} ${boon.brief}`,
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 9. Built-In Shop Equipment & Iconic Magic Items
  for (const item of SHOP_CATALOG) {
    const rarity = normalizeRarity(item.rarity) ?? 'mundane';
    const data: CompendiumItem = {
      id: item.id,
      name: item.name,
      category: item.category,
      rarity,
      ...(item.attunement ? { attunement: true } : {}),
      costGp: item.costGp,
      weight: item.weight,
      description: item.brief,
      ...(item.effects ? { effects: [...item.effects] } : {}),
      source: item.book,
    };
    const summary = formatCompendiumSummary({
      kind: 'item',
      name: item.name,
      source: item.book,
      rarity,
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: item.id,
      kind: 'item',
      packId,
      name: item.name,
      source: item.book,
      summary,
      rarity,
      searchText: [item.name, item.category, rarity, item.book, item.brief].join(' '),
      data: data as unknown as Record<string, unknown>,
    });
  }

  // 10. Rules Glossary: Conditions, Combat States, Skills
  for (const cond of CONDITION_ROWS) {
    const data: CompendiumCondition = {
      id: cond.id,
      name: cond.label,
      description: cond.text,
      source: 'PHB',
    };
    const summary = formatCompendiumSummary({
      kind: 'condition',
      name: cond.label,
      source: 'PHB',
      data: data as unknown as Record<string, unknown>,
    });
    entries.push({
      id: cond.id,
      kind: 'condition',
      packId,
      name: cond.label,
      source: 'PHB',
      summary,
      searchText: `${cond.label} condition ${cond.text}`,
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const st of [...SELF_STATE_ROWS, ...TARGET_STATE_ROWS]) {
    const id = `state-${st.id}`;
    const data: CompendiumRule = {
      id,
      name: st.label,
      category: 'Combat State',
      description: st.text,
      source: 'PHB',
    };
    entries.push({
      id,
      kind: 'rule',
      packId,
      name: st.label,
      source: 'PHB',
      summary: formatCompendiumSummary({
        kind: 'rule',
        name: st.label,
        source: 'PHB',
        data: data as unknown as Record<string, unknown>,
      }),
      searchText: `${st.label} combat state ${st.text}`,
      data: data as unknown as Record<string, unknown>,
    });
  }

  for (const sk of SRD_SKILLS) {
    const id = `skill-${sk.key}`;
    const data: CompendiumRule = {
      id,
      name: `${sk.name} (${sk.ability})`,
      category: 'Skill',
      description: sk.guide,
      source: 'PHB',
    };
    entries.push({
      id,
      kind: 'rule',
      packId,
      name: data.name,
      source: 'PHB',
      summary: formatCompendiumSummary({
        kind: 'rule',
        name: data.name,
        source: 'PHB',
        data: data as unknown as Record<string, unknown>,
      }),
      searchText: `${sk.name} ${sk.ability} skill ${sk.guide}`,
      data: data as unknown as Record<string, unknown>,
    });
  }

  return {
    pack: {
      id: packId,
      name: '5e 18-Book Player Options (2014–2023)',
      sourceFormat: 'builtin',
      campaignId: null,
      version: BUILTIN_PLAYER_OPTIONS_PACK_VERSION,
      entryCount: entries.length,
      importedAt: Date.now(),
    },
    entries,
  };
}
