/**
 * Pieces the Inventory, Spells and Features panels share: the live Character for editors, the
 * strip that shows what the last change bent, a deletion with an undo path, plain words for the
 * old sheet's shorthand, and the section heads.
 *
 * Nothing here names a character: every list comes from the store, every change is a registered
 * command through `act.command` (docs/ADAPTER.md).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { sheetStore, useSheet } from '../../../store/store';
import type { Character } from '../../../model/types';
import { usePlay } from '../../view/PlayContext';
import { UndoStrip } from '../../edit/buttons';
import { plainWords } from '../../tooltips/plain';
import type { Territory } from '../../theme/territory';
import '../../../styles/panels-isf.css';

export { plainWords };

/** The Character in the store: editors read records from it (the view leaves fields out). */
export function useCharacter(): Character {
  return useSheet((s) => s.character);
}

/** A url-safe id from a name, unique against the ids given. */
export function newId(name: string, taken: readonly string[], fallback = 'record'): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || fallback;
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/**
 * What the last change bent, and the last refusal, printed where the change was made. A warning
 * never blocks: the change is already done; the strip says what it bends and where the rule is.
 * Only shows warnings that arrived while this panel was on screen.
 */
export function RuleStrip({ className }: { className?: string }) {
  const { live, act } = usePlay();
  const seen = useRef<{ warnings: unknown; refusal: unknown } | null>(null);
  if (seen.current === null) seen.current = { warnings: live.warnings, refusal: live.refusal };
  const fresh = live.warnings !== seen.current.warnings || live.refusal !== seen.current.refusal;
  if (!fresh || (!live.warnings.length && !live.refusal)) return null;
  return (
    <div className={clsx('isf-rules', className)} role="status">
      {live.refusal && (
        <p className="isf-rules__row" data-kind="refusal">
          <span className="isf-rules__tag">Not done</span>
          <span className="isf-rules__text">{live.refusal}</span>
        </p>
      )}
      {live.warnings.map((w) => (
        <p key={`${w.code}:${w.recordId ?? ''}`} className="isf-rules__row" data-kind="warning">
          <span className="isf-rules__tag">Bends RAW</span>
          <span className="isf-rules__text">
            {w.text}
            {w.source && <cite className="isf-rules__src">{w.source}</cite>}
          </span>
        </p>
      ))}
      <button type="button" className="isf-rules__ok" onClick={() => act.dismissWarnings()} aria-label="Dismiss the rule note">
        OK
      </button>
    </div>
  );
}

export interface Tomb {
  key: string;
  label: string;
  /** The store's undo step of the deletion: undo is exact while it is still the last change. */
  step: unknown;
  restore(): void;
}

/**
 * A deletion that can be taken back: `remove` runs the delete command and leaves an undo strip.
 * Undo uses the store's undo when the deletion is still the last change (everything comes back
 * exactly, contents of a container included); later it puts the record back with its add command.
 */
export function useTombs() {
  const { act } = usePlay();
  const [tombs, setTombs] = useState<Tomb[]>([]);
  const lastStep = () => sheetStore().getState().past.at(-1);
  // A deletion that Z took back (or any undo past it) is no longer a deletion: its strip goes, so it
  // never offers to restore what is already there and never holds the lists down.
  const past = useSheet((s) => s.past);
  useEffect(() => {
    setTombs((all) => {
      const left = all.filter((t) => t.step === undefined || t.step === null || (past as unknown[]).includes(t.step));
      return left.length === all.length ? all : left;
    });
  }, [past]);
  const remove = (label: string, run: () => boolean, restore: () => void) => {
    if (!run()) return;
    const step = lastStep();
    setTombs((t) => [...t, { key: `${label}:${Date.now()}`, label, step, restore }]);
  };
  const undo = (t: Tomb) => {
    if (t.step !== undefined && lastStep() === t.step) act.undo();
    else t.restore();
    setTombs((all) => all.filter((x) => x.key !== t.key));
  };
  const strips = (
    <>
      {tombs.map((t) => (
        <UndoStrip key={t.key} what={t.label} onUndo={() => undo(t)} onExpire={() => setTombs((all) => all.filter((x) => x.key !== t.key))} />
      ))}
    </>
  );
  return { remove, strips, count: tombs.length };
}

/** A section of a panel: a heavy rule, a cut label plate, a count, tools on the right. */
export function Section({
  title,
  count,
  territory,
  tools,
  children,
  className,
  id,
}: {
  title: ReactNode;
  count?: ReactNode;
  territory?: Territory | null;
  tools?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={clsx('isf-sec', className)} data-territory={territory ?? undefined} aria-labelledby={id}>
      <header className="isf-sec__head">
        <h3 className="isf-sec__title" id={id}>
          {title}
        </h3>
        {count != null && <span className="isf-sec__count">{count}</span>}
        <span className="isf-sec__grow" />
        {tools}
      </header>
      {children}
    </section>
  );
}

/** Filter chips: one choice from a row, with counts. Arrow keys move along the row. */
export function Chips<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { id: V; label: string; count?: number; territory?: Territory | null }[]; onChange(v: V): void }) {
  return (
    <div className="isf-chips" role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          className="isf-chip"
          data-territory={o.territory ?? undefined}
          onClick={() => onChange(o.id)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const next = options[(i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length]!;
            onChange(next.id);
            const row = e.currentTarget.parentElement;
            requestAnimationFrame(() => row?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
          }}
        >
          <span>{o.label}</span>
          {o.count != null && <b className="isf-chip__n">{o.count}</b>}
        </button>
      ))}
    </div>
  );
}

/** Words for a recharge value of the model. */
export const RECHARGE_WORDS: Record<string, string> = {
  short: 'short or long rest',
  long: 'long rest',
  dawn: 'dawn',
  dusk: 'dusk',
  manual: 'by hand',
  'short rest': 'short or long rest',
  'long rest': 'long rest',
  sunset: 'dusk',
};

/** Keeps a value for `ms` after it was set, then clears it (a pressed control's settle). */
export function useFlash<T>(ms = 900): [T | null, (v: T) => void] {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    if (v === null) return;
    const t = setTimeout(() => setV(null), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return [v, setV];
}
