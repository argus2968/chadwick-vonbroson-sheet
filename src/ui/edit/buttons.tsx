/**
 * Add (+), edit (pencil) and delete (x), and the inline undo strip that replaces a blocking
 * "are you sure?" dialog: a delete happens at once and the strip offers it back for a while.
 */
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import clsx from 'clsx';
import { emitEditEvent } from './events';
import '../../styles/edit.css';

const Glyph = ({ d, title }: { d: string; title?: string }) => (
  <svg className="ek-glyph" viewBox="0 0 14 14" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
    {title && <title>{title}</title>}
    <path d={d} />
  </svg>
);
const PLUS = 'M7 1.5v11M1.5 7h11';
const PENCIL = 'M2 12l.7-3.1L9.4 2.2a1.2 1.2 0 0 1 1.7 0l.7.7a1.2 1.2 0 0 1 0 1.7L5.1 11.3Z M8.3 3.3l2.4 2.4';
const CROSS = 'M2.5 2.5l9 9M11.5 2.5l-9 9';

interface IconBtnProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** What the press does, e.g. "Edit Silvered Dagger". Used as the accessible name and tooltip. */
  label: string;
  size?: 'sm' | 'md';
}

/** A big + plate that adds a record. With children it prints them beside the + ("Add item"). */
export function AddButton({ label, size = 'md', className, children, onClick, ...rest }: IconBtnProps & { children?: ReactNode }) {
  return (
    <button
      type="button"
      className={clsx('ek-add', className)}
      data-size={size}
      aria-label={children ? undefined : label}
      title={label}
      onClick={(e) => {
        emitEditEvent({ kind: 'open', target: label });
        onClick?.(e);
      }}
      {...rest}
    >
      <span className="ek-add__plus">
        <Glyph d={PLUS} />
      </span>
      {children && <span className="ek-add__text">{children}</span>}
    </button>
  );
}

/** A small square plate with a pencil: opens the editor of one record. */
export function EditButton({ label, size = 'md', className, onClick, ...rest }: IconBtnProps) {
  return (
    <button
      type="button"
      className={clsx('ek-icon', className)}
      data-size={size}
      data-kind="edit"
      aria-label={label}
      title={label}
      onClick={(e) => {
        emitEditEvent({ kind: 'open', target: label });
        onClick?.(e);
      }}
      {...rest}
    >
      <Glyph d={PENCIL} />
    </button>
  );
}

/**
 * A small square plate with an x: deletes at once (no dialog). Pair it with an undo path: an
 * EditList shows its own tombstone row; elsewhere render an <UndoStrip>.
 */
export function DeleteButton({ label, size = 'md', className, onClick, ...rest }: IconBtnProps) {
  return (
    <button
      type="button"
      className={clsx('ek-icon', className)}
      data-size={size}
      data-kind="delete"
      aria-label={label}
      title={label}
      onClick={(e) => {
        emitEditEvent({ kind: 'delete', target: label });
        onClick?.(e);
      }}
      {...rest}
    >
      <Glyph d={CROSS} />
    </button>
  );
}

export interface UndoStripProps {
  /** What was deleted, e.g. "Silvered Dagger". */
  what: string;
  onUndo(): void;
  /** Called when the time runs out (the deletion stands). */
  onExpire?(): void;
  /** How long the undo is offered. */
  ms?: number;
  className?: string;
}

/**
 * An inline strip printed where the deleted thing was: "Deleted: X  [Undo]", with a bar that
 * runs down. It sits in the flow of the list, never over other controls.
 */
export function UndoStrip({ what, onUndo, onExpire, ms = 8000, className }: UndoStripProps) {
  const expire = useRef(onExpire);
  expire.current = onExpire;
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const t = setTimeout(() => expire.current?.(), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return (
    <div className={clsx('ek-undo', className)} role="status" style={{ ['--ek-undo-ms' as string]: `${ms}ms` }}>
      <span className="ek-undo__x" aria-hidden="true">
        <Glyph d={CROSS} />
      </span>
      <span className="ek-undo__what">
        Deleted: <b>{what}</b>
      </span>
      <button
        ref={btn}
        type="button"
        className="ek-undo__btn"
        onClick={() => {
          emitEditEvent({ kind: 'undo', target: what });
          onUndo();
        }}
      >
        Undo
      </button>
      <i className="ek-undo__time" aria-hidden="true" />
    </div>
  );
}
