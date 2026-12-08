/**
 * The rules text and the modifier breakdowns, read from src/rules for the character in the app's
 * store. Rebuilt when that Character object changes (cached per object), so numbers inside card text
 * follow live play.
 *
 * The text is the old sheet's own, word for word, with two adaptations for things that would be
 * false on this sheet: a source line that only says how to press the old sheet's controls ("Click
 * chip to toggle") is replaced by what the entry is, and a sentence that only gives such an
 * instruction is left out. The two entries that describe the old interface itself are written for
 * this one.
 */
import { derive, rulingsOf } from '../../character/engine';
import type { Character } from '../../character/model/types';
import { sheetStore } from '../../character/store/store';
import { GLOSSARY_KEYS, breakdownCard, buildAllTerms, cardTotalText } from '../../character/rules';
import type { UiBonusPart } from '../types';
import type { TipEntry } from './source';

const ROW_TAG: [string, string][] = [
  ['ab-', 'Ability'],
  ['save-', 'Saving throw'],
  ['skill-', 'Skill'],
  ['tool-', 'Tool'],
  ['atkh-', 'Attack roll'],
  ['atkd-', 'Damage'],
  ['cond-', 'Condition · 2014 PHB Appendix A'],
  ['tst-', 'The target'],
  ['st-', 'Your situation'],
];

/** Phrases that name the old sheet's controls inside a sentence worth keeping. */
const REWORD: [RegExp, string][] = [
  [/Use the 1-click (.*?) buttons, backed by/, 'Roll $1, backed by'],
  [/\s*[—–-]\s*toggle Sentinel Shield OFF in Equipped Armor when sniping/i, ''],
  [/Click the Shield toggle in Equipped Armor &amp; Defense to doff it/, 'Doff it'],
  [/Toggle ★ ON to grant/, 'Grants'],
  [/Toggle <em>Light Obsc\.<\/em>/, 'Set <em>Lightly obscured</em>'],
];
/** A sentence that only tells the reader how to press something on the old sheet. */
const OLD_CONTROL = /^(?:•\s*)?(?:Click\b|Toggle\b|Hover any\b|Hold ~|Use <strong>(?:½|Copy for DM)|Checking it used automatically toggles)/;
const SUM = /^<strong>(?:Breakdown|Formula):<\/strong>/;

function tidy(text: string, dropSums = false): string {
  let t = text;
  for (const [a, b] of REWORD) t = t.replace(a, b);
  return t
    .split(/<br\s*\/?>/)
    .map((seg) =>
      seg
        .split(/(?<=[.!?])\s+(?=[A-Z•<(])/)
        .filter((s) => !OLD_CONTROL.test(s.trim()))
        .join(' '),
    )
    .filter((seg) => seg.trim() !== '' && !(dropSums && SUM.test(seg.trim())))
    .join('<br>');
}

const OWN: Record<string, TipEntry> = {
  'ck-help': {
    title: 'Rule cards',
    tag: 'This sheet',
    body: 'Point at an underlined term to open its card. Keep pointing until the bar along the top fills, or click the term, and the card is <strong>pinned</strong>: it stays open while you read the terms inside it, up to four cards deep.',
    note: '<strong>Esc</strong> closes one card per press, deepest first. A click elsewhere closes them all.',
  },
  'dm-state-help': {
    title: 'Line for the DM',
    tag: 'This sheet',
    body: 'Every roll is written as one line (what was rolled, the dice, the total and why) and copied to the clipboard as it lands.',
    note: '<strong>M</strong> copies the last line again.',
  },
};

interface Built {
  character: Character;
  derived: ReturnType<typeof derive>;
  built: ReturnType<typeof buildAllTerms>;
  terms: Record<string, TipEntry>;
}
let cache: Built | null = null;

/**
 * Where the cards read the character from: the app's sheet store unless something else is set.
 * The app points it at the same store the play adapter runs on (App.tsx via the adapter), tests at
 * their own store, so a card never computes from a character other than the one on screen.
 */
let source: () => Character = () => sheetStore().getState().character;
export function setTermsCharacter(get: () => Character): void {
  source = get;
  cache = null;
}
/** The character the cards are computed from now. */
export const termsCharacter = (): Character => source();

/** The terms for the store's current Character, rebuilt only when that object changes. */
function current(): Built {
  const character = source();
  if (cache?.character === character) return cache;
  const rulings = rulingsOf(character);
  const derived = derive(character, rulings);
  const built = buildAllTerms(character, derived, rulings);
  const terms: Record<string, TipEntry> = {};
  for (const [key, e] of Object.entries(built)) {
    const row = ROW_TAG.find(([pre]) => key.startsWith(pre));
    const tag = /^click\b/i.test(e.tag) ? (row?.[1] ?? '') : e.tag;
    const note = tidy(e.raw);
    terms[key] = OWN[key] ?? { title: e.title, tag, body: tidy(e.plain), ...(note ? { note } : {}) };
  }
  cache = { character, derived, built, terms };
  return cache;
}

/** Every rule entry: the 80 glossary entries and the rows of the sheet (abilities, saves, skills, attacks, conditions, states). */
export const rulesTerms = (): Record<string, TipEntry> => current().terms;
/** The entries worth listing in search: the glossary, without the rows the sheet already lists as rolls and states. */
export const RULE_KEYS: readonly string[] = GLOSSARY_KEYS;

const ABILITY: Record<string, string> = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };

export interface RulesCard {
  title: string;
  total: string;
  /** The numeric total, to check against what the sheet prints. */
  value: number;
  parts: UiBonusPart[];
  /** A score (armor class 21) prints its first part plain; a modifier prints every part signed. */
  plainFirst: boolean;
  body: string;
  note?: string;
  tag: string;
  /** Damage cards: the dice rolled besides the flat part. */
  dice: string[];
  limit?: number;
}

/** One number as a sum of what feeds it, with the rules text of the number itself. Ids: see `breakdownIds` in src/rules. */
export function rulesCard(id: string): RulesCard | undefined {
  const { character, derived, built, terms: TERMS } = current();
  const card = breakdownCard(id, character, derived);
  if (!card) return undefined;
  const row = card.termKey ? built[card.termKey] : undefined;
  const own = card.termKey ? TERMS[card.termKey] : undefined;
  const note = row ? tidy(row.raw) : '';
  return {
    title: card.title,
    total: cardTotalText(card),
    value: card.total,
    plainFirst: card.style === 'score',
    parts: card.parts.map((p) => {
      const ability = p.sourceKind === 'ability' && p.termKey?.startsWith('ab-') ? ABILITY[p.termKey.slice(3)] : undefined;
      return { label: p.label === 'Base' && ability ? `${ability} modifier` : p.label, value: p.value, ...(p.termKey && TERMS[p.termKey] ? { term: p.termKey } : {}) };
    }),
    body: row ? tidy(row.plain, true) : '',
    ...(note ? { note } : {}),
    tag: own?.tag ?? '',
    dice: (card.dice ?? []).map((d) => `${d.dice} ${d.label}${d.doublesOnCrit ? '' : ' (never doubles)'}`),
    ...(card.limit !== undefined ? { limit: card.limit } : {}),
  };
}
