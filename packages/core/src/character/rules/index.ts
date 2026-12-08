/**
 * Rules text: the glossary, the tooltips of the sheet's rows, the markup they are written in, and
 * search over all of it. Pure functions of (character, derived).
 */
export {
  DEFAULT_TAG,
  GLOSSARY_KEYS,
  abilityEntry,
  attackDamageEntry,
  attackHitEntry,
  buildAllTerms,
  buildGlossary,
  conditionEntry,
  glossaryEntry,
  isGlossaryKey,
  resolveTerm,
  saveEntry,
  selfStateEntry,
  sheetTerms,
  skillEntry,
  targetStateEntry,
  termKey,
  toolEntry,
} from './glossary';
export type { Glossary, GlossaryEntry, SheetTerm } from './glossary';

export { decodeEntities, escapeHtml, parseRich, plainText, termKeysIn, toSafeHtml } from './richtext';
export type { RichNode } from './richtext';

export { DEFAULT_SEARCH_LIMIT, buildSearchDocs, buildSearchIndex, foldForSearch, indexDocs, search, searchRules } from './search';
export type { SearchDoc, SearchIndex, SearchKind, SearchOptions, SearchResult } from './search';

export { breakdownCard, breakdownCards, breakdownIds, cardLine, cardTotalText } from './breakdown';
export type { BreakdownCard, CardDice, CardPart, CardStyle } from './breakdown';
