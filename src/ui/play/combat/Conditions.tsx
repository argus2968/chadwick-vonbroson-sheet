/**
 * Conditions. The stage shows only the ones that are on, as bold stamps (a press takes one off),
 * beside one chunky "+ Condition" key. That key, or K from anywhere, opens the picker: every
 * condition, the six levels of exhaustion, and the situation switches for you and for the target,
 * each with its mark and what it does in one line. Type to filter; Enter sets the marked row and
 * closes, Shift+Enter sets it and stays, a click sets it and stays. Escape closes the picker only.
 *
 * Whether the picker is open is `live.pickerOpen` (the UI store), so a key handler can open it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Command } from 'cmdk';
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react';
import { usePlay } from '../../view/PlayContext';
import type { StateGroup } from '../../view/controller';
import type { StateDef } from '../../view/types';
import { Key } from '../../primitives/kit';
import { useTip } from '../../primitives/Tooltip';
import { Mark } from '../../seams/marks';
import { Fn } from './parts';

/** What each level of exhaustion adds (PHB p. 291). Levels add up: level 3 has the effects of 1 and 2 as well. */
export const EXHAUSTION_LEVELS = [
  'Disadvantage on ability checks.',
  'Speed halved.',
  'Disadvantage on attack rolls and saving throws.',
  'Hit point maximum halved.',
  'Speed reduced to 0.',
  'Death.',
];

interface Entry {
  value: string;
  kind: StateGroup | 'exhaustion';
  id: string;
  name: string;
  tag: string;
  mark: 'condition' | 'situation';
  effect: string;
  on: boolean;
  valence?: 'favour' | 'harm' | undefined;
  level?: number;
  term?: string | undefined;
}

/** Whole words first: every word typed must be in the name or the effect; a name that starts with it ranks first. */
const match = (value: string, search: string, keywords?: string[]): number => {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const name = (keywords?.[0] ?? value).toLowerCase();
  const hay = (keywords ?? [value]).join(' ').toLowerCase();
  if (!q.split(/\s+/).every((w) => hay.includes(w))) return 0;
  return name.startsWith(q) ? 1 : name.includes(q) ? 0.8 : 0.5;
};

function useEntries(): { conditions: Entry[]; exhaustion: Entry[]; you: Entry[]; target: Entry[] } {
  const { view, live } = usePlay();
  const of = (kind: StateGroup, defs: StateDef[], mark: Entry['mark'], onIds: string[]): Entry[] =>
    defs.map((d) => ({ value: `${kind}:${d.id}`, kind, id: d.id, name: d.name, tag: d.tag, mark, effect: d.effect, on: onIds.includes(d.id), valence: d.valence, term: d.term }));
  return {
    conditions: of('conditions', view.states.conditions, 'condition', live.conditions),
    exhaustion: EXHAUSTION_LEVELS.map((effect, i) => ({ value: `exhaustion:${i + 1}`, kind: 'exhaustion' as const, id: String(i + 1), name: `Exhaustion ${i + 1}`, tag: 'exhaustion', mark: 'condition' as const, effect, on: live.exhaustion >= i + 1, valence: 'harm' as const, level: i + 1 })),
    you: of('states', view.states.self, 'situation', live.states),
    target: of('targetStates', view.states.target, 'situation', live.targetStates),
  };
}

/** Where the picker opens: on its key when that is in view, else on the roll bar or the outcome strip, where the eyes are; with none of them in view, at the top of the window. */
function anchorOf(): Element | { getBoundingClientRect(): DOMRect } {
  const inView = (el: Element | null): el is Element => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 24 && r.top < window.innerHeight - 24;
  };
  for (const sel of ['[data-condition-key]', '.rollbar__head', '.strip']) {
    const el = document.querySelector(sel);
    if (inView(el)) return el;
  }
  return { getBoundingClientRect: () => new DOMRect(Math.max(10, window.innerWidth / 2 - 280), 12, 0, 0) };
}

export function ConditionPicker() {
  const { live, act } = usePlay();
  const open = live.pickerOpen;
  const entries = useEntries();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  // how the row was chosen: Enter closes, Shift+Enter and a click stay
  const how = useRef<'enter' | 'stay'>('stay');
  const back = useRef<HTMLElement | null>(null);
  const { refs, floatingStyles, isPositioned } = useFloating({
    open,
    strategy: 'fixed',
    placement: 'top-start',
    middleware: [
      offset(10),
      flip({ padding: 10 }),
      shift({ padding: 10 }),
      size({
        padding: 10,
        apply({ availableHeight, elements }) {
          elements.floating.style.setProperty('--picker-max', `${Math.max(220, Math.min(560, availableHeight))}px`);
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    back.current = active instanceof HTMLElement && active !== document.body ? active : null;
    refs.setReference(anchorOf());
    setQuery('');
    setSelected('');
  }, [open, refs]);
  // the filter takes the keyboard once the picker is placed (it is invisible, so unfocusable, until then)
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (open && isPositioned) input.current?.focus({ preventScroll: true });
  }, [open, isPositioned]);
  const close = () => {
    act.setPickerOpen(false);
    // the keyboard goes back to where it was (the key that opened it, an attack row)
    const to = back.current;
    window.setTimeout(() => (to && to.isConnected ? to.focus({ preventScroll: true }) : undefined), 0);
  };
  useEffect(() => {
    if (!open) return;
    // Escape closes this layer only; a rule card opened from inside it closes first
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.tip')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.('.picker, .tip, [data-condition-key]')) return;
      act.setPickerOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;

  const run = (e: Entry) => {
    if (e.kind === 'exhaustion') act.setExhaustion(live.exhaustion === e.level ? (e.level ?? 1) - 1 : (e.level ?? 0));
    else act.toggleState(e.kind, e.id);
    if (how.current === 'enter') close();
    how.current = 'stay';
  };
  const row = (e: Entry) => (
    <Command.Item key={e.value} value={e.value} keywords={[e.name, e.effect]} className="picker__row" data-on={e.on} data-valence={e.valence ?? 'none'} onSelect={() => run(e)}>
      <span className="picker__mark">
        <Mark group={e.mark} id={e.tag} size={20} />
      </span>
      <span className="picker__text">
        <b>{e.kind === 'exhaustion' ? `Level ${e.level}` : e.name}</b>
        <span>{e.effect}</span>
      </span>
      <span className="picker__state">{e.on ? 'On' : 'Off'}</span>
      {e.term && (
        <span className="picker__fn" onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => ev.stopPropagation()}>
          <Fn k={e.term} label={e.name} />
        </span>
      )}
    </Command.Item>
  );
  const onCount = [...entries.conditions, ...entries.you, ...entries.target].filter((e) => e.on).length + (live.exhaustion > 0 ? 1 : 0);
  return createPortal(
    <div ref={refs.setFloating} className="picker-pos" style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}>
      <Command
        className="picker"
        label="Conditions and situation"
        loop
        filter={match}
        value={selected}
        onValueChange={setSelected}
        onKeyDown={(e) => {
          if (e.key === 'Enter') how.current = e.shiftKey ? 'stay' : 'enter';
        }}
      >
        <div className="picker__query">
          <span className="picker__title">
            Conditions <Key>K</Key>
          </span>
          <Command.Input ref={input} autoFocus value={query} onValueChange={setQuery} placeholder="Type to filter: prone, hidden, exhaustion" aria-label="Filter conditions and situations" />
          <span className="picker__count">{onCount} on</span>
        </div>
        <Command.List className="picker__list">
          <Command.Empty className="picker__empty">No condition or situation matches “{query.trim()}”.</Command.Empty>
          <Command.Group heading="Conditions" className="picker__group">
            {entries.conditions.map(row)}
          </Command.Group>
          <Command.Group heading={`Exhaustion${live.exhaustion ? `: level ${live.exhaustion}` : ''}`} className="picker__group">
            {entries.exhaustion.map(row)}
          </Command.Group>
          <Command.Group heading="You" className="picker__group">
            {entries.you.map(row)}
          </Command.Group>
          <Command.Group heading="Target" className="picker__group">
            {entries.target.map(row)}
          </Command.Group>
        </Command.List>
        <footer className="picker__foot">
          <span>
            <Key>↑</Key>
            <Key>↓</Key> move
          </span>
          <span>
            <Key>Enter</Key> set and close
          </span>
          <span>
            <Key>⇧ Enter</Key> set and stay
          </span>
          <span>
            <Key>Esc</Key> close
          </span>
        </footer>
      </Command>
    </div>,
    document.body,
  );
}

/** The conditions that are on, as stamps, and the key that opens the picker. `children`: other stamps of what is on (situation switches). */
export function ConditionStamps({ children }: { children?: ReactNode }) {
  const { view, live, act } = usePlay();
  const tip = useTip();
  const on = view.states.conditions.filter((d) => live.conditions.includes(d.id));
  const others = Array.isArray(children) ? children.length > 0 : !!children;
  return (
    <div className="conds" role="group" aria-label="Conditions">
      <button
        type="button"
        className="conds__add"
        data-condition-key
        data-first-condition
        aria-haspopup="dialog"
        aria-expanded={live.pickerOpen}
        aria-keyshortcuts="K"
        aria-label="Add or remove a condition"
        onClick={() => act.setPickerOpen(!live.pickerOpen)}
      >
        <b aria-hidden="true">+</b>
        Condition
        <Key>K</Key>
      </button>
      {on.length === 0 && live.exhaustion === 0 && !others && <span className="conds__none">No conditions on you. K lists every condition and situation.</span>}
      {on.map((d) => (
        <span key={d.id} className="cstamp" data-valence={d.valence ?? 'none'} data-state-id={d.id} {...tip(d.term)}>
          <button type="button" className="cstamp__off" aria-label={`${d.name}: on. Press to take it off`} onClick={() => act.toggleState('conditions', d.id)}>
            <Mark group="condition" id={d.tag} size={18} />
            <b>{d.name}</b>
            <i aria-hidden="true">×</i>
          </button>
          <Fn k={d.term} label={d.name} />
        </span>
      ))}
      {live.exhaustion > 0 && (
        <span className="cstamp cstamp--exh" data-valence="harm" data-state-id="exhaustion" {...tip('exhaustion-rules')}>
          <button type="button" className="cstamp__step" aria-label="Lower exhaustion by one level" onClick={() => act.setExhaustion(live.exhaustion - 1)}>
            −
          </button>
          <Mark group="condition" id="exhaustion" size={18} />
          <b>Exhaustion {live.exhaustion}</b>
          <button type="button" className="cstamp__step" aria-label="Raise exhaustion by one level" disabled={live.exhaustion >= 6} onClick={() => act.setExhaustion(live.exhaustion + 1)}>
            +
          </button>
        </span>
      )}
      {children}
    </div>
  );
}
