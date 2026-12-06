import { motion } from 'motion/react';
import clsx from 'clsx';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';
import { Icon } from '../icons';
import { PANELS } from '../play/Hud';
import { InventoryPanel } from './InventoryPanel';

const PENDING: Record<Exclude<PanelId, 'inventory'>, string> = {
  spells: 'Cantrips, 1st-level spells, the Ring of Spell Storing and scrolls, each with its sources.',
  features: 'Every class feature, racial trait, feat and gift as its own entry.',
  campaign: 'The campaign tracker, notes and rulings.',
  levels: 'The level path.',
  sheet: 'The classic character sheet layout, live, and the page that prints.',
};

/**
 * A panel is an insert in the dossier: it slides out from under the folder tabs over the page,
 * with the weight of a sheet of card. On a wide window it can be pinned beside the play screen.
 */
export function PanelHost({ docked, canPin }: { docked: boolean; canPin: boolean }) {
  const { live, act } = usePlay();
  const id = live.panel;
  if (!id) return null;
  const meta = PANELS.find((p) => p.id === id);
  return (
    <motion.aside
      key={docked ? 'docked' : 'over'}
      className={clsx('insert', docked ? 'insert--docked' : 'insert--over')}
      aria-label={meta?.name}
      initial={docked ? { opacity: 0 } : { x: '104%' }}
      animate={docked ? { opacity: 1 } : { x: 0 }}
      exit={docked ? { opacity: 0 } : { x: '104%', transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
      transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }}
    >
      <header className="insert__head">
        <h2 className="insert__title">{meta?.name}</h2>
        <kbd>{meta?.hotkey}</kbd>
        <span className="insert__grow" />
        {canPin && (
          <button type="button" className="tool" aria-pressed={live.pinned} onClick={() => act.setPinned(!live.pinned)} title={live.pinned ? 'Unpin: slide over the play screen' : 'Pin beside the play screen'}>
            <Icon name="pin" size={12} />
            {live.pinned ? 'Pinned' : 'Pin'}
          </button>
        )}
        <button type="button" className="tool" onClick={act.closePanel} aria-label="Close panel">
          <Icon name="close" size={11} />
          <kbd>Esc</kbd>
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
