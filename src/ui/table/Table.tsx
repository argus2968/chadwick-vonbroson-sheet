/**
 * The table: play as a card game on the rules engine.
 *
 *   the stage    the disc and the event strip: every roll lands here, with what can still change it
 *   the rail     the scene, the boons held in reserve, End turn
 *   the hand     cards by what pays for them: action, bonus action, reaction
 *   the pad      loose dice
 *
 * The engine is the referee: it works out the dice, Sneak Attack, a hit against a known armor
 * class, what a reaction would change. The player plays cards and answers what only the fiction
 * knows. Everything on the table is a thing he can press: a card plays; anything else opens its
 * slip (what it is doing, what he can do with it, what would change).
 */
import { useMemo } from 'react';
import { usePlay } from '../view/PlayContext';
import { ConditionPicker } from '../play/combat/Conditions';
import { DicePad } from '../play/combat/DicePad';
import { useStateFeedback } from '../play/combat/feedback';
import { buildHand } from './hand';
import { useTableKeys } from './keys';
import { Lanes } from './Lanes';
import { Rail } from './Rail';
import { Slip } from './Slip';
import { TableStage, useRollDc } from './TableStage';

export function Table() {
  const c = usePlay();
  const { view, live } = c;
  const cards = useMemo(() => buildHand(c), [c]);
  const dc = useRollDc();
  useTableKeys(cards);
  useStateFeedback((id) => [...view.states.conditions, ...view.states.self].find((d) => d.id === id)?.valence);
  return (
    <main className="table stage" aria-label="The table" data-scene={live.tab} data-phase={live.turn.phase}>
      <i className="stage__alarm" aria-hidden="true" />
      <TableStage cards={cards} dc={dc} />
      <Rail cards={cards} dc={dc} />
      <Lanes cards={cards} />
      <DicePad />
      <ConditionPicker />
      <Slip cards={cards} />
    </main>
  );
}
