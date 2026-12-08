/**
 * The levels panel's data: the character's level plan (`Character.progression`) as rows, and a
 * preview of what applying any level would change, without changing anything.
 *
 * The preview runs the same `applyLevel` command on a copy of the character and compares the two,
 * so it can never disagree with what the Apply button does, and it works for any character and
 * any plan (nothing here knows Chadwick's classes or levels).
 */
import { ABILITY_KEYS, SKILLS } from '../model/catalog/rules';
import type { AbilityKey, Character, HitDieSize, ProfRank } from '../model/types';
import { poolMax } from '../store/commands';
import { commandsFor } from './commands';
import { applyCommand } from './commands/support';
import { derive } from './derive';
import { rulingsOf } from './rulings';
import type { RuleWarning } from '../store/commands';
import { ruleWarnings } from './warnings';

export interface Change<T> {
  from: T;
  to: T;
}

export interface LevelPreview {
  level: number;
  /** The level he is now. */
  current: number;
  /** The plan has a row for this level (otherwise only the level and proficiency bonus change). */
  inPlan: boolean;
  /** The plan row's description (the old sheet's text, with its {{key|label}} links), or null. */
  description: string | null;
  classLabel: Change<string>;
  maxHp: Change<number>;
  hp: Change<number>;
  proficiencyBonus: Change<number>;
  sneakDice: Change<number>;
  hitDice: (Change<number> & { die: HitDieSize })[];
  abilities: (Change<number> & { ability: AbilityKey })[];
  /** Skill and tool ranks that change (0 none, 1 proficient, 2 Expertise). */
  ranks: (Change<ProfRank> & { kind: 'skill' | 'tool'; id: string; name: string })[];
  features: { added: { id: string; name: string; source: string }[]; removed: { id: string; name: string; source: string }[] };
  pools: {
    added: { id: string; name: string; max: number }[];
    removed: { id: string; name: string }[];
    changed: { id: string; name: string; max: Change<number>; cur: Change<number> }[];
  };
  attacks: { added: { id: string; name: string }[]; removed: { id: string; name: string }[] };
  /** Rule warnings the new level would have that he does not have now. */
  warnings: RuleWarning[];
  /** The log line Apply would write. */
  text: string | null;
  /** The level cannot be previewed (the command refused); the reason. */
  error?: string;
}

const PREVIEW_CTX = { now: 0, rng: () => 0.5 };

const sourceLabel = (f: { source: { label: string; level?: number } }): string => (f.source.level ? `${f.source.label} (level ${f.source.level})` : f.source.label);

/** What applying `level` would change, without changing anything. */
export function previewLevel(character: Character, level: number): LevelPreview {
  const rulings = rulingsOf(character);
  const res = applyCommand(character, commandsFor(rulings).applyLevel({ level }), PREVIEW_CTX);
  const row = character.progression.find((r) => r.level === level) ?? null;
  const before = derive(character, rulings);
  const empty: LevelPreview = {
    level,
    current: character.level,
    inPlan: !!row,
    description: row?.description ?? null,
    classLabel: { from: character.identity.classLabel, to: character.identity.classLabel },
    maxHp: { from: character.vitals.maxHp, to: character.vitals.maxHp },
    hp: { from: character.vitals.hp, to: character.vitals.hp },
    proficiencyBonus: { from: before.proficiencyBonus, to: before.proficiencyBonus },
    sneakDice: { from: before.sneakAttack.dice, to: before.sneakAttack.dice },
    hitDice: [],
    abilities: [],
    ranks: [],
    features: { added: [], removed: [] },
    pools: { added: [], removed: [], changed: [] },
    attacks: { added: [], removed: [] },
    warnings: [],
    text: null,
  };
  if (!res.ok) return { ...empty, error: res.error };
  const next = res.character;
  const after = derive(next, rulings);

  const hitDice = (Object.keys(character.vitals.hitDice) as HitDieSize[])
    .map((die) => ({ die, from: character.vitals.hitDice[die]?.max ?? 0, to: next.vitals.hitDice[die]?.max ?? 0 }))
    .filter((h) => h.from !== h.to || h.to > 0);
  const abilities = ABILITY_KEYS.filter((k) => character.abilities[k] !== next.abilities[k]).map((ability) => ({
    ability,
    from: character.abilities[ability],
    to: next.abilities[ability],
  }));
  const ranks: LevelPreview['ranks'] = [];
  for (const s of SKILLS) {
    const from = character.proficiencies.skills[s.key] ?? 0;
    const to = next.proficiencies.skills[s.key] ?? 0;
    if (from !== to) ranks.push({ kind: 'skill', id: s.key, name: s.name, from, to });
  }
  for (const t of next.proficiencies.tools) {
    const from = character.proficiencies.tools.find((x) => x.id === t.id)?.rank ?? 0;
    if (from !== t.rank) ranks.push({ kind: 'tool', id: t.id, name: t.name, from, to: t.rank });
  }

  const ids = <T extends { id: string }>(list: T[]) => new Set(list.map((x) => x.id));
  const featBefore = ids(character.features);
  const featAfter = ids(next.features);
  const poolBefore = ids(character.resources);
  const poolAfter = ids(next.resources);
  const atkBefore = ids(character.attacks);
  const atkAfter = ids(next.attacks);

  const known = new Set(ruleWarnings(character, rulings).map((w) => w.id));

  return {
    ...empty,
    classLabel: { from: character.identity.classLabel, to: next.identity.classLabel },
    maxHp: { from: character.vitals.maxHp, to: next.vitals.maxHp },
    hp: { from: character.vitals.hp, to: next.vitals.hp },
    proficiencyBonus: { from: before.proficiencyBonus, to: after.proficiencyBonus },
    sneakDice: { from: before.sneakAttack.dice, to: after.sneakAttack.dice },
    hitDice,
    abilities,
    ranks,
    features: {
      added: next.features.filter((f) => !featBefore.has(f.id)).map((f) => ({ id: f.id, name: f.name, source: sourceLabel(f) })),
      removed: character.features.filter((f) => !featAfter.has(f.id)).map((f) => ({ id: f.id, name: f.name, source: sourceLabel(f) })),
    },
    pools: {
      added: next.resources.filter((p) => !poolBefore.has(p.id)).map((p) => ({ id: p.id, name: p.name, max: poolMax(next, p) })),
      removed: character.resources.filter((p) => !poolAfter.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
      changed: next.resources
        .filter((p) => poolBefore.has(p.id))
        .map((p) => {
          const old = character.resources.find((x) => x.id === p.id)!;
          return { id: p.id, name: p.name, max: { from: poolMax(character, old), to: poolMax(next, p) }, cur: { from: old.cur, to: p.cur } };
        })
        .filter((p) => p.max.from !== p.max.to || p.cur.from !== p.cur.to),
    },
    attacks: {
      added: next.attacks.filter((a) => !atkBefore.has(a.id)).map((a) => ({ id: a.id, name: a.name })),
      removed: character.attacks.filter((a) => !atkAfter.has(a.id)).map((a) => ({ id: a.id, name: a.name })),
    },
    warnings: ruleWarnings(next, rulings).filter((w) => !known.has(w.id)),
    text: res.text,
  };
}

export interface LevelRow {
  level: number;
  classLabel: string;
  /** Max HP the plan gives at this level for his CON now (what Apply would set). */
  maxHp: number;
  sneakDice: number;
  hitDice: { d6: number; d8: number; d10: number; d12?: number };
  description: string;
  /** He is at this level now. */
  current: boolean;
  /** The command that applies it. */
  command: { name: 'applyLevel'; args: { level: number } };
}

/** The level plan as rows for the panel, lowest level first. Max HP is the preview's, so it accounts for his CON. */
export function levelRoadmap(character: Character): LevelRow[] {
  return [...character.progression]
    .sort((a, b) => a.level - b.level)
    .map((r) => ({
      level: r.level,
      classLabel: r.classLabel,
      maxHp: previewLevel(character, r.level).maxHp.to,
      sneakDice: r.sneakDice,
      hitDice: { ...r.hitDice },
      description: r.description,
      current: r.level === character.level,
      command: { name: 'applyLevel', args: { level: r.level } },
    }));
}

export interface LadderRung {
  level: number;
  /** He is at this level now. */
  current: boolean;
  /** The plan's row for this level, or null when the level is not planned. */
  row: LevelRow | null;
}

/** Every level from 1 to 20 with the plan's row where there is one: the ladder of the levels panel. */
export function levelLadder(character: Character): LadderRung[] {
  const rows = levelRoadmap(character);
  return Array.from({ length: 20 }, (_, i) => {
    const level = i + 1;
    return { level, current: level === character.level, row: rows.find((r) => r.level === level) ?? null };
  });
}
