import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react';
import './fx.css';
import { inkVars, type Inks } from '../marks/inks';
import { reducedMotion } from './step';

export interface SplitFlapProps {
  /** What the board shows. Numbers and short words. */
  value: string | number;
  /** Minimum number of cells (blank cells fill the rest). */
  pad?: number;
  /** Which side stays put when the length changes. Default: 'end' for a number, 'start' for a word. */
  align?: 'start' | 'end';
  /** plain: the glyphs themselves flip. slab: each cell is a block of key ink with the glyph in the stock colour. */
  tone?: 'plain' | 'slab';
  /** One full flip in ms. A value that changes faster than this (a drag) is followed with a short flick instead. */
  ms?: number;
  /** Delay between neighbouring cells, ms: the ripple of a board updating. */
  stagger?: number;
  /** Called once per change that flips at least one cell (hook the 'flap' sound here). */
  onFlip?: () => void;
  /** slab tone: key is the block, stock the glyph. */
  inks?: Inks;
  className?: string;
  style?: CSSProperties;
}

/**
 * Numerals and short words on a departure board. Each cell is two halves; a change folds the top
 * half of the old glyph down onto the hinge and unfolds the bottom half of the new one. The flaps
 * are flat (a vertical squash, no perspective). It never queues: a new value interrupts the flip
 * in progress, so it keeps up with a dragged value.
 */
export function SplitFlap({ value, pad = 0, align, tone = 'plain', ms = 170, stagger = 22, onFlip, inks, className, style }: SplitFlapProps) {
  const text = String(value);
  const side = align ?? (typeof value === 'number' || /^[\d\s+\-.,/]*$/.test(text) ? 'end' : 'start');
  const chars = Array.from(text);
  while (chars.length < pad) side === 'end' ? chars.unshift(' ') : chars.push(' ');
  const last = useRef({ text, at: 0 });
  // a value arriving on the heels of the previous one is a drag
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  const fast = text !== last.current.text && now - last.current.at < ms * 0.8;
  useLayoutEffect(() => {
    if (text !== last.current.text) {
      last.current = { text, at: performance.now() };
      onFlip?.();
    }
  });
  return (
    <span className={`fx-flaps ${className ?? ''}`} data-tone={tone} role="img" aria-label={text} style={{ ...(inkVars(inks) as CSSProperties), ...style }}>
      {chars.map((ch, i) => {
        const key = side === 'end' ? `e${chars.length - i}` : `s${i}`;
        const order = side === 'end' ? chars.length - 1 - i : i;
        return <Cell key={key} ch={ch} ms={ms} delay={fast ? 0 : order * stagger} fast={fast} />;
      })}
    </span>
  );
}

const Cell = memo(function Cell({ ch, ms, delay, fast }: { ch: string; ms: number; delay: number; fast: boolean }) {
  const top = useRef<HTMLSpanElement | null>(null);
  const bot = useRef<HTMLSpanElement | null>(null);
  const leafT = useRef<HTMLSpanElement | null>(null);
  const leafB = useRef<HTMLSpanElement | null>(null);
  const shown = useRef<string | null>(null);
  const anims = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const t = top.current;
    const b = bot.current;
    const lt = leafT.current;
    const lb = leafB.current;
    if (!t || !b || !lt || !lb) return;
    const old = shown.current;
    shown.current = ch;
    anims.current.forEach((a) => a.cancel());
    anims.current = [];
    lt.textContent = '';
    lb.textContent = '';
    const glyph = ch === ' ' ? ' ' : ch;
    if (old === null || old === ch || reducedMotion()) {
      t.textContent = glyph;
      b.textContent = glyph;
      return;
    }
    const oldGlyph = old === ' ' ? ' ' : old;
    t.textContent = glyph;
    lb.textContent = glyph;
    if (fast) {
      // keep up: print the new glyph at once and flick the lower flap
      b.textContent = glyph;
      const flick = lb.animate(
        [{ transform: 'scaleY(0.3)', opacity: 1 }, { transform: 'scaleY(1)', opacity: 1 }],
        { duration: 60, easing: 'steps(2, end)' },
      );
      flick.onfinish = () => {
        lb.textContent = '';
      };
      anims.current.push(flick);
      return;
    }
    b.textContent = oldGlyph;
    lt.textContent = oldGlyph;
    const half = ms / 2;
    // before its turn in the ripple the cell still shows the old glyph: the upper leaf covers the new top half
    const fold = lt.animate([{ transform: 'scaleY(1)', opacity: 1 }, { transform: 'scaleY(0)', opacity: 1 }], { duration: half, delay, easing: 'steps(3, end)', fill: 'both' });
    const unfold = lb.animate([{ transform: 'scaleY(0)', opacity: 1 }, { transform: 'scaleY(1)', opacity: 1 }], { duration: half, delay: delay + half, easing: 'steps(3, end)', fill: 'both' });
    unfold.onfinish = () => {
      b.textContent = glyph;
      lt.textContent = '';
      lb.textContent = '';
      fold.cancel();
      unfold.cancel();
    };
    anims.current.push(fold, unfold);
  }, [ch, ms, delay, fast]);
  useLayoutEffect(() => () => anims.current.forEach((a) => a.cancel()), []);
  return (
    <span className="fx-flap" aria-hidden="true">
      <span ref={top} className="fx-flap__top" />
      <span ref={bot} className="fx-flap__bot" />
      <span ref={leafT} className="fx-flap__top fx-flap__leaf" />
      <span ref={leafB} className="fx-flap__bot fx-flap__leaf" />
    </span>
  );
});
