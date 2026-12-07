/**
 * The inline editing kit. Every control takes a value and an onCommit and knows nothing about the
 * store; rule warnings are shown as they are handed in and never block a commit.
 *
 *   NumberField   stepper plates + typing (arrows step, Shift x10, Enter commits, Esc puts back)
 *   TextField     one line, or multiline (Ctrl+Enter commits)
 *   SelectField   a plate that opens a printed list, or a segmented row for a few short options
 *   RankToggle    none / proficient / expertise, as three cells or one cycling mark
 *   ToggleField   yes / no switch
 *   AddButton, EditButton, DeleteButton, UndoStrip
 *   RecordForm    add or edit any record from a field list (FieldSpec[])
 *   EditList      a list with + / edit / x and in-place undo, for any record type
 *   FIELDS        ready field lists for item, attack, spell, feature and pool records
 *   onEditEvent   semantic events (step, commit, delete, undo ...) for sound and effects
 */
export * from './controls';
export * from './buttons';
export { RecordForm, getPath, setPath, diceError, fieldError, DICE_FORMULA } from './RecordForm';
export type { RecordFormProps } from './RecordForm';
export { EditList } from './EditList';
export type { EditListProps } from './EditList';
export { emitEditEvent, onEditEvent, EDIT_EVENT } from './events';
export type { EditEvent, EditEventKind } from './events';
export {
  FIELDS,
  ITEM_FIELDS,
  ATTACK_FIELDS,
  SPELL_FIELDS,
  FEATURE_FIELDS,
  PLAYBOOK_FIELDS,
  POOL_FIELDS,
  itemFields,
  ITEM_KIND_OPTIONS,
  RARITY_OPTIONS,
  COST_OPTIONS,
  RECHARGE_OPTIONS,
  ABILITY_OPTIONS,
  FEATURE_SOURCE_OPTIONS,
  TERRITORY_OPTIONS,
} from './fields';
export type * from './types';
