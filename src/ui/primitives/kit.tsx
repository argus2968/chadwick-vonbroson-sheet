/** Small printed parts shared by every region: keycaps, physical buttons, pips, rulers, stamps, dice lines. */
import { plainReason } from '../play/combat/words';
import { Fragment, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import clsx from 'clsx';
import { usePlay } from '../view/PlayContext';
import type { RollOutlook } from '../view/controller';
import type { DamageSpec, RollSpec } from '../view/types';
import { Mark } from '../seams/marks';
import type { Territory } from '../theme/territory';
import { sfx } from '../seams/sound';
import { signed } from '../view/format';

/** The key that works a control, printed on it. */
export const Key = ({ children }: { children: ReactNode }) => <kbd className="key">{children}</kbd>;

/**
 * What a control is printed in. 'paper' and 'ink' are the plain plates; the rest are the five
 * colour territories (src/ui/theme/territory.ts). 'verm', 'cobalt' and 'ochre' are the older names
 * of offence, defence and tempo.
 */
export type Tone = 'paper' | 'ink' | Territory | 'verm' | 'cobalt' | 'ochre';

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: Tone;
  size?: 'sm' | 'md';
  /** The hotkey printed on the button. */
  k?: string;
}

/** A physical button: a plate standing on a hard edge that it is pressed down onto. */
export function Btn({ tone = 'paper', size = 'md', k, className, children, onClick, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      className={clsx('btn', className)}
      data-tone={tone}
      data-size={size}
      onClick={(e) => {
        sfx('click');
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
      {k && <Key>{k}</Key>}
    </button>
  );
}

interface PipsProps {
  name: string;
  max: number;
  value: number;
  /** 'cobalt' is the older name of the arcane territory on a pool. */
  tone?: 'ink' | 'cobalt';
  /** The pool's colour territory. It also shapes the pip (arcane pips are lozenges). */
  territory?: Territory | null;
  /** Index of the pip a previewed action would punch. */
  preview?: number | null;
  onChange(value: number): void;
}

/**
 * A pool of uses, printed as discs. Spending one punches it out. A press on any disc spends
 * exactly one; a press on any hole restores exactly one.
 */
export function Pips({ name, max, value, tone = 'ink', territory, preview, onChange }: PipsProps) {
  return (
    <span className="pips" data-tone={tone} data-territory={territory ?? undefined} role="group" aria-label={`${name}: ${value} of ${max} left`}>
      {Array.from({ length: max }, (_, i) => {
        const spent = i >= value;
        return (
          <button
            key={i}
            type="button"
            className="pip"
            data-spent={spent}
            data-preview={preview === i && !spent}
            aria-label={spent ? `Restore one ${name}` : `Spend one ${name}`}
            onClick={() => {
              sfx('click');
              onChange(spent ? value + 1 : value - 1);
            }}
          />
        );
      })}
    </span>
  );
}

interface LetteredProps {
  name: string;
  pips: { label: string; title: string }[];
  stored: boolean[];
  tone?: 'ink' | 'cobalt';
  territory?: Territory | null;
  preview?: number | null;
  onToggle(index: number, stored: boolean): void;
}

/** Pips that each stand for one named thing, e.g. the spells held in a Ring of Spell Storing. */
export function LetteredPips({ name, pips, stored, tone = 'ink', territory, preview, onToggle }: LetteredProps) {
  return (
    <span className="pips" data-tone={tone} data-territory={territory ?? undefined} role="group" aria-label={name}>
      {pips.map((p, i) => {
        const has = stored[i] ?? false;
        return (
          <button
            key={i}
            type="button"
            className="pip pip--lettered"
            data-spent={!has}
            data-preview={preview === i && has}
            aria-label={`${p.title}: ${has ? 'stored' : 'cast'}`}
            onClick={() => {
              sfx('click');
              onToggle(i, !has);
            }}
          >
            {p.label}
          </button>
        );
      })}
    </span>
  );
}

/** A number that snaps like a split flap when it changes. It never counts: the value is under the hand at once. */
export function Num({ value, className }: { value: number | string; className?: string }) {
  return (
    <span className={clsx('flipnum', className)}>
      <span key={String(value)} className="flipnum__v">
        {value}
      </span>
    </span>
  );
}

interface ScaleProps extends HTMLAttributes<HTMLDivElement> {
  max: number;
  value: number;
  /** A previewed value: printed as a dot screen between it and the real value. */
  ghost?: number | null;
  ghostTone?: 'harm' | 'good';
  major: number;
  children?: ReactNode;
}

/** A ruler with a solid bar for the value now and a dot screen for what is lost or previewed. */
export function Scale({ max, value, ghost = null, ghostTone = 'harm', major, className, children, ...rest }: ScaleProps) {
  const pct = (v: number) => `${(Math.max(0, Math.min(max, v)) / max) * 100}%`;
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += major) ticks.push(v);
  // every tick is drawn; the numbers thin out so that at most eight are printed and none touch
  // (102 hit points printed "90100": the labels of 90 and 100 ran together)
  const every = [1, 2, 5, 10, 20, 50, 100].find((n) => Math.floor((ticks.length - 1) / n) + 1 <= 8) ?? 100;
  const nums = ticks.filter((_, i) => i % every === 0);
  const lo = ghost === null ? value : Math.min(value, ghost);
  const hi = ghost === null ? value : Math.max(value, ghost);
  return (
    <div className={clsx('scale', className)} {...rest}>
      <div className="scale__track" style={{ ['--seg' as string]: `${(major / max) * 100}%` }}>
        <i className="scale__fill" style={{ transform: `scaleX(${Math.max(0, Math.min(max, lo)) / max})` }} />
        {ghost !== null && ghost !== value && <i className="scale__ghost" data-tone={ghostTone} style={{ left: pct(lo), width: `${((hi - lo) / max) * 100}%` }} />}
        {children}
        <i className="scale__ptr" style={{ left: pct(ghost ?? value) }} />
      </div>
      <div className="scale__nums" aria-hidden="true">
        {nums.map((v) => (
          <span key={v} style={{ left: pct(v) }}>
            {v}
          </span>
        ))}
      </div>
    </div>
  );
}

interface StampProps {
  tone?: 'ink' | Territory | 'verm' | 'cobalt' | 'ochre';
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  onClick?(): void;
  children: ReactNode;
}

/** A rubber stamp: something that happened and is now true. Pressable ones are removed by a press. */
export function Stamp({ tone = 'ink', size = 'md', label, onClick, children }: StampProps) {
  if (onClick)
    return (
      <button type="button" className="stamp" data-tone={tone} data-size={size} aria-label={label} onClick={onClick}>
        {children}
      </button>
    );
  return (
    <span className="stamp" data-tone={tone} data-size={size}>
      {children}
    </span>
  );
}

/** What the dice will be and why, in a few words, before the roll is made. */
export function poolWords(o: RollOutlook): string {
  const adv = o.adv.map(plainReason);
  const dis = o.dis.map(plainReason);
  if (o.canceled) return `1d20: ${adv.join(', ')} and ${dis.join(', ')} cancel`;
  if (o.mode === 'adv') return `${o.pool}d20, keep highest: ${adv.join(', ')}`;
  if (o.mode === 'dis') return `2d20, keep lowest: ${dis.join(', ')}`;
  return '1d20';
}

/** A damage formula as tokens, each with the mark of its damage type. */
export function DamageLine({ spec, sneak, compact }: { spec: DamageSpec; sneak?: { dice: number; applies: boolean }; compact?: boolean }) {
  const first = spec.terms[0];
  return (
    <span className="dmg">
      {spec.terms.map((t, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="dmg__plus">+</span>}
          <span className="dmg__term" data-kind={t.kind}>
            {t.type && <Mark group="damage" id={t.type} size={13} />}
            <b>
              {t.count}d{t.sides}
              {i === 0 && spec.flat !== 0 ? signed(spec.flat) : ''}
            </b>
            {!compact && (i > 0 || t.kind !== 'weapon') && <small>{t.label}</small>}
          </span>
        </Fragment>
      ))}
      {!first && spec.flat !== 0 && <span className="dmg__term">{spec.flat}</span>}
      {sneak && (
        <>
          <span className="dmg__plus">+</span>
          <span className="dmg__term" data-kind="sneak" data-off={!sneak.applies}>
            <Mark group="action" id="once" size={13} />
            <b>{sneak.dice}d6</b>
            <small>sneak</small>
          </span>
        </>
      )}
    </span>
  );
}

export function averageOf(spec: DamageSpec, sneakDice = 0): number {
  return spec.terms.reduce((s, t) => s + (t.count * (t.sides + 1)) / 2, 0) + spec.flat + sneakDice * 3.5;
}
export const rangeOf = (spec: DamageSpec): { min: number; max: number } => ({
  min: spec.terms.reduce((s, t) => s + t.count, 0) + spec.flat,
  max: spec.terms.reduce((s, t) => s + t.count * t.sides, 0) + spec.flat,
});

import { setRollOriginFromEl } from '../gpu/rollOrigin';

/**
 * Rolls a d20. After a pointer press the control gives up focus, so the next Enter belongs to the
 * outcome stage (roll damage) and can never roll the same control again.
 */
export function useRoll(): (spec: RollSpec, e?: { detail: number; currentTarget: EventTarget | null }) => void {
  const { act } = usePlay();
  return (spec, e) => {
    if (e?.currentTarget instanceof Element) setRollOriginFromEl(e.currentTarget, spec.kind);
    act.roll(spec);
    if (e && e.detail > 0) (e.currentTarget as HTMLElement | null)?.blur();
  };
}
