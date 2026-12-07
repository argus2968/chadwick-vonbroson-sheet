/**
 * Semantic events from the editing kit, for the audio engine and the effects layer to react to.
 * The kit never plays a sound itself (ARCHITECTURE.md rule 8): it announces what happened, as a
 * `sheet:edit` CustomEvent on window, and whoever cares subscribes with `onEditEvent`.
 */
export type EditEventKind =
  | 'step' // a number was stepped up or down
  | 'commit' // a value was committed
  | 'cancel' // an edit was abandoned
  | 'open' // an editor or list opened
  | 'add' // a record was added
  | 'delete' // a record was deleted
  | 'undo' // a deletion was undone
  | 'invalid'; // a commit was refused because the input is malformed

export interface EditEvent {
  kind: EditEventKind;
  /** What was edited, e.g. a field key or a record type. */
  target?: string;
  /** For 'step': +1 or -1 (times the step size). */
  direction?: 1 | -1;
  /** true when the committed value carries a rule warning. */
  warned?: boolean;
}

export const EDIT_EVENT = 'sheet:edit';

export function emitEditEvent(e: EditEvent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<EditEvent>(EDIT_EVENT, { detail: e }));
}

export function onEditEvent(handler: (e: EditEvent) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const l = (ev: Event) => handler((ev as CustomEvent<EditEvent>).detail);
  window.addEventListener(EDIT_EVENT, l);
  return () => window.removeEventListener(EDIT_EVENT, l);
}
