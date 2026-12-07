/**
 * The stage: what he does on his turn, in one zone that reads top to bottom under the outcome.
 *
 *   the roll bar        how the next roll is made: mode, Sneak Attack, and why (combat/RollBar)
 *   the rows            the attacks, or the checks of the Explore and Social scenes (combat/Attacks, Scenes)
 *   bonus actions       cards, in the ink of what each does (combat/Resources)
 *   pools               every pool of uses as a punch row
 *   the situation rail  switches for you and the target, the conditions on you (combat/Rail)
 *
 * The outcome strip, the line for the DM and the dice pad are above it, beside the sun
 * (Outcome.tsx), so deciding, pressing, reading and copying happen in one place.
 * States and previews change ink, never layout; content (more attacks, pools, cards) grows the zone.
 */
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { CentreTab } from '../view/controller';
import { Key } from '../primitives/kit';
import { sfx } from '../seams/sound';
import { Attacks } from './combat/Attacks';
import { ConditionPicker } from './combat/Conditions';
import { useStateFeedback } from './combat/feedback';
import { useCombatKeys } from './combat/keys';
import { Rail } from './combat/Rail';
import { BonusTiles, Pools } from './combat/Resources';
import { RollBar } from './combat/RollBar';
import { Explore, Social } from './combat/Scenes';

const TABS: { id: CentreTab; name: string; hotkey: string }[] = [
  { id: 'combat', name: 'Combat', hotkey: '1' },
  { id: 'explore', name: 'Explore', hotkey: '2' },
  { id: 'social', name: 'Social', hotkey: '3' },
];

/** The scene tabs: they stand at the end of the outcome strip, where the stage begins. */
export function SceneTabs() {
  const { live, act } = usePlay();
  return (
    <div className="tabs" role="tablist" aria-label="Scene">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={live.tab === t.id}
          className="tab"
          onClick={() => {
            sfx('click');
            act.setTab(t.id);
          }}
        >
          <Key>{t.hotkey}</Key>
          {t.name}
        </button>
      ))}
    </div>
  );
}

/**
 * `turnBeside`: the sheet prints the bonus action cards and the pools in the side column, beside
 * the attacks (Sheet.tsx decides it by the sheet's width), so the stage leaves them out and the
 * situation rail stands directly under the rows.
 */
export function Stage({ turnBeside = false }: { turnBeside?: boolean }) {
  const { view, live } = usePlay();
  useCombatKeys();
  useStateFeedback((id) => [...view.states.conditions, ...view.states.self].find((d) => d.id === id)?.valence);
  return (
    <main className="stage" aria-label="Stage" data-scene={live.tab}>
      <i className="stage__alarm" aria-hidden="true" />
      <RollBar />
      <div className="combat">
        {/* one column (a phone): the outcome strip and the line for the DM are printed here, under the
            roll bar and over the rows, and the strip stays at the top of the window while the rows
            scroll (Outcome.tsx puts them in; wider, the slot is empty) */}
        <div className="strip-slot" data-strip-slot />
        <div className="swap">
          {/* the page wipes in from the left; the clip leaves the left edge open, where the to-hit keys bleed off the sheet */}
          <AnimatePresence initial={false}>
            <motion.div key={live.tab} className="swap__page" role="tabpanel" initial={{ clipPath: 'inset(-12px 100% -12px -100vw)' }} animate={{ clipPath: 'inset(-12px 0% -12px -100vw)' }} exit={{ clipPath: 'inset(-12px 0% -12px 100%)', transition: { duration: 0.09 } }} transition={{ duration: 0.14, ease: [0.2, 0.8, 0.2, 1] }}>
              {live.tab === 'combat' && <Attacks />}
              {live.tab === 'explore' && <Explore />}
              {live.tab === 'social' && <Social />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      {!turnBeside && <BonusTiles />}
      {!turnBeside && <Pools />}
      <Rail />
      <ConditionPicker />
    </main>
  );
}
