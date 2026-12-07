/**
 * The situation: what the fiction says about him and about his target, under the disc.
 *
 * The table works out everything the rules decide. What only the fiction knows (he is hidden, the
 * target grants advantage, someone else stands within 5 ft) is asked here as chips: each names a
 * fact and what it would change for the attack in question (the card under the pointer, else the
 * one on the stage), and only facts that change something are offered. A press throws the fact;
 * it stays for this target until "New target". The armor class is remembered the same way: typed,
 * or learned from what hit and what missed.
 */
import { useEffect, useState } from 'react';
import { usePlay } from '../view/PlayContext';
import type { FactView } from '../view/controller';
import { Key } from '../primitives/kit';
import { useTip } from '../primitives/Tooltip';
import { Mark } from '../seams/marks';
import { fx } from '../seams/fx';
import { useRollBarPress, useSneakCycle } from '../play/combat/RollBar';
import type { TableCard } from './hand';
import { pressThing, useTable } from './store';
import { attackOf } from './verdict';

/** What throwing a fact would change, in a few words. */
function consequence(f: FactView): string | null {
  const parts: string[] = [];
  if (f.roll) parts.push(f.roll.flat10 ? 'counts as 10' : f.roll.mode === 'adv' ? `${f.roll.pool}d20` : f.roll.mode === 'dis' ? 'disadvantage' : '1d20');
  if (f.sneak) parts.push(f.sneak.applies ? 'Sneak Attack' : 'no Sneak Attack');
  return parts.length ? parts.join(', ') : null;
}

export function targetWords(t: { ac: number | null; hitAt: number | null; missAt: number | null }): string {
  if (t.ac !== null) return String(t.ac);
  if (t.hitAt !== null && t.missAt !== null) return `${t.missAt + 1}–${t.hitAt}`;
  if (t.hitAt !== null) return `≤ ${t.hitAt}`;
  if (t.missAt !== null) return `> ${t.missAt}`;
  return '?';
}

export function Situation({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live, act } = c;
  const tip = useTip();
  const press = useRollBarPress();
  const lifted = useTable((s) => s.lifted);
  const slipOn = useTable((s) => s.slip?.kind === 'target');
  // the attack in question: the card under the pointer, else the last one looked at, else the one on the stage
  const [last, setLast] = useState<string | null>(null);
  const liftedCard = cards.find((k) => k.id === lifted && k.attack);
  useEffect(() => {
    if (liftedCard) setLast(liftedCard.id);
  }, [liftedCard]);
  const onStage = attackOf(c, live.lastRoll);
  const focus = liftedCard ?? cards.find((k) => k.id === last && k.attack) ?? cards.find((k) => k.attack && onStage && k.attack.id === onStage.id) ?? cards.find((k) => k.attack && k.playable) ?? cards.find((k) => k.attack);
  const facts = focus?.attack ? c.facts(focus.attack.id).filter((f) => f.on || f.lead) : [];
  const sa = focus?.attack ? c.sneak(focus.attack) : null;
  const cycleSneak = useSneakCycle();
  const chip = (f: FactView) => {
    const then = f.on ? null : consequence(f);
    const t = tip(`state:${f.id}`);
    return (
      <button
        key={`${f.group}:${f.id}`}
        type="button"
        className="fact"
        data-valence={f.valence ?? 'none'}
        data-state-id={f.id}
        aria-pressed={f.on}
        aria-label={`${f.name}: ${f.on ? 'yes' : 'no'}.${then ? ` If so: ${then}.` : ''}`}
        onClick={(e) => {
          t?.onPointerLeave(e as never);
          fx.play(f.on ? 'disarm' : 'arm', { at: e.currentTarget, valence: f.valence === 'harm' ? 'harm' : 'favour' });
          act.toggleState(f.group, f.id);
        }}
        {...(t ? { onPointerEnter: t.onPointerEnter, onPointerMove: t.onPointerMove, onPointerLeave: t.onPointerLeave } : {})}
      >
        <Mark group="situation" id={f.tag} size={15} />
        <b>{f.short}</b>
        {then && <small>{then}</small>}
      </button>
    );
  };
  if (live.tab !== 'combat') return null;
  const byHand = live.rollMode;
  return (
    <section className="sit" aria-label="The situation">
      <div className="sit__row" data-who="you">
        <span className="sit__lab">You</span>
        {facts.filter((f) => f.group === 'states').map(chip)}
        <button type="button" className="fact fact--more" aria-keyshortcuts="K" aria-label="Every condition and state" onClick={() => act.setPickerOpen(true)}>
          <b>More</b>
          <Key>K</Key>
        </button>
      </div>
      <div className="sit__row" data-who="target">
        <button type="button" className="sit__lab sit__lab--target" data-thing="target" data-open={slipOn || undefined} aria-expanded={slipOn} aria-label={`The target. Armor class ${targetWords(live.target)}. What the table knows about it`} onClick={(e) => pressThing('target', 'target', e.currentTarget)}>
          Target
          <b>AC {targetWords(live.target)}</b>
        </button>
        {facts.filter((f) => f.group === 'targetStates').map(chip)}
      </div>
      <div className="sit__row sit__row--hand" data-who="hand">
        <span className="sit__lab">By hand</span>
        <button type="button" className="fact fact--hand" aria-pressed={byHand === 'adv'} aria-keyshortcuts="A" onClick={() => press('adv')}>
          <b>Advantage</b>
          <Key>A</Key>
        </button>
        <button type="button" className="fact fact--hand" data-valence="harm" aria-pressed={byHand === 'dis'} aria-keyshortcuts="X" onClick={() => press('dis')}>
          <b>Disadvantage</b>
          <Key>X</Key>
        </button>
        {sa && (
          <button
            type="button"
            className="fact fact--hand fact--sneak"
            data-applies={live.sneakMode === 'hold' ? false : live.sneakMode === 'apply' ? true : sa.applies}
            aria-pressed={live.sneakMode !== 'auto'}
            aria-keyshortcuts="B"
            aria-label={`Sneak Attack: ${live.sneakMode === 'hold' ? 'held back by hand' : live.sneakMode === 'apply' ? 'added by hand' : sa.applies ? 'applies by the rules' : 'does not apply by the rules'}. Press to change`}
            onClick={cycleSneak}
          >
            <b>Sneak Attack</b>
            <small>{live.sneakMode === 'hold' ? 'held back' : live.sneakMode === 'apply' ? 'added by hand' : sa.applies ? 'applies' : 'not now'}</small>
            <Key>B</Key>
          </button>
        )}
      </div>
      {focus && <p className="sit__for">For {focus.name}</p>}
    </section>
  );
}
