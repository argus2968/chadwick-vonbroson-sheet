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
import { useEffect, useMemo } from 'react';
import { usePlay } from '../view/PlayContext';
import { onPlayEvent } from '../view/feedback';
import { plainLine } from '../play/combat/words';
import { ConditionPicker } from '../play/combat/Conditions';
import { DicePad } from '../play/combat/DicePad';
import { useStateFeedback } from '../play/combat/feedback';
import { Pools } from '../play/combat/Resources';
import { AttacksEdit } from '../play/editing/AttacksEdit';
import { useEditing } from '../play/editing/editMode';
import { buildHand } from './hand';
import { useTableKeys } from './keys';
import { Lanes } from './Lanes';
import { Rail } from './Rail';
import { Slip } from './Slip';
import { useTable } from './store';
import { TableStage, useRollDc } from './TableStage';

/**
 * In edit mode (F2, or the Edit tool) the hand's records open for editing under the lanes: the
 * attacks (add, change, copy, delete; a new attack is a new card) and the pools of uses and hit
 * dice. These were on the old combat zone; the table keeps them so nothing became uneditable.
 */
function HandEdits() {
  const attacks = useEditing('attacks');
  const pools = useEditing('pools');
  if (!attacks && !pools) return null;
  return (
    <section className="tedits" aria-label="Edit the hand">
      {attacks && <AttacksEdit />}
      {pools && <Pools />}
    </section>
  );
}

export function Table() {
  const c = usePlay();
  const { view, live } = c;
  const incoming = useTable((s) => s.ask?.kind === 'incoming' || s.incoming.roll !== '');
  const cards = useMemo(() => buildHand(c, { incoming }), [c, incoming]);
  const dc = useRollDc();
  useTableKeys(cards);
  useStateFeedback((id) => [...view.states.conditions, ...view.states.self].find((d) => d.id === id)?.valence);
  // an undo is stamped on the stage: what was taken back is said, so the roll now showing is not taken for a new one
  useEffect(
    () =>
      onPlayEvent((e) => {
        if (e.kind === 'undo') useTable.getState().tell('Undone', e.text ? plainLine(e.text) : 'The last step was taken back.');
        else if (e.kind === 'redo') useTable.getState().tell('Redone', e.text ? plainLine(e.text) : 'The step is back.');
      }),
    [],
  );
  return (
    <main className="table stage" aria-label="The table" data-scene={live.tab} data-phase={live.turn.phase} data-down={live.atZero || undefined} data-fate={live.fate?.kind}>
      <i className="stage__alarm" aria-hidden="true" />
      <TableStage cards={cards} dc={dc} />
      <Rail />
      <Lanes cards={cards} />
      <HandEdits />
      <DicePad />
      <ConditionPicker />
      <Slip cards={cards} />
    </main>
  );
}
