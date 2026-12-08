import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { PANELS } from '../play/panels';
import { PIN_MIN_WIDTH, usePins } from '../play/pins';
import { sfx } from '../seams/sound';

/**
 * The body of each Codex panel, by the name each panel file exports.
 * `sheet` mounts SheetCodex (unifying Live Skills & Stats Reference + Classic Print & Export).
 */
const MODULES = import.meta.glob<Record<string, unknown>>(
  ['./InventoryPanel.tsx', './SpellsPanel.tsx', './FeaturesPanel.tsx', './CampaignPanel.tsx', './LevelsPanel.tsx', './SheetCodex.tsx', './ClassicPanel.tsx'],
  { eager: true },
);
const EXPORT: Record<PanelId, string> = {
  inventory: 'InventoryPanel',
  spells: 'SpellsPanel',
  features: 'FeaturesPanel',
  campaign: 'CampaignPanel',
  levels: 'LevelsPanel',
  sheet: 'SheetCodex',
};
const BODIES: Partial<Record<PanelId, ComponentType>> = Object.fromEntries(
  (Object.entries(EXPORT) as [PanelId, string][]).flatMap(([id, name]) => {
    const mod = Object.values(MODULES).find((m) => typeof m[name] === 'function');
    return mod ? [[id, mod[name] as ComponentType]] : [];
  }),
);
/** Ids of the panels whose body is mounted (the check script reads it). */
export const MOUNTED_PANELS = Object.keys(BODIES) as PanelId[];

const PENDING: Record<PanelId, string> = {
  inventory: 'Every item, where it is and what it weighs.',
  spells: 'Cantrips, 1st-level spells, the Ring of Spell Storing and scrolls, each with its sources.',
  features: 'Every class feature, racial trait, feat and gift as its own entry.',
  campaign: 'The campaign tracker, notes and rulings.',
  levels: 'The level path.',
  sheet: 'Live abilities, saving throws, all 18 skills, passives, and the printable classic sheet.',
};

const PANEL_ICON: Record<PanelId, string> = {
  inventory: 'bag',
  spells: 'spark',
  features: 'shield',
  campaign: 'book',
  levels: 'flag',
  sheet: 'scroll',
};

export const TWO_MIN_WIDTH = 2200;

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

/** How many pinned Codex panels fit side-by-side beside the Arena. */
export function usePinColumns(): 0 | 1 | 2 {
  const wide = useMedia(`(min-width: ${PIN_MIN_WIDTH}px)`);
  const two = useMedia(`(min-width: ${TWO_MIN_WIDTH}px)`);
  return wide ? (two ? 2 : 1) : 0;
}

/**
 * Full-Stage RPG Codex + Optional Pin Beside Arena:
 * - Any pinned panel stays docked cleanly beside the Arena (`beside`) when viewport >= 1200px.
 * - Any open unpinned panel renders as a lush Full-Stage RPG Codex (`over`) covering the Arena playfield.
 */
function usePlacement(): { beside: PanelId[]; over: PanelId | null } {
  const { live } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const cols = usePinColumns();
  if (cols === 0) return { beside: [], over: live.panel ?? null };
  const beside = pinned ? [pinned] : [];
  const over = live.panel && live.panel !== pinned ? live.panel : null;
  return { beside, over };
}

export function useVisiblePanels(): PanelId[] {
  const { beside, over } = usePlacement();
  return beside.length > 0 ? beside : over ? [over] : [];
}

function Insert({ id, beside }: { id: PanelId; beside: boolean }) {
  const { live, act } = usePlay();
  const cols = usePinColumns();
  const pinned = usePins((s) => s.pinned);
  const togglePin = usePins((s) => s.togglePin);
  const unpin = usePins((s) => s.unpin);
  const meta = PANELS.find((p) => p.id === id);
  const ref = useRef<HTMLElement>(null);
  const Body = BODIES[id];

  useEffect(() => {
    if (beside) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    return () => {
      // Only restore focus if returning to Arena (never yank focus onto a stale CodexNav tab when switching panels)
      if (before && !before.closest('.codex-nav')) {
        before.focus?.({ preventScroll: true });
      }
    };
  }, [beside]);

  const close = () => {
    sfx('click');
    if (pinned === id) unpin();
    if (live.panel === id) act.closePanel();
  };

  const handlePinToggle = () => {
    sfx('click');
    if (pinned === id) {
      // Unpinning returns it to Full-Stage Codex so the user doesn't lose what they were reading
      unpin();
      act.openPanel(id);
    } else {
      // Pinning docks it beside the Arena and reveals the Arena immediately!
      togglePin(id);
      if (live.panel === id) act.closePanel();
    }
  };

  const title = id === 'sheet' ? 'Character Sheet' : id === 'spells' ? 'Spellbook' : id === 'campaign' ? 'Journal & Campaign' : (meta?.name ?? id);

  return (
    <motion.aside
      ref={ref}
      className="insert"
      data-panel-id={id}
      data-beside={beside}
      data-codex={beside ? 'docked' : 'full'}
      data-pinned={pinned === id}
      aria-label={title}
      initial={beside ? { x: 48, opacity: 0.9 } : { y: 10, opacity: 0.94 }}
      animate={{ x: 0, y: 0, opacity: 1 }}
      exit={beside ? { x: 48, opacity: 0, transition: { duration: 0.14 } } : { y: 8, opacity: 0, transition: { duration: 0.12 } }}
      transition={{ type: 'spring', stiffness: 460, damping: 38, mass: 0.85 }}
    >
      <header className="insert__head">
        <span className="insert__ico" aria-hidden="true">
          <Icon name={PANEL_ICON[id]} size={15} />
        </span>
        <h2 className="insert__title">{title}</h2>
        <Key>{meta?.hotkey}</Key>
        <span className="insert__grow" />
        {cols > 0 && (
          <button
            type="button"
            className="tool tool--paper insert__pin-btn"
            aria-pressed={pinned === id}
            onClick={handlePinToggle}
            title={pinned === id ? 'Expand back to Full-Stage Codex' : 'Keep this panel docked open beside the Arena'}
          >
            <Icon name="pin" size={11} />
            <span>{pinned === id ? 'Full Stage' : 'Pin Open'}</span>
          </button>
        )}
        <button type="button" className="tool tool--paper" onClick={close} aria-label={`Close ${title}`}>
          <Icon name="close" size={11} />
          <span>{beside ? 'Close' : 'Arena'}</span>
          {!beside && <Key>Esc</Key>}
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
 * Computes exact Full-Stage Codex overlay bounds directly below the Top Codex Nav Bar,
 * covering the Arena playfield seamlessly (and respecting any docked pinned panel on the right).
 */
function useInsertPlace(active: boolean, hasBeside: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const root = document.documentElement.style;
    let raf = 0;
    const place = () => {
      raf = 0;
      const w = window.innerWidth;
      const nav = document.querySelector<HTMLElement>('.codex-nav') ?? document.querySelector<HTMLElement>('.ahud');
      const bottom = nav ? nav.getBoundingClientRect().bottom : 0;
      const top = w <= 820 ? 0 : Math.max(0, Math.round(bottom));
      root.setProperty('--insert-top', `${top}px`);

      const sheet = document.querySelector<HTMLElement>('.sheet')?.getBoundingClientRect();
      if (w <= 820 || !sheet) {
        root.setProperty('--insert-right', '0px');
        root.setProperty('--insert-w', `${w}px`);
        return;
      }
      const right = Math.max(0, Math.round(w - sheet.right));
      root.setProperty('--insert-right', `${right}px`);
      root.setProperty('--insert-w', `${Math.max(320, Math.round(sheet.width))}px`);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(place);
    };
    place();
    const ro = new ResizeObserver(queue);
    const sheetEl = document.querySelector<HTMLElement>('.sheet');
    if (sheetEl) ro.observe(sheetEl);
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', queue);
    };
  }, [active, hasBeside]);
}

export function PanelHost() {
  const { beside, over } = usePlacement();
  useInsertPlace(!!over, beside.length > 0);
  return (
    <AnimatePresence>
      {beside.map((id) => (
        <Insert key={`beside-${id}`} id={id} beside />
      ))}
      {over && <Insert key={`over-${over}`} id={over} beside={false} />}
    </AnimatePresence>
  );
}
