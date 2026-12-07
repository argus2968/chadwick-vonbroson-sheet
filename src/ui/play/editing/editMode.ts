/**
 * Edit mode of the play screen. Out of it, every element rolls or opens its card as in play. In it,
 * a section's values become controls in place (the kit in src/ui/edit), and every change is a
 * registered command, so it recalculates at once and undoes with Z.
 *
 * One key (F2) switches every section at once; the pencil on a section switches that section alone.
 * This is screen state only (which sections show controls): nothing of the character lives here.
 */
import { useEffect } from 'react';
import { create } from 'zustand';

/** The sections of the mast and the reference rail that can be edited in place. */
export const EDIT_SECTIONS = ['name', 'move', 'hp', 'ac', 'abilities', 'skills', 'proficiencies', 'pools', 'attacks'] as const;
export type EditSection = (typeof EDIT_SECTIONS)[number];

/**
 * The key that switches edit mode for the whole sheet. Printed on the Edit tool. F2 is the edit key
 * of spreadsheets and file managers, and it leaves every letter free for play (the attack rows take
 * the top letter row).
 */
export const EDIT_KEY = 'F2';

interface EditState {
  /** Every section is being edited (the whole-sheet key). */
  all: boolean;
  /** Sections switched on one by one with their pencils. */
  sections: EditSection[];
  toggleAll(): void;
  toggle(section: EditSection): void;
  /** Leaves edit mode everywhere. */
  done(): void;
}

export const useEditMode = create<EditState>()((set, get) => ({
  all: false,
  sections: [],
  toggleAll: () => set(get().all || get().sections.length > 0 ? { all: false, sections: [] } : { all: true, sections: [] }),
  toggle: (section) => {
    const { all, sections } = get();
    // with everything on, a pencil takes its own section out and leaves the rest in
    if (all) return set({ all: false, sections: EDIT_SECTIONS.filter((s) => s !== section) });
    set({ sections: sections.includes(section) ? sections.filter((s) => s !== section) : [...sections, section] });
  },
  done: () => set({ all: false, sections: [] }),
}));

/** Whether this section shows its controls. */
export const useEditing = (section: EditSection): boolean => useEditMode((s) => s.all || s.sections.includes(section));
/** Whether any section is being edited. */
export const useAnyEditing = (): boolean => useEditMode((s) => s.all || s.sections.length > 0);

/**
 * Layers that close on Escape before edit mode does: a list, a card, a slip, the rule warnings, a
 * menu, a dialog. Escape closes one layer at a time.
 */
const LAYERS = '.ek-list, .tip, .slip, .eslip, .warn--list, .warn--note, .conc__menu, .rest, [role="menu"], [role="dialog"], [cmdk-root]';

const isTyping = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/**
 * The keys of edit mode, and the mark on the page that edit mode is on (`data-editing` on the root
 * element, for the stylesheets). Mounted once, by the mast.
 *   F2      edit the whole sheet, or stop editing (from inside a field too: the field commits first)
 *   Escape  stop editing: one layer, after a field has given up the keyboard and any card is closed
 */
export function useEditKeys(blocked: boolean): void {
  const any = useAnyEditing();
  useEffect(() => {
    const root = document.documentElement;
    if (any) root.dataset.editing = 'true';
    else delete root.dataset.editing;
    return () => {
      delete root.dataset.editing;
    };
  }, [any]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blocked || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const typing = isTyping(e.target);
      const st = useEditMode.getState();
      if (e.key === 'Escape') {
        // a field first puts its text back and gives up the keyboard; open lists and cards close themselves
        const inForm = e.target instanceof Element && !!e.target.closest('.ek-form');
        if (typing || inForm || !(st.all || st.sections.length) || document.querySelector(LAYERS)) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        st.done();
        return;
      }
      if (e.key !== EDIT_KEY) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (typing) (e.target as HTMLElement).blur();
      st.toggleAll();
    };
    // capture: before the sheet's own key handler, so Escape closes edit mode and nothing under it
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [blocked]);
}
