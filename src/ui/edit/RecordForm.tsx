/**
 * A form for adding or editing one record, generated from a field list. The same component edits
 * an item, an attack, a spell, a feature, a pool, or a record type that does not exist yet: it
 * reads and writes plain JSON by dot paths and knows nothing about the store or the rules.
 *
 * Keyboard: Enter in a one-line field saves the whole form; Ctrl+Enter saves from anywhere;
 * Escape first puts back the field being typed in, then a second Escape cancels the form.
 * Rule warnings show beside their fields and never block saving; only malformed input
 * (an empty required field, a broken dice formula) does.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import clsx from 'clsx';
import { NumberField, RankToggle, SelectField, TextField, ToggleField, type Rank } from './controls';
import { emitEditEvent } from './events';
import type { FieldError, FieldSpec, RuleWarning, WarningsInput } from './types';
import '../../styles/edit.css';

// ---- dot paths over plain JSON -------------------------------------------------------------

export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** A copy of `obj` with `path` set to `value`; objects on the way are copied, missing ones created. */
export function setPath<T extends Record<string, unknown>>(obj: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split('.');
  const key = head!;
  const next = { ...obj } as Record<string, unknown>;
  if (!rest.length) next[key] = value;
  else {
    const child = next[key];
    next[key] = setPath(child != null && typeof child === 'object' && !Array.isArray(child) ? (child as Record<string, unknown>) : {}, rest.join('.'), value);
  }
  return next as T;
}

// ---- dice formulas -------------------------------------------------------------------------

/** 1d8+3, 2d6, 1d8 + 1d6 - 1, 4: dice terms and whole numbers joined by + or -. */
export const DICE_FORMULA = /^\s*[+-]?\s*(\d*d\d+|\d+)(\s*[+-]\s*(\d*d\d+|\d+))*\s*$/i;

export function diceError(text: string): string | null {
  if (!text.trim()) return null;
  return DICE_FORMULA.test(text) ? null : 'Dice like 1d8+3 or 2d6 + 1d4.';
}

// ---- validation ----------------------------------------------------------------------------

export function fieldError(spec: FieldSpec, value: unknown): FieldError | null {
  const empty = value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);
  if (spec.required && empty) return { text: `${spec.label} cannot be empty.` };
  if (spec.kind === 'dice' && typeof value === 'string') {
    const msg = diceError(value);
    if (msg) return { text: msg };
  }
  if (spec.kind === 'number' && value != null && typeof value !== 'number') return { text: 'A number, please.' };
  return null;
}

const DEFAULT_SPAN: Record<FieldSpec['kind'], number> = {
  text: 3,
  textarea: 6,
  number: 2,
  select: 2,
  rank: 3,
  toggle: 2,
  dice: 3,
  tags: 6,
};

// ---- the form ------------------------------------------------------------------------------

export interface RecordFormProps<T extends Record<string, unknown>> {
  /** Heading, e.g. "New item" or "Edit Silvered Dagger". */
  title: ReactNode;
  fields: FieldSpec[];
  value: T;
  onCommit(record: T): void;
  onCancel(): void;
  warnings?: WarningsInput;
  /** Label of the save button. */
  commitLabel?: string;
  /** Record type, for the semantic events ("item", "attack" ...). */
  recordType?: string;
  /** Extra content under the fields (a preview, a delete button). */
  footer?: ReactNode;
  className?: string;
  autoFocus?: boolean;
}

export function RecordForm<T extends Record<string, unknown>>({
  title,
  fields,
  value,
  onCommit,
  onCancel,
  warnings,
  commitLabel = 'Save',
  recordType,
  footer,
  className,
  autoFocus = true,
}: RecordFormProps<T>) {
  const [draft, setDraftState] = useState<T>(value);
  const draftRef = useRef<T>(value);
  const [showErrors, setShowErrors] = useState(false);
  const root = useRef<HTMLFormElement>(null);
  const setDraft = (key: string, v: unknown) => {
    draftRef.current = setPath(draftRef.current, key, v);
    setDraftState(draftRef.current);
  };

  useEffect(() => {
    if (!autoFocus) return;
    root.current?.querySelector<HTMLElement>('input, textarea, button.ek-select, [role="radio"][tabindex="0"], [role="switch"]')?.focus({ preventScroll: true });
    emitEditEvent({ kind: 'open', target: recordType });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = fields.filter((f) => !f.when || f.when(draft));
  const warnMap = useMemo(() => (typeof warnings === 'function' ? warnings(draft) : (warnings ?? {})), [warnings, draft]);
  const errors = visible.map((f) => [f.key, fieldError(f, getPath(draft, f.key))] as const).filter(([, e]) => e);

  const submit = () => {
    const current = draftRef.current;
    const errs = fields.filter((f) => !f.when || f.when(current)).map((f) => fieldError(f, getPath(current, f.key))).filter(Boolean);
    if (errs.length) {
      setShowErrors(true);
      emitEditEvent({ kind: 'invalid', target: recordType });
      return;
    }
    const warned = Object.values(typeof warnings === 'function' ? warnings(current) : (warnings ?? {})).some((w) => w?.length);
    emitEditEvent({ kind: 'commit', target: recordType, warned });
    onCommit(current);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };
  const onKey = (e: KeyboardEvent<HTMLFormElement>) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      // let the focused field commit its text first
      (t as HTMLInputElement).blur?.();
      setTimeout(submit, 0);
    } else if (e.key === 'Enter' && t instanceof HTMLInputElement && t.type === 'text') {
      e.preventDefault();
      e.stopPropagation();
      setTimeout(submit, 0);
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault();
      e.stopPropagation();
      emitEditEvent({ kind: 'cancel', target: recordType });
      onCancel();
    }
  };

  return (
    <form ref={root} className={clsx('ek-form', className)} onSubmit={onSubmit} onKeyDown={onKey} noValidate>
      <header className="ek-form__head">
        <h3 className="ek-form__title">{title}</h3>
        <span className="ek-form__keys" aria-hidden="true">
          <kbd>Enter</kbd> save <kbd>Esc</kbd> cancel
        </span>
      </header>
      <div className="ek-form__grid">
        {visible.map((f) => (
          <div key={f.key} className="ek-form__cell" style={{ gridColumn: `span ${f.span ?? DEFAULT_SPAN[f.kind]}` }}>
            <FieldFor
              spec={f}
              value={getPath(draft, f.key)}
              onChange={(v) => setDraft(f.key, v)}
              warnings={warnMap[f.key]}
              error={showErrors ? (errors.find(([k]) => k === f.key)?.[1] ?? null) : null}
            />
          </div>
        ))}
      </div>
      {showErrors && errors.length > 0 && (
        <p className="ek-form__errors" role="alert">
          {errors.length === 1 ? 'One field needs fixing before this can be saved.' : `${errors.length} fields need fixing before this can be saved.`}
        </p>
      )}
      <footer className="ek-form__foot">
        {footer}
        <span className="ek-form__grow" />
        <button
          type="button"
          className="ek-btn"
          data-tone="paper"
          onClick={() => {
            emitEditEvent({ kind: 'cancel', target: recordType });
            onCancel();
          }}
        >
          Cancel
        </button>
        <button type="submit" className="ek-btn" data-tone="ink">
          {commitLabel}
        </button>
      </footer>
    </form>
  );
}

/** One field of the form, by kind. Text commits on every keystroke into the draft (the form saves later). */
function FieldFor({ spec, value, onChange, warnings, error }: { spec: FieldSpec; value: unknown; onChange(v: unknown): void; warnings?: RuleWarning[]; error: FieldError | null }) {
  const common = { label: spec.label, hint: spec.hint, warnings, name: spec.label };
  let control: ReactNode;
  switch (spec.kind) {
    case 'number':
      control = (
        <NumberField
          {...common}
          value={typeof value === 'number' ? value : null}
          onCommit={onChange}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          nullable={spec.nullable}
          unit={spec.unit}
        />
      );
      break;
    case 'select':
      control = <SelectField {...common} value={(value as string | number | null) ?? null} options={spec.options ?? []} onCommit={onChange} placeholder={spec.placeholder} />;
      break;
    case 'rank':
      control = <RankToggle {...common} value={((value as number) ?? 0) as Rank} onCommit={onChange} />;
      break;
    case 'toggle':
      control = <ToggleField {...common} value={!!value} onCommit={onChange} />;
      break;
    case 'tags':
      control = (
        <TextField
          {...common}
          value={Array.isArray(value) ? value.join(', ') : String(value ?? '')}
          onCommit={(t) => onChange(splitTags(t))}
          onDraft={(t) => onChange(splitTags(t))}
          placeholder={spec.placeholder ?? 'Comma separated'}
        />
      );
      break;
    default:
      control = (
        <TextField
          {...common}
          value={String(value ?? '')}
          onCommit={onChange}
          onDraft={onChange}
          multiline={spec.kind === 'textarea'}
          mono={spec.kind === 'dice'}
          placeholder={spec.placeholder}
          validate={spec.kind === 'dice' ? diceError : undefined}
        />
      );
  }
  return (
    <div className="ek-form__field" data-error={!!error}>
      {control}
      {error && (
        <div className="ek-error" role="alert">
          {error.text}
        </div>
      )}
    </div>
  );
}

const splitTags = (t: string): string[] =>
  t
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
