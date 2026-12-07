/**
 * The situation, as two plates on the stage: YOU under the disc, the TARGET at the arena's far end.
 *
 * The table works out everything the rules decide. What only the fiction knows (he is hidden, the
 * target grants advantage, someone else stands within 5 ft) is a stamp on the plate it is true of:
 * one press throws it, and it stays for this target until "New target". Each stamp says what it
 * would change for the attack in question: the one on the stage, or the card under the pointer
 * while the pointer is on it (never a card it merely crossed). The stamps keep their places: the
 * facts of most fights are always there, and one that changes nothing for this attack is only quiet.
 *
 * YOU also holds what he has in reserve (luck, slots, Inspiration: the response window lights them
 * beside the dice) and, behind one small switch, the overrides by hand.
 */
import { useState } from 'react';
import { usePlay } from '../view/PlayContext';
import type { FactView } from '../view/controller';
import type { StateDef } from '../view/types';
import { Key } from '../primitives/kit';
import { useTip } from '../primitives/Tooltip';
import { Mark } from '../seams/marks';
import { fx } from '../seams/fx';
import { useRollBarPress, useSneakCycle } from '../play/combat/RollBar';
import type { TableCard } from './hand';
import { Boons } from './Rail';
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

/** The attack the stamps speak about: the card under the pointer while it is there, else the one on the stage, else the first he can play. */
function useFocus(cards: TableCard[]): TableCard | undefined {
  const c = usePlay();
  const lifted = useTable((s) => s.lifted);
  const onStage = attackOf(c, c.live.lastRoll);
  return cards.find((k) => k.id === lifted && k.attack) ?? cards.find((k) => k.attack && onStage && k.attack.id === onStage.id) ?? cards.find((k) => k.attack && k.playable) ?? cards.find((k) => k.attack);
}

/** The stamps of one plate: its lead facts in their own order, then whatever else is on. */
function stampsOf(defs: readonly StateDef[], on: readonly string[], facts: FactView[], group: FactView['group']): FactView[] {
  const out: FactView[] = [];
  for (const d of defs) {
    const isOn = on.includes(d.id);
    if (!d.lead && !isOn) continue;
    out.push(facts.find((f) => f.group === group && f.id === d.id) ?? { group, id: d.id, name: d.name, short: d.short ?? d.name, tag: d.tag, on: isOn, lead: !!d.lead, ...(d.valence ? { valence: d.valence } : {}), roll: null, sneak: null });
  }
  return out;
}

function Stamp({ f, after }: { f: FactView; after: boolean }) {
  const { act } = usePlay();
  const tip = useTip();
  // once the dice are on the stage, a fact that would have changed them is no longer offered as a change
  const then = f.on ? null : after && f.roll ? null : consequence(after ? { ...f, roll: null } : f);
  const t = tip(`state:${f.id}`);
  return (
    <button
      type="button"
      className="fact"
      data-valence={f.valence ?? 'none'}
      data-state-id={f.id}
      data-quiet={(!f.on && !then) || undefined}
      aria-pressed={f.on}
      aria-label={`${f.name}: ${f.on ? 'yes' : 'no'}.${then ? ` If so: ${then}.` : ''}`}
      onClick={(e) => {
        t?.onPointerLeave(e as never);
        fx.play(f.on ? 'disarm' : 'arm', { at: e.currentTarget, valence: f.valence === 'harm' ? 'harm' : 'favour' });
        act.toggleState(f.group, f.id);
      }}
      {...(t ? { onPointerEnter: t.onPointerEnter, onPointerMove: t.onPointerMove, onPointerLeave: t.onPointerLeave } : {})}
    >
      <span className="fact__mark" aria-hidden="true">
        <Mark group="situation" id={f.tag} size={18} />
      </span>
      <span className="fact__words">
        <b>{f.short}</b>
        {then && <small>{then}</small>}
        {f.on && <small>yes</small>}
      </span>
    </button>
  );
}

export function YouPlate({ cards, dc }: { cards: TableCard[]; dc: number | null }) {
  const c = usePlay();
  const { live, view, act } = c;
  const pressBar = useRollBarPress();
  const cycleSneak = useSneakCycle();
  const focus = useFocus(cards);
  const [hand, setHand] = useState(false);
  // the roll bar holds one setting: a press by hand takes an armed amulet's place, and the stage says so
  const press = (mode: 'adv' | 'dis') => {
    const armed = live.clockworkArmed;
    pressBar(mode);
    if (armed) useTable.getState().tell('Clockwork Amulet', 'Disarmed: advantage or disadvantage set by hand takes its place. A condition that gives disadvantage keeps it armed; arm it again on its piece.');
  };
  if (live.tab !== 'combat') return <Passives />;
  const facts = focus?.attack ? c.facts(focus.attack.id) : [];
  const stamps = stampsOf(view.states.self, live.states, facts, 'states');
  const conditions = view.states.conditions.filter((d) => live.conditions.includes(d.id));
  const sa = focus?.attack ? c.sneak(focus.attack) : null;
  const byHand = live.rollMode !== 'normal' || live.sneakMode !== 'auto';
  const afterRoll = live.lastRoll?.kind === 'd20' && live.lastRoll.spec.kind === 'attack';
  return (
    <section className="you" aria-label="You: the situation and what you hold in reserve">
      <div className="you__stamps">
        {stamps.map((f) => (
          <Stamp key={f.id} f={f} after={afterRoll} />
        ))}
        {conditions.map((d) => (
          <button key={d.id} type="button" className="fact fact--cond" data-thing="state" data-valence="harm" aria-pressed="true" onClick={(e) => pressThing('state', `conditions:${d.id}`, e.currentTarget)}>
            <span className="fact__mark" aria-hidden="true">
              <Mark group="condition" id={d.tag} size={18} />
            </span>
            <span className="fact__words">
              <b>{d.name}</b>
            </span>
          </button>
        ))}
        <button type="button" className="fact fact--more" aria-keyshortcuts="K" aria-label="Every condition and state" onClick={() => act.setPickerOpen(true)}>
          <b>More</b>
          <Key>K</Key>
        </button>
        <button type="button" className="fact fact--gear" data-on={byHand || undefined} aria-expanded={hand || byHand} aria-label="Overrule the table by hand: advantage, disadvantage, Sneak Attack" onClick={() => setHand((v) => !v)}>
          <b>By hand</b>
        </button>
      </div>
      {(hand || byHand) && (
        <div className="you__hand" role="group" aria-label="By hand">
          <button type="button" className="fact fact--hand" aria-pressed={live.rollMode === 'adv'} aria-keyshortcuts="A" onClick={() => press('adv')}>
            <b>Advantage</b>
            <Key>A</Key>
          </button>
          <button type="button" className="fact fact--hand" data-valence="harm" aria-pressed={live.rollMode === 'dis'} aria-keyshortcuts="X" onClick={() => press('dis')}>
            <b>Disadvantage</b>
            <Key>X</Key>
          </button>
          {sa && (
            <button type="button" className="fact fact--hand fact--sneak" data-applies={live.sneakMode === 'hold' ? false : live.sneakMode === 'apply' ? true : sa.applies} aria-pressed={live.sneakMode !== 'auto'} aria-keyshortcuts="B" aria-label={`Sneak Attack: ${live.sneakMode === 'hold' ? 'held back by hand' : live.sneakMode === 'apply' ? 'added by hand' : 'by the rules'}. Press to change`} onClick={cycleSneak}>
              <b>Sneak Attack</b>
              <small>{live.sneakMode === 'hold' ? 'held back' : live.sneakMode === 'apply' ? 'added by hand' : 'by the rules'}</small>
              <Key>B</Key>
            </button>
          )}
        </div>
      )}
      <Boons cards={cards} dc={dc} />
      {focus && !afterRoll && sa && (
        <p className="you__sneak" data-applies={sa.applies}>
          <b>Sneak Attack</b> {sa.applies ? (live.economy.sneak ? 'dealt this turn' : 'ready') : 'not now'}
          <small>for {focus.name}</small>
        </p>
      )}
    </section>
  );
}

/** Out of combat the plate holds what the DM asks for most: the passive scores. */
function Passives() {
  const { view } = usePlay();
  const list = view.vitals.passives.slice(0, 3);
  if (list.length === 0) return null;
  return (
    <section className="you you--passive" aria-label="Passive scores">
      {list.map((p) => (
        <span key={p.label} className="passive">
          <b>{p.value}</b>
          <small>{p.label}</small>
        </span>
      ))}
    </section>
  );
}

export function TargetPlate({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live, view, act } = c;
  const slipOn = useTable((s) => s.slip?.kind === 'target');
  const rider = useTable((s) => s.rider);
  const setRider = useTable((s) => s.setRider);
  const focus = useFocus(cards);
  if (live.tab !== 'combat') return null;
  const facts = focus?.attack ? c.facts(focus.attack.id) : [];
  const stamps = stampsOf(view.states.target, live.targetStates, facts, 'targetStates');
  const afterRoll = live.lastRoll?.kind === 'd20' && live.lastRoll.spec.kind === 'attack' && !!focus?.attack && attackOf(c, live.lastRoll)?.id === focus.attack.id;
  const ac = targetWords(live.target);
  return (
    <aside className="tgt" aria-label="The target">
      <button type="button" className="tgt__head" data-thing="target" data-known={live.target.ac !== null || undefined} data-open={slipOn || undefined} aria-expanded={slipOn} aria-label={`The target. Armor class ${ac}. What the table knows about it`} onClick={(e) => pressThing('target', 'target', e.currentTarget)}>
        <span className="tgt__cap">Target</span>
        <span className="tgt__fig" aria-hidden="true">
          <Mark group="situation" id="target" size={34} tone="spot" />
        </span>
        <span className="tgt__ac">
          <small>AC</small>
          <b data-long={ac.length > 3 || undefined}>{ac}</b>
        </span>
      </button>
      <div className="tgt__stamps">
        {stamps.map((f) => (
          <Stamp key={f.id} f={f} after={afterRoll} />
        ))}
      </div>
      {rider && (
        <button
          type="button"
          className="tgt__rider"
          aria-keyshortcuts="R"
          aria-label={`${rider.label}: roll ${rider.dice}`}
          onClick={() => {
            act.rollRider(rider.attackId, rider.riderId);
            setRider(null);
          }}
        >
          <small>{view.attacks.find((a) => a.id === rider.attackId)?.name ?? 'Follow-up'} is on it</small>
          <b>
            {/move/i.test(rider.label) ? 'It moved' : rider.label}: {rider.dice}
          </b>
        </button>
      )}
    </aside>
  );
}
