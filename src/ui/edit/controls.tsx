/**
 * The editing kit's value controls. Each takes `value` and `onCommit` and knows nothing about the
 * store. Keyboard everywhere: Enter commits, Escape puts the value back (a second Escape is left
 * to the surrounding form or panel), arrows step numbers and move through choices.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { FloatingPortal, autoUpdate, flip, offset, shift, size as sizeMiddleware, useFloating } from '@floating-ui/react';
import clsx from 'clsx';
import { emitEditEvent } from './events';
import type { FieldError, RuleWarning, SelectOption } from './types';
import '../../styles/edit.css';

// ---------------------------------------------------------------------------------------------
// shell: label tab, the control, then warnings and errors under it
// ---------------------------------------------------------------------------------------------

export function WarningNote({ warning }: { warning: RuleWarning }) {
  return (
    <div className="ek-warn" role="note">
      <span className="ek-warn__tag" aria-hidden="true">
        Bends RAW
      </span>
      <span className="ek-warn__text">
        <span className="sr-only">Rule warning: </span>
        {warning.text}
        {warning.source && <cite className="ek-warn__src">{warning.source}</cite>}
      </span>
    </div>
  );
}

export function ErrorNote({ error }: { error: FieldError }) {
  return (
    <div className="ek-error" role="alert">
      {error.text}
    </div>
  );
}

interface ShellProps {
  label?: ReactNode;
  hint?: ReactNode;
  warnings?: RuleWarning[];
  error?: FieldError | null;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/** A labelled control with its hint, rule warnings (non-blocking) and error (blocking). */
export function FieldShell({ label, hint, warnings, error, htmlFor, className, children }: ShellProps) {
  const warned = !!warnings?.length;
  return (
    <div className={clsx('ek-shell', className)} data-warned={warned} data-error={!!error}>
      {label != null && (
        <label className="ek-label" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && <div className="ek-hint">{hint}</div>}
      {error && <ErrorNote error={error} />}
      {warnings?.map((w, i) => <WarningNote key={w.id ?? i} warning={w} />)}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// number: stepper plates and typing
// ---------------------------------------------------------------------------------------------

export interface NumberFieldProps {
  value: number | null;
  onCommit(value: number | null): void;
  label?: ReactNode;
  hint?: ReactNode;
  warnings?: RuleWarning[];
  /** Hard limits of the data type. Rules limits belong in `warnings`, never here. */
  min?: number;
  max?: number;
  step?: number;
  /** Empty means null ("not stated"). */
  nullable?: boolean;
  unit?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Show + on positive numbers (modifiers). */
  signed?: boolean;
  disabled?: boolean;
  id?: string;
  /** Accessible name when there is no visible label. */
  name?: string;
  className?: string;
}

const clamp = (v: number, min?: number, max?: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
const roundStep = (v: number) => Math.round(v * 1000) / 1000;
const fmtNum = (v: number | null, signed?: boolean) => (v == null ? '' : signed && v > 0 ? `+${v}` : String(v));

export function parseNumber(text: string, nullable?: boolean): { ok: true; value: number | null } | { ok: false } {
  const t = text.trim().replace(/^\+/, '').replace(',', '.');
  if (t === '') return nullable ? { ok: true, value: null } : { ok: false };
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(t)) return { ok: false };
  const n = Number(t);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

export function NumberField({
  value,
  onCommit,
  label,
  hint,
  warnings,
  min,
  max,
  step = 1,
  nullable,
  unit,
  size = 'md',
  signed,
  disabled,
  id,
  name,
  className,
}: NumberFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [text, setText] = useState<string | null>(null); // null = not editing
  const [error, setError] = useState<FieldError | null>(null);
  const [bump, setBump] = useState<{ n: number; dir: 1 | -1 }>({ n: 0, dir: 1 });
  const input = useRef<HTMLInputElement>(null);

  const commit = (v: number | null) => {
    if (v !== value) {
      onCommit(v);
      emitEditEvent({ kind: 'commit', target: typeof label === 'string' ? label : name, warned: !!warnings?.length });
    }
  };
  const stepBy = (dir: 1 | -1, mult = 1) => {
    if (disabled) return;
    const base = text != null ? (parseNumber(text, nullable) as { ok: boolean; value?: number | null }).value ?? value ?? 0 : value ?? 0;
    const next = roundStep(clamp((base ?? 0) + dir * step * mult, min, max));
    if (text != null) setText(String(next));
    setError(null);
    setBump((b) => ({ n: b.n + 1, dir }));
    emitEditEvent({ kind: 'step', target: typeof label === 'string' ? label : name, direction: dir });
    commit(next);
  };
  const finish = (): boolean => {
    if (text == null) return true;
    const p = parseNumber(text, nullable);
    if (!p.ok) {
      setError({ text: nullable ? 'A number, or empty for none.' : 'A number, please.' });
      emitEditEvent({ kind: 'invalid', target: name });
      return false;
    }
    const v = p.value == null ? null : roundStep(clamp(p.value, min, max));
    setText(null);
    setError(null);
    commit(v);
    return true;
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      stepBy(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : 1);
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      stepBy(e.key === 'PageUp' ? 1 : -1, 10);
    } else if (e.key === 'Enter') {
      if (!finish()) {
        e.preventDefault();
        e.stopPropagation();
      }
    } else if (e.key === 'Escape') {
      if (text != null && text !== fmtNum(value, signed)) {
        e.preventDefault();
        e.stopPropagation();
        setText(fmtNum(value, signed));
        setError(null);
        emitEditEvent({ kind: 'cancel', target: name });
      }
    }
  };

  // press and hold a stepper to repeat
  const hold = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  const stopHold = () => {
    clearTimeout(hold.current.t);
    clearInterval(hold.current.i);
  };
  useEffect(() => stopHold, []);
  const holdProps = (dir: 1 | -1) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      stepBy(dir, e.shiftKey ? 10 : 1);
      stopHold();
      hold.current.t = setTimeout(() => {
        hold.current.i = setInterval(() => stepBy(dir), 70);
      }, 420);
    },
    onPointerUp: stopHold,
    onPointerLeave: stopHold,
    onPointerCancel: stopHold,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        stepBy(dir, e.shiftKey ? 10 : 1);
      }
    },
  });

  const atMin = min != null && value != null && value <= min;
  const atMax = max != null && value != null && value >= max;
  return (
    <FieldShell label={label} hint={hint} warnings={warnings} error={error} htmlFor={inputId} className={className}>
      <div className="ek-num" data-size={size} data-disabled={disabled} data-warned={!!warnings?.length}>
        <button type="button" className="ek-num__step" aria-label={`Decrease${name ? ` ${name}` : ''}`} tabIndex={-1} disabled={disabled || atMin} {...holdProps(-1)}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M1.5 6h9" />
          </svg>
        </button>
        <span className="ek-num__well">
          <input
            ref={input}
            id={inputId}
            className="ek-num__input"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            aria-label={label == null ? name : undefined}
            aria-invalid={!!error}
            disabled={disabled}
            value={text ?? fmtNum(value, signed)}
            placeholder={nullable ? '—' : undefined}
            onFocus={(e) => {
              setText(fmtNum(value, signed));
              requestAnimationFrame(() => e.target.select());
            }}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onBlur={() => {
              if (!finish()) {
                setText(null);
                setError(null);
              }
            }}
            onKeyDown={onKey}
            onWheel={(e) => {
              if (document.activeElement !== e.currentTarget) return;
              e.preventDefault();
              stepBy(e.deltaY < 0 ? 1 : -1);
            }}
          />
          <span key={bump.n} className="ek-num__kick" data-dir={bump.dir} data-on={bump.n > 0} aria-hidden="true" />
          {unit && <span className="ek-num__unit">{unit}</span>}
        </span>
        <button type="button" className="ek-num__step" aria-label={`Increase${name ? ` ${name}` : ''}`} tabIndex={-1} disabled={disabled || atMax} {...holdProps(1)}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M1.5 6h9M6 1.5v9" />
          </svg>
        </button>
      </div>
    </FieldShell>
  );
}

// ---------------------------------------------------------------------------------------------
// text: one line or several
// ---------------------------------------------------------------------------------------------

export interface TextFieldProps {
  value: string;
  onCommit(value: string): void;
  label?: ReactNode;
  hint?: ReactNode;
  warnings?: RuleWarning[];
  multiline?: boolean;
  /** Visible rows of a multi-line field before it grows. */
  rows?: number;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** Monospace (dice formulas, codes). */
  mono?: boolean;
  /** Malformed when this returns a message; the commit is refused. */
  validate?(value: string): string | null;
  id?: string;
  name?: string;
  className?: string;
  /** Called on every keystroke (forms keep a live draft with it). */
  onDraft?(value: string): void;
}

export function TextField({
  value,
  onCommit,
  label,
  hint,
  warnings,
  multiline,
  rows = 3,
  placeholder,
  maxLength,
  required,
  disabled,
  size = 'md',
  mono,
  validate,
  id,
  name,
  className,
  onDraft,
}: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<FieldError | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  // the value when typing began: Escape goes back to it even when a form keeps a live draft
  const start = useRef(value);

  const current = text ?? value;
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [current, multiline]);

  const check = (t: string): string | null => {
    if (required && !t.trim()) return 'This cannot be empty.';
    return validate ? validate(t) : null;
  };
  const finish = (): boolean => {
    if (text == null) return true;
    const msg = check(text);
    if (msg) {
      setError({ text: msg });
      emitEditEvent({ kind: 'invalid', target: name });
      return false;
    }
    setText(null);
    setError(null);
    if (text !== value) {
      onCommit(text);
      emitEditEvent({ kind: 'commit', target: typeof label === 'string' ? label : name, warned: !!warnings?.length });
    }
    return true;
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const commitKey = e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey);
    if (commitKey) {
      if (!finish()) {
        e.preventDefault();
        e.stopPropagation();
      } else if (multiline) e.preventDefault();
    } else if (e.key === 'Escape') {
      if (text != null && text !== start.current) {
        e.preventDefault();
        e.stopPropagation();
        setText(null);
        setError(null);
        onDraft?.(start.current);
        emitEditEvent({ kind: 'cancel', target: name });
      }
    }
  };
  const common = {
    id: inputId,
    className: clsx('ek-text__input', mono && 'ek-text__input--mono'),
    value: current,
    placeholder,
    maxLength,
    disabled,
    spellCheck: !mono,
    'aria-label': label == null ? name : undefined,
    'aria-invalid': !!error,
    onFocus: () => {
      start.current = value;
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setText(e.target.value);
      setError(null);
      onDraft?.(e.target.value);
    },
    onBlur: () => {
      if (!finish()) {
        // a malformed value is not kept: the field shows the last good value again
        setText(null);
        onDraft?.(start.current);
      }
    },
    onKeyDown: onKey,
  };
  return (
    <FieldShell label={label} hint={hint ?? (multiline ? 'Ctrl+Enter saves' : undefined)} warnings={warnings} error={error} htmlFor={inputId} className={className}>
      <div className="ek-text" data-size={size} data-multiline={!!multiline} data-warned={!!warnings?.length} data-dirty={text != null && text !== value}>
        {multiline ? <textarea ref={area} rows={rows} {...common} /> : <input type="text" autoComplete="off" {...common} />}
      </div>
    </FieldShell>
  );
}

// ---------------------------------------------------------------------------------------------
// select: a plate that opens a printed list (or a segmented row for a few short options)
// ---------------------------------------------------------------------------------------------

export interface SelectFieldProps<V extends string | number> {
  value: V | null;
  options: SelectOption<V>[];
  onCommit(value: V): void;
  label?: ReactNode;
  hint?: ReactNode;
  warnings?: RuleWarning[];
  /** 'auto': segmented for up to 4 short options, otherwise a list. */
  variant?: 'auto' | 'list' | 'segmented';
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  id?: string;
  name?: string;
  className?: string;
}

export function SelectField<V extends string | number>({
  value,
  options,
  onCommit,
  label,
  hint,
  warnings,
  variant = 'auto',
  placeholder = 'Choose',
  disabled,
  size = 'md',
  id,
  name,
  className,
}: SelectFieldProps<V>) {
  const autoId = useId();
  const btnId = id ?? autoId;
  const segmented = variant === 'segmented' || (variant === 'auto' && options.length <= 4 && options.every((o) => o.label.length <= 12));
  const choose = (v: V) => {
    if (v !== value) {
      onCommit(v);
      emitEditEvent({ kind: 'commit', target: typeof label === 'string' ? label : name, warned: !!warnings?.length });
    }
  };
  return (
    <FieldShell label={label} hint={hint} warnings={warnings} htmlFor={btnId} className={className}>
      {segmented ? (
        <Segmented id={btnId} value={value} options={options} onChoose={choose} disabled={disabled} size={size} name={name} />
      ) : (
        <ListSelect id={btnId} value={value} options={options} onChoose={choose} disabled={disabled} size={size} placeholder={placeholder} name={name} />
      )}
    </FieldShell>
  );
}

function Segmented<V extends string | number>({
  id,
  value,
  options,
  onChoose,
  disabled,
  size,
  name,
}: {
  id: string;
  value: V | null;
  options: SelectOption<V>[];
  onChoose(v: V): void;
  disabled?: boolean;
  size: 'sm' | 'md';
  name?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  const move = (dir: number) => {
    const next = options[(Math.max(0, idx) + dir + options.length) % options.length]!;
    onChoose(next.value);
    refs.current[options.indexOf(next)]?.focus();
  };
  return (
    <div className="ek-seg" role="radiogroup" id={id} aria-label={name} data-size={size} data-disabled={disabled}>
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value || (idx < 0 && i === 0) ? 0 : -1}
          className="ek-seg__opt"
          disabled={disabled}
          title={o.hint}
          onClick={() => onChoose(o.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
              e.preventDefault();
              e.stopPropagation();
              move(1);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
              e.preventDefault();
              e.stopPropagation();
              move(-1);
            }
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ListSelect<V extends string | number>({
  id,
  value,
  options,
  onChoose,
  disabled,
  size,
  placeholder,
  name,
}: {
  id: string;
  value: V | null;
  options: SelectOption<V>[];
  onChoose(v: V): void;
  disabled?: boolean;
  size: 'sm' | 'md';
  placeholder: string;
  name?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listId = useId();
  const btn = useRef<HTMLButtonElement | null>(null);
  const { refs, floatingStyles } = useFloating({
    open,
    placement: 'bottom-start',
    middleware: [
      offset(5),
      flip({ padding: 10 }),
      shift({ padding: 10 }),
      sizeMiddleware({
        padding: 10,
        apply({ rects, availableHeight, elements }) {
          Object.assign(elements.floating.style, { minWidth: `${rects.reference.width}px`, maxHeight: `${Math.max(140, Math.min(320, availableHeight))}px` });
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const current = options.find((o) => o.value === value);
  const openList = () => {
    if (disabled) return;
    setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
    emitEditEvent({ kind: 'open', target: name });
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  // a press outside closes the list
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (refs.floating.current?.contains(t) || btn.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  });
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openList();
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setHi(e.key === 'Home' ? 0 : options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const o = options[hi];
      if (o) onChoose(o.value);
      close();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
      close(e.key === 'Escape');
    } else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      const from = options.findIndex((o, i) => i > hi && o.label.toLowerCase().startsWith(k));
      const any = from >= 0 ? from : options.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (any >= 0) setHi(any);
    }
  };
  return (
    <>
      <button
        ref={(el) => {
          btn.current = el;
          refs.setReference(el);
        }}
        id={id}
        type="button"
        className="ek-select"
        data-size={size}
        data-open={open}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${hi}` : undefined}
        aria-label={name}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKey}
      >
        <span className="ek-select__v" data-empty={!current}>
          {current?.label ?? placeholder}
        </span>
        <svg className="ek-select__chev" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 4.2 6 8.2l4-4" />
        </svg>
      </button>
      {open && (
        <FloatingPortal>
          <ul ref={refs.setFloating} id={listId} role="listbox" className="ek-list" style={floatingStyles} aria-label={name}>
            {options.map((o, i) => (
              <li
                key={String(o.value)}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.value === value}
                data-hi={i === hi}
                className="ek-list__opt"
                onPointerEnter={() => setHi(i)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChoose(o.value);
                  close();
                }}
              >
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </li>
            ))}
          </ul>
        </FloatingPortal>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// rank: none, proficient, expertise
// ---------------------------------------------------------------------------------------------

export type Rank = 0 | 1 | 2;
export const RANK_LABELS: [string, string, string] = ['None', 'Proficient', 'Expertise'];

export interface RankToggleProps {
  value: Rank;
  onCommit(value: Rank): void;
  label?: ReactNode;
  hint?: ReactNode;
  warnings?: RuleWarning[];
  /** 'segmented': three labelled cells. 'mark': one printed mark that cycles on a press (for rows). */
  variant?: 'segmented' | 'mark';
  /** Highest rank offered (1 for saving throws). */
  maxRank?: 1 | 2;
  labels?: [string, string, string];
  disabled?: boolean;
  name?: string;
  className?: string;
}

export function RankToggle({ value, onCommit, label, hint, warnings, variant = 'segmented', maxRank = 2, labels = RANK_LABELS, disabled, name, className }: RankToggleProps) {
  const ranks = ([0, 1, 2] as Rank[]).filter((r) => r <= maxRank);
  const set = (r: Rank) => {
    if (r === value) return;
    onCommit(r);
    emitEditEvent({ kind: 'commit', target: typeof label === 'string' ? label : name, warned: !!warnings?.length });
  };
  const onKey = (e: KeyboardEvent) => {
    const n = Number(e.key);
    if (e.key.length === 1 && ranks.includes(n as Rank)) {
      e.preventDefault();
      e.stopPropagation();
      set(n as Rank);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      set(Math.min(maxRank, value + 1) as Rank);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      set(Math.max(0, value - 1) as Rank);
    }
  };
  if (variant === 'mark')
    return (
      <button
        type="button"
        className={clsx('ek-rankmark', className)}
        data-rank={value}
        data-warned={!!warnings?.length}
        disabled={disabled}
        aria-label={`${name ?? 'Rank'}: ${labels[value]}. Press to change.`}
        title={warnings?.length ? `${labels[value]} · ${warnings.map((w) => w.text).join(' · ')}` : labels[value]}
        onClick={() => set(((value + 1) % (maxRank + 1)) as Rank)}
        onKeyDown={onKey}
      >
        <i />
      </button>
    );
  return (
    <FieldShell label={label} hint={hint} warnings={warnings} className={className}>
      <div className="ek-rank" role="radiogroup" aria-label={name ?? (typeof label === 'string' ? label : 'Rank')} data-disabled={disabled}>
        {ranks.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={value === r}
            tabIndex={value === r ? 0 : -1}
            className="ek-rank__opt"
            data-rank={r}
            disabled={disabled}
            onClick={() => set(r)}
            onKeyDown={onKey}
          >
            <i className="ek-rank__mark" data-rank={r} aria-hidden="true" />
            {labels[r]}
          </button>
        ))}
      </div>
    </FieldShell>
  );
}

// ---------------------------------------------------------------------------------------------
// toggle: yes / no
// ---------------------------------------------------------------------------------------------

export interface ToggleFieldProps {
  value: boolean;
  onCommit(value: boolean): void;
  label?: ReactNode;
  hint?: ReactNode;
  warnings?: RuleWarning[];
  /** Words printed on the two halves. */
  words?: [string, string];
  disabled?: boolean;
  name?: string;
  className?: string;
}

export function ToggleField({ value, onCommit, label, hint, warnings, words = ['No', 'Yes'], disabled, name, className }: ToggleFieldProps) {
  const id = useId();
  return (
    <FieldShell label={label} hint={hint} warnings={warnings} htmlFor={id} className={className}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label == null ? name : undefined}
        className="ek-toggle"
        data-on={value}
        disabled={disabled}
        onClick={() => {
          onCommit(!value);
          emitEditEvent({ kind: 'commit', target: typeof label === 'string' ? label : name, warned: !!warnings?.length });
        }}
      >
        <span data-side="off">{words[0]}</span>
        <span data-side="on">{words[1]}</span>
      </button>
    </FieldShell>
  );
}
