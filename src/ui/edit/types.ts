/**
 * Types of the editing kit. The kit knows nothing about the store or the rules: every control
 * takes a value and an onCommit, and shows the rule warnings it is handed.
 */

/**
 * Something the value bends in the active ruleset. Shown beside the field; never blocks the
 * commit (the engine applies the change and reports the warning, ARCHITECTURE.md rule 4).
 */
export interface RuleWarning {
  /** One plain sentence: what is bent. */
  text: string;
  /** Book and page, or the table ruling, e.g. "DMG p. 136". */
  source?: string;
  /** Stable key for React lists and for matching an engine warning, when there is one. */
  id?: string;
}

/** Malformed input (not a rules question): this one does block the commit. */
export interface FieldError {
  text: string;
}

export interface SelectOption<V extends string | number = string> {
  value: V;
  label: string;
  /** A second line or a short note shown in the list. */
  hint?: string;
}

export type FieldKind =
  | 'text' // one line
  | 'textarea' // several lines; Ctrl+Enter commits
  | 'number' // stepper and typing
  | 'select' // one of the options
  | 'rank' // none / proficient / expertise (0, 1, 2)
  | 'toggle' // yes / no
  | 'dice' // a damage formula such as 1d8+3 + 2d6
  | 'tags'; // a comma separated list, stored as string[]

/**
 * One field of a record form. The same list of these builds the editor for any record type,
 * including types that do not exist yet: the form reads and writes `key` (a dot path such as
 * "attunement.attuned") on a plain JSON object.
 */
export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  /** For select. */
  options?: SelectOption<string | number>[];
  /** One line of help under the field. */
  hint?: string;
  placeholder?: string;
  /** Empty is malformed: blocks the commit with a message. */
  required?: boolean;
  /** Number: hard limits of the data type (quantity can never be negative). Rules limits are warnings, not these. */
  min?: number;
  max?: number;
  step?: number;
  /** Number: empty means null ("not stated"). */
  nullable?: boolean;
  /** Number: unit printed after the value, e.g. "lb". */
  unit?: string;
  /** Grid width in a form row of 6 columns: 6 = full, 3 = half, 2 = third. Default by kind. */
  span?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Show this field only when the predicate holds for the draft. */
  when?: (draft: Record<string, unknown>) => boolean;
}

/** Warnings per field key, or one function of the draft that returns them (re-run on each change). */
export type WarningsInput =
  | Record<string, RuleWarning[] | undefined>
  | ((draft: Record<string, unknown>) => Record<string, RuleWarning[] | undefined>);
