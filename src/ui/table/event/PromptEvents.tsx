/**
 * Prompt & Utility Stage Events:
 * AskOption, AskSource, AskSave, Blocked, LandedEvent, ConcentrationPrompt, DeathPrompt, BackUp.
 * All render inside the centered gravity-well Arena frame for tight visual composition.
 */
import { useSheet } from '../../../store/store';
import { setRollOriginFromEl } from '../../gpu/rollOrigin';
import { Btn, Key } from '../../primitives/kit';
import { Mark } from '../../seams/marks';
import { signed } from '../../view/format';
import { usePlay } from '../../view/PlayContext';
import type { PlayController } from '../../view/controller';
import type { AttackView } from '../../view/types';
import { plainLine } from '../../play/combat/words';
import { Art } from '../art';
import { bySourceCost, dice as diceText, type TableCard } from '../hand';
import { useCardPlay } from '../play';
import { useTable } from '../store';
import { fixFor, fixWithShield, thenOf } from '../things';
import { Arena, ChangePlate, DeathBoard, Dock, Head, Left, Ruling, useFirstFocus } from './shared';

function optionLine(c: PlayController, option: string): string | null {
  const o = option.toLowerCase();
  if (o === 'hide') {
    const stealth = c.view.skills.find((s) => /^stealth$/i.test(s.name));
    return stealth ? `Stealth ${signed(stealth.roll.bonus)}: rolled for you` : 'A Stealth check';
  }
  if (o === 'dash') return `+${c.speed.value} ft of movement this turn`;
  if (o === 'disengage') return 'Your movement provokes no opportunity attacks';
  return null;
}

export function AskOption({ card }: { card: TableCard }) {
  const c = usePlay();
  const play = useCardPlay();
  const { ref, onKey } = useFirstFocus();
  return (
    <Arena
      kind="ask"
      dock={<Dock card={card} />}
      head={<Head title={card.name} kind="Choose one" term={card.term} />}
      foot={
        <div className="ev__choices ev__choices--cards" ref={ref} onKeyDown={onKey} role="group" aria-label={`${card.name}: which`}>
          {card.options.map((o, i) => (
            <button
              key={o.id}
              type="button"
              className="go go--opt"
              style={{ ['--i' as string]: i }}
              data-territory={card.territory ?? 'tempo'}
              onClick={() => play(card, { option: o.id })}
            >
              <Key>{i + 1}</Key>
              <b>{o.label}</b>
              <small>{optionLine(c, o.label) ?? ''}</small>
            </button>
          ))}
        </div>
      }
    />
  );
}

export function AskSource({ card }: { card: TableCard }) {
  const play = useCardPlay();
  const { ref, onKey } = useFirstFocus();
  const sources = bySourceCost(card.sources);
  return (
    <Arena
      kind="ask"
      dock={<Dock card={card} />}
      head={<Head title={card.name} kind="Cast it from" term={card.term} />}
      lead={
        <p className="ev__ask">
          <span>{card.lines[0]?.text}</span>
        </p>
      }
      foot={
        <div className="ev__choices ev__choices--cards" ref={ref} onKeyDown={onKey} role="group" aria-label={`${card.name}: what pays for it`}>
          {sources.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className="go go--opt"
              style={{ ['--i' as string]: i }}
              data-territory="arcane"
              disabled={s.left <= 0 || !!s.blocked}
              onClick={() => play(card, { sourceId: s.id })}
            >
              {!(s.left <= 0 || s.blocked) && <Key>{i + 1}</Key>}
              <b>{s.label}</b>
              <small>{s.blocked ? s.blocked : s.kind === 'slot' ? `${s.left} left: spends one of yours` : `${s.left} left: no slot spent`}</small>
            </button>
          ))}
        </div>
      }
    />
  );
}

export function AskSave({ card, attack }: { card: TableCard; attack: AttackView }) {
  const { act, live } = usePlay();
  const setAsk = useTable((s) => s.setAsk);
  const { ref, onKey } = useFirstFocus();
  const copied = live.copiedText !== null && live.copiedText.includes(`${attack.save?.ability} save`);
  return (
    <Arena
      kind="ask"
      dock={<Dock card={card} />}
      head={<Head title={card.name} kind="The target saves" term={card.term} />}
      lead={
        <p className="ev__ask">
          <b>
            {attack.save?.ability} save, DC {attack.save?.dc}
          </b>
          <span>Ask the DM what the target rolled.</span>
        </p>
      }
      mid={
        <p className="ev__why">
          <span>{copied ? '' : plainLine(attack.save?.effect ?? '')}</span>
        </p>
      }
      foot={
        <div className="ev__next" data-pair ref={ref} onKeyDown={onKey}>
          <button
            type="button"
            className="go go--hit"
            data-territory={card.territory ?? 'offence'}
            aria-keyshortcuts="Enter"
            onClick={(e) => {
              setRollOriginFromEl(e.currentTarget, 'save-damage');
              setAsk(null);
              act.rollDamage(attack.id);
            }}
          >
            <b>It failed</b>
            <small>{diceText(attack.damage)}</small>
            <Key>Enter</Key>
          </button>
          <button
            type="button"
            className="go go--no"
            aria-keyshortcuts="Backspace"
            onClick={() => {
              setAsk(null);
              if (!live.economy.action) act.toggleEconomy('action');
            }}
          >
            <b>It saved</b>
            <Key>⌫</Key>
          </button>
        </div>
      }
    />
  );
}

export function Blocked({ card }: { card: TableCard }) {
  const c = usePlay();
  const { act } = c;
  const character = useSheet((s) => s.character);
  const play = useCardPlay();
  const setAsk = useTable((s) => s.setAsk);
  const fix = fixFor(c, character, card);
  const also = fixWithShield(c, character, card);
  const then = fix ? thenOf(c, fix) : null;
  const lines = (then?.lines ?? []).slice(0, 3);
  const go = (a: NonNullable<typeof fix>) => {
    if (a.consider) act.command(a.consider.name, a.consider.args);
    setAsk(null);
  };
  return (
    <Arena
      kind="blocked"
      dock={<Dock card={card} />}
      head={<Head title={card.name} kind="Not now" term={card.term} />}
      lead={
        <p className="ev__ask">
          <b>{card.whyLong ?? card.why ?? 'It cannot be played now.'}</b>
          {fix?.blocked && <span data-tone="bad">{fix.blocked}</span>}
        </p>
      }
      mid={
        fix &&
        !fix.blocked &&
        lines.length > 0 && (
          <span className="ev__chg">
            {lines.map((l, i) => (
              <ChangePlate key={i} text={l.text} tone={l.tone} />
            ))}
          </span>
        )
      }
      foot={
        <div className="ev__next ev__next--fix">
          {fix && !fix.blocked && (
            <button type="button" className="go go--hit go--fix" data-territory="tempo" onClick={() => go(fix)}>
              <b>{fix.label}</b>
              {fix.cost && <small>{fix.cost}</small>}
            </button>
          )}
          {also && !also.blocked && (
            <button type="button" className="go go--no go--fix" data-fix="shield" onClick={() => go(also)}>
              <b>{also.label}</b>
              {also.cost && <small>{also.cost}</small>}
            </button>
          )}
          <button type="button" className="ev__inline" data-anyway onClick={() => play(card, { force: true })}>
            Play it anyway
          </button>
        </div>
      }
    />
  );
}

export function LandedEvent({ card }: { card: TableCard | undefined }) {
  const landed = useTable((s) => s.landed)!;
  return (
    <Arena
      kind="landed"
      dock={<Dock card={card} />}
      head={<Head title={landed.title} kind={card?.kicker ?? 'Played'} term={card?.term ?? null} stamp={landed.stamp} />}
      mid={
        <p className="ev__ask">
          {landed.lines.map((l, i) => (
            <span key={i} data-tone={l.tone}>
              {l.text}
            </span>
          ))}
        </p>
      }
      foot={
        <div className="ev__next">
          <Left />
        </div>
      }
    />
  );
}

export function ConcentrationPrompt() {
  const { act, live, view } = usePlay();
  const spec = view.vitals.concentrationSave;
  const name =
    view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ??
    (view.spells ?? []).find((s) => s.id === live.concentration)?.name ??
    'your spell';
  return (
    <Arena
      kind="prompt"
      dock={
        <span className="dock dock--prompt" data-stage-dock data-territory="arcane" aria-hidden="true">
          <Mark group="situation" id="concentration" size={48} tone="spot" />
        </span>
      }
      head={<Head title={`Keep ${name}?`} kind="Concentration" term={spec.term ?? null} />}
      lead={
        <p className="ev__ask">
          <b>Constitution save, DC {live.concentrationDc}</b>
          <span>You took damage while concentrating.</span>
        </p>
      }
      foot={
        <div className="ev__next">
          <button
            type="button"
            className="go go--hit"
            data-territory="arcane"
            data-concentration-roll
            aria-keyshortcuts="C"
            onClick={(e) => {
              setRollOriginFromEl(e.currentTarget, 'concentration');
              act.roll(spec);
            }}
          >
            <b>Roll the save</b>
            <small>{signed(spec.bonus)}</small>
            <Key>C</Key>
          </button>
          <Btn size="sm" tone="paper" onClick={() => act.answerConcentration(true)}>
            Kept
          </Btn>
          <Btn size="sm" tone="paper" onClick={() => act.answerConcentration(false)}>
            Lost
          </Btn>
        </div>
      }
    />
  );
}

export function DeathPrompt() {
  const { act, live, view } = usePlay();
  const fate = live.fate;
  const conc = live.concentration
    ? (view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ??
      (view.spells ?? []).find((s) => s.id === live.concentration)?.name ??
      'your spell')
    : null;
  return (
    <Arena
      kind="down"
      dock={
        <span className="dock dock--prompt dock--down" data-stage-dock data-territory="offence" aria-hidden="true">
          <Mark group="condition" id="unconscious" size={48} tone="spot" />
        </span>
      }
      head={<Head title={fate?.kind === 'dead' ? 'Dead' : fate?.kind === 'stable' ? 'Stable' : 'You are down'} kind="0 hit points" term={view.terms?.deathSave ?? null} />}
      lead={
        fate?.kind === 'dead' ? (
          <p className="ev__ask">
            <b>
              {fate.by === 'massive'
                ? `Killed outright: ${fate.left} damage left over at 0 hit points, and your maximum is ${fate.max}.`
                : 'Three failed death saves.'}
            </b>
            <span>No more saves are rolled. Only magic that raises the dead brings you back.</span>
          </p>
        ) : fate?.kind === 'stable' ? (
          <p className="ev__ask">
            <b>Three passed: you are stable.</b>
            <span>Unconscious at 0 hit points, no more saves. Any healing brings you back up.</span>
          </p>
        ) : (
          <p className="ev__ask">
            <span>A death save at the start of each of your turns: 10 or more passes. Three of either decide it.</span>
          </p>
        )
      }
      mid={
        <>
          <DeathBoard />
          {!fate && conc && (
            <p className="ev__why">
              <Ruling press={`End ${conc}`} onPress={() => act.answerConcentration(false)}>
                {conc} is still running: concentration survives falling to 0 here. By the book it ends.
              </Ruling>
            </p>
          )}
        </>
      }
      foot={
        <div className="ev__next">
          {fate?.kind === 'dead' ? (
            <>
              <Btn size="sm" tone="paper" k="Z" onClick={() => act.undo()}>
                Undo
              </Btn>
              <button type="button" className="ev__inline" onClick={() => act.revive()}>
                The DM brought me back
              </button>
            </>
          ) : fate?.kind === 'stable' ? null : (
            <button
              type="button"
              className="go go--hit"
              data-territory="offence"
              aria-keyshortcuts="0"
              onClick={(e) => {
                setRollOriginFromEl(e.currentTarget, 'death-save');
                act.rollDeathSave();
              }}
            >
              <b>Roll a death save</b>
              <small>10 or more passes</small>
              <Key>0</Key>
            </button>
          )}
        </div>
      }
    />
  );
}

export function BackUp() {
  const { act, live } = usePlay();
  const { successes, failures } = live.deathSaves;
  const marks = successes + failures > 0;
  return (
    <Arena
      kind="landed"
      dock={
        <span className="dock dock--prompt" data-stage-dock data-territory="heal" aria-hidden="true">
          <Art art={{ glyph: 'heal' }} size={48} tone="spot" />
        </span>
      }
      head={<Head title="Back up" kind="Healed from 0" stamp={`${live.hp} hit points`} />}
      lead={
        <p className="ev__ask">
          <span data-tone="good">You are conscious again. Your hand is yours.</span>
        </p>
      }
      mid={
        marks && (
          <p className="ev__why">
            <Ruling press="Clear the marks" onPress={() => act.setDeathSaves(0, 0)}>
              The death save marks stay ({successes} passed, {failures} failed). By the book any healing clears them.
            </Ruling>
          </p>
        )
      }
      foot={
        <div className="ev__next">
          <Left />
        </div>
      }
    />
  );
}
