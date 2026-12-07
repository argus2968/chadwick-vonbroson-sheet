/**
 * Nested rule tooltips, as footnote cards. Pointing at a term opens its card after a short pause
 * and marks the term with the card's number (1, then 1.1 for a card opened from inside card 1).
 * Keep pointing and the lock bar along the top of the card fills (480 ms); when it is full the
 * card is pinned and sits heavier. Cards open up to four deep, each beside the one that holds its
 * term. Click or Enter on a term pins at once. Escape closes one card per press, deepest first;
 * a click elsewhere closes them all. Text comes from tooltips/source.ts, which can be swapped.
 *
 * Controls that act when pressed (roll buttons, switches; `useTip`) open their card after
 * OPEN_SLOW_MS (280 ms). Pressing one, by pointer or by Enter/Space, cancels its waiting card and
 * puts away its unpinned one, and the card stays shut until the pointer leaves the control: a card
 * never opens, and so never pins itself, as a side effect of rolling. Such a card is never pinned
 * by resting on the control either: it pins when the pointer moves onto the card (or on a click of
 * a term inside it).
 *
 * A card opens only for a pointer that moved onto its term. An element that appears under a
 * resting pointer (the death save plate when he drops to 0, a row that slides under the hand) opens
 * nothing until the pointer really moves.
 *
 * A nested card never lies on another open card: it takes the first free place beside the card
 * that holds its term, then beside or under the whole group (placeNested).
 */
import { createContext, createElement, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, flip, offset, shift, useFloating, type Middleware } from '@floating-ui/react';
import { AnimatePresence, motion } from 'motion/react';
import clsx from 'clsx';
import { parseRich } from '../../rules';
import { lookupTerm } from '../tooltips/source';
import { signed } from '../view/format';

const OPEN_MS = 140;
/** Controls that act when pressed open their card only after a deliberate pause (Charlie: "700ms feels broken"). */
export const OPEN_SLOW_MS = 280;
const LOCK_MS = 480;
const CLOSE_MS = 280;
const MAX_DEPTH = 4;

interface Tip {
  id: number;
  k: string;
  anchor: HTMLElement;
  depth: number;
  locked: boolean;
  /** Opened from a control that acts when pressed (useTip): pressing it puts the card away. */
  slow: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface Api {
  /** `at`: where the pointer was when it came onto the term. Left out for the keyboard and for a pointer that has since moved. */
  enter(k: string, anchor: HTMLElement, depth: number, slow?: boolean, at?: Point): void;
  /** The pointer moved on a term: opens the card that was held back because the term came to a resting pointer. */
  moved(anchor: HTMLElement): void;
  leave(depth: number): void;
  pin(k: string, anchor: HTMLElement, depth: number): void;
  tipEnter(depth: number): void;
  tipLeave(depth: number): void;
  closeFrom(depth: number): void;
}

const ApiCtx = createContext<Api | null>(null);
const DepthCtx = createContext(0);

type Timers = Record<number, number | undefined>;

export function TipProvider({ children }: { children: ReactNode }) {
  const [tips, setTips] = useState<Tip[]>([]);
  const tipsRef = useRef(tips);
  tipsRef.current = tips;
  const openT = useRef<Timers>({});
  const closeT = useRef<Timers>({});
  const lockT = useRef<Timers>({});
  const hover = useRef<Record<number, boolean>>({});
  /** The pointer is on the card itself at each depth (not only on its term). */
  const onCard = useRef<Record<number, boolean>>({});
  /** The card element at each depth, so a nested card can sit beside its parent instead of on top of it. */
  const cards = useRef<Record<number, HTMLElement | null>>({});
  const lockDue = useRef<Record<number, boolean>>({});
  /** The control whose card is waiting to open at each depth, and whether it acts when pressed. */
  const pending = useRef<Record<number, { anchor: HTMLElement; slow: boolean } | undefined>>({});
  /**
   * A control that was just pressed: its card stays shut until the pointer leaves it. Pressing a
   * roll button and resting on it must never open, and so never pin, its card as a side effect.
   */
  const pressed = useRef<HTMLElement | null>(null);
  /** Where the pointer last really moved to. A term that comes to it there (the page changed under a resting hand) opens nothing. */
  const lastMove = useRef<Point | null>(null);
  /** The term that came to a resting pointer: its card waits for the pointer to move. */
  const held = useRef<{ k: string; anchor: HTMLElement; depth: number; slow: boolean } | null>(null);
  const ids = useRef(0);

  const api = useMemo<Api>(() => {
    const clear = (m: { current: Timers }, d: number) => {
      const t = m.current[d];
      if (t !== undefined) window.clearTimeout(t);
      m.current[d] = undefined;
    };
    const lockNow = (depth: number) => {
      lockDue.current[depth] = false;
      setTips((prev) => prev.map((t) => (t.depth === depth ? { ...t, locked: true } : t)));
    };
    const openAt = (k: string, anchor: HTMLElement, depth: number, locked: boolean, slow = false) => {
      clear(lockT, depth);
      lockDue.current[depth] = false;
      pending.current[depth] = undefined;
      setTips((prev) => [...prev.slice(0, depth), { id: ++ids.current, k, anchor, depth, locked, slow }]);
      if (!locked) {
        lockT.current[depth] = window.setTimeout(() => {
          // a control's card is never pinned by resting on the control: it pins when the pointer reaches the card
          if (hover.current[depth] && (!slow || onCard.current[depth])) lockNow(depth);
          else lockDue.current[depth] = true;
        }, LOCK_MS);
      }
    };
    const scheduleClose = (depth: number) => {
      clear(closeT, depth);
      closeT.current[depth] = window.setTimeout(() => {
        setTips((prev) => {
          const t = prev[depth];
          if (!t || t.locked || hover.current[depth]) return prev;
          return prev.slice(0, depth);
        });
      }, CLOSE_MS);
    };
    const api: Api = {
      enter(k, anchor, depth, slow, at) {
        if (depth >= MAX_DEPTH || !lookupTerm(k)) return;
        if (pressed.current === anchor) return;
        // the term came to a pointer that has not moved: wait for a real move
        if (at && lastMove.current && lastMove.current.x === at.x && lastMove.current.y === at.y) {
          held.current = { k, anchor, depth, slow: !!slow };
          return;
        }
        held.current = null;
        pressed.current = null;
        hover.current[depth] = true;
        clear(closeT, depth);
        const cur = tipsRef.current[depth];
        if (cur?.locked) return;
        if (cur && cur.k === k && cur.anchor === anchor) {
          if (lockDue.current[depth] && !cur.slow) lockNow(depth);
          return;
        }
        clear(openT, depth);
        pending.current[depth] = { anchor, slow: !!slow };
        openT.current[depth] = window.setTimeout(() => openAt(k, anchor, depth, false, !!slow), slow ? OPEN_SLOW_MS : OPEN_MS);
      },
      moved(anchor) {
        const h = held.current;
        if (!h || h.anchor !== anchor) return;
        held.current = null;
        api.enter(h.k, h.anchor, h.depth, h.slow);
      },
      leave(depth) {
        hover.current[depth] = false;
        held.current = null;
        pressed.current = null;
        pending.current[depth] = undefined;
        clear(openT, depth);
        scheduleClose(depth);
      },
      pin(k, anchor, depth) {
        if (depth >= MAX_DEPTH || !lookupTerm(k)) return;
        clear(openT, depth);
        clear(closeT, depth);
        const cur = tipsRef.current[depth];
        if (cur && cur.k === k && cur.anchor === anchor) lockNow(depth);
        else openAt(k, anchor, depth, true);
      },
      tipEnter(depth) {
        for (let d = 0; d <= depth; d++) {
          onCard.current[d] = true;
          hover.current[d] = true;
          clear(closeT, d);
          if (lockDue.current[d]) lockNow(d);
        }
      },
      tipLeave(depth) {
        for (let d = 0; d <= depth; d++) {
          onCard.current[d] = false;
          hover.current[d] = false;
          scheduleClose(d);
        }
      },
      closeFrom(depth) {
        setTips((prev) => prev.slice(0, depth));
      },
    };
    return api;
  }, []);

  useEffect(() => {
    // Escape puts away one card per press, the deepest first, and nothing under the cards
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !tipsRef.current.length) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      setTips((prev) => prev.slice(0, -1));
    };
    /** A control that acts when pressed was pressed: cancel its waiting card, put away its unpinned one. */
    const pressedOn = (el: Element | null) => {
      if (!el) return;
      for (let d = 0; d < MAX_DEPTH; d++) {
        const p = pending.current[d];
        const t = tipsRef.current[d];
        const hit = p?.slow && p.anchor.contains(el) ? p.anchor : t && t.slow && !t.locked && t.anchor.contains(el) ? t.anchor : null;
        if (!hit) continue;
        const t0 = openT.current[d];
        if (t0 !== undefined) window.clearTimeout(t0);
        openT.current[d] = undefined;
        const t1 = lockT.current[d];
        if (t1 !== undefined) window.clearTimeout(t1);
        lockT.current[d] = undefined;
        pending.current[d] = undefined;
        lockDue.current[d] = false;
        pressed.current = hit;
        setTips((prev) => (prev[d] && !prev[d]!.locked ? prev.slice(0, d) : prev));
        return;
      }
    };
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      pressedOn(el);
      if (!tipsRef.current.length || el?.closest?.('.tip, .term')) return;
      setTips([]);
    };
    const onPressKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') pressedOn(document.activeElement);
    };
    const onMove = (e: PointerEvent) => {
      lastMove.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keydown', onPressKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keydown', onPressKey, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove, true);
    };
  }, []);

  const trail = tips.map((t) => lookupTerm(t.k)?.title ?? t.k);
  return (
    <ApiCtx.Provider value={api}>
      {children}
      {createPortal(
        <div className="tip-layer">
          <AnimatePresence>
            {tips.map((t) => (
              <TipCard key={t.id} tip={t} api={api} cards={cards.current} trail={trail.slice(0, t.depth + 1)} />
            ))}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ApiCtx.Provider>
  );
}

const number = (depth: number) => Array.from({ length: depth + 1 }, () => '1').join('.');

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * Where a nested card goes (viewport coordinates): the first place that lies on no other open card
 * and inside the window. Tried in reading order: right of the card that holds its term, left of it,
 * under it, over it; then right, left, under and over the whole group of open cards. With no free
 * place (a small window) it takes the place that covers the least of the others.
 */
export function placeNested(size: { width: number; height: number }, term: Box, parent: Box, others: Box[], view: { width: number; height: number }): { x: number; y: number } {
  const pad = 12;
  const gap = 8;
  const { width: w, height: h } = size;
  const clampX = (x: number) => Math.max(pad, Math.min(view.width - pad - w, x));
  const clampY = (y: number) => Math.max(pad, Math.min(view.height - pad - h, y));
  const all = others.length ? others : [parent];
  const group: Box = { left: Math.min(...all.map((b) => b.left)), top: Math.min(...all.map((b) => b.top)), right: Math.max(...all.map((b) => b.right)), bottom: Math.max(...all.map((b) => b.bottom)) };
  const level = clampY(term.top - 16);
  const spots: { x: number; y: number }[] = [
    { x: parent.right + gap, y: level },
    { x: parent.left - gap - w, y: level },
    { x: clampX(parent.left), y: parent.bottom + gap },
    { x: clampX(parent.left), y: parent.top - gap - h },
    { x: group.right + gap, y: level },
    { x: group.left - gap - w, y: level },
    { x: clampX(parent.left), y: group.bottom + gap },
    { x: clampX(parent.left), y: group.top - gap - h },
    { x: clampX(group.left), y: group.bottom + gap },
    { x: clampX(group.right - w), y: group.top - gap - h },
  ];
  const inside = (s: { x: number; y: number }) => s.x >= pad - 0.5 && s.y >= pad - 0.5 && s.x + w <= view.width - pad + 0.5 && s.y + h <= view.height - pad + 0.5;
  const cover = (s: { x: number; y: number }) => others.reduce((n, b) => n + overlap({ left: s.x, top: s.y, right: s.x + w, bottom: s.y + h }, b), 0);
  for (const s of spots) if (inside(s) && cover(s) === 0) return s;
  // no free place: the least covering one, kept inside the window
  let best = { x: clampX(spots[0]!.x), y: clampY(spots[0]!.y) };
  let least = Infinity;
  for (const s of spots) {
    const c = { x: clampX(s.x), y: clampY(s.y) };
    const n = cover(c);
    if (n < least) {
      least = n;
      best = c;
    }
  }
  return best;
}

function TipCard({ tip, api, cards, trail }: { tip: Tip; api: Api; cards: Record<number, HTMLElement | null>; trail: string[] }) {
  const entry = lookupTerm(tip.k);
  // A nested card is placed beside the card that holds its term: horizontally against the parent
  // card's edge, vertically level with the term.
  const beside = useMemo(() => {
    if (tip.depth === 0) return null;
    return {
      contextElement: tip.anchor,
      getBoundingClientRect() {
        const a = tip.anchor.getBoundingClientRect();
        const p = cards[tip.depth - 1]?.getBoundingClientRect();
        if (!p) return a;
        return new DOMRect(p.left, a.top - 16, p.width, a.height + 32);
      },
    };
  }, [tip.anchor, tip.depth, cards]);
  const label = number(tip.depth);
  // the term carries its card's number and shows the lock, so the two read as one thing
  useEffect(() => {
    const a = tip.anchor;
    a.dataset.note = label;
    a.dataset.lock = tip.locked ? 'locked' : 'pending';
    return () => {
      delete a.dataset.note;
      delete a.dataset.lock;
    };
  }, [tip.anchor, tip.locked, label]);
  // a nested card is placed by placeNested, clear of every other open card
  const nested = useMemo<Middleware>(
    () => ({
      name: 'nested',
      fn({ rects }) {
        const a = tip.anchor.getBoundingClientRect();
        const p = cards[tip.depth - 1]?.getBoundingClientRect() ?? a;
        const others: Box[] = [];
        for (let d = 0; d < MAX_DEPTH; d++) {
          const el = d === tip.depth ? null : cards[d];
          if (!el || !el.isConnected) continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0) others.push(r);
        }
        return placeNested(rects.floating, a, p, others, { width: window.innerWidth, height: window.innerHeight });
      },
    }),
    [tip.anchor, tip.depth, cards],
  );
  const { refs, floatingStyles, isPositioned, placement } = useFloating({
    elements: { reference: tip.anchor },
    placement: tip.depth === 0 ? 'bottom-start' : 'right-start',
    strategy: tip.depth === 0 ? 'absolute' : 'fixed',
    transform: false,
    middleware: tip.depth === 0 ? [offset(10), flip({ padding: 12 }), shift({ padding: 12 })] : [nested],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => {
    if (beside) refs.setPositionReference(beside);
  }, [beside, refs]);
  if (!entry) return null;
  return (
    <motion.div
      ref={(el) => {
        refs.setFloating(el);
        cards[tip.depth] = el;
      }}
      style={{ ...floatingStyles, zIndex: 300 + tip.depth, visibility: isPositioned ? 'visible' : 'hidden' }}
      initial="in"
      animate="on"
      exit="out"
    >
      <motion.div
        className="tip"
        data-locked={tip.locked}
        data-slow={tip.slow}
        data-depth={tip.depth}
        data-side={placement.split('-')[0]}
        role="dialog"
        aria-label={entry.title}
        variants={{
          in: { y: 8, scale: 0.96, rotate: tip.depth % 2 ? 1.2 : -1.2 },
          on: { y: 0, scale: 1, rotate: 0, transition: { type: 'spring', stiffness: 700, damping: 34, mass: 0.6 } },
          out: { scale: 0.94, y: 5, opacity: 0, transition: { duration: 0.08, delay: (MAX_DEPTH - tip.depth) * 0.012 } },
        }}
        onPointerEnter={() => api.tipEnter(tip.depth)}
        onPointerLeave={() => api.tipLeave(tip.depth)}
      >
        <i className="tip__lock" aria-hidden="true" />
        <header className="tip__head">
          <span className="tip__no">{label}</span>
          <div className="tip__heading">
            <h4 className="tip__title">{entry.title}</h4>
            {entry.tag && <p className="tip__tag">{entry.tag}</p>}
          </div>
          <span className="tip__state">{tip.locked ? 'Pinned' : tip.slow ? 'Point here to pin' : 'Hold to pin'}</span>
        </header>
        <DepthCtx.Provider value={tip.depth + 1}>
          {entry.parts && (
            <dl className="tip__sum">
              {entry.parts.map((p, i) => (
                <div key={p.label}>
                  <dt>{p.term ? <Term k={p.term}>{p.label}</Term> : p.label}</dt>
                  <dd>{entry.plainFirst && i === 0 ? p.value : signed(p.value)}</dd>
                </div>
              ))}
              {entry.total && (
                <div className="tip__total">
                  <dt>Total</dt>
                  <dd>{entry.total}</dd>
                </div>
              )}
            </dl>
          )}
          {entry.body && (
            <div className="tip__body">
              <Rich text={entry.body} />
            </div>
          )}
          {entry.lines && entry.lines.length > 0 && (
            <ul className="tip__lines">
              {entry.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          {entry.note && (
            <div className="tip__note">
              <Rich text={entry.note} />
            </div>
          )}
        </DepthCtx.Provider>
        <footer className="tip__foot">
          <ol className="tip__trail" aria-label="Lineage">
            {trail.map((t, i) => (
              <li key={i} data-here={i === trail.length - 1}>
                <b>{number(i)}</b> {t}
              </li>
            ))}
          </ol>
          <span className="tip__depth">
            Depth {tip.depth + 1} of {MAX_DEPTH}
          </span>
          <button type="button" className="tip__close" onClick={() => api.closeFrom(tip.depth)}>
            Close <kbd className="key">Esc</kbd>
          </button>
        </footer>
      </motion.div>
    </motion.div>
  );
}

interface TermProps {
  k: string;
  children: ReactNode;
  className?: string;
  /** Render as a block-level wrapper instead of inline text (for emblems and tiles). */
  as?: 'span' | 'div';
  plain?: boolean;
  /** For names and labels: no underline until hovered. */
  quiet?: boolean;
  /** false: left out of the tab order (a name beside the controls of a keyboard flow; its card still opens on hover and on a click). */
  tab?: boolean;
}

/** A piece of text (or any element) that opens the rule card for `k`. Unknown keys render as plain content. */
export function Term({ k, children, className, as = 'span', plain, quiet, tab }: TermProps) {
  const api = useContext(ApiCtx);
  const depth = useContext(DepthCtx);
  if (!api || !lookupTerm(k) || depth >= MAX_DEPTH) return <>{children}</>;
  return createElement(
    as,
    {
      className: clsx('term', plain && 'term--plain', quiet && 'term--quiet', className),
      tabIndex: tab === false ? -1 : 0,
      role: 'button',
      'aria-haspopup': 'dialog',
      onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') api.enter(k, e.currentTarget, depth, false, { x: e.clientX, y: e.clientY });
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') api.moved(e.currentTarget);
      },
      onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') api.leave(depth);
      },
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        e.stopPropagation();
        api.pin(k, e.currentTarget, depth);
      },
      onFocus: (e: React.FocusEvent<HTMLElement>) => {
        if (e.currentTarget.matches(':focus-visible')) api.enter(k, e.currentTarget, depth);
      },
      onBlur: () => api.leave(depth),
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          api.pin(k, e.currentTarget, depth);
        }
      },
    },
    children,
  );
}

export interface TipHandlers {
  onPointerEnter(e: React.PointerEvent<HTMLElement>): void;
  onPointerMove(e: React.PointerEvent<HTMLElement>): void;
  onPointerLeave(e: React.PointerEvent<HTMLElement>): void;
  onFocus(e: React.FocusEvent<HTMLElement>): void;
  onBlur(): void;
}

/**
 * For controls that act when pressed (roll buttons, switches): pointing at one opens its card and
 * holding pins it, but a press still does what the control does. Spread the result on the control.
 */
export function useTip(): (k: string | undefined) => TipHandlers | undefined {
  const api = useContext(ApiCtx);
  const depth = useContext(DepthCtx);
  return (k) => {
    if (!api || !k) return undefined;
    return {
      onPointerEnter: (e) => {
        if (e.pointerType !== 'touch') api.enter(k, e.currentTarget, depth, true, { x: e.clientX, y: e.clientY });
      },
      onPointerMove: (e) => {
        if (e.pointerType !== 'touch') api.moved(e.currentTarget);
      },
      onPointerLeave: (e) => {
        if (e.pointerType !== 'touch') api.leave(depth);
      },
      onFocus: (e) => {
        if (e.currentTarget.matches(':focus-visible')) api.enter(k, e.currentTarget, depth, true);
      },
      onBlur: () => api.leave(depth),
    };
  };
}

type Node = ReturnType<typeof parseRich>[number];
const nodes = (list: Node[]): ReactNode[] =>
  list.map((n, i) => {
    if (n.type === 'text') return n.text;
    if (n.type === 'break') return <br key={i} />;
    if (n.type === 'term')
      return (
        <Term key={i} k={n.key}>
          {nodes(n.children)}
        </Term>
      );
    return createElement(n.type, { key: i }, ...nodes(n.children));
  });

/** Renders rule text: <strong>, <em>, <code>, <br> and {{key|label}} terms (parsed by src/rules). */
export function Rich({ text }: { text: string }) {
  return <>{nodes(parseRich(text))}</>;
}
