/**
 * Event: Slim stage dispatcher orchestrating the modular stage beat components under ./event/.
 * Re-exports settleOf, ChangePlate, useIncoming, and answerWords for downstream callers.
 */
import { useEffect, type ReactNode } from 'react';
import { usePlay } from '../view/PlayContext';
import type { TableCard } from './hand';
import { useTable } from './store';
import { attackOf, cardOf, isConcentrationSave, isDeathSave } from './verdict';
import { IncomingClash, answerWords, useIncoming } from './event/IncomingClash';
import { AskOption, AskSave, AskSource, BackUp, Blocked, ConcentrationPrompt, DeathPrompt, LandedEvent } from './event/PromptEvents';
import { RestStage } from './event/RestStage';
import { AmountEvent, D20Event } from './event/RollEvent';
import { ChangePlate, chainKey, settleOf } from './event/shared';

export { ChangePlate, answerWords, settleOf, useIncoming };

/** The event stage. `cards` is the hand; `still` and `t0` control roll landing timing. */
export function Event({
  cards,
  still,
  t0,
  dc,
  children,
}: {
  cards: TableCard[];
  still: boolean;
  t0: number;
  dc: number | null;
  children?: ReactNode;
}) {
  const c = usePlay();
  const { live } = c;
  const ask = useTable((s) => s.ask);
  const played = useTable((s) => s.played);
  const say = useTable((s) => s.say);
  const landed = useTable((s) => s.landed);
  const rolling = useTable((s) => s.rolling);
  const r = live.lastRoll;
  const attack = attackOf(c, r);
  const card = cardOf(c, cards, r, played);
  const askCard = ask && 'cardId' in ask ? cards.find((k) => k.id === ask.cardId) : undefined;
  const deathRoll = r?.kind === 'd20' && isDeathSave(c, r);
  const concRoll = r?.kind === 'd20' && isConcentrationSave(c, r);
  const landedNow = landed && landed.rollSeq === (r?.seq ?? null) ? landed : null;

  useEffect(() => {
    if (!say) return;
    const id = window.setTimeout(() => useTable.setState((s) => (s.say?.n === say.n ? { say: null } : s)), 3600);
    return () => window.clearTimeout(id);
  }, [say]);

  let body: ReactNode;
  let beat: string;
  if (ask?.kind === 'incoming') [body, beat] = [<IncomingClash key="in" />, 'incoming'];
  else if (ask?.kind === 'option' && askCard) [body, beat] = [<AskOption key={`o${askCard.id}`} card={askCard} />, 'ask'];
  else if (ask?.kind === 'source' && askCard) [body, beat] = [<AskSource key={`s${askCard.id}`} card={askCard} />, 'ask'];
  else if (ask?.kind === 'save' && askCard?.attack) [body, beat] = [<AskSave key={`v${askCard.id}`} card={askCard} attack={askCard.attack} />, 'ask'];
  else if (ask?.kind === 'blocked' && askCard) [body, beat] = [<Blocked key={`b${askCard.id}`} card={askCard} />, 'blocked'];
  else if (live.atZero && !deathRoll) [body, beat] = [<DeathPrompt key="death" />, 'down'];
  else if (!live.atZero && deathRoll && !r.nat20) [body, beat] = [<BackUp key="up" />, 'landed'];
  else if (live.concentrationDc !== null && !concRoll) [body, beat] = [<ConcentrationPrompt key="conc" />, 'prompt'];
  else if (landedNow) [body, beat] = [<LandedEvent key={`l${landedNow.n}`} card={cards.find((k) => k.id === landedNow.cardId)} />, 'landed'];
  else if (r?.kind === 'd20') [body, beat] = [<D20Event key={`d${chainKey(r)}`} r={r} still={still} t0={t0} dc={dc} card={card} attack={attack} />, 'roll'];
  else if (r) [body, beat] = [<AmountEvent key={`a${r.seq}`} r={r} still={still} t0={t0} card={card} attack={attack} />, r.kind];
  else if (live.tab === 'combat' && live.turn.phase === 'theirs') [body, beat] = [<IncomingClash key="in" rest />, 'theirs'];
  else [body, beat] = [<RestStage key="rest" cards={cards} />, 'rest'];

  const bark = say ? { key: `s${say.n}`, title: say.title, text: say.text, tone: 'plain' } : null;
  const wide = beat === 'incoming' || beat === 'theirs' || beat === 'down' || live.atZero || live.tab !== 'combat';

  return (
    <section
      className="ev"
      data-beat={beat}
      data-rolling={rolling || undefined}
      data-wide={wide || undefined}
      data-stage-drop
      aria-live="polite"
      aria-label="The stage"
    >
      <i className="ev__plate" aria-hidden="true" />
      <div className="ev__body">{body}</div>
      {!wide && children}
      {bark && (
        <p key={bark.key} className="ev__bark" data-tone={bark.tone} role="status">
          <b>{bark.title}</b>
          <span>{bark.text}</span>
        </p>
      )}
    </section>
  );
}
