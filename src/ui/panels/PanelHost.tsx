import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { PANELS } from '../play/panels';
import { InventoryPanel } from './InventoryPanel';

const PENDING: Record<Exclude<PanelId, 'inventory'>, string> = {
  spells: 'Cantrips, 1st-level spells, the Ring of Spell Storing and scrolls, each with its sources.',
  features: 'Every class feature, racial trait, feat and gift as its own entry.',
  campaign: 'The campaign tracker, notes and rulings.',
  levels: 'The level path.',
  sheet: 'The classic character sheet layout, live, and the page that prints.',
};

function Insert({ id }: { id: PanelId }) {
  const { act } = usePlay();
  const meta = PANELS.find((p) => p.id === id);
  const ref = useRef<HTMLElement>(null);
  // the keyboard goes where the eye goes: into the insert on open, back to the sheet on close
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <motion.aside ref={ref} className="insert" aria-label={meta?.name} initial={{ x: '104%' }} animate={{ x: 0 }} exit={{ x: '104%', transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }} transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }}>
      <header className="insert__head">
        <h2 className="insert__title">{meta?.name}</h2>
        <Key>{meta?.hotkey}</Key>
        <span className="insert__grow" />
        <button type="button" className="tool tool--paper" onClick={act.closePanel} aria-label="Close panel">
          <Icon name="close" size={11} />
          Close <Key>Esc</Key>
        </button>
      </header>
      <div className="insert__body">
        {id === 'inventory' ? (
          <InventoryPanel />
        ) : (
          <div className="insert__pending">
            <p className="insert__pending-what">{PENDING[id]}</p>
            <p className="insert__pending-when">Not built yet.</p>
          </div>
        )}
      </div>
    </motion.aside>
  );
}

/**
 * A panel is an insert in the dossier: it slides out from the page edge under the mast and the
 * outcome stage, so vitals and the last roll stay in view, and it slides back the same way.
 */
export function PanelHost() {
  const { live } = usePlay();
  return <AnimatePresence>{live.panel && <Insert key={live.panel} id={live.panel} />}</AnimatePresence>;
}
