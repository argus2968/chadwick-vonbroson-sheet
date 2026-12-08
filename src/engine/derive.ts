/**
 * derive(character): every number the screens show that is not stored, each with the parts it
 * is made of. A port of the old sheet's `computeDerived` (legacy/index.html 1569-1707) plus the
 * totals its renderers computed inline (saves 3047, skills 3071, attacks 3104, tools 2856).
 *
 * Pure. The character is read, never changed. Rules that belong to one named thing come from the
 * registry (src/engine/derive/registry.ts) by `special` key, `builtin` key or id; rule choices
 * that differ from strict 2014 rules come from src/engine/rulings.ts.
 */
import {
  ABILITIES,
  ABILITY_KEYS,
  CONCENTRATION_OPTIONS,
  CONDITIONS,
  SELF_STATES,
  SKILLS,
  TARGET_STATES,
  toolAbility,
} from '../model/catalog/rules';
import {
  attunedItems,
  coinCount,
  coinWeightLb,
  coinsTotalGp,
  containerContentsLb,
  isHeld,
  isOnPerson,
  storedSpellLevels,
} from '../model/inventory';
import type { AbilityKey, Character, HitDieSize, ProfRank, SkillKey, Spell } from '../model/types';
import { deriveAttack, sum } from './derive/attacks';
import { buildFacts, effectsOf, has, itemIsActive, speedWhenHolds } from './derive/facts';
import type { Facts } from './derive/facts';
import {
  ATTUNEMENT_LIMIT,
  CONCENTRATION_RULES,
  DEFAULT_SPELLCASTING_ABILITY,
  DEFAULT_WALK_SPEED,
  EXHAUSTION,
  PETRIFIED_WEIGHT_FACTOR,
  SPECIAL_RULES,
  TIMED_EFFECT_RULES,
} from './derive/registry';
import { signed } from './dice';
import { evaluateRollWith, saveAutoFailWith } from './rollmods';
import { rulingsOf } from './rulings';
import type { Rulings } from './rulings';
import type { Derive, Derived, DerivedResource, DerivedSave, DerivedSkill, DerivedTool, Part, RollVerdict, Total } from './types';

const ABILITY_NAME = Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])) as Record<AbilityKey, string>;

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

function abilityPart(f: Facts, ability: AbilityKey): Part {
  return { label: ABILITY_NAME[ability], value: f.mods[ability], sourceKind: 'ability', key: 'ability' };
}

function proficiencyPart(f: Facts, rank: ProfRank): Part[] {
  if (rank <= 0) return [];
  return [{ label: rank >= 2 ? 'Expertise' : 'Proficiency', value: rank * f.pb, sourceKind: 'proficiency', key: 'proficiency' }];
}

/** Bonuses to every ability check: skills, tools, initiative (the old sheet's "stone"). */
function checkBonusParts(f: Facts): Part[] {
  return effectsOf(f, 'check.bonus').map(({ effect, owner }) => ({
    label: owner.name,
    value: effect.value,
    sourceId: owner.id,
    sourceKind: owner.kind,
    key: 'check-bonus',
  }));
}

function saveBonusParts(f: Facts, ability: AbilityKey | 'death'): Part[] {
  return effectsOf(f, 'save.bonus')
    .filter(({ effect }) => (ability === 'death' ? effect.deathSaves : !effect.saves || effect.saves.includes(ability)))
    .map(({ effect, owner }) => ({
      label: owner.name,
      value: effect.value,
      sourceId: owner.id,
      sourceKind: owner.kind,
      key: 'save-bonus',
    }));
}

// --- armor class --------------------------------------------------------------------------------

function deriveAc(f: Facts): Derived['ac'] {
  const c = f.character;
  const shieldItem = c.items.find((i) => i.kind === 'shield' && isHeld(i)) ?? c.items.find((i) => i.kind === 'shield') ?? null;
  const shieldHeld = !!shieldItem && isHeld(shieldItem) && itemIsActive(shieldItem);

  const armorEffect = f.armorItem?.effects.find((e) => e.type === 'ac.base');
  let base: Extract<import('../model/types').Effect, { type: 'ac.base' }> | null = null;
  let baseOwner: { id: string; name: string } | null = null;
  let baseFromItem = false;

  if (armorEffect && armorEffect.type === 'ac.base') {
    base = armorEffect;
    baseOwner = f.armorItem;
    baseFromItem = true;
  } else {
    // PHB p. 14: when unarmored, choose the highest eligible AC calculation (Unarmored Defense, Draconic Resilience, Natural Armor, etc.)
    const candidates = effectsOf(f, 'ac.base').filter(
      (e) => e.owner.kind === 'feature' && (e.effect.allowsShield !== false || !shieldHeld),
    );
    let bestScore = 10 + f.mods.DEX;
    for (const cand of candidates) {
      const eff = cand.effect;
      const dexPart = eff.dexCap != null ? Math.min(f.mods.DEX, eff.dexCap) : f.mods.DEX;
      const extraPart = eff.ability ? f.mods[eff.ability] : 0;
      const score = eff.base + dexPart + extraPart;
      if (score >= bestScore) {
        bestScore = score;
        base = eff;
        baseOwner = cand.owner.feature ?? null;
      }
    }
  }

  const armorBase = base ? base.base : 10;
  const effectiveDexCap =
    base && base.dexCap === 2 && baseFromItem && has(f, 'medium-armor-master') ? 3 : (base?.dexCap ?? null);
  const armorDex = effectiveDexCap != null ? Math.min(f.mods.DEX, effectiveDexCap) : f.mods.DEX;
  const extraAbility = base?.ability ?? null;
  const extraAbilityVal = extraAbility ? f.mods[extraAbility] : 0;

  const shield: Part[] = [];
  const gift: Part[] = [];
  const style: Part[] = [];
  const feature: Part[] = [];
  const gear: Part[] = [];
  for (const { effect, owner } of effectsOf(f, 'ac.bonus')) {
    const part: Part = { label: owner.name, value: effect.value, sourceId: owner.id, sourceKind: owner.kind };
    if (owner.item) (owner.item.kind === 'shield' ? shield : gear).push({ ...part, key: owner.item.kind === 'shield' ? 'shield' : 'gear' });
    else if (owner.specials.includes('defense-style')) style.push({ ...part, key: 'style' });
    else if (owner.feature?.source.kind === 'gift') gift.push({ ...part, key: 'gift' });
    else feature.push({ ...part, key: 'feature' });
  }
  const cover = c.combat.cover;
  const misc = c.settings.manual.acMisc;
  // named modifiers the player added by hand: each is its own line of the breakdown
  const named: Part[] = (c.settings.manual.acModifiers ?? [])
    .filter((m) => m.value !== 0)
    .map((m) => ({ label: m.label.trim() || 'Modifier', value: m.value, sourceId: m.id, sourceKind: 'manual' as const, key: 'manual' }));

  const baseParts: Part[] = [
    {
      label: baseOwner?.name ?? 'Unarmored',
      value: armorBase,
      key: 'armor',
      ...(baseOwner ? { sourceId: baseOwner.id, sourceKind: baseFromItem ? ('item' as const) : ('feature' as const) } : { sourceKind: 'rule' as const }),
    },
    { ...abilityPart(f, 'DEX'), value: armorDex },
    ...(extraAbility ? [{ ...abilityPart(f, extraAbility), value: extraAbilityVal }] : []),
    ...shield,
    ...gift,
    ...style,
    ...feature,
    ...gear,
    ...(cover ? [{ label: 'Cover', value: cover, sourceKind: 'state' as const, key: 'cover' }] : []),
    ...(misc ? [{ label: 'Manual adjustment', value: misc, sourceKind: 'manual' as const, key: 'manual' }] : []),
    ...named,
  ];
  const baseTotal = sum(baseParts);

  const spellParts: Part[] = c.combat.effects.flatMap((e) => {
    const bonus = TIMED_EFFECT_RULES[e.key].acBonus;
    return bonus
      ? [{ label: TIMED_EFFECT_RULES[e.key].label, value: bonus, sourceKind: 'spell' as const, key: 'shield-spell', ...(e.sourceId ? { sourceId: e.sourceId } : {}) }]
      : [];
  });

  // The old sheet's formula text (legacy 1600-1609).
  const of = (parts: Part[]) => parts.reduce((n, p) => n + p.value, 0);
  const text = [`${armorBase}+${armorDex}`];
  if (extraAbility && extraAbilityVal) text.push(`${signed(extraAbilityVal)} ${extraAbility}`);
  if (of(shield)) text.push(`+${of(shield)} Shld`);
  if (of(gift)) text.push(`+${of(gift)} Gift`);
  if (of(style)) text.push(`+${of(style)} Def`);
  for (const p of feature) if (p.value) text.push(`${signed(p.value)} ${p.label}`);
  if (of(gear)) text.push(`+${of(gear)}`);
  if (cover) text.push(`+${cover} Cov`);
  if (misc) text.push(signed(misc));
  for (const p of named) text.push(`${signed(p.value)} ${p.label}`);

  return {
    base: baseTotal,
    total: sum([...baseParts, ...spellParts]),
    withShieldSpell: baseTotal.total + (TIMED_EFFECT_RULES['shield-spell'].acBonus ?? 0),
    formula: `${text.join(' ')} = ${baseTotal.total}`,
    armorItemId: f.armorItem?.id ?? null,
    shieldItemId: shieldItem?.id ?? null,
    shieldHeld,
    cover,
  };
}

// --- hit points and hit dice --------------------------------------------------------------------

function deriveHp(f: Facts): Derived['hp'] {
  const c = f.character;
  const con = f.mods.CON;
  const max = Math.max(1, c.vitals.maxHp);
  const toughPerLevel = [...f.specials].reduce((n, key) => n + (SPECIAL_RULES[key]?.hpPerLevel ?? 0), 0);
  const tough: Part[] = toughPerLevel
    ? [{ label: `+${toughPerLevel} per level`, value: f.level * toughPerLevel, sourceKind: 'feature', key: 'tough' }]
    : [];

  // House rule: the maximum of the hit die at every level (legacy 1622).
  const ruleParts: Part[] = [];
  // PHB p. 15: maximum at 1st level, then the fixed average (die / 2 + 1) per level (legacy 1623).
  const phbParts: Part[] = [];
  let firstLevelTaken = false;
  for (const k of f.classList) {
    const levels = k.level;
    if (levels <= 0) continue;
    const { name, hitDie } = k;
    ruleParts.push({ label: `${name} ${levels} × (d${hitDie} max ${hitDie} ${signed(con)} CON)`, value: levels * (hitDie + con), sourceKind: 'rule', key: 'class' });
    const average = hitDie / 2 + 1;
    const first = firstLevelTaken ? 0 : 1;
    if (first) phbParts.push({ label: `${name} 1st level (d${hitDie} max ${hitDie} ${signed(con)} CON)`, value: hitDie + con, sourceKind: 'rule', key: 'class' });
    if (levels - first > 0) phbParts.push({ label: `${name} ${levels - first} × (${average} ${signed(con)} CON)`, value: (levels - first) * (average + con), sourceKind: 'rule', key: 'class' });
    firstLevelTaken = true;
  }

  return {
    max,
    effectiveMax: f.exhaustion >= EXHAUSTION.halfMaxHp ? Math.max(1, Math.floor(max / 2)) : max,
    maxHpRule: sum([...ruleParts, ...tough]),
    phbAverage: sum([...phbParts, ...tough]),
  };
}

function deriveHitDice(c: Character): Derived['hitDice'] {
  const pools = (Object.keys(c.vitals.hitDice) as HitDieSize[])
    .filter((die) => c.vitals.hitDice[die] != null)
    .map((die) => {
      const p = c.vitals.hitDice[die]!;
      return { die, sides: Number(die.slice(1)), cur: p.cur, max: p.max };
    })
    // Largest pool first, then the bigger die: "5d8+1d10+1d6", the old sheet's order.
    .sort((a, b) => b.max - a.max || b.sides - a.sides);
  // legacy formatHdPool (1561-1567)
  const text = (pick: (p: (typeof pools)[number]) => number) => {
    const out = pools.filter((p) => pick(p) > 0).map((p) => `${pick(p)}${p.die}`);
    return out.length ? out.join('+') : '0 HD';
  };
  return { pools, totalText: text((p) => p.max), currentText: text((p) => p.cur) };
}

// --- cloak, load, movement ----------------------------------------------------------------------

function deriveCloak(f: Facts): Derived['cloak'] {
  const reasons: string[] = [];
  if (f.cloakSuppressors.length) reasons.push(f.cloakSuppressors.join('/'));
  if (!f.rulings.steadyAimLeavesCloakOn && f.selfStates.includes('steady-aim')) reasons.push('Steady Aim (Speed 0)');
  if (f.exhaustion >= EXHAUSTION.speedZero) reasons.push('Exh 5 (Speed 0)');
  const suppressed = reasons.length > 0;
  const present = has(f, 'cloak-of-displacement');
  return { present, on: present && f.character.combat.cloakOn && !suppressed, suppressed, reasons };
}

function deriveLoad(f: Facts): Derived['load'] {
  const c = f.character;
  const bodyWeight = c.identity.details.bodyWeightLb;
  const petrified = f.conditions.includes('petrified');
  const effectiveBodyWeight = petrified ? bodyWeight * PETRIFIED_WEIGHT_FACTOR : bodyWeight;
  return {
    carried: f.carried,
    capacity: f.capacity,
    withinCapacity: f.carried <= f.capacity,
    bodyWeight,
    effectiveBodyWeight,
    // legacy 2800
    weightText: `${Math.round(bodyWeight)} lb (${Math.round(effectiveBodyWeight + f.carried)} lb w/ gear)`,
    coinCount: coinCount(c),
    coinWeight: coinWeightLb(c),
    totalGp: coinsTotalGp(c),
    containers: c.items
      .filter((i) => i.container)
      .map((i) => ({ id: i.id, name: i.name, contents: containerContentsLb(c, i.id), capacity: i.container!.capacityLb })),
    unknownWeightIds: c.items.filter((i) => isOnPerson(i) && i.weight == null).map((i) => i.id),
  };
}

function deriveMovement(f: Facts, load: Derived['load']): Derived['movement'] {
  const c = f.character;
  const petrified = f.conditions.includes('petrified');
  const speeds = effectsOf(f, 'speed');

  const walks = speeds.filter((e) => e.effect.mode === 'walk' && speedWhenHolds(f, e)).map((e) => e.effect.value);
  // A base walk typed in by hand replaces the features' figure; a bonus adds to it (settings.manual).
  const typedWalk = c.settings.manual.walkSpeed;
  const walkBase = Math.max(0, (typedWalk ?? (walks.length ? Math.max(...walks) : DEFAULT_WALK_SPEED)) + (c.settings.manual.speedBonus ?? 0));

  let flyBase = 0;
  let hover = false;
  for (const e of speeds) {
    if (e.effect.mode !== 'fly') continue;
    const rule = e.owner.specials.map((k) => SPECIAL_RULES[k]?.flySpeed).find(Boolean);
    const value = rule
      ? rule({
          value: e.effect.value,
          bootsMode: c.movement.bootsMode,
          carried: f.carried,
          capacity: f.capacity,
          totalWeight: load.effectiveBodyWeight + f.carried,
          petrified,
        })
      : speedWhenHolds(f, e)
        ? e.effect.value
        : 0;
    if (value > flyBase) {
      flyBase = value;
      hover = !!e.effect.hover;
    }
  }

  // legacy 1662-1672
  const steadyAim = f.selfStates.includes('steady-aim');
  const immobilized = f.exhaustion >= EXHAUSTION.speedZero || steadyAim || f.movementStoppers.length > 0;
  const halved = !immobilized && f.exhaustion >= EXHAUSTION.halfSpeed;
  const walk = immobilized ? 0 : halved ? Math.floor(walkBase / 2) : walkBase;
  const fly = immobilized ? 0 : halved ? Math.floor(flyBase / 2) : flyBase;
  const mountFly = immobilized || !c.mount ? 0 : c.mount.speed.fly;
  const mode = c.movement.mode === 'mount' && !c.mount ? 'foot' : c.movement.mode;
  const mountName = c.mount ? c.mount.id.split('-').map(cap).join(' ') : '';
  let text: string;
  if (immobilized) text = steadyAim ? "0' (Steady Aim)" : "0' (Immobilized)";
  else if (mode === 'mount') text = `${mountName} Fly ${mountFly}'`;
  else if (mode === 'boots' && fly > 0) text = `${walk}' · Fly ${fly}'`;
  else text = `${walk}' (On Foot)`;

  return { mode, walk, fly, flyBase, hover: hover && fly > 0, mountFly, immobilized, halved, text };
}

// --- saves, skills, tools, initiative, passives -------------------------------------------------

function deriveSave(f: Facts, ability: AbilityKey): DerivedSave {
  const c = f.character;
  const proficient = c.proficiencies.saves.includes(ability);
  const cover = ability === 'DEX' ? c.combat.cover : 0;
  // legacy 3046-3047
  const bonus = sum([
    abilityPart(f, ability),
    ...proficiencyPart(f, proficient ? 1 : 0),
    ...saveBonusParts(f, ability),
    ...(cover ? [{ label: 'Cover', value: cover, sourceKind: 'state' as const, key: 'cover' }] : []),
  ]);
  return {
    ability,
    proficient,
    bonus,
    roll: evaluateRollWith(f, { kind: 'save', ability }),
    autoFail: saveAutoFailWith(f, ability),
  };
}

function concentrationSkillParts(f: Facts, skill: SkillKey): Part[] {
  const id = f.character.combat.concentration;
  const rule = id ? CONCENTRATION_RULES[id] : undefined;
  const value = rule?.skillBonus?.[skill];
  return value ? [{ label: rule!.skillBonusLabel ?? cap(id!), value, sourceKind: 'spell', key: 'concentration' }] : [];
}

function deriveSkill(f: Facts, skill: SkillKey): DerivedSkill {
  const info = SKILLS.find((s) => s.key === skill)!;
  const rank = f.character.proficiencies.skills[skill] ?? 0;
  // legacy 3070-3071
  const bonus = sum([abilityPart(f, info.ability), ...proficiencyPart(f, rank), ...checkBonusParts(f), ...concentrationSkillParts(f, skill)]);
  return {
    skill,
    name: info.name,
    ability: info.ability,
    rank,
    bonus,
    roll: evaluateRollWith(f, { kind: 'skill', skill }),
    reliableFloor: has(f, 'reliable-talent') && rank > 0 ? 10 + bonus.total : null,
  };
}

function deriveTools(f: Facts): DerivedTool[] {
  const c = f.character;
  // legacy 2856 (thieves' tools) and 2837-2838, 4411 (trance tools: always proficient)
  const permanent: DerivedTool[] = c.proficiencies.tools.map((t) => {
    const ability = toolAbility(t.name);
    return {
      id: t.id,
      name: t.name,
      ability,
      rank: t.rank,
      bonus: sum([abilityPart(f, ability), ...proficiencyPart(f, t.rank), ...checkBonusParts(f)]),
      roll: evaluateRollWith(f, { kind: 'tool', toolId: t.id }),
      origin: 'permanent',
    };
  });
  // The two floating proficiencies exist only with a feature that gives them (the elven Trance).
  const trance: DerivedTool[] = c.proficiencies.tranceTools.flatMap((name, i) => {
    if (!name || !has(f, 'trance')) return [];
    const ability = toolAbility(name);
    const id = `trance-${i + 1}`;
    return [
      {
        id,
        name,
        ability,
        rank: 1 as ProfRank,
        bonus: sum([abilityPart(f, ability), ...proficiencyPart(f, 1), ...checkBonusParts(f)]),
        roll: evaluateRollWith(f, { kind: 'tool', toolId: id }),
        origin: 'trance' as const,
      },
    ];
  });
  return [...permanent, ...trance];
}

function deriveInitiative(f: Facts): Derived['initiative'] {
  // legacy 1675: DEX + CHA (Rakish Audacity) + stone + 5 (Alert), all from effects here.
  const bonuses: Part[] = effectsOf(f, 'initiative.bonus').map(({ effect, owner }) => ({
    label: owner.name,
    value: typeof effect.value === 'number' ? effect.value : f.mods[effect.value],
    sourceId: owner.id,
    sourceKind: owner.kind,
    key: 'initiative-bonus',
  }));
  return {
    bonus: sum([abilityPart(f, 'DEX'), ...bonuses, ...checkBonusParts(f)]),
    roll: evaluateRollWith(f, { kind: 'initiative' }),
  };
}

/** Passive score: 10 + the skill's bonus without situational spell bonuses, +5 / -5 for advantage / disadvantage (legacy 1702-1704). */
function passive(f: Facts, skill: SkillKey, roll: RollVerdict): Total {
  const info = SKILLS.find((s) => s.key === skill)!;
  const rank = f.character.proficiencies.skills[skill] ?? 0;
  // review N1: off, banked Inspiration and the manual roll mode do not move a passive score
  let mode = roll.mode;
  if (!f.rulings.passivesCountInspirationAndRollMode) {
    const notReal = (r: string) => r === 'Inspiration' || /Mode$/.test(r) || r === 'Manual Dis';
    const adv = roll.advantageReasons.some((r) => !notReal(r));
    const dis = roll.disadvantageReasons.some((r) => !notReal(r));
    mode = adv && !dis ? 'advantage' : dis && !adv ? 'disadvantage' : 'normal';
  }
  const swing: Part[] =
    mode === 'advantage'
      ? [{ label: 'Advantage', value: 5, sourceKind: 'rule', key: 'advantage' }]
      : mode === 'disadvantage'
        ? [{ label: 'Disadvantage', value: -5, sourceKind: 'rule', key: 'disadvantage' }]
        : [];
  const observant: Part[] =
    has(f, 'observant') && (skill === 'perception' || skill === 'investigation')
      ? [{ label: 'Observant', value: 5, sourceKind: 'feature', key: 'observant' }]
      : [];
  return sum([
    { label: 'Base', value: 10, sourceKind: 'rule', key: 'base' },
    abilityPart(f, info.ability),
    ...proficiencyPart(f, rank),
    ...checkBonusParts(f),
    ...observant,
    ...swing,
  ]);
}

// --- spellcasting, resources, casting -----------------------------------------------------------

function spellcastingAbility(f: Facts): AbilityKey {
  for (const k of f.classList) {
    if (k.spellcasting && k.level > 0) return k.spellcasting;
  }
  return DEFAULT_SPELLCASTING_ABILITY;
}

function deriveSpellcasting(f: Facts): Derived['spellcasting'] {
  const ability = spellcastingAbility(f);
  const prof: Part = { label: 'Proficiency bonus', value: f.pb, sourceKind: 'proficiency', key: 'proficiency' };
  return {
    ability,
    saveDc: sum([{ label: 'Base', value: 8, sourceKind: 'rule', key: 'base' }, prof, abilityPart(f, ability)]),
    attackBonus: sum([prof, abilityPart(f, ability)]),
    attackRoll: evaluateRollWith(f, { kind: 'spell-attack' }),
  };
}

/**
 * `available` of a casting source that never runs out (cantrips, items that use nothing up).
 * A finite number on purpose, so Derived stays plain JSON.
 */
export const UNLIMITED = Number.MAX_SAFE_INTEGER;

/**
 * Level of the spell slots a pool holds: its own `slotLevel` when it has one (any pool can hold
 * slots, "wizard-1st" too), else from the old id convention: "sorcerer-slots-1" holds 1st-level slots.
 */
export function slotLevelOfPool(pool: string | { id: string; slotLevel?: number }): number | null {
  if (typeof pool !== 'string' && typeof pool.slotLevel === 'number') return pool.slotLevel;
  const m = /-slots-(\d+)$/.exec(typeof pool === 'string' ? pool : pool.id);
  return m ? Number(m[1]) : null;
}

function deriveResources(f: Facts): { resources: DerivedResource[]; ring: Derived['ring'] } {
  const c = f.character;
  const resources: DerivedResource[] = c.resources.map((r) => ({
    id: r.id,
    name: r.name,
    cur: r.cur,
    max: r.max === 'pb' ? f.pb : r.max,
    recharge: r.recharge,
    ck: r.ck,
    ownerId: r.owner.id,
    ...(r.slotLevel != null ? { slotLevel: r.slotLevel } : {}),
  }));
  // Items that store spells (the Ring of Spell Storing) have no pool of their own: the stored
  // spells are the truth, and the levels left appear here as a derived pool.
  const stores = c.items.filter((i) => i.storage);
  stores.forEach((item, i) => {
    resources.push({
      id: i === 0 ? 'ring-levels' : `ring-levels:${item.id}`,
      name: `${item.name}: spell levels`,
      cur: storedSpellLevels(item),
      max: item.storage!.capacityLevels,
      recharge: 'manual',
      ck: item.ck,
      ownerId: item.id,
    });
  });
  const ringItem = stores[0];
  let ring: Derived['ring'] = null;
  if (ringItem?.storage) {
    const spells: NonNullable<Derived['ring']>['spells'] = [];
    for (const s of ringItem.storage.stored) {
      const found = spells.find((x) => x.spell === s.spell && x.level === s.level);
      if (found) found.count++;
      else spells.push({ spell: s.spell, name: s.name, level: s.level, count: 1 });
    }
    ring = { itemId: ringItem.id, levelsStored: storedSpellLevels(ringItem), capacity: ringItem.storage.capacityLevels, spells };
  }
  return { resources, ring };
}

function deriveCasting(f: Facts): Derived['casting'] {
  const c = f.character;
  const silence = f.selfStates.includes('silence');
  const verbal = (spell: Spell | undefined) => !!spell?.components?.v;
  const spellById = (id: string) => c.spells.find((s) => s.id === id);
  type Source = Derived['casting'][number]['sources'][number];
  const bySpell = new Map<string, Source[]>();
  const add = (spell: string, source: Source) => {
    if (!bySpell.has(spell)) bySpell.set(spell, []);
    bySpell.get(spell)!.push(source);
  };

  for (const spell of c.spells) {
    if (!spell.known) continue;
    const blocked = silence && verbal(spell) ? 'Silence: verbal component' : null;
    if (spell.level === 0) {
      add(spell.id, { kind: 'at-will', id: null, label: 'Cantrip', available: UNLIMITED, components: 'normal', blockedBy: blocked });
      continue;
    }
    for (const pool of c.resources) {
      const slotLevel = slotLevelOfPool(pool);
      if (slotLevel == null || slotLevel < spell.level) continue;
      add(spell.id, { kind: 'slot', id: pool.id, label: pool.name, available: pool.cur, components: 'normal', blockedBy: blocked });
    }
  }

  for (const item of c.items) {
    if (item.storage) {
      const active = itemIsActive(item);
      const counts = new Map<string, number>();
      for (const s of item.storage.stored) counts.set(s.spell, (counts.get(s.spell) ?? 0) + 1);
      for (const [spell, n] of counts) {
        add(spell, { kind: 'ring', id: item.id, label: item.name, available: n, components: 'none', blockedBy: active ? null : 'Not worn and attuned' });
      }
    }
    for (const effect of item.effects) {
      if (effect.type !== 'cast') continue;
      const isScroll = item.kind === 'scroll';
      let available = item.qty;
      if (effect.consumes === 'pool') {
        const poolIds = item.effects.flatMap((e) => (e.type === 'resource' ? [e.pool] : []));
        available = c.resources.filter((r) => poolIds.includes(r.id)).reduce((n, r) => n + r.cur, 0);
      } else if (effect.consumes === 'nothing') {
        available = item.qty > 0 ? UNLIMITED : 0;
      }
      let blockedBy: string | null = null;
      if (effect.components === 'normal' && silence && verbal(spellById(effect.spell)) && !(isScroll && f.rulings.scrollsIgnoreSilence)) {
        blockedBy = 'Silence: verbal component';
      }
      // Something that is used up (scroll, tattoo) works from wherever it is; a worn item has to be worn.
      if (effect.consumes !== 'item' && !itemIsActive(item)) blockedBy = blockedBy ?? 'Not worn';
      add(effect.spell, { kind: isScroll ? 'scroll' : 'item', id: item.id, label: item.name, available, components: effect.components, blockedBy });
    }
  }

  // In the spell list's order, then spells that only items know.
  const order = [...c.spells.map((s) => s.id), ...[...bySpell.keys()].filter((id) => !c.spells.some((s) => s.id === id))];
  return order.filter((id) => bySpell.has(id)).map((spell) => ({ spell, sources: bySpell.get(spell)! }));
}

// --- resistances, mount, active -----------------------------------------------------------------

function deriveResistances(f: Facts): Derived['resistances'] {
  const out: Derived['resistances'] = effectsOf(f, 'resistance').map(({ effect, owner }) => ({
    damage: effect.damage,
    sourceId: owner.id,
    label: owner.name,
    temporary: false,
  }));
  for (const e of f.character.combat.effects) {
    const rule = TIMED_EFFECT_RULES[e.key];
    if (rule.resistance) out.push({ damage: rule.resistance, sourceId: e.sourceId, label: rule.label, temporary: true });
  }
  return out;
}

function deriveMount(f: Facts): Derived['mount'] {
  const { mount, combat } = f.character;
  if (!mount) return null;
  // legacy 2920: the old sheet shares the Shield spell whether or not he is riding.
  const riding = f.selfStates.includes('mounted');
  const shared = combat.effects.filter((e) => {
    const rule = TIMED_EFFECT_RULES[e.key];
    return !!rule.acBonus && !!rule.spell && mount.sharedSpells.includes(rule.spell);
  });
  const shieldShared = shared.length > 0 && (f.rulings.mountSharesShieldUnmounted || riding);
  const bonus = shieldShared ? shared.reduce((n, e) => n + (TIMED_EFFECT_RULES[e.key].acBonus ?? 0), 0) : 0;
  return { ac: mount.ac + bonus, shieldShared, hp: mount.hp, maxHp: mount.maxHp };
}

function exhaustionText(level: number): string {
  // legacy 2994
  if (level >= EXHAUSTION.death) return 'DEATH!';
  return [
    level >= EXHAUSTION.checkDisadvantage ? 'Disadv Checks' : '',
    level >= EXHAUSTION.halfSpeed ? '½ Speed' : '',
    level >= EXHAUSTION.attackSaveDisadvantage ? 'Disadv Attacks/Saves/Death' : '',
    level >= EXHAUSTION.halfMaxHp ? '½ Max HP' : '',
    level >= EXHAUSTION.speedZero ? 'Speed 0 · Cloak OFF' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function deriveActive(f: Facts): Derived['active'] {
  const c = f.character;
  const out: Derived['active'] = [];
  // The old alert strip's order (legacy 2991-2999): exhaustion, self states, target states, conditions.
  if (f.exhaustion > 0) out.push({ id: 'exhaustion', label: `Exhaustion ${f.exhaustion}`, kind: 'condition', text: exhaustionText(f.exhaustion) });
  for (const s of SELF_STATES) if (f.selfStates.includes(s.id)) out.push({ id: s.id, label: s.label, kind: 'self-state', text: s.text });
  for (const s of TARGET_STATES) if (f.targetStates.includes(s.id)) out.push({ id: s.id, label: s.label, kind: 'target-state', text: s.text });
  for (const s of CONDITIONS) if (f.conditions.includes(s.id)) out.push({ id: s.id, label: s.label, kind: 'condition', text: s.text });
  const conc = c.combat.concentration;
  if (conc) {
    out.push({ id: conc, label: CONCENTRATION_OPTIONS.find((o) => o.id === conc)?.label ?? conc, kind: 'concentration', text: null });
  }
  for (const e of c.combat.effects) out.push({ id: e.id, label: TIMED_EFFECT_RULES[e.key].label, kind: 'effect', text: null });
  return out;
}

// --- derive -------------------------------------------------------------------------------------

export function derive(character: Character, rulings: Rulings = rulingsOf(character)): Derived {
  const f = buildFacts(character, rulings);
  const c = f.character;

  const abilities = Object.fromEntries(ABILITY_KEYS.map((k) => [k, { score: c.abilities[k], mod: f.mods[k] }])) as Derived['abilities'];
  const ac = deriveAc(f);
  const load = deriveLoad(f);
  const saves = Object.fromEntries(ABILITY_KEYS.map((k) => [k, deriveSave(f, k)])) as Derived['saves'];
  const skills = Object.fromEntries(SKILLS.map((s) => [s.key, deriveSkill(f, s.key)])) as Derived['skills'];
  const spellcasting = deriveSpellcasting(f);
  const { resources, ring } = deriveResources(f);
  const attuned = attunedItems(c);

  // The concentration save is the CON save with whatever gives advantage on concentration (legacy 4252).
  const conSave = sum(saves.CON.bonus.parts.filter((p) => p.key !== 'cover'));

  return {
    level: f.level,
    proficiencyBonus: f.pb,
    cantripTier: f.tier,
    classes: f.classes,
    classList: f.classList,
    abilities,
    has: {
      alert: has(f, 'alert'),
      tough: has(f, 'tough'),
      evasion: has(f, 'evasion'),
      reliableTalent: has(f, 'reliable-talent'),
      studentOfWar: has(f, 'student-of-war'),
      elegantManeuver: has(f, 'elegant-maneuver'),
      blindFighting: has(f, 'blind-fighting'),
      defenseStyle: has(f, 'defense-style'),
    },
    ac,
    hp: deriveHp(f),
    hitDice: deriveHitDice(c),
    saves,
    deathSave: { bonus: sum(saveBonusParts(f, 'death')), roll: evaluateRollWith(f, { kind: 'death-save' }) },
    concentrationSave: { bonus: conSave, roll: evaluateRollWith(f, { kind: 'save', ability: 'CON', versus: 'concentration' }) },
    skills,
    tools: deriveTools(f),
    initiative: deriveInitiative(f),
    passives: {
      perception: passive(f, 'perception', skills.perception.roll),
      insight: passive(f, 'insight', skills.insight.roll),
      investigation: passive(f, 'investigation', skills.investigation.roll),
    },
    senses: effectsOf(f, 'sense').map(({ effect, owner }) => ({ sense: effect.sense, range: effect.range, sourceId: owner.id })),
    spellcasting,
    sneakAttack: { dice: f.sneakDice, average: f.sneakDice * 3.5 },
    attunement: { count: attuned.length, limit: ATTUNEMENT_LIMIT, itemIds: attuned.map((i) => i.id) },
    cloak: deriveCloak(f),
    load,
    movement: deriveMovement(f, load),
    resources,
    ring,
    resistances: deriveResistances(f),
    casting: deriveCasting(f),
    attacks: c.attacks.map((a) =>
      deriveAttack(f, a, { spellDc: spellcasting.saveDc.total, spellMod: f.mods[spellcasting.ability], shieldHeld: ac.shieldHeld }),
    ),
    mount: deriveMount(f),
    active: deriveActive(f),
  };
}

// Compile-time check against the contract in types.ts.
derive satisfies Derive;
