import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { PANELS } from '../play/panels';
import { PIN_MIN_WIDTH, usePins } from '../play/pins';
import { ClassicPanel } from './ClassicPanel';
import { InventoryPanel } from './InventoryPanel';

/** The body of each panel. A panel that has no body yet shows what it will hold. */
const BODIES: Partial<Record<PanelId, ComponentType>> = {
  inventory: InventoryPanel,
  sheet: ClassicPanel,
};

const PENDING: Record<PanelId, string> = {
  inventory: 'Every item, where it is and what it weighs.',
  spells: 'Cantrips, 1st-level spells, the Ring of Spell Storing and scrolls, each with its sources.',
  features: 'Every class feature, racial trait, feat and gift as its own entry.',
  campaign: 'The campaign tracker, notes and rulings.',
  levels: 'The level path.',
  sheet: 'The classic character sheet layout, live, and the page that prints.',
};

/** Two panels fit beside the sheet from this window width. */
const TWO_MIN_WIDTH = 2400;

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setOn(m.matches);
    change();
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return on;
}

/** How many panels sit beside the sheet: 0 means a panel comes over the sheet instead. */
export function usePinColumns(): 0 | 1 | 2 {
  const wide = useMedia(`(min-width: ${PIN_MIN_WIDTH}px)`);
  const two = useMedia(`(min-width: ${TWO_MIN_WIDTH}px)`);
  return wide ? (two ? 2 : 1) : 0;
}

/** The panels on screen, left to right. */
export function useVisiblePanels(): PanelId[] {
  const { live } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const cols = usePinColumns();
  if (cols === 0) return live.panel ? [live.panel] : [];
  if (cols === 1) return live.panel ? [live.panel] : pinned ? [pinned] : [];
  return [...new Set([pinned, live.panel].filter((p): p is PanelId => !!p))];
}

function Insert({ id, beside }: { id: PanelId; beside: boolean }) {
  const { live, act } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const togglePin = usePins((s) => s.togglePin);
  const unpin = usePins((s) => s.unpin);
  const meta = PANELS.find((p) => p.id === id);
  const ref = useRef<HTMLElement>(null);
  const Body = BODIES[id];
  // the keyboard goes where the eye goes: into the insert on open, back to the sheet on close
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  const close = () => {
    if (pinned === id) unpin();
    if (live.panel === id) act.closePanel();
  };
  return (
    <motion.aside
      ref={ref}
      className="insert"
      data-beside={beside}
      data-pinned={pinned === id}
      aria-label={meta?.name}
      initial={{ x: '104%' }}
      animate={{ x: 0 }}
      exit={{ x: '104%', transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
      transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }}
    >
      <header className="insert__head">
        <h2 className="insert__title">{meta?.name}</h2>
        <Key>{meta?.hotkey}</Key>
        <span className="insert__grow" />
        {beside && (
          <button type="button" className="tool tool--paper" aria-pressed={pinned === id} onClick={() => togglePin(id)} aria-label={pinned === id ? `Unpin ${meta?.name}` : `Pin ${meta?.name} beside the sheet`}>
            {pinned === id ? 'Pinned' : 'Pin'}
          </button>
        )}
        <button type="button" className="tool tool--paper" onClick={close} aria-label="Close panel">
          <Icon name="close" size={11} />
          Close <Key>Esc</Key>
        </button>
      </header>
      <div className="insert__body">
        {Body ? (
          <Body />
        ) : (
          <div className="insert__pending">
            <p className="insert__pending-what">{PENDING[id]}</p>
          </div>
        )}
      </div>
    </motion.aside>
  );
}

/**
 * Where an insert over the sheet starts: under the outcome strip while that is on screen, so hit
 * points and the last roll stay in view; from the top of the window when the strip has scrolled
 * away or too little room would be left.
 */
function useInsertTop(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const app = document.querySelector<HTMLElement>('.app');
    let raf = 0;
    const place = () => {
      raf = 0;
      const deck = document.querySelector<HTMLElement>('.deck');
      const bottom = deck ? deck.getBoundingClientRect().bottom + 6 : 0;
      const top = window.innerWidth <= 820 || window.innerHeight - bottom < 420 ? 0 : Math.max(0, bottom);
      document.documentElement.style.setProperty('--insert-top', `${Math.round(top)}px`);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(place);
    };
    place();
    app?.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(raf);
      app?.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, [active]);
}

/**
 * A panel is an insert in the dossier. On a window narrower than PIN_MIN_WIDTH it slides out over
 * the sheet from the page edge, under the mast and the outcome stage; on a wider window it is set
 * beside the sheet, and one panel can be pinned there while another is opened next to it.
 */
export function PanelHost() {
  const cols = usePinColumns();
  const shown = useVisiblePanels();
  useInsertTop(cols === 0 && shown.length > 0);
  return (
    <AnimatePresence>
      {shown.map((id) => (
        <Insert key={id} id={id} beside={cols > 0} />
      ))}
    </AnimatePresence>
  );
}
