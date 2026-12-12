/**
 * The play guide (Character.playbook): live numbers in card text, and the view the panel renders.
 *
 * Card text keeps the old sheet's {{key|label}} rules links (the rich text renderer turns them into
 * tooltips) and writes numbers as {=expression} or {=expression|format}. An expression is numbers,
 * names, + - * / and parentheses, and max(a, b) / min(a, b). Unknown names make the placeholder
 * print "?" so a card about a row the character no longer has does not break.
 *
 * Names (all from derive, for any character):
 *   level, pb, tier (cantrip damage tier), sneakDice, ac (without the Shield spell), acTotal,
 *   initiative, speed (walk), fly (fly speed before conditions), carried, capacity, maxHp,
 *   spellDc, spellAttack, mod.STR … mod.CHA, score.STR … score.CHA, save.STR … save.CHA,
 *   skill.<skill key> (e.g. skill.stealth), passive.perception / insight / investigation,
 *   attack.<attack id>.hit, attack.<attack id>.average, attack.<attack id>.dc
 * Formats: signed (+8), 1 (one decimal: 24.5), round (whole number). Default: the number as is.
 */
import { ABILITY_KEYS, SKILLS } from '../model/catalog/rules';
import { PLAYBOOK_CATEGORIES } from '../model/catalog/playbook';
import type { Character, PlaybookCard } from '../model/types';
import { derive } from './derive';
import { rulingsOf } from './rulings';
import type { Derived } from './types';

export type PlaybookValues = Record<string, number>;

/** Every name a card can use, with its value for this character. */
export function playbookValues(character: Character, derived: Derived = derive(character, rulingsOf(character))): PlaybookValues {
  const d = derived;
  const v: PlaybookValues = {
    level: d.level,
    pb: d.proficiencyBonus,
    tier: d.cantripTier,
    sneakDice: d.sneakAttack.dice,
    ac: d.ac.base.total,
    acTotal: d.ac.total.total,
    initiative: d.initiative.bonus.total,
    speed: d.movement.walk,
    fly: d.movement.flyBase,
    carried: d.load.carried,
    capacity: d.load.capacity,
    maxHp: d.hp.max,
    spellDc: d.spellcasting.saveDc.total,
    spellAttack: d.spellcasting.attackBonus.total,
    'passive.perception': d.passives.perception.total,
    'passive.insight': d.passives.insight.total,
    'passive.investigation': d.passives.investigation.total,
  };
  for (const k of ABILITY_KEYS) {
    v[`mod.${k}`] = d.abilities[k].mod;
    v[`score.${k}`] = d.abilities[k].score;
    v[`save.${k}`] = d.saves[k].bonus.total;
  }
  for (const s of SKILLS) v[`skill.${s.key}`] = d.skills[s.key].bonus.total;
  for (const a of d.attacks) {
    if (a.toHit) v[`attack.${a.id}.hit`] = a.toHit.total;
    if (a.saveDc != null) v[`attack.${a.id}.dc`] = a.saveDc;
    v[`attack.${a.id}.average`] = a.average;
  }
  return v;
}

// --- a small expression reader: + - * / ( ) max() min(), names and numbers -----------------------

type Token = { t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'op'; v: string };

function tokenize(src: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^[0-9]*\.?[0-9]+/.exec(src.slice(i));
      if (!m) return null;
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_.-]*/.exec(src.slice(i))!;
      // A name may contain '-' (attack ids); a '-' followed by a space or a digit is subtraction.
      let name = m[0];
      while (name.endsWith('-') || name.endsWith('.')) name = name.slice(0, -1);
      out.push({ t: 'name', v: name });
      i += name.length;
      continue;
    }
    if ('+-*/(),'.includes(ch)) {
      out.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    return null;
  }
  return out;
}

/** Evaluates an expression with the names given; null when it cannot be read or a name is unknown. */
export function evaluateExpression(src: string, values: PlaybookValues): number | null {
  const read = tokenize(src);
  if (!read) return null;
  const tokens: Token[] = read;
  let pos = 0;
  let failed = false;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v;

  function primary(): number {
    const tok = tokens[pos++];
    if (!tok) {
      failed = true;
      return 0;
    }
    if (tok.t === 'num') return tok.v;
    if (tok.t === 'op' && tok.v === '(') {
      const n = sum();
      if (!isOp(')')) failed = true;
      pos++;
      return n;
    }
    if (tok.t === 'op' && tok.v === '-') return -primary();
    if (tok.t === 'name') {
      if ((tok.v === 'max' || tok.v === 'min') && isOp('(')) {
        pos++;
        const args = [sum()];
        while (isOp(',')) {
          pos++;
          args.push(sum());
        }
        if (!isOp(')')) failed = true;
        pos++;
        return tok.v === 'max' ? Math.max(...args) : Math.min(...args);
      }
      if (!Object.hasOwn(values, tok.v)) {
        failed = true;
        return 0;
      }
      return values[tok.v]!;
    }
    failed = true;
    return 0;
  }
  function product(): number {
    let n = primary();
    while (isOp('*') || isOp('/')) {
      const op = tokens[pos++]!.v;
      const r = primary();
      n = op === '*' ? n * r : n / r;
    }
    return n;
  }
  function sum(): number {
    let n = product();
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++]!.v;
      const r = product();
      n = op === '+' ? n + r : n - r;
    }
    return n;
  }
  const result = sum();
  if (failed || pos !== tokens.length || !Number.isFinite(result)) return null;
  return result;
}

function format(n: number, fmt: string | undefined): string {
  switch (fmt) {
    case 'signed':
      return n >= 0 ? `+${n}` : `${n}`;
    case '1':
      return n.toFixed(1);
    case 'round':
      return String(Math.round(n));
    default:
      return String(Math.round(n * 100) / 100);
  }
}

const PLACEHOLDER = /\{=([^}|]+)(?:\|([a-z0-9]+))?\}/g;

/** Fills the {=expression|format} placeholders of one text. */
export function renderPlaybookText(text: string, values: PlaybookValues): string {
  return text.replace(PLACEHOLDER, (_all, expr: string, fmt?: string) => {
    const n = evaluateExpression(expr, values);
    return n == null ? '?' : format(n, fmt);
  });
}

/** The placeholders of a text that cannot be filled for this character (unknown names, typos). */
export function unresolvedPlaceholders(text: string, values: PlaybookValues): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PLACEHOLDER)) if (evaluateExpression(m[1]!, values) == null) out.push(m[0]);
  return out;
}

export interface PlaybookCardView {
  id: string;
  name: string;
  category: string;
  categoryLabel: string;
  /** Rendered texts: numbers filled in, {{key|label}} links and HTML emphasis kept for the rich text renderer. */
  badge: string;
  when: string;
  steps: string[];
  payoff: string;
  raw: string;
  homebrew: boolean;
  /** The record as stored (with placeholders), for the editor. */
  record: PlaybookCard;
}

export interface PlaybookView {
  /** Filter buttons: 'all' first, then each category that has cards, with counts. */
  categories: { id: string; label: string; count: number }[];
  cards: PlaybookCardView[];
}

/** The play guide as the panel shows it: cards in order with live numbers, and the category filters. */
export function playbookView(character: Character, derived?: Derived): PlaybookView {
  const cards = character.playbook ?? [];
  const values = playbookValues(character, derived);
  const label = (id: string) => PLAYBOOK_CATEGORIES.find((c) => c.id === id)?.label ?? id;
  const views = cards.map<PlaybookCardView>((card) => ({
    id: card.id,
    name: card.name,
    category: card.category,
    categoryLabel: label(card.category),
    badge: renderPlaybookText(card.badge, values),
    when: renderPlaybookText(card.when, values),
    steps: card.steps.map((s) => renderPlaybookText(s, values)),
    payoff: renderPlaybookText(card.payoff, values),
    raw: renderPlaybookText(card.raw, values),
    homebrew: card.origin === 'homebrew',
    record: card,
  }));
  const ids = [...PLAYBOOK_CATEGORIES.map((c) => c.id), ...cards.map((c) => c.category).filter((id) => !PLAYBOOK_CATEGORIES.some((c) => c.id === id))];
  const categories = [
    { id: 'all', label: 'All', count: cards.length },
    ...[...new Set(ids)].map((id) => ({ id, label: label(id), count: cards.filter((c) => c.category === id).length })).filter((c) => c.count > 0),
  ];
  return { categories, cards: views };
}
