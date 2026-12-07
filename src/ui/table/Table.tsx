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
import { useEffect, useMemo, useRef } from 'react';
import { usePlay } from '../view/PlayContext';
import { onPlayEvent } from '../view/feedback';
import { useMoment } from '../play/combat/moment';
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
  const { view, live, act } = c;
  const incoming = useTable((s) => s.ask?.kind === 'incoming' || s.incoming.roll !== '');
  const cards = useMemo(() => buildHand(c, { incoming }), [c, incoming]);
  const dc = useRollDc();
  useTableKeys(cards);
  useStateFeedback((id) => [...view.states.conditions, ...view.states.self].find((d) => d.id === id)?.valence);
  // an undo is stamped on the stage: what was taken back is said, so the roll now showing is not taken for a new one
  useEffect(
    () =>
      onPlayEvent((e) => {
        const table = useTable.getState();
        if (e.kind === 'undo') {
          // End turn taken back: what was typed for their attack goes with their turn
          if (e.text === 'End turn') {
            table.clearStage();
            table.setIncoming({ roll: '', damage: '' });
          }
          table.tell('Undone', e.text ? plainLine(e.text) : 'The last step was taken back.');
        } else if (e.kind === 'redo') table.tell('Redone', e.text ? plainLine(e.text) : 'The step is back.');
        // what strikes the target is stamped on its plate
        else if (e.kind === 'attack-miss') table.strike('miss', 'Miss');
        else if (e.kind === 'damage-dealt' && e.sourceId) table.strike(e.tags.crit ? 'crit' : 'damage', `−${e.amount ?? ''}`);
      }),
    [],
  );
  // a new scene starts with a clean stage: a combat roll is not the news of a conversation
  const tab = live.tab;
  const firstTab = useRef(tab);
  useEffect(() => {
    if (firstTab.current === tab) return;
    firstTab.current = tab;
    const table = useTable.getState();
    table.clearStage();
    table.setIncoming({ roll: '', damage: '' });
    table.openSlip(null);
    useMoment.getState().clear();
    act.dismissRoll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  // the turn changing hands crosses the table as a banner
  const phase = live.turn.phase;
  const firstPhase = useRef(phase);
  useEffect(() => {
    if (firstPhase.current === phase) return;
    firstPhase.current = phase;
    if (tab === 'combat') useTable.getState().showBanner(phase === 'mine' ? 'Your turn' : 'Their turn', phase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // why the cloak's displacement is off, as the table saw it happen
  const suppressedBy = c.cloakSuppressedBy;
  const cloakByHand = useTable((s) => s.cloakByHand);
  useEffect(() => {
    const table = useTable.getState();
    const was = table.cloakWhy;
    if (live.cloakOn) return table.setCloakWhy(null);
    if (suppressedBy) return table.setCloakWhy({ by: 'condition', name: suppressedBy, ended: false });
    if (was?.by === 'condition') return table.setCloakWhy({ ...was, ended: true });
    if (!was) table.setCloakWhy(cloakByHand ? { by: 'hand' } : { by: 'damage' });
  }, [live.cloakOn, suppressedBy, cloakByHand]);
  // a new target: what was answered about the old one is forgotten
  const targetKey = `${live.target.ac}|${live.target.hitAt}|${live.target.missAt}|${live.targetStates.length}`;
  useEffect(() => {
    if (live.target.ac === null && live.target.hitAt === null && live.target.missAt === null && live.targetStates.length === 0) useTable.getState().forgetAnswers();
  }, [targetKey, live.target, live.targetStates.length]);
  // an unanswered "did hiding work?" goes when he is no longer hidden
  const hiddenOn = view.states.self.some((d) => d.tag === 'unseen' && live.states.includes(d.id));
  useEffect(() => {
    if (!hiddenOn) useTable.getState().setHide(null);
  }, [hiddenOn]);
  const banner = useTable((s) => s.banner);
  return (
    <main className="table stage" aria-label="The table" data-scene={live.tab} data-phase={live.turn.phase} data-down={live.atZero || undefined} data-fate={live.fate?.kind}>
      <i className="stage__alarm" aria-hidden="true" />
      {banner && (
        <div key={banner.n} className="tbanner" data-phase={banner.phase} aria-hidden="true">
          <i className="tbanner__plate" />
          <b>{banner.text}</b>
        </div>
      )}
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
