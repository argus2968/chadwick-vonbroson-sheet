/**
 * Compact `~25-token` 1-line summary formatter for compendium search hits.
 * Keeps `summary <= 100 chars` so 6 hits stay well under 400 tokens for AI-GM MCP calls.
 */
import type { MonsterStatblock } from '@chadwick/core';
import type {
  CompendiumBackground,
  CompendiumClass,
  CompendiumClassOption,
  CompendiumCondition,
  CompendiumEntry,
  CompendiumFeat,
  CompendiumItem,
  CompendiumRace,
  CompendiumRule,
  CompendiumSpell,
  CompendiumSubclass,
} from '../types';

export const MAX_SUMMARY_CHARS = 100;

export function formatCrLabel(cr: number): string {
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
}

export function clampSummary(raw: string, maxLen = MAX_SUMMARY_CHARS): string {
  const single = raw.replace(/\s+/g, ' ').trim();
  if (single.length <= maxLen) return single;
  const slice = single.slice(0, maxLen - 1).trimEnd();
  // Avoid cutting mid-word when reasonable
  const lastSpace = slice.lastIndexOf(' ');
  const clean = lastSpace > maxLen * 0.65 ? slice.slice(0, lastSpace) : slice;
  return `${clean.replace(/[.,;:\-·]+$/, '')}…`;
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (m) => m.toUpperCase());
}

/**
 * Generates a compact, high-signal 1-line summary (`<= 100 chars`, ~20–25 tokens)
 * for any compendium entry kind.
 */
export function formatCompendiumSummary(
  entry: Pick<CompendiumEntry, 'kind' | 'name' | 'source' | 'cr' | 'creatureType' | 'spellLevel' | 'school' | 'rarity' | 'data'>,
): string {
  const data = entry.data as Record<string, unknown>;

  switch (entry.kind) {
    case 'monster': {
      const m = data as Partial<MonsterStatblock>;
      const cr = formatCrLabel(m.cr ?? entry.cr ?? 0);
      const size = m.size ? titleCase(m.size) : '';
      const type = m.creatureType ?? entry.creatureType ?? 'creature';
      const ac = m.ac !== undefined ? `AC ${m.ac}` : '';
      const hp = m.hp !== undefined ? `HP ${m.hp}` : '';
      const sigActions = (m.actions ?? [])
        .filter((a) => a.kind !== 'multiattack')
        .slice(0, 2)
        .map((a) => a.name);
      const head = `CR ${cr} ${size ? `${size} ` : ''}${type}`.trim();
      const vitals = [ac, hp].filter(Boolean).join(', ');
      const tail = sigActions.length > 0 ? sigActions.join(', ') : '';
      return clampSummary([head, vitals, tail].filter(Boolean).join(' · '));
    }

    case 'spell': {
      const s = data as Partial<CompendiumSpell>;
      const lv = s.level ?? entry.spellLevel ?? 0;
      const lvLabel = lv === 0 ? 'Cantrip' : `Lv ${lv}`;
      const school = titleCase(s.school ?? entry.school ?? 'magic');
      const tags = [s.concentration ? 'C' : '', s.ritual ? 'R' : ''].filter(Boolean).join(',');
      const tagStr = tags ? ` [${tags}]` : '';
      const cast = s.castingTime ? s.castingTime.replace(/^1\s+/, '') : '';
      const range = s.range ?? '';
      const classes = Array.isArray(s.classes) ? s.classes.slice(0, 3).map(titleCase).join('/') : '';
      return clampSummary([`${lvLabel} ${school}${tagStr}`, [cast, range].filter(Boolean).join(', '), classes].filter(Boolean).join(' · '));
    }

    case 'item': {
      const item = data as Partial<CompendiumItem>;
      const rarity = item.rarity && item.rarity !== 'mundane' ? titleCase(item.rarity.replace(/-/g, ' ')) : '';
      const cat = item.category ? titleCase(item.category) : 'Item';
      const attune = item.attunement ? ' (attune)' : '';
      const stats: string[] = [];
      if (item.damage) stats.push(`${item.damage}${item.damageType ? ` ${item.damageType}` : ''}`);
      if (item.acBase) stats.push(`AC ${item.acBase}`);
      if (item.costGp !== undefined && item.costGp > 0 && !rarity) stats.push(`${item.costGp} gp`);
      const desc = typeof item.description === 'string' ? item.description : '';
      const head = `${rarity ? `${rarity} ` : ''}${cat}${attune}`;
      return clampSummary([head, stats.join(', ') || desc].filter(Boolean).join(' · '));
    }

    case 'class': {
      const cls = data as Partial<CompendiumClass>;
      const hd = cls.hitDie ? `d${cls.hitDie} HD` : '';
      const saves = Array.isArray(cls.saves) && cls.saves.length > 0 ? `Saves ${cls.saves.join('/')}` : '';
      const prim = Array.isArray(cls.primaryStats) && cls.primaryStats.length > 0 ? `Primary ${cls.primaryStats.join('/')}` : '';
      return clampSummary([hd, saves, prim].filter(Boolean).join(' · ') || `${entry.name} class`);
    }

    case 'subclass': {
      const sub = data as Partial<CompendiumSubclass>;
      const prefix = sub.className ? `${sub.className} subclass` : 'Subclass';
      return clampSummary([prefix, sub.brief ?? ''].filter(Boolean).join(' · '));
    }

    case 'race': {
      const race = data as Partial<CompendiumRace>;
      const spd = race.walkSpeed ? `${race.walkSpeed} ft` : '';
      const dv = race.darkvision ? `DV ${race.darkvision} ft` : '';
      const firstTrait = Array.isArray(race.traits) && race.traits[0] ? race.traits[0] : '';
      return clampSummary([spd, dv, firstTrait].filter(Boolean).join(' · ') || `${entry.name} species`);
    }

    case 'background': {
      const bg = data as Partial<CompendiumBackground>;
      const skills = Array.isArray(bg.skills) && bg.skills.length > 0 ? `Skills: ${bg.skills.join(', ')}` : '';
      return clampSummary([skills, bg.brief ?? ''].filter(Boolean).join(' · ') || `${entry.name} background`);
    }

    case 'feat': {
      const feat = data as Partial<CompendiumFeat>;
      const asi = Array.isArray(feat.asiChoices) && feat.asiChoices.length > 0 ? `+1 ${feat.asiChoices.slice(0, 3).join('/')}` : '';
      return clampSummary([asi, feat.brief ?? ''].filter(Boolean).join(' · ') || `${entry.name} feat`);
    }

    case 'condition': {
      const cond = data as Partial<CompendiumCondition>;
      return clampSummary(`Condition · ${cond.description ?? cond.bullets?.[0] ?? entry.name}`);
    }

    case 'rule': {
      const rule = data as Partial<CompendiumRule>;
      const cat = rule.category ? `${rule.category} · ` : 'Rule · ';
      return clampSummary(`${cat}${rule.description ?? entry.name}`);
    }

    case 'invocation':
    case 'metamagic':
    case 'infusion':
    case 'fighting_style': {
      const opt = data as Partial<CompendiumClassOption>;
      const label =
        entry.kind === 'fighting_style'
          ? 'Fighting Style'
          : entry.kind === 'invocation'
            ? 'Invocation'
            : entry.kind === 'metamagic'
              ? 'Metamagic'
              : 'Infusion';
      const req = opt.minLevel ? `Lv ${opt.minLevel}+` : '';
      return clampSummary([[label, req].filter(Boolean).join(' '), opt.brief ?? ''].filter(Boolean).join(' · '));
    }
  }
}
