/**
 * Small parts every editable section shares: the pencil that switches a section, the slip of stock
 * that holds a record with several fields beside the thing it edits, and a chip list for plain
 * lists of words (languages, proficiencies).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { FloatingPortal, autoUpdate, flip, offset, shift, useFloating, type Placement } from '@floating-ui/react';
import clsx from 'clsx';
import { emitEditEvent } from '../../edit';
import { Key } from '../../primitives/kit';
import { EDIT_KEY, useEditMode, useEditing, type EditSection } from './editMode';
import '../../../styles/mast-edit.css';

const PENCIL = 'M2 12l.7-3.1L9.4 2.200a1.200 1.200 0 0 1 1.700 0l.7.7a1.200 1.200 0 0 1 0 1.700L5.100 11.300Z M8.300 3.300l2.400 2.400';
const CHECK = 'M2 7.5 5.5 11 12 3.500';

/** The pencil on a section: one press turns that section's values into controls, another puts them back. */
export function Pencil({ section, label, onSlab, className }: { section: EditSection; label: string; onSlab?: boolean; className?: string }) {
  const on = useEditing(section);
  const toggle = useEditMode((s) => s.toggle);
  return (
    <button
      type="button"
      className={clsx('pencil', className)}
      data-on={on}
      data-slab={onSlab || undefined}
      aria-pressed={on}
      aria-label={on ? `Stop editing ${label}` : `Edit ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        emitEditEvent({ kind: on ? 'cancel' : 'open', target: label });
        toggle(section);
      }}
    >
      <svg viewBox="0 0 14 14" aria-hidden="true">
        <path d={on ? CHECK : PENCIL} />
      </svg>
    </button>
  );
}

/** The whole-sheet switch on the mast's top strip, with its key. */
export function EditTool() {
  const any = useEditMode((s) => s.all || s.sections.length > 0);
  const toggleAll = useEditMode((s) => s.toggleAll);
  return (
    <button type="button" className="tool tool--edit" aria-pressed={any} aria-label={any ? 'Editing the sheet: press to stop' : 'Edit the sheet'} onClick={toggleAll}>
      <svg className="tool__pencil" viewBox="0 0 14 14" aria-hidden="true">
        <path d={any ? CHECK : PENCIL} />
      </svg>
      {any ? 'Done' : 'Edit'} <Key>{EDIT_KEY}</Key>
    </button>
  );
}

interface SlipProps {
  /** The element the slip belongs to; it is placed beside it. */
  anchor: HTMLElement | null;
  title: string;
  onClose(): void;
  placement?: Placement;
  width?: number;
  children: ReactNode;
}

/**
 * A slip of stock laid beside the thing being edited: for a record with several fields that has no
 * room in place (classes and levels under the name, the speed corrections on the ticket). It is not
 * a dialog: the sheet behind it stays live, every field commits on its own, and Escape or a press
 * anywhere else puts it away.
 */
export function Slip({ anchor, title, onClose, placement = 'bottom-start', width = 320, children }: SlipProps) {
  const { refs, floatingStyles, isPositioned } = useFloating({
    elements: { reference: anchor },
    open: true,
    placement,
    middleware: [offset(8), flip({ padding: 10 }), shift({ padding: 10 })],
    whileElementsMounted: autoUpdate,
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = e.target as HTMLElement | null;
      // a field first puts its own text back
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && refs.floating.current?.contains(el)) {
        el.blur();
        e.stopImmediatePropagation();
        return;
      }
      if (document.querySelector('.ek-list')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      onClose();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || refs.floating.current?.contains(t) || anchor?.contains(t) || t.closest?.('.ek-list')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [anchor, onClose, refs]);
  return (
    <FloatingPortal>
      <div ref={refs.setFloating} className="eslip" role="group" aria-label={title} style={{ ...floatingStyles, width, visibility: isPositioned ? 'visible' : 'hidden' }}>
        <header className="eslip__head">
          <h3>{title}</h3>
          <button type="button" className="eslip__close" onClick={onClose} aria-label={`Close: ${title}`}>
            Done <Key>Esc</Key>
          </button>
        </header>
        <div className="eslip__body">{children}</div>
      </div>
    </FloatingPortal>
  );
}

interface ChipsProps {
  /** What the list holds, singular: "language". */
  noun: string;
  values: string[];
  onAdd(value: string): void;
  onRemove(value: string): void;
}

/** "an armor proficiency", "a language". */
const article = (noun: string): string => (/^[aeiou]/i.test(noun.trim()) ? 'an' : 'a');

/** A plain list of words as chips: each has an x, and a field at the end adds one on Enter. */
export function Chips({ noun, values, onAdd, onRemove }: ChipsProps) {
  const [text, setText] = useState('');
  const add = () => {
    const v = text.trim();
    if (!v) return;
    onAdd(v);
    emitEditEvent({ kind: 'commit', target: noun });
    setText('');
  };
  return (
    <span className="chips">
      {values.map((v) => (
        <span key={v} className="chips__chip">
          {v}
          <button
            type="button"
            aria-label={`Remove ${noun}: ${v}`}
            onClick={() => {
              emitEditEvent({ kind: 'delete', target: v });
              onRemove(v);
            }}
          >
            <svg viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3 3l8 8M11 3l-8 8" />
            </svg>
          </button>
        </span>
      ))}
      <span className="chips__add">
        <input
          type="text"
          value={text}
          placeholder={`Add ${article(noun)} ${noun}`}
          aria-label={`Add ${article(noun)} ${noun}`}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              add();
            }
          }}
          onBlur={add}
        />
      </span>
    </span>
  );
}
