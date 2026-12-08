/**
 * Rule warnings: everything on a character that bends the active rules (ARCHITECTURE, "Guardrails
 * warn, they never block"). Commands apply such changes; this lists what is bent, so the screen can
 * show it without interrupting and a remote caller can read it in the command result.
 *
 * `ruleWarnings(character)` is pure and works on any character. Each warning has a stable `id`
 * (the same bend on the same record keeps its id), so the registry can tell which warnings a
 * command introduced (`introducedWarnings`).
 *
 * What is checked is generic: it reads records, effects and derived numbers, never a name or an
 * id of Chadwick's.
 */
import { ABILITY_KEYS, SKILLS } from '../model/catalog/rules';
import { storedSpellLevels } from '../model/inventory';
import type { Character, HitDieSize } from '../model/types';
import { poolMax } from '../store/commands';
import type { RuleWarning } from '../store/commands';
import { derive } from './derive';
import { ELVEN_ACCURACY_ABILITIES, attackAbilityOf, buildFacts, effectsOf, has } from './derive/facts';
import { rulingsOf } from './rulings';
import { DEFAULT_LEVEL_PLAN } from './commands/rules';
import type { Rulings } from './rulings';

export type WarningSeverity = 'warning' | 'info';

/** A rule warning with the fields a list of them needs. Also a RuleWarning, so a command result can carry it. */
export interface RuleWarningEntry extends RuleWarning {
  /** Stable key: `<code>` or `<code>:<record id>`. */
  id: string;
  /** 'warning': bends a rule of the books or the table. 'info': a hand-set number that differs from what the rules give. */
  severity: WarningSeverity;
}

/** The highest ability score the rules allow without a feature or item that says otherwise (PHB p. 173). */
export const ABILITY_SCORE_CAP = 20;

const ABILITY_NAME: Record<string, string> = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };

function entry(code: string, text: string, opts: { recordId?: string; source?: string; severity?: WarningSeverity } = {}): RuleWarningEntry {
  return {
    id: opts.recordId ? `${code}:${opts.recordId}` : code,
    code,
    text,
    severity: opts.severity ?? 'warning',
    ...(opts.source ? { source: opts.source } : {}),
    ...(opts.recordId ? { recordId: opts.recordId } : {}),
  };
}

const cache = new WeakMap<Character, { rulings: Readonly<Rulings>; list: RuleWarningEntry[] }>();

/** Every rule warning for this character under its rulings (or the rulings given). */
export function ruleWarnings(character: Character, rulings: Readonly<Rulings> = rulingsOf(character)): RuleWarningEntry[] {
  const hit = cache.get(character);
  if (hit && hit.rulings === rulings) return hit.list;
  const list = computeWarnings(character, rulings);
  cache.set(character, { rulings, list });
  return list;
}

function computeWarnings(c: Character, rulings: Readonly<Rulings>): RuleWarningEntry[] {
  const out: RuleWarningEntry[] = [];
  const d = derive(c, rulings);
  const f = buildFacts(c, rulings);

  // --- ability scores -------------------------------------------------------------------------
  for (const key of ABILITY_KEYS) {
    const score = c.abilities[key];
    if (score > ABILITY_SCORE_CAP) {
      out.push(
        entry('ability-above-20', `${ABILITY_NAME[key]} is ${score}; without a feature or item that raises the limit, an ability score is at most ${ABILITY_SCORE_CAP}.`, {
          recordId: key,
          source: 'PHB p. 173',
        }),
      );
    }
  }

  // --- proficiencies: Expertise and saving throws need a source on the sheet ------------------
  // `proficiency` effects on features and active items say where a proficiency comes from. Plain
  // skill and tool proficiencies are not checked: a class's skill picks are not recorded as
  // effects, so an unsourced proficiency cannot be told from a pick. Expertise and save
  // proficiencies come only from named features, so those are checked.
  const grants: { category: string; value: string; rank?: number }[] = effectsOf(f, 'proficiency').map((e) => e.effect);
  // The level plan is a source too: a row at or below his level that raises the plan's Expertise
  // (Rogue 6 in Chadwick's plan) grants it, as applyLevel sets it.
  const planExpertise = DEFAULT_LEVEL_PLAN.expertise;
  if (planExpertise && c.progression.some((r) => r.level <= c.level && r.expertiseUpgrade)) {
    grants.push({ category: 'skill', value: planExpertise.skill, rank: 2 }, { category: 'tool', value: planExpertise.tool, rank: 2 });
  }
  const grantsSkill = (key: string, name: string, rank: number) =>
    grants.some((g) => g.category === 'skill' && (g.value === key || g.value.toLowerCase() === name.toLowerCase()) && (g.rank ?? 1) >= rank);
  for (const skill of SKILLS) {
    const rank = c.proficiencies.skills[skill.key] ?? 0;
    if (rank === 2 && !grantsSkill(skill.key, skill.name, 2)) {
      out.push(
        entry('expertise-not-granted', `Expertise in ${skill.name}: no feature or item on the sheet grants Expertise in it.`, {
          recordId: `skill:${skill.key}`,
          source: 'PHB p. 96',
        }),
      );
    }
  }
  for (const tool of c.proficiencies.tools) {
    if (tool.rank !== 2) continue;
    const granted = grants.some(
      (g) => g.category === 'tool' && (g.value === tool.id || g.value.toLowerCase() === tool.name.toLowerCase()) && (g.rank ?? 1) >= 2,
    );
    if (!granted) {
      out.push(
        entry('expertise-not-granted', `Expertise with ${tool.name}: no feature or item on the sheet grants Expertise with it.`, {
          recordId: `tool:${tool.id}`,
          source: 'PHB p. 96',
        }),
      );
    }
  }
  // The first class gives its saving throws (PHB p. 164: a later class adds none).
  const firstClass = f.classList.find((k) => k.level > 0);
  for (const ability of c.proficiencies.saves) {
    const granted = grants.some((g) => g.category === 'save' && g.value === ability) || !!firstClass?.saves.includes(ability);
    if (!granted) {
      out.push(
        entry('save-proficiency-not-granted', `Proficiency in ${ABILITY_NAME[ability]} saving throws: no class, feat or item on the sheet grants it.`, {
          recordId: `save:${ability}`,
          source: 'PHB p. 179',
        }),
      );
    }
  }

  // --- class levels against the character level ---------------------------------------------------
  if (c.classes) {
    const total = c.classes.reduce((n, k) => n + k.level, 0);
    if (total !== c.level) {
      out.push(
        entry('class-levels-mismatch', `The class levels add up to ${total}; the character level is ${c.level}. The proficiency bonus follows the character level.`, {
          severity: 'info',
          source: 'PHB p. 163',
        }),
      );
    }
  }

  // --- attunement --------------------------------------------------------------------------------
  if (d.attunement.count > d.attunement.limit) {
    const extra = d.attunement.itemIds.slice(d.attunement.limit);
    out.push(
      entry('attunement-limit', `${d.attunement.count} items are attuned; a creature can be attuned to no more than ${d.attunement.limit} magic items at once.`, {
        ...(extra[0] ? { recordId: extra[0] } : {}),
        source: 'DMG p. 138',
      }),
    );
  }

  // --- Elven Accuracy switched on by hand where the feat does not reach --------------------------
  for (const attack of c.attacks) {
    if (!attack.elven) continue;
    const ability = attackAbilityOf(f, attack);
    const hasFeat = has(f, 'elven-accuracy');
    if (hasFeat && ability && ELVEN_ACCURACY_ABILITIES.includes(ability)) continue;
    const why = !hasFeat
      ? 'no feat on the sheet gives Elven Accuracy'
      : ability
        ? `it rolls with ${ABILITY_NAME[ability]}; the feat covers Dexterity, Intelligence, Wisdom and Charisma attack rolls only`
        : 'it makes no attack roll';
    out.push(entry('elven-accuracy-override', `${attack.name}: three dice with advantage are switched on by hand, but ${why}.`, { recordId: attack.id, source: 'XGtE p. 74' }));
  }

  // --- limited-use pools and hit dice ------------------------------------------------------------
  for (const pool of c.resources) {
    const max = poolMax(c, pool);
    if (pool.cur > max) {
      out.push(entry('pool-above-max', `${pool.name} has ${pool.cur} uses; its maximum is ${max}.`, { recordId: pool.id }));
    }
  }
  for (const die of Object.keys(c.vitals.hitDice) as HitDieSize[]) {
    const pool = c.vitals.hitDice[die];
    if (pool && pool.cur > pool.max) {
      out.push(entry('hit-dice-above-max', `${pool.cur} ${die} Hit Dice left; the character has ${pool.max} in all.`, { recordId: `hit-dice:${die}`, source: 'PHB p. 186' }));
    }
  }

  // --- spell storage -----------------------------------------------------------------------------
  for (const item of c.items) {
    if (!item.storage) continue;
    const used = storedSpellLevels(item);
    if (used > item.storage.capacityLevels) {
      out.push(
        entry('storage-over-capacity', `${item.name} holds ${used} levels of spells; it holds ${item.storage.capacityLevels} at most.`, {
          recordId: item.id,
          source: 'DMG p. 192',
        }),
      );
    }
    for (const stored of item.storage.stored) {
      const record = c.spells.find((s) => s.id === stored.spell);
      if (record && record.level === 0) {
        out.push(
          entry('storage-holds-cantrip', `${item.name} holds the cantrip ${record.name}; it stores spells of 1st level and higher.`, {
            recordId: item.id,
            source: 'DMG p. 192',
          }),
        );
      } else if (record && stored.level < record.level) {
        out.push(
          entry('storage-below-spell-level', `${item.name} holds ${record.name} at level ${stored.level}; it is a level ${record.level} spell.`, {
            recordId: item.id,
            source: 'DMG p. 192',
          }),
        );
      }
    }
  }

  // --- load --------------------------------------------------------------------------------------
  if (!d.load.withinCapacity) {
    out.push(
      entry('load-over-capacity', `Carried load ${round1(d.load.carried)} lb; carrying capacity ${d.load.capacity} lb (Strength × 15).`, {
        source: 'PHB p. 176',
      }),
    );
  }

  // --- maximum hit points against the rule in use -------------------------------------------------
  const rule = c.settings.houseRules.maxHpPerLevel ? d.hp.maxHpRule.total : d.hp.phbAverage.total;
  if (c.vitals.maxHp !== rule) {
    out.push(
      entry(
        'max-hp-override',
        c.settings.houseRules.maxHpPerLevel
          ? `Max HP is ${c.vitals.maxHp}; the house rule (maximum hit die at every level) gives ${rule}.`
          : `Max HP is ${c.vitals.maxHp}; the fixed average per level gives ${rule}.`,
        { severity: 'info', ...(c.settings.houseRules.maxHpPerLevel ? {} : { source: 'PHB p. 15' }) },
      ),
    );
  }

  return out;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * The warnings `after` has that `before` did not, merged with what the command itself reported
 * (`own`), without duplicates. This is what a command result returns.
 */
export function introducedWarnings(before: Character, after: Character, own: RuleWarning[] = []): RuleWarning[] {
  // A warning counts as new when it was not there, or when its text changed (a 5th attuned item
  // keeps the id of the 4th's warning, but the count in it moved).
  const known = new Map(ruleWarnings(before).map((w) => [w.id, w.text]));
  const added = ruleWarnings(after).filter((w) => known.get(w.id) !== w.text);
  const out: RuleWarning[] = [...own];
  const seen = new Set(own.map((w) => `${w.code}:${w.recordId ?? ''}`));
  for (const w of added) {
    const key = `${w.code}:${w.recordId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}
