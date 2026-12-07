/**
 * Rule warnings on the play screen. The engine lists everything on the character that bends the
 * active rules (src/engine/warnings.ts); nothing is ever blocked. Here:
 *
 *   useRuleWarnings()   the list, for the character in the store
 *   <WarnMark />        a small mark that sits by the value that bends a rule; pointing at it (or
 *                       focusing it) prints what it bends and the book and page
 *   <WarnCount />       the count on the mast; it opens the whole list
 *
 * Any track can put a WarnMark by a value: `<WarnMark match="DEX" />` (a record id: an ability key,
 * `skill:<key>`, `tool:<id>`, `save:<ability>`, `hit-dice:<die>`, an item or pool id) or
 * `<WarnMark match="attunement-limit" />` (a warning code).
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { FloatingPortal, autoUpdate, flip, offset, shift, useFloating, type Placement } from '@floating-ui/react';
import clsx from 'clsx';
import { ruleWarnings } from '../../../engine/warnings';
import type { RuleWarningEntry } from '../../../engine/warnings';
import { SKILL_BY_KEY } from '../../../model/catalog/rules';
import type { Character, SkillKey } from '../../../model/types';
import { useSheet } from '../../../store/store';
import '../../../styles/widgets.css';

const ABILITY_NAME: Record<string, string> = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };

/** Every rule warning of the character in the store. The same array until the character changes. */
export function useRuleWarnings(): RuleWarningEntry[] {
  const character = useSheet((s) => s.character);
  return ruleWarnings(character);
}

/** Which record a warning is about, in words. */
export function warnedRecord(c: Character, w: RuleWarningEntry): string | null {
  const id = w.recordId;
  if (!id) return w.code === 'load-over-capacity' ? 'Carried load' : w.code === 'max-hp-override' ? 'Maximum hit points' : w.code === 'attunement-limit' ? 'Attuned items' : null;
  if (ABILITY_NAME[id]) return `${ABILITY_NAME[id]} score`;
  const [kind, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  if (kind === 'skill') return SKILL_BY_KEY[rest as SkillKey]?.name ?? rest;
  if (kind === 'tool') return c.proficiencies.tools.find((t) => t.id === rest)?.name ?? rest;
  if (kind === 'save') return `${ABILITY_NAME[rest] ?? rest} saving throws`;
  if (kind === 'hit-dice') return `${rest} hit dice`;
  return c.items.find((i) => i.id === id)?.name ?? c.resources.find((r) => r.id === id)?.name ?? id;
}

const matches = (w: RuleWarningEntry, match: string | ((w: RuleWarningEntry) => boolean)): boolean => (typeof match === 'function' ? match(w) : w.recordId === match || w.code === match);

/** The warnings that concern one value. */
export function useWarningsFor(match: string | ((w: RuleWarningEntry) => boolean)): RuleWarningEntry[] {
  return useRuleWarnings().filter((w) => matches(w, match));
}

const TAG: Record<RuleWarningEntry['severity'], string> = { warning: 'Bends a rule', info: 'Set by hand' };

function Entry({ w, record }: { w: RuleWarningEntry; record?: string | null }) {
  return (
    <li className="warn__row" data-severity={w.severity}>
      <span className="warn__tag">{TAG[w.severity]}</span>
      <div className="warn__body">
        {record && <b className="warn__rec">{record}</b>}
        <p className="warn__text">{w.text}</p>
        {w.source && <cite className="warn__src">{w.source}</cite>}
      </div>
    </li>
  );
}

function useNote(open: boolean, placement: Placement) {
  return useFloating({ open, placement, middleware: [offset(7), flip({ padding: 10 }), shift({ padding: 10 })], whileElementsMounted: autoUpdate });
}

interface MarkProps {
  /** A record id, a warning code, or a test. */
  match: string | ((w: RuleWarningEntry) => boolean);
  /** Printed on a dark slab (the mast) instead of the stock. */
  onSlab?: boolean;
  className?: string;
}

/**
 * The mark by a value that bends a rule. It draws nothing while the value bends none, so it can sit
 * by every editable number at no cost. It informs: pressing it only pins its note.
 */
export function WarnMark({ match, onSlab, className }: MarkProps) {
  const list = useWarningsFor(match);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = (hover || pinned) && list.length > 0;
  const { refs, floatingStyles } = useNote(open, 'bottom-start');
  const id = useId();
  useEffect(() => {
    if (!pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setPinned(false);
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (refs.floating.current?.contains(t) || (refs.reference.current as Element | null)?.contains(t)) return;
      setPinned(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [pinned, refs]);
  if (!list.length) return null;
  const info = list.every((w) => w.severity === 'info');
  return (
    <>
      <button
        ref={refs.setReference}
        type="button"
        className={clsx('warnmark', className)}
        data-slab={onSlab || undefined}
        data-severity={info ? 'info' : 'warning'}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={`${info ? 'Set by hand' : 'Rule warning'}: ${list.map((w) => w.text).join(' ')}`}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((p) => !p);
        }}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 0.6 11.6 11H0.4z" />
          <path className="warnmark__bang" d="M5.3 4.1h1.4l-.25 3.6h-.9zM5.35 8.5h1.3v1.3h-1.3z" />
        </svg>
      </button>
      {open && (
        <FloatingPortal>
          <ul ref={refs.setFloating} id={id} className="warn warn--note" role="tooltip" style={floatingStyles}>
            {list.map((w) => (
              <Entry key={w.id} w={w} />
            ))}
          </ul>
        </FloatingPortal>
      )}
    </>
  );
}

/**
 * The count of rule warnings on the mast. Nothing is printed while the sheet bends no rule. A
 * press opens the list: what each one bends, the book and page, and which record.
 */
export function WarnCount({ children }: { children?: ReactNode }) {
  const list = useRuleWarnings();
  const character = useSheet((s) => s.character);
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles } = useNote(open, 'bottom-end');
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      setOpen(false);
      (refs.reference.current as HTMLElement | null)?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (refs.floating.current?.contains(t) || (refs.reference.current as Element | null)?.contains(t)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, refs]);
  useEffect(() => {
    if (!list.length) setOpen(false);
  }, [list.length]);
  if (!list.length) return null;
  const bends = list.filter((w) => w.severity === 'warning').length;
  const byHand = list.length - bends;
  const label = bends ? `${bends} rule${bends === 1 ? '' : 's'} bent` : `${byHand} set by hand`;
  return (
    <>
      <button
        ref={refs.setReference}
        type="button"
        className="tool tool--warn"
        data-severity={bends ? 'warning' : 'info'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${label}${bends && byHand ? `, ${byHand} set by hand` : ''}: ${open ? 'close' : 'open'} the list`}
        onClick={() => setOpen((o) => !o)}
      >
        <svg className="tool__warn" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 0.6 11.6 11H0.4z" />
        </svg>
        <b className="tool__n">{list.length}</b>
        {children ?? (bends ? (bends === 1 ? 'Rule bent' : 'Rules bent') : 'By hand')}
      </button>
      {open && (
        <FloatingPortal>
          <div ref={refs.setFloating} className="warn warn--list" role="dialog" aria-label="Rule warnings" style={floatingStyles}>
            <header className="warn__head">
              <h3>Rule warnings</h3>
              <p>Every change is applied. These only say what bends the rules in use.</p>
            </header>
            <ul className="warn__rows">
              {list.map((w) => (
                <Entry key={w.id} w={w} record={warnedRecord(character, w)} />
              ))}
            </ul>
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
