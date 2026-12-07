import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { PANELS } from '../play/panels';
import { PIN_MIN_WIDTH, usePins } from '../play/pins';

/**
 * The body of each panel, by the name each panel file exports. Collected with a glob so a panel
 * another track is still writing can be absent without breaking the build; at integration all six
 * are present and no panel shows the fallback.
 */
const MODULES = import.meta.glob<Record<string, unknown>>(['./InventoryPanel.tsx', './SpellsPanel.tsx', './FeaturesPanel.tsx', './CampaignPanel.tsx', './LevelsPanel.tsx', './ClassicPanel.tsx'], { eager: true });
const EXPORT: Record<PanelId, string> = {
  inventory: 'InventoryPanel',
  spells: 'SpellsPanel',
  features: 'FeaturesPanel',
  campaign: 'CampaignPanel',
  levels: 'LevelsPanel',
  sheet: 'ClassicPanel',
};
const BODIES: Partial<Record<PanelId, ComponentType>> = Object.fromEntries(
  (Object.entries(EXPORT) as [PanelId, string][]).flatMap(([id, name]) => {
    const mod = Object.values(MODULES).find((m) => typeof m[name] === 'function');
    return mod ? [[id, mod[name] as ComponentType]] : [];
  }),
);
/** Ids of the panels whose body is mounted (the check script reads it). */
export const MOUNTED_PANELS = Object.keys(BODIES) as PanelId[];

/** What a panel holds, said while its body is missing (only before every track has landed). */
const PENDING: Record<PanelId, string> = {
  inventory: 'Every item, where it is and what it weighs.',
  spells: 'Cantrips, 1st-level spells, the Ring of Spell Storing and scrolls, each with its sources.',
  features: 'Every class feature, racial trait, feat and gift as its own entry.',
  campaign: 'The campaign tracker, notes and rulings.',
  levels: 'The level path.',
  sheet: 'The classic character sheet layout, live, and the page that prints.',
};

/**
 * Two panels fit beside the sheet from this window width. Between PIN_MIN_WIDTH and this, the
 * pinned panel stays beside the sheet and a second panel comes over the sheet's side column, so the
 * play surface keeps its full width (at 1920 two columns beside it squeezed the sheet to 800 px).
 */
export const TWO_MIN_WIDTH = 2300;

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

/** Where the open panels go: beside the sheet (columns of the desk) or over the sheet's side column. */
function usePlacement(): { beside: PanelId[]; over: PanelId | null } {
  const { live } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const cols = usePinColumns();
  if (cols === 0) return { beside: [], over: live.panel ?? null };
  if (cols === 2) return { beside: [...new Set([pinned, live.panel].filter((p): p is PanelId => !!p))], over: null };
  // one column beside: the pinned panel keeps it; another panel opened comes over the side column
  if (pinned && live.panel && live.panel !== pinned) return { beside: [pinned], over: live.panel };
  return { beside: live.panel ? [live.panel] : pinned ? [pinned] : [], over: null };
}

/** The panels on screen, left to right: the ones beside the sheet, or the one over it on a narrower window. */
export function useVisiblePanels(): PanelId[] {
  const cols = usePinColumns();
  const { beside, over } = usePlacement();
  if (cols === 0) return over ? [over] : [];
  return beside;
}

function Insert({ id, beside, wide, onWide }: { id: PanelId; beside: boolean; wide?: boolean; onWide?(): void }) {
  const { live, act } = usePlay();
  const cols = usePinColumns();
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
      data-wide={wide || undefined}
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
        {!beside && onWide && (
          <button type="button" className="tool tool--paper" aria-pressed={!!wide} onClick={onWide} aria-label={wide ? 'Narrow the panel to the side column: the attacks stay in reach' : 'Widen the panel over the attacks'}>
            {wide ? 'Narrow' : 'Widen'}
          </button>
        )}
        {(beside || cols > 0) && (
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
 * Where an insert over the sheet goes. Top: under the outcome strip while that is on screen, so hit
 * points and the last roll stay in view; from the top of the window when the strip has scrolled
 * away or too little room would be left. Across: over the sheet's side column only, from the right
 * edge of the play column to the sheet's right edge, so every attack row (its name, to-hit and
 * damage plates) stays in reach while a panel is open; the whole window at one-column widths.
 */
function useInsertPlace(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const app = document.querySelector<HTMLElement>('.app');
    const root = document.documentElement.style;
    let raf = 0;
    const place = () => {
      raf = 0;
      const w = window.innerWidth;
      const deck = document.querySelector<HTMLElement>('.deck');
      const bottom = deck ? deck.getBoundingClientRect().bottom + 6 : 0;
      const top = w <= 820 || window.innerHeight - bottom < 420 ? 0 : Math.max(0, bottom);
      root.setProperty('--insert-top', `${Math.round(top)}px`);
      const sheet = document.querySelector<HTMLElement>('.sheet')?.getBoundingClientRect();
      const main = document.querySelector<HTMLElement>('.sheet__main')?.getBoundingClientRect();
      if (w <= 820 || !sheet || !main) {
        root.setProperty('--insert-right', '0px');
        root.setProperty('--insert-w', `${w}px`);
        return;
      }
      const right = Math.max(0, Math.round(w - sheet.right));
      const width = Math.max(420, Math.round(sheet.right - main.right - 10));
      root.setProperty('--insert-right', `${right}px`);
      root.setProperty('--insert-w', `${Math.min(width, w - right)}px`);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(place);
    };
    place();
    const ro = new ResizeObserver(queue);
    const main = document.querySelector<HTMLElement>('.sheet__main');
    if (main) ro.observe(main);
    app?.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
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
  const { beside, over } = usePlacement();
  const [wide, setWide] = useState(false);
  useInsertPlace(!!over);
  return (
    <AnimatePresence>
      {beside.map((id) => (
        <Insert key={id} id={id} beside />
      ))}
      {over && <Insert key={`over-${over}`} id={over} beside={false} wide={wide} onWide={() => setWide((v) => !v)} />}
    </AnimatePresence>
  );
}
