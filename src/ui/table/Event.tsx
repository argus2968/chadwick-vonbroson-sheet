/**
 * The event on the stage: what the table shows beside the disc while something is being resolved.
 *
 *   a d20 roll       the card that was played, the dice as they land, each bonus joining the sum by
 *                    name, why it was rolled this way, what may still be spent on it (the response
 *                    window), and the next beat: hit or miss, then damage
 *   an amount        damage or healing dice by type, the sum, and what rides on it (follow-ups)
 *   a question       which option of the card, which source pays, did the target fail its save
 *   an incoming      the attack roll and damage the DM gave, against his armor class, with every
 *     attack         reaction that would change the outcome and what it would change it to
 *   a prompt         a concentration save or a death save that is due
 *   at rest          whose turn it is and what to do
 *
 * The table decides what the rules decide (the dice a roll uses, Sneak Attack, a hit against a
 * known armor class) and asks for what only the fiction knows, at the moment it matters.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result, DefenseOption, PlayController } from '../view/controller';
import type { AttackView } from '../view/types';
import { Btn, DamageLine, Key } from '../primitives/kit';
import { Mark } from '../seams/marks';
import { signed } from '../view/format';
import { territoryOf } from '../theme/territory';
import { Fn } from '../play/combat/parts';
import { plainLine, plainReasons, properAfterColon, riderName } from '../play/combat/words';
import { KIND } from '../play/Outcome';
import { Art } from './art';
import { Joins, StageDie } from './Dice';
import { cardLabel, openSources, type TableCard } from './hand';
import { useCardPlay } from './play';
import { useTable } from './store';
import { attackOf, boostsFor, cardOf, isConcentrationSave, isDeathSave, passed, splitByType } from './verdict';

/** A bonus's name under its number, in the game's own short forms. */
const PART_NAME: Record<string, string> = { strength: 'Str', dexterity: 'Dex', constitution: 'Con', intelligence: 'Int', wisdom: 'Wis', charisma: 'Cha', proficiency: 'Prof' };
const partName = (label: string): string => {
  const bare = label.replace(/ bonus$/i, '').replace(/ modifier$/i, '');
  return PART_NAME[bare.toLowerCase()] ?? bare;
};

/** Milliseconds between two dice landing, and between two bonuses joining the sum. */
const DIE_GAP = 85;
const JOIN_GAP = 70;

/** When a d20 result is all on the stage: the dice, the bonuses, the sum. */
export function settleOf(r: D20Result | AmountResult, t0: number): number {
  if (r.kind === 'd20') {
    const parts = r.spec.parts?.length ?? 1;
    return t0 + r.dice.length * DIE_GAP + 90 + (parts + (r.extras?.length ?? 0) + (r.boosts?.length ?? 0)) * JOIN_GAP + 60;
  }
  const n = Math.min(8, r.groups.reduce((s, g) => s + g.dice.length, 0));
  return t0 + n * 55 + 150;
}

/** The place on the stage a played card flies to, with the card's poster on it. */
function Dock({ card, kind }: { card: TableCard | undefined; kind?: string }) {
  return (
    <span className="dock" data-stage-dock data-territory={card?.territory ?? undefined} data-empty={!card || undefined} data-kind={kind} aria-hidden="true">
      {card ? (
        <>
          <i className="dock__screen" />
          <Art art={card.art} size={44} tone="spot" />
        </>
      ) : (
        <Art art={{ glyph: 'empty' }} size={30} tone="key" />
      )}
    </span>
  );
}

function Head({ title, kind, term, children }: { title: string; kind: string; term?: string | null; children?: ReactNode }) {
  return (
    <h3 className="ev__title">
      <span className="ev__kind">{kind}</span>
      <b data-long={title.length > 16 || undefined}>{title}</b>
      <Fn k={term ?? undefined} label={title} className="ev__fn" />
      {children}
    </h3>
  );
}

// ---- a d20 roll ---------------------------------------------------------------------------------

function D20Event({ r, still, t0, dc, card, attack }: { r: D20Result; still: boolean; t0: number; dc: number | null; card: TableCard | undefined; attack: AttackView | undefined }) {
  const c = usePlay();
  const { act, live, view, sneak, dmText } = c;
  const ok = passed(c, r, dc);
  const isAttack = r.spec.kind === 'attack';
  const death = isDeathSave(c, r);
  const conc = isConcentrationSave(c, r);
  const boosts = boostsFor(c, r, ok === false);
  // the dice that came with the roll, then any that were added after it
  const lucky = r.boosts?.filter((b) => b.kind === 'extra-d20') ?? [];
  const luckyCount = lucky.reduce((n, b) => n + b.dice.length, 0);
  const own = luckyCount === 0 ? r.dice : r.dice.length > luckyCount ? r.dice.slice(0, r.dice.length - luckyCount) : r.outlook.flat10 ? [10] : [];
  const keptAt = own.indexOf(r.kept);
  const luckyKept = keptAt < 0;
  const added = r.boosts?.filter((b) => b.kind === 'add-dice') ?? [];
  const extras = r.extras ?? [];
  const flat = r.bonus - extras.reduce((n, e) => n + e.dice.reduce((a, d) => a + d, 0), 0);
  const parts = r.spec.parts && r.spec.parts.reduce((n, p) => n + p.value, 0) === flat && r.spec.parts.length > 0 ? r.spec.parts.filter((p) => p.value !== 0) : [{ label: 'bonus', value: flat }];
  const diceDone = t0 + own.length * DIE_GAP + 40;
  const joinAt = (i: number) => diceDone + 50 + i * JOIN_GAP;
  const sumAt = joinAt(parts.length + extras.length + added.length);
  // why it was rolled this way, in order of weight
  const adv = plainReasons(r.outlook.adv, 'advantage', r.spec.advantage);
  const dis = plainReasons(r.outlook.dis, 'disadvantage');
  const why: { text: string; tone?: 'good' | 'bad' }[] = [];
  if (r.outlook.flat10) why.push({ text: 'Clockwork Amulet: no die, the d20 counts as 10.' });
  else if (r.outlook.canceled) why.push({ text: `Advantage (${adv.join(', ')}) and disadvantage (${dis.join(', ')}) cancel: one d20.` });
  else if (r.outlook.mode === 'adv') why.push({ text: `Advantage: ${adv.join(', ')}.${r.outlook.pool === 3 ? ' Elven Accuracy: three dice.' : ''} The highest is kept.`, tone: 'good' });
  else if (r.outlook.mode === 'dis') why.push({ text: `Disadvantage: ${dis.join(', ')}.${luckyCount ? '' : ' The lowest is kept.'}`, tone: 'bad' });
  if (luckyCount > 0) why.push({ text: r.outlook.mode === 'dis' && !r.outlook.canceled ? 'Lucky under disadvantage: three dice, and you choose. The best is used.' : 'Lucky: one more d20, the better one is used.', tone: 'good' });
  if (isAttack && r.nat1) why.push({ text: 'A natural 1 misses whatever the total.', tone: 'bad' });
  if (r.note) why.push({ text: `${plainLine(r.note)}.` });
  const sa = attack ? sneak(attack) : null;
  const verdict = live.verdict;
  const sneakLive = !!attack && isAttack && !!sa && !r.nat1 && verdict?.result !== 'miss';
  if (sneakLive && sa) why.push({ text: `${properAfterColon(sa.reason)}.`, ...(sa.applies ? { tone: 'good' as const } : {}) });
  const copied = dmText !== '' && live.copiedText === dmText;
  const hidden = view.states.self.find((d) => d.tag === 'unseen' && live.states.includes(d.id));
  const stealth = r.spec.kind === 'skill' && /stealth/i.test(r.spec.label);
  const facts = attack ? c.facts(attack.id) : [];
  const sneakAsks = sa && !sa.applies && live.sneakMode === 'auto' ? facts.filter((f) => !f.on && f.sneak?.applies) : [];
  const damage = (hit: boolean) => {
    if (!attack) return;
    if (hit && !verdict) act.judge('hit');
    act.rollDamage(attack.id);
  };
  const known = live.target.ac !== null ? `AC ${live.target.ac}` : live.target.hitAt !== null || live.target.missAt !== null ? `AC ${live.target.missAt !== null ? `above ${live.target.missAt}` : ''}${live.target.missAt !== null && live.target.hitAt !== null ? ', ' : ''}${live.target.hitAt !== null ? `${live.target.hitAt} or less` : ''}` : null;
  // nobody knows yet whether it hit: the question for the DM is the last line before the two answers
  const asking = !!attack && isAttack && !r.nat1 && !r.nat20 && !verdict;
  return (
    <>
      <Dock card={card} kind={r.spec.kind} />
      <div className="ev__main">
        <Head title={card ? cardLabel(card) : r.spec.label} kind={death ? 'Death save' : conc ? 'Concentration' : (KIND[r.spec.kind] ?? 'Roll')} term={card?.term ?? r.spec.term ?? null} />
        <div className="ev__dice" data-mode={r.outlook.mode} data-n={r.dice.length}>
          {own.map((d, i) => (
            <StageDie key={i} value={d} sides={20} delay={t0 + (i + 1) * DIE_GAP} still={still} state={own.length + luckyCount > 1 ? (!luckyKept && i === keptAt ? 'kept' : 'dropped') : 'kept'} natural={(isAttack || death) && d === r.kept && i === keptAt ? (r.nat20 ? 'high' : r.nat1 ? 'low' : undefined) : undefined} />
          ))}
          {lucky.flatMap((b) => b.dice.map((d, i) => <StageDie key={`${b.name}${i}`} value={d} sides={20} delay={still ? 0 : 140} still={still} state={luckyKept && d === r.kept ? 'kept' : 'dropped'} boost={b.name} natural={(isAttack || death) && luckyKept && d === r.kept ? (r.nat20 ? 'high' : r.nat1 ? 'low' : undefined) : undefined} />))}
          <span className="ev__sum">
            {parts.map((p, i) => (
              <Joins key={p.label} delay={joinAt(i)} still={still}>
                <b>{signed(p.value)}</b>
                <small>{partName(p.label)}</small>
              </Joins>
            ))}
            {extras.map((e, i) => (
              <Joins key={e.label} delay={joinAt(parts.length + i)} still={still} tone="add">
                <b>+{e.dice.reduce((a, d) => a + d, 0)}</b>
                <small>
                  {e.label} {e.dice.length}d{e.sides}
                </small>
              </Joins>
            ))}
            {added.map((b, i) => (
              <Joins key={b.name} delay={still ? 0 : 160 + i * JOIN_GAP} still={still} tone="add">
                <b>+{b.dice.reduce((a, d) => a + d, 0)}</b>
                <small>
                  {b.name} ({b.dice.join(' + ')})
                </small>
              </Joins>
            ))}
            {/* the sum is printed again when a reroll or added dice change it */}
            <Joins key={r.total} delay={(r.boosts?.length ?? 0) > 0 ? 300 : sumAt} still={still} tone="sum">
              <i>=</i>
              <b>{r.total}</b>
            </Joins>
          </span>
        </div>
        {(why.length > 0 || asking) && (
          <p className="ev__why">
            {why.map((w) => (
              <span key={w.text} data-tone={w.tone}>
                {w.text}
              </span>
            ))}
            {asking && (
              <span className="ev__q">
                Ask the DM: does <b>{r.total}</b> hit?{known ? ` So far: ${known}.` : ''}
              </span>
            )}
          </p>
        )}
        {boosts.length > 0 && (
          <div className="ev__offers" role="group" aria-label="What you can still spend on this roll">
            <span className="ev__offers-lab">You may add</span>
            {boosts.map((b) => (
              <button key={b.id} type="button" className="offer" data-territory="tempo" data-boost={b.id} aria-keyshortcuts={b.hotkey} aria-label={`${b.name}: ${live.pools[b.poolId]} left. ${b.effect}`} onClick={() => act.boostRoll(b.id)}>
                <span className="offer__coin" aria-hidden="true">
                  <Art art={b.kind === 'extra-d20' ? { glyph: 'luck' } : { glyph: 'star' }} size={20} tone="key" />
                </span>
                <span className="offer__words">
                  <b>{b.name}</b>
                  <small>{b.kind === 'extra-d20' ? 'one more d20, keep the best' : `+${b.dice?.count ?? 2}d${b.dice?.sides ?? 4} to the total`}</small>
                </span>
                <span className="offer__left" aria-hidden="true">
                  {Array.from({ length: Math.min(6, view.pools.find((p) => p.id === b.poolId)?.max ?? 1) }, (_, i) => (
                    <i key={i} data-spent={i >= (live.pools[b.poolId] ?? 0) || undefined} />
                  ))}
                </span>
                {b.hotkey && <Key>{b.hotkey}</Key>}
              </button>
            ))}
          </div>
        )}
        <div className="ev__next">
          {attack && isAttack ? (
            r.nat1 ? (
              <>
                <span className="ev__say" data-tone="bad">
                  Miss.
                </span>
                <Btn size="sm" tone="paper" onClick={() => damage(false)}>
                  Roll damage anyway
                </Btn>
              </>
            ) : verdict?.result === 'miss' ? (
              <>
                <span className="ev__say" data-tone="bad">
                  {verdict.by === 'ac' ? `Miss: ${r.total} against ${known}.` : 'Miss.'}
                </span>
                <Btn size="sm" tone="paper" onClick={() => damage(true)} aria-label="It hit after all: roll damage">
                  It hit after all
                </Btn>
              </>
            ) : verdict || r.nat20 ? (
              <>
                <button type="button" className="go" data-territory="offence" data-crit={r.nat20 || undefined} aria-keyshortcuts="Enter" onClick={() => damage(true)}>
                  <b>{r.nat20 ? 'Critical damage' : 'Roll damage'}</b>
                  <DamageLine spec={attack.damage} compact sneak={attack.sneak && sa ? { dice: attack.sneak.dice, applies: sa.applies } : undefined} />
                  <Key>Enter</Key>
                </button>
                {verdict?.by === 'ac' && <span className="ev__say">Hit: {r.total} against {known}.</span>}
                {verdict?.by !== 'dice' && (
                  <Btn size="sm" tone="paper" k="⌫" onClick={() => act.judge('miss')} aria-label="It missed after all">
                    It missed
                  </Btn>
                )}
              </>
            ) : (
              <>
                <button type="button" className="go" data-territory="heal" data-judge="hit" aria-keyshortcuts="Enter" onClick={() => damage(true)}>
                  <b>Hit</b>
                  <DamageLine spec={attack.damage} compact sneak={attack.sneak && sa ? { dice: attack.sneak.dice, applies: sa.applies } : undefined} />
                  <Key>Enter</Key>
                </button>
                <button type="button" className="go go--no" data-judge="miss" aria-keyshortcuts="Backspace" onClick={() => act.judge('miss')}>
                  <b>Miss</b>
                  <Key>⌫</Key>
                </button>
              </>
            )
          ) : death ? (
            <span className="ev__say" data-tone={ok ? 'good' : 'bad'}>
              {r.nat20 ? 'A natural 20: you are back up with 1 hit point.' : r.nat1 ? 'A natural 1: two failures.' : ok ? `${r.total} against 10: a success.` : `${r.total} against 10: a failure.`} {live.deathSaves.successes} passed, {live.deathSaves.failures} failed.
            </span>
          ) : conc && dc !== null ? (
            <span className="ev__say" data-tone={ok ? 'good' : 'bad'}>
              {ok ? `${r.total} against DC ${dc}: concentration holds.` : boosts.length > 0 ? `${r.total} against DC ${dc}: it fails unless you add to it.` : `${r.total} against DC ${dc}: concentration is lost.`}
            </span>
          ) : (
            <>
              <span className="ev__say">
                Tell the DM: <b>{r.total}</b>.
              </span>
              <Btn size="sm" tone={copied ? 'heal' : 'paper'} k="M" onClick={() => void act.copyLastRoll()}>
                {copied ? 'On the clipboard' : 'Copy for the DM'}
              </Btn>
              {stealth && hidden && (
                <Btn size="sm" tone="paper" onClick={() => act.toggleState('states', hidden.id)}>
                  They saw me
                </Btn>
              )}
            </>
          )}
          {/* what only the fiction knows and would give him Sneak Attack is asked here, at the moment it matters */}
          {sneakLive &&
            sneakAsks.slice(0, 2).map((f) => (
              <button key={f.id} type="button" className="ask" data-valence="favour" onClick={() => act.toggleState(f.group, f.id)}>
                {f.short}? <b>Yes</b>
              </button>
            ))}
        </div>
      </div>
    </>
  );
}

// ---- damage, healing, loose dice ----------------------------------------------------------------

function AmountEvent({ r, still, t0, card, attack }: { r: AmountResult; still: boolean; t0: number; card: TableCard | undefined; attack: AttackView | undefined }) {
  const { act, live } = usePlay();
  const setRider = useTable((s) => s.setRider);
  const loose = r.kind === 'damage' && r.type === 'dice';
  const typed = r.type && r.type !== 'damage' ? `${r.type} ` : '';
  const split = splitByType(r);
  let k = 0;
  const dieAt = () => t0 + Math.min(k++, 7) * 55 + 55;
  const count = r.groups.reduce((n, g) => n + g.dice.length, 0);
  const doneAt = t0 + Math.min(count, 8) * 55 + 70;
  const riders = r.kind === 'damage' ? (attack?.riders ?? []) : [];
  const left = (['action', 'bonus'] as const).filter((t) => !live.economy[t]);
  const mine = live.tab === 'combat' && live.turn.phase === 'mine';
  // a follow-up that waits for what the target does stays on the target until his next turn
  useEffect(() => {
    if (still || !attack || riders.length === 0 || r.kind !== 'damage') return;
    setRider({ attackId: attack.id, riderId: riders[0]!.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.seq]);
  return (
    <>
      <Dock card={card} kind={r.kind} />
      <div className="ev__main">
        <Head title={card ? cardLabel(card) : r.title} kind={loose ? 'Dice' : r.kind === 'healing' ? 'Healing' : r.crit ? 'Critical damage' : 'Damage'} term={card?.term ?? null} />
        <div className="ev__dice" data-kind={r.kind} data-many={count > 6 || undefined}>
          {r.groups.map((g, gi) => {
            const doubled = r.crit && !!g.doubled && g.dice.length % 2 === 0;
            return (
              <span key={gi} className="ev__grp" data-kind={g.kind} data-territory={g.kind === 'healing' ? 'heal' : (territoryOf({ damageTypes: g.type ? [g.type] : [] }) ?? undefined)}>
                <span className="ev__grp-dice">
                  {g.dice.map((d, i) => (
                    <StageDie key={i} value={d} sides={g.sides} delay={dieAt()} still={still} size={count > 6 ? 'sm' : 'md'} />
                  ))}
                </span>
                <small>
                  {g.type && <Mark group="damage" id={g.type} size={11} />}
                  {doubled ? g.dice.length / 2 : g.dice.length}d{g.sides}
                  {r.crit && <em data-doubled={doubled}>{doubled ? ' ×2' : ''}</em>} {loose ? '' : g.label}
                </small>
              </span>
            );
          })}
          <span className="ev__sum">
            {r.flat !== 0 && (
              <Joins delay={doneAt} still={still}>
                <b>{signed(r.flat)}</b>
              </Joins>
            )}
            <Joins delay={doneAt + JOIN_GAP} still={still} tone="sum">
              <i>=</i>
              <b>{r.total}</b>
            </Joins>
          </span>
        </div>
        <p className="ev__why">
          <span data-tone="good">{r.kind === 'healing' ? `${r.total} hit points regained.` : loose ? `Loose dice: ${r.total}.` : split.length > 1 ? `${r.total} damage: ${split.map(([t, v]) => `${v} ${t}`).join(' + ')}.` : `${r.total} ${typed}damage.`}</span>
          {r.crit && <span>Critical hit: weapon, spell and Sneak Attack dice are doubled.</span>}
        </p>
        <div className="ev__next">
          {attack &&
            riders.map((rd, i) => (
              <button key={rd.id} type="button" className="go go--rider" data-territory="offence" aria-keyshortcuts={i === 0 ? 'R' : undefined} aria-label={`${rd.label}: roll`} onClick={() => act.rollRider(attack.id, rd.id)}>
                <b>{riderName(rd.label, attack.name)}</b>
                <DamageLine spec={rd.damage} compact />
                {i === 0 && <Key>R</Key>}
              </button>
            ))}
          {mine && (
            <span className="ev__say ev__say--left">
              {left.length > 0 ? (
                <>
                  Still yours this turn: <b>{left.map((t) => (t === 'bonus' ? 'bonus action' : t)).join(' and ')}</b>.
                </>
              ) : (
                <>
                  Nothing left to spend. <b>End turn</b> writes the line for the DM. <Key>N</Key>
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </>
  );
}

// ---- questions ----------------------------------------------------------------------------------

/** Puts the keyboard on the first answer, so Enter picks it and the arrow keys move along. */
function useFirstFocus() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('button:not(:disabled)');
    // only when a key opened the question: a pointer press keeps the pointer in charge
    if (el && document.activeElement instanceof HTMLElement && document.activeElement.matches(':focus-visible, body')) el.focus({ preventScroll: true });
  }, []);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = all[(at + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };
  return { ref, onKey };
}

function AskOption({ card }: { card: TableCard }) {
  const play = useCardPlay();
  const { ref, onKey } = useFirstFocus();
  return (
    <>
      <Dock card={card} />
      <div className="ev__main">
        <Head title={card.name} kind="Choose" term={card.term} />
        <div className="ev__choices" ref={ref} onKeyDown={onKey} role="group" aria-label={`${card.name}: which`}>
          {card.options.map((o, i) => (
            <button key={o.id} type="button" className="go" data-territory={card.territory ?? 'tempo'} onClick={() => play(card, { option: o.id })}>
              <b>{o.label}</b>
              <Key>{i + 1}</Key>
            </button>
          ))}
        </div>
        <p className="ev__why">
          <span>{card.lines[0]?.text}</span>
        </p>
      </div>
    </>
  );
}

function AskSource({ card }: { card: TableCard }) {
  const play = useCardPlay();
  const { ref, onKey } = useFirstFocus();
  return (
    <>
      <Dock card={card} />
      <div className="ev__main">
        <Head title={card.name} kind="Cast it from" term={card.term} />
        <div className="ev__choices" ref={ref} onKeyDown={onKey} role="group" aria-label={`${card.name}: what pays for it`}>
          {card.sources.map((s, i) => (
            <button key={s.id} type="button" className="go" data-territory="arcane" disabled={s.left <= 0 || !!s.blocked} onClick={() => play(card, { sourceId: s.id })}>
              <b>{s.label}</b>
              <small>{s.blocked ? s.blocked : `${s.left} left`}</small>
              {!(s.left <= 0 || s.blocked) && <Key>{i + 1}</Key>}
            </button>
          ))}
        </div>
        <p className="ev__why">
          <span>{card.lines[0]?.text}</span>
        </p>
      </div>
    </>
  );
}

function AskSave({ card, attack }: { card: TableCard; attack: AttackView }) {
  const { act, live } = usePlay();
  const setAsk = useTable((s) => s.setAsk);
  const { ref, onKey } = useFirstFocus();
  const copied = live.copiedText !== null && live.copiedText.includes(`${attack.save?.ability} save`);
  return (
    <>
      <Dock card={card} />
      <div className="ev__main">
        <Head title={card.name} kind="The target saves" term={card.term} />
        <p className="ev__ask">
          <b>
            {attack.save?.ability} save, DC {attack.save?.dc}
          </b>
          <span>Ask the DM what the target rolled.</span>
        </p>
        <div className="ev__choices" ref={ref} onKeyDown={onKey}>
          <button
            type="button"
            className="go"
            data-territory={card.territory ?? 'offence'}
            aria-keyshortcuts="Enter"
            onClick={() => {
              setAsk(null);
              act.rollDamage(attack.id);
            }}
          >
            <b>It failed</b>
            <DamageLine spec={attack.damage} compact />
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
        <p className="ev__why">
          <span>{copied ? '' : plainLine(attack.save?.effect ?? '')}</span>
        </p>
      </div>
    </>
  );
}

// ---- an attack against him ----------------------------------------------------------------------

/** What a reaction would make of the attack, in a few words. */
export function answerWords(o: DefenseOption): string {
  if (o.outcome.kind === 'miss') return `${o.note}: it misses`;
  if (o.outcome.kind === 'hit') return `${o.note}: it still hits`;
  return `Take ${o.outcome.amount}`;
}

/** Carries out one answer to the attack on the stage. */
export function useIncoming(): { defense: ReturnType<PlayController['defense']>; rolled: number | null; damage: number | null; resolve(optionId: string, sourceId?: string): void; clear(): void } {
  const { act, defense, view } = usePlay();
  const incoming = useTable((s) => s.incoming);
  const setIncoming = useTable((s) => s.setIncoming);
  const setAsk = useTable((s) => s.setAsk);
  const rolled = incoming.roll === '' ? null : Number(incoming.roll);
  const damage = incoming.damage === '' ? null : Number(incoming.damage);
  const def = defense(rolled, damage);
  const clear = () => {
    setIncoming({ roll: '', damage: '' });
    setAsk(null);
    act.setPreview(null);
  };
  return {
    defense: def,
    rolled,
    damage,
    clear,
    resolve: (optionId, sourceId) => {
      const o = def.options.find((x) => x.id === optionId);
      if (!o) return;
      act.setPreview(null);
      const row = view.reactions.find((x) => x.id === optionId);
      const source = sourceId ?? o.sources?.find((x) => x.count > 0)?.id ?? row?.sources?.find((x) => x.count > 0 && !x.caveat)?.id;
      act.resolveDefense(optionId, source, damage);
      // a ward that turns it into a miss ends the attack; one that does not leaves the damage to take
      if (o.outcome.kind !== 'hit') clear();
    },
  };
}

function Incoming({ rest }: { rest?: boolean }) {
  const { ac, live, view, sourceCount } = usePlay();
  const incoming = useTable((s) => s.incoming);
  const setIncoming = useTable((s) => s.setIncoming);
  const { defense: def, rolled, damage, resolve, clear } = useIncoming();
  const none = def.options.find((o) => o.id === 'none');
  const answers = def.options.filter((o) => o.id !== 'none');
  const spent = live.economy.reaction;
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    const best = answers.find((o) => o.best && !o.unavailable);
    if (e.shiftKey && best) resolve(best.id);
    else if (none) resolve('none');
    else (e.currentTarget.closest('.ev__main')?.querySelector<HTMLInputElement>('[data-incoming-damage]') ?? e.currentTarget).focus();
  };
  return (
    <>
      <span className="dock dock--in" data-stage-dock data-verdict={def.verdict ?? 'none'} aria-hidden="true">
        <Mark group="school" id="abjuration" size={38} tone="spot" />
        <b>{ac}</b>
      </span>
      <div className="ev__main">
        <Head title={rest ? 'Their turn' : 'An attack on you'} kind={rest ? 'Off your turn' : 'Incoming'} />
        <div className="ev__in">
          <label className="ev__field">
            <span className="cap">Attack roll</span>
            <input className="field" inputMode="numeric" placeholder="?" data-hotkey="d" aria-label="The attack roll against you" value={incoming.roll} onKeyDown={onKey} onChange={(e) => setIncoming({ roll: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
            <Key>D</Key>
          </label>
          <span className="ev__vs" data-verdict={def.verdict ?? 'none'}>
            {def.verdict === 'hit' ? `hits AC ${ac}` : def.verdict === 'miss' ? `misses AC ${ac}` : `against AC ${ac}`}
          </span>
          <label className="ev__field">
            <span className="cap">Damage</span>
            <input className="field" inputMode="numeric" placeholder="0" data-incoming-damage aria-label="The damage of the attack" value={incoming.damage} onKeyDown={onKey} onChange={(e) => setIncoming({ damage: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
          </label>
          {(incoming.roll !== '' || incoming.damage !== '') && (
            <button type="button" className="ev__clear" onClick={clear} aria-label="Clear the attack">
              Clear <Key>Esc</Key>
            </button>
          )}
        </div>
        {def.verdict === 'miss' ? (
          <p className="ev__why">
            <span data-tone="good">It misses. Nothing to do.</span>
          </p>
        ) : answers.length === 0 && !none ? (
          <p className="ev__why">
            <span>{rest ? 'When the DM attacks you, type the roll. Reactions that would change it light up.' : 'Type the roll the DM gave, then the damage.'}</span>
          </p>
        ) : (
          <div className="ev__answers" role="group" aria-label="How to answer it">
            {answers.map((o) => {
              const row = view.reactions.find((x) => x.id === o.id);
              const sources = (row?.sources ?? []).filter((s) => !s.caveat && !s.blockedBy);
              const off = spent || !!o.unavailable;
              return (
                <span key={o.id} className="answer" data-territory="defence" data-best={o.best || undefined} data-out={o.outcome.kind} data-off={off || undefined}>
                  <span className="answer__words">
                    <b>{o.name}</b>
                    <small>{off ? (o.unavailable ?? 'Reaction used') : answerWords(o)}</small>
                  </span>
                  {sources.length > 0 ? (
                    sources.map((s) => (
                      <button key={s.id} type="button" className="answer__go" data-territory="arcane" disabled={off || sourceCount(o.id, s.id) <= 0} onClick={() => resolve(o.id, s.id)} aria-label={`${o.name} from ${s.label.toLowerCase()}: ${sourceCount(o.id, s.id)} left. ${answerWords(o)}`}>
                        {s.label} <i>{sourceCount(o.id, s.id)}</i>
                      </button>
                    ))
                  ) : (
                    <button type="button" className="answer__go" disabled={off} onClick={() => resolve(o.id)}>
                      Use
                    </button>
                  )}
                </span>
              );
            })}
            {none && none.outcome.kind === 'take' && (
              <button type="button" className="go go--take" data-territory="offence" aria-keyshortcuts="Enter" onClick={() => resolve('none')}>
                <b>Take {none.outcome.amount}</b>
                <small>{none.note}</small>
                <Key>Enter</Key>
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// ---- prompts and rest ---------------------------------------------------------------------------

function ConcentrationPrompt() {
  const { act, live, view } = usePlay();
  const spec = view.vitals.concentrationSave;
  const name = view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ?? (view.spells ?? []).find((s) => s.id === live.concentration)?.name ?? 'your spell';
  return (
    <>
      <span className="dock dock--prompt" data-stage-dock data-territory="arcane" aria-hidden="true">
        <Mark group="situation" id="concentration" size={40} tone="spot" />
      </span>
      <div className="ev__main">
        <Head title={`Keep ${name}?`} kind="Concentration" term={spec.term ?? null} />
        <p className="ev__ask">
          <b>Constitution save, DC {live.concentrationDc}</b>
          <span>You took damage while concentrating.</span>
        </p>
        <div className="ev__choices">
          <button type="button" className="go" data-territory="arcane" data-concentration-roll aria-keyshortcuts="C" onClick={() => act.roll(spec)}>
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
      </div>
    </>
  );
}

function DeathPrompt() {
  const { act, live, view } = usePlay();
  return (
    <>
      <span className="dock dock--prompt" data-stage-dock data-territory="offence" aria-hidden="true">
        <Mark group="condition" id="unconscious" size={40} tone="spot" />
      </span>
      <div className="ev__main">
        <Head title="You are down" kind="0 hit points" term={view.terms?.deathSave ?? null} />
        <p className="ev__ask">
          <b>
            {live.deathSaves.successes} passed · {live.deathSaves.failures} failed
          </b>
          <span>Three of either decides it. Any healing brings you back.</span>
        </p>
        <div className="ev__choices">
          <button type="button" className="go" data-territory="offence" aria-keyshortcuts="0" onClick={() => act.rollDeathSave()}>
            <b>Roll a death save</b>
            <small>10 or more passes</small>
            <Key>0</Key>
          </button>
        </div>
      </div>
    </>
  );
}

function Rest() {
  const { live } = usePlay();
  const lines = live.log.slice(0, 2);
  const scene = live.tab !== 'combat';
  return (
    <>
      <Dock card={undefined} />
      <div className="ev__main ev__main--rest">
        <Head title={scene ? 'Pick a check' : 'Your turn'} kind={scene ? (live.tab === 'explore' ? 'Explore' : 'Social') : 'The table'} />
        <p className="ev__ask">
          <span>Press a card, drag it here, or use the key printed on it. The table rolls it and says what comes next.</span>
        </p>
        {lines.length > 0 && (
          <ol className="ev__last" aria-label="Last changes">
            {lines.map((l) => (
              <li key={l.seq} data-tone={l.tone}>
                {l.text}
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}

/** The event strip. `cards` is the hand; `still` and `t0` say whether the result on it is performed and when it starts. */
export function Event({ cards, still, t0, dc }: { cards: TableCard[]; still: boolean; t0: number; dc: number | null }) {
  const c = usePlay();
  const { live } = c;
  const ask = useTable((s) => s.ask);
  const played = useTable((s) => s.played);
  const refused = useTable((s) => s.refused);
  const say = useTable((s) => s.say);
  const clearRefused = useTable((s) => s.clearRefused);
  const r = live.lastRoll;
  const attack = attackOf(c, r);
  const card = cardOf(c, cards, r, played?.cardId ?? null);
  const askCard = ask && 'cardId' in ask ? cards.find((k) => k.id === ask.cardId) : undefined;
  // a refusal stays long enough to read, then the card can be pressed afresh
  useEffect(() => {
    if (!refused) return;
    const id = window.setTimeout(clearRefused, 4200);
    return () => window.clearTimeout(id);
  }, [refused, clearRefused]);
  const deathRoll = r?.kind === 'd20' && isDeathSave(c, r);
  const concRoll = r?.kind === 'd20' && isConcentrationSave(c, r);
  let body: ReactNode;
  let beat: string;
  if (ask?.kind === 'incoming') [body, beat] = [<Incoming key="in" />, 'incoming'];
  else if (ask?.kind === 'option' && askCard) [body, beat] = [<AskOption key={`o${askCard.id}`} card={askCard} />, 'ask'];
  else if (ask?.kind === 'source' && askCard) [body, beat] = [<AskSource key={`s${askCard.id}`} card={askCard} />, 'ask'];
  else if (ask?.kind === 'save' && askCard?.attack) [body, beat] = [<AskSave key={`v${askCard.id}`} card={askCard} attack={askCard.attack} />, 'ask'];
  else if (live.atZero && !deathRoll) [body, beat] = [<DeathPrompt key="death" />, 'prompt'];
  else if (live.concentrationDc !== null && !concRoll) [body, beat] = [<ConcentrationPrompt key="conc" />, 'prompt'];
  else if (r?.kind === 'd20') [body, beat] = [<D20Event key={`d${chainKey(r)}`} r={r} still={still} t0={t0} dc={dc} card={card} attack={attack} />, 'roll'];
  else if (r) [body, beat] = [<AmountEvent key={`a${r.seq}`} r={r} still={still} t0={t0} card={card} attack={attack} />, r.kind];
  else if (live.tab === 'combat' && live.turn.phase === 'theirs') [body, beat] = [<Incoming key="in" rest />, 'theirs'];
  else [body, beat] = [<Rest key="rest" />, 'rest'];
  const bark = refused ? { key: `r${refused.n}`, title: cards.find((k) => k.id === refused.cardId)?.name ?? '', text: `${refused.text} Press it again to play it anyway.`, tone: 'bad' } : say ? { key: `s${say.n}`, title: say.title, text: say.text, tone: 'plain' } : null;
  return (
    <section className="ev" data-beat={beat} data-stage-drop aria-live="polite" aria-label="The stage">
      <i className="ev__plate" aria-hidden="true" />
      <div className="ev__body">{body}</div>
      {bark && (
        <p key={bark.key} className="ev__bark" data-tone={bark.tone} role="status">
          <b>{bark.title}</b>
          <span>{bark.text}</span>
        </p>
      )}
    </section>
  );
}

/** A roll and the rerolls spent on it are one event: the dice already on the stage stay where they are. */
function chainKey(r: D20Result): number {
  return r.seq - (r.boosts?.length ?? 0);
}
