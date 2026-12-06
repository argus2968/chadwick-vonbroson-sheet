/**
 * SEAM: every mark the sheet draws comes through this file. It is the marks library (src/ui/marks,
 * built separately) behind the names the sheet uses: Mark with group / id, PoolMark, markDef,
 * motifOf, MARKS. Marks are keyed by universal 5e tags (action kind, damage type, school,
 * condition, situation, movement, delivery, roll pool), never by a character's own names.
 */
export * from '../marks/compat';
export { Mark as TagMark, allMarks, KIND_TITLES, MARK_KINDS, type MarkKind, type MarkTone } from '../marks';
