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
  campaign: 'The Rod of Seven Parts tracker, Acquisitions Incorporated, notes and rulings.',
  levels: 'The level 7 to 17 path.',
  sheet: 'The classic character sheet layout, live, and the page that prints.',
};

/** The frame every panel sits in: title, hotkey, pin, close. `docked` = pinned beside the play screen. */
export function PanelHost({ docked, canPin }: { docked: boolean; canPin: boolean }) {
  const { live, act } = usePlay();
  const id = live.panel;
  if (!id) return null;
  const meta = PANELS.find((p) => p.id === id);
  return (
    <motion.aside
      key={docked ? 'docked' : 'over'}
      className={clsx('panel', docked ? 'panel--docked' : 'panel--over')}
      aria-label={meta?.name}
      initial={docked ? { opacity: 0 } : { x: 28, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={docked ? { opacity: 0 } : { x: 20, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 460, damping: 40 }}
    >
      <header className="panel__head">
        <h2 className="panel__title">{meta?.name}</h2>
        <kbd>{meta?.hotkey}</kbd>
        <span className="panel__grow" />
        {canPin && (
          <button type="button" className="panel__tool" aria-pressed={live.pinned} onClick={() => act.setPinned(!live.pinned)} title={live.pinned ? 'Unpin: show over the play screen' : 'Pin beside the play screen'}>
            <Icon name="pin" size={13} />
            {live.pinned ? 'Pinned' : 'Pin'}
          </button>
        )}
        <button type="button" className="panel__tool" onClick={act.closePanel} aria-label="Close panel">
          <Icon name="close" size={12} />
          <kbd>Esc</kbd>
        </button>
      </header>
      <div className="panel__body">
        {id === 'inventory' ? (
          <InventoryPanel />
        ) : (
          <div className="panel__pending">
            <p className="panel__pending-what">{PENDING[id]}</p>
            <p className="panel__pending-when">Not built yet.</p>
          </div>
        )}
      </div>
    </motion.aside>
  );
}
