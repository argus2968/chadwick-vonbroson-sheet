/**
 * Nested rule tooltips, as footnote cards. Pointing at a term opens its card after a short pause
 * and marks the term with the card's number (1, then 1.1 for a card opened from inside card 1).
 * Keep pointing and the rule under the term and along the top of the card fills (480 ms); when it
 * is full the card is pinned and sits heavier. Cards open up to four deep, each beside the one
 * that holds its term. Click or Enter on a term pins at once. Escape or a click elsewhere closes.
 */
import { createContext, createElement, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { motion } from 'motion/react';
import clsx from 'clsx';
import { TERMS } from '../tooltips/terms';

const OPEN_MS = 140;
const LOCK_MS = 480;
const CLOSE_MS = 280;
const MAX_DEPTH = 4;

interface Tip {
  id: number;
  k: string;
  anchor: HTMLElement;
  depth: number;
  locked: boolean;
}

interface Api {
  enter(k: string, anchor: HTMLElement, depth: number): void;
  leave(depth: number): void;
  pin(k: string, anchor: HTMLElement, depth: number): void;
  tipEnter(depth: number): void;
  tipLeave(depth: number): void;
  closeFrom(depth: number): void;
  isOpen(k: string, depth: number): boolean;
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
  /** The card element at each depth, so a nested card can sit beside its parent instead of on top of it. */
  const cards = useRef<Record<number, HTMLElement | null>>({});
  const lockDue = useRef<Record<number, boolean>>({});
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
    const openAt = (k: string, anchor: HTMLElement, depth: number, locked: boolean) => {
      clear(lockT, depth);
      lockDue.current[depth] = false;
      setTips((prev) => [...prev.slice(0, depth), { id: ++ids.current, k, anchor, depth, locked }]);
      if (!locked) {
        lockT.current[depth] = window.setTimeout(() => {
          if (hover.current[depth]) lockNow(depth);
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
    return {
      enter(k, anchor, depth) {
        if (depth >= MAX_DEPTH || !TERMS[k]) return;
        hover.current[depth] = true;
        clear(closeT, depth);
        const cur = tipsRef.current[depth];
        if (cur?.locked) return;
        if (cur && cur.k === k && cur.anchor === anchor) {
          if (lockDue.current[depth]) lockNow(depth);
          return;
        }
        clear(openT, depth);
        openT.current[depth] = window.setTimeout(() => openAt(k, anchor, depth, false), OPEN_MS);
      },
      leave(depth) {
        hover.current[depth] = false;
        clear(openT, depth);
        scheduleClose(depth);
      },
      pin(k, anchor, depth) {
        if (depth >= MAX_DEPTH || !TERMS[k]) return;
        clear(openT, depth);
        clear(closeT, depth);
        const cur = tipsRef.current[depth];
        if (cur && cur.k === k && cur.anchor === anchor) lockNow(depth);
        else openAt(k, anchor, depth, true);
      },
      tipEnter(depth) {
        for (let d = 0; d <= depth; d++) {
          hover.current[d] = true;
          clear(closeT, d);
          if (lockDue.current[d]) lockNow(d);
        }
      },
      tipLeave(depth) {
        for (let d = 0; d <= depth; d++) {
          hover.current[d] = false;
          scheduleClose(d);
        }
      },
      closeFrom(depth) {
        setTips((prev) => prev.slice(0, depth));
      },
      isOpen(k, depth) {
        return tipsRef.current[depth]?.k === k;
      },
    };
  }, []);

  useEffect(() => {
    document.body.dataset.tips = String(tips.length);
  }, [tips.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && tipsRef.current.length) setTips([]);
    };
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (!tipsRef.current.length || el?.closest?.('.tip, .term')) return;
      setTips([]);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, []);

  return (
    <ApiCtx.Provider value={api}>
      {children}
      {createPortal(
        <div className="tip-layer">
          {tips.map((t) => (
            <TipCard key={t.id} tip={t} api={api} cards={cards.current} />
          ))}
        </div>,
        document.body,
      )}
    </ApiCtx.Provider>
  );
}

function TipCard({ tip, api, cards }: { tip: Tip; api: Api; cards: Record<number, HTMLElement | null> }) {
  const entry = TERMS[tip.k];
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
  const label = Array.from({ length: tip.depth + 1 }, () => '1').join('.');
  // the term carries its card's number and shows the lock filling, so the two read as one thing
  useEffect(() => {
    const a = tip.anchor;
    a.dataset.note = label;
    a.dataset.lock = tip.locked ? 'locked' : 'pending';
    return () => {
      delete a.dataset.note;
      delete a.dataset.lock;
    };
  }, [tip.anchor, tip.locked, label]);
  const { refs, floatingStyles, isPositioned, placement } = useFloating({
    elements: { reference: tip.anchor },
    placement: tip.depth === 0 ? 'bottom-start' : 'right-start',
    middleware: [offset(tip.depth === 0 ? 8 : 6), flip({ padding: 12 }), shift({ padding: 12 })],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => {
    if (beside) refs.setPositionReference(beside);
  }, [beside, refs]);
  if (!entry) return null;
  return (
    <div
      ref={(el) => {
        refs.setFloating(el);
        cards[tip.depth] = el;
      }}
      style={{ ...floatingStyles, zIndex: 300 + tip.depth, visibility: isPositioned ? 'visible' : 'hidden' }}
    >
      <motion.div
        className="tip"
        data-locked={tip.locked}
        data-depth={tip.depth}
        data-side={placement.split('-')[0]}
        role="dialog"
        aria-label={entry.title}
        initial={{ opacity: 0, y: 10, rotate: tip.depth % 2 ? 1.4 : -1.4, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 680, damping: 36, mass: 0.7 }}
        onPointerEnter={() => api.tipEnter(tip.depth)}
        onPointerLeave={() => api.tipLeave(tip.depth)}
      >
        <i className="tip__tie" aria-hidden="true" />
        <i className="tip__progress" aria-hidden="true" />
        <header className="tip__head">
          <span className="tip__no">{label}</span>
          <div className="tip__heading">
            <h4 className="tip__title">{entry.title}</h4>
            <p className="tip__tag">{entry.tag}</p>
          </div>
          <span className="tip__state">{tip.locked ? 'Pinned' : 'Hold to pin'}</span>
        </header>
        <DepthCtx.Provider value={tip.depth + 1}>
          <div className="tip__body">
            <Rich text={entry.body} />
          </div>
          {entry.note && (
            <div className="tip__note">
              <Rich text={entry.note} />
            </div>
          )}
        </DepthCtx.Provider>
        <footer className="tip__foot">
          <span>
            Card {tip.depth + 1} of {MAX_DEPTH}
          </span>
          <button type="button" className="tip__close" onClick={() => api.closeFrom(tip.depth)}>
            Close <kbd>Esc</kbd>
          </button>
        </footer>
      </motion.div>
    </div>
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
}

/** A piece of text (or any element) that opens the rule card for `k`. Unknown keys render as plain content. */
export function Term({ k, children, className, as = 'span', plain, quiet }: TermProps) {
  const api = useContext(ApiCtx);
  const depth = useContext(DepthCtx);
  if (!api || !TERMS[k] || depth >= MAX_DEPTH) return <>{children}</>;
  return createElement(
    as,
    {
      className: clsx(!plain && 'term', plain && 'term-plain', quiet && 'term--quiet', className),
      tabIndex: 0,
      role: 'button',
      'aria-haspopup': 'dialog',
      onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') api.enter(k, e.currentTarget, depth);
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
          api.pin(k, e.currentTarget, depth);
        }
      },
    },
    children,
  );
}

const TOKEN = /(<\/?(?:strong|em|code)>|<br\s*\/?>|\{\{[a-z0-9-]+\|[^}]+\}\})/gi;
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

/** Renders rule text: <strong>, <em>, <code>, <br> and {{key|label}} terms. */
export function Rich({ text }: { text: string }) {
  const stack: { tag: string | null; children: ReactNode[] }[] = [{ tag: null, children: [] }];
  text
    .split(TOKEN)
    .filter((p) => p !== '')
    .forEach((p, i) => {
      const top = stack[stack.length - 1];
      if (!top) return;
      const open = /^<(strong|em|code)>$/i.exec(p);
      const term = /^\{\{([a-z0-9-]+)\|([^}]+)\}\}$/i.exec(p);
      if (open?.[1]) stack.push({ tag: open[1].toLowerCase(), children: [] });
      else if (/^<\/(strong|em|code)>$/i.test(p)) {
        if (stack.length > 1) {
          const f = stack.pop();
          const parent = stack[stack.length - 1];
          if (f?.tag && parent) parent.children.push(createElement(f.tag, { key: i }, ...f.children));
        }
      } else if (/^<br/i.test(p)) top.children.push(<br key={i} />);
      else if (term?.[1] && term[2]) top.children.push(<Term key={i} k={term[1]}>{decode(term[2])}</Term>);
      else top.children.push(decode(p));
    });
  return <>{stack[0]?.children}</>;
}
