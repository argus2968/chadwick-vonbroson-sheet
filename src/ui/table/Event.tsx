/**
 * The event on the stage: what the arena shows while something is being resolved.
 *
 *   a d20 roll       the card that was played, why it is rolled this way, the dice as they land,
 *                    each bonus joining the sum by name; then, once the total has slammed, what may
 *                    still be spent on it (the response window) and the next beat: hit or miss
 *   an amount        damage or healing dice by type, the sum, and what rides on it (follow-ups)
 *   a question       which option of the card, which source pays, did the target fail its save
 *   a card that      why it cannot be played, the one press that would make it playable (switch
 *     is blocked     to the longbow) with what that changes, and the override
 *   a card that      what it did and what it cost, until the next card (a spell cast, a stance)
 *     rolled nothing
 *   an incoming      the attack roll and damage the DM gave, against his armor class, with every
 *     attack         reaction that would change the outcome and what it would change it to
 *   a prompt         a concentration save or a death save that is due
 *   at rest          whose turn it is: the place a card lands, and the three tokens that pay
 *
 * Every event is laid out in the same three bands, and the stage has one height: the card and what
 * it is (top), what is being worked out (middle), and the presses, always on the stage's bottom
 * edge (foot). Nothing is placed over anything else, and nothing under the stage moves when a beat
 * changes.
 *
 * The order of a roll is the order of a throw: dice, the die that counts, the bonuses, the total;
 * only then anything that states or depends on the total. A press or a key during the throw jumps
 * to its end. The table decides what the rules decide (the dice a roll uses, Sneak Attack for the
 * roll as it was made, a hit against a known armor class) and asks for what only the fiction knows.
 * Where his table's ruling differs from the book and it matters for this roll, the stage says so in
 * a sentence, with the one press that plays it by the book.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSheet } from '../../store/store';
import { reducedMotion } from '../fx';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result, DefenseOption, PlayController, StagePlan } from '../view/controller';
import type { AttackView } from '../view/types';
import { Btn, Key } from '../primitives/kit';
import { Mark } from '../seams/marks';
import { sfx } from '../seams/sound';
import { signed } from '../view/format';
import { territoryOf } from '../theme/territory';
import { Fn } from '../play/combat/parts';
import { plainLine, plainReasons, properAfterColon, riderName } from '../play/combat/words';
import { KIND } from '../play/Outcome';
import { Art } from './art';
import { Joins, StageDie } from './Dice';
import { bySourceCost, cardLabel, dice as diceText, type TableCard } from './hand';
import { TurnToken } from './Lanes';
import { useCardPlay } from './play';
import { useFocus } from './Situation';
import { useTable } from './store';
import { fixFor, fixWithShield, thenOf } from './things';
import { attackOf, boostsFor, cardOf, isConcentrationSave, isDeathSave, passed, splitByType } from './verdict';

/** A bonus's name under its number, in the game's own short forms. */
const PART_NAME: Record<string, string> = { strength: 'Str', dexterity: 'Dex', constitution: 'Con', intelligence: 'Int', wisdom: 'Wis', charisma: 'Cha', proficiency: 'Prof' };
const partName = (label: string): string => {
  const bare = label.replace(/ bonus$/i, '').replace(/ modifier$/i, '');
  return PART_NAME[bare.toLowerCase()] ?? bare;
};

/** Milliseconds between two dice landing, and between two bonuses joining the sum. */
const DIE_GAP = 90;
const JOIN_GAP = 45;
/** After the total: the beat before the question, the offers and the next press arrive. */
const REVEAL_GAP = 60;

/** When a d20 result is all on the stage: the dice, the bonuses, the sum. */
export function settleOf(r: D20Result | AmountResult, t0: number): number {
  if (r.kind === 'd20') {
    const parts = r.spec.parts?.length ?? 1;
    return t0 + r.dice.length * DIE_GAP + 90 + (parts + (r.extras?.length ?? 0) + (r.boosts?.length ?? 0)) * JOIN_GAP + 60;
  }
  const n = Math.min(8, r.groups.reduce((s, g) => s + g.dice.length, 0));
  return t0 + n * 55 + 150;
}

/**
 * Whether what depends on the total may show yet. While a performed throw is still landing, the
 * stage holds back the question, the offers, the next press and the line for the DM (the table
 * store's `rolling`); any press or key ends the wait.
 */
function useReveal(key: number, at: number, still: boolean): boolean {
  const quiet = still || reducedMotion();
  const [shown, setShown] = useState(quiet ? key : -1);
  const setRolling = useTable((s) => s.setRolling);
  useEffect(() => {
    if (quiet) {
      setShown(key);
      setRolling(false);
      return;
    }
    setRolling(true);
    const done = () => {
      setShown(key);
      setRolling(false);
    };
    const id = window.setTimeout(done, at);
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      done();
    };
    // the press that threw the dice is not the press that skips them
    const arm = window.setTimeout(() => {
      window.addEventListener('pointerdown', skip, true);
      window.addEventListener('keydown', skip, true);
    }, 80);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(arm);
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('keydown', skip, true);
      setRolling(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, quiet]);
  return shown === key;
}

/** The place on the stage a played card flies to: the card itself, at rest in the arena's top left corner. */
function Dock({ card, kind }: { card: TableCard | undefined; kind?: string }) {
  return (
    <span className="dock" data-stage-dock data-territory={card?.territory ?? undefined} data-empty={(!card && !kind) || undefined} data-loose={(!card && !!kind) || undefined} data-kind={kind} aria-hidden="true">
      {card ? (
        <>
          <i className="dock__screen" />
          <Art art={card.art} size={52} tone="spot" />
          <b className="dock__name">{card.name}</b>
        </>
      ) : kind ? (
        // a roll no card made (a save, a check from the sheet, loose dice): the die itself stands in the card's place
        <b className="dock__die">{kind === 'damage' || kind === 'healing' ? '±' : '20'}</b>
      ) : (
        <small className="dock__hint">Play a card</small>
      )}
    </span>
  );
}

function Head({ title, kind, term, stamp, children }: { title: string; kind: string; term?: string | null; stamp?: string; children?: ReactNode }) {
  return (
    <h3 className="ev__title">
      <span className="ev__kind">{kind}</span>
      <b data-long={title.length > 16 || undefined}>{title}</b>
      {stamp && <em className="ev__stamp">{stamp}</em>}
      <Fn k={term ?? undefined} label={title} className="ev__fn" />
      {children}
    </h3>
  );
}

/**
 * The frame every event shares: the card and its title (top), the working (middle), the presses on
 * the stage's bottom edge (foot).
 */
function Arena({ dock, head, lead, mid, foot, shown, kind }: { dock: ReactNode; head: ReactNode; lead?: ReactNode; mid?: ReactNode; foot?: ReactNode; shown?: boolean; kind?: string }) {
  return (
    <div className="ev__main arena" data-shown={shown} data-arena={kind}>
      <div className="arena__top">
        {dock}
        <div className="arena__lead">
          {head}
          {lead}
        </div>
      </div>
      {mid && <div className="arena__mid">{mid}</div>}
      {foot && <div className="arena__foot">{foot}</div>}
    </div>
  );
}

/** Where his table plays it differently from the book and it matters now: a sentence, and the press that plays it by the book. */
function Ruling({ children, press, onPress }: { children: ReactNode; press: string; onPress(): void }) {
  return (
    <span className="ev__ruling">
      <span>
        <i>Your table</i>
        {children}
      </span>
      <button type="button" className="ev__inline" onClick={onPress}>
        {press}
      </button>
    </span>
  );
}

/** The dice a damage roll will throw, as dice: "1d8 +5 · 3d6 Sneak Attack". What it prints is what the engine will roll. */
function PlanLine({ plan }: { plan: StagePlan }) {
  return (
    <span className="plan" aria-label={`${plan.terms.map((t) => `${t.count}d${t.sides} ${t.label}`).join(' + ')}${plan.flat ? ` ${signed(plan.flat)}` : ''}`}>
      {plan.terms.map((t, i) => (
        <span key={i} className="plan__term" data-sneak={t.sneak || undefined}>
          <i className="dg" data-sides={t.sides} aria-hidden="true" />
          <b>
            {t.count}d{t.sides}
            {i === 0 && plan.flat ? signed(plan.flat) : ''}
          </b>
          {t.sneak && <small>Sneak</small>}
        </span>
      ))}
    </span>
  );
}

/** The death save marks as sockets: three to pass, three to fail. The one board of the table (the mast keeps a count). */
function DeathBoard() {
  const { live } = usePlay();
  const { successes, failures } = live.deathSaves;
  return (
    <div className="dboard" role="img" aria-label={`Death saves: ${successes} passed, ${failures} failed`}>
      <span className="dboard__row" data-kind="pass">
        <small>Passed</small>
        {[0, 1, 2].map((i) => (
          <i key={i} data-on={i < successes || undefined} />
        ))}
      </span>
      <span className="dboard__row" data-kind="fail">
        <small>Failed</small>
        {[0, 1, 2].map((i) => (
          <i key={i} data-on={i < failures || undefined} />
        ))}
      </span>
    </div>
  );
}

/** What is left to spend this turn, said once at the foot of an event that is over. */
function Left() {
  const { live } = usePlay();
  if (live.tab !== 'combat' || live.turn.phase !== 'mine') return null;
  const left = (['action', 'bonus'] as const).filter((t) => !live.economy[t]);
  return (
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
  );
}

// ---- a d20 roll ---------------------------------------------------------------------------------

function D20Event({ r, still, t0, dc, card, attack }: { r: D20Result; still: boolean; t0: number; dc: number | null; card: TableCard | undefined; attack: AttackView | undefined }) {
  const c = usePlay();
  const { act, live, view, dmText } = c;
  const setAsk = useTable((s) => s.setAsk);
  const answered = useTable((s) => s.answered);
  const answer = useTable((s) => s.answer);
  const hide = useTable((s) => s.hide);
  const setHide = useTable((s) => s.setHide);
  // a death save that Lucky or Favored turned round: he has said what the mark is to be
  const [marked, setMarked] = useState<'pass' | 'kept' | null>(null);
  const ok = passed(c, r, dc);
  const isAttack = r.spec.kind === 'attack';
  const death = isDeathSave(c, r);
  const conc = isConcentrationSave(c, r);
  const boosts = boostsFor(c, r, ok === false);
  const plan = c.stagePlan;
  // the dice that came with the roll, then any that were added after it
  const lucky = r.boosts?.filter((b) => b.kind === 'extra-d20') ?? [];
  const luckyCount = lucky.reduce((n, b) => n + b.dice.length, 0);
  const own = luckyCount === 0 ? r.dice : r.dice.length > luckyCount ? r.dice.slice(0, r.dice.length - luckyCount) : r.outlook.flat10 ? [10] : [];
  const keptAt = own.indexOf(r.kept);
  const luckyKept = keptAt < 0;
  const added = r.boosts?.filter((b) => b.kind === 'add-dice') ?? [];
  // dice rolled with the d20 (Bless); dice a boost added afterwards are listed once, under the boost's own name
  const extras = (r.extras ?? []).filter((e) => !added.some((b) => b.name.toLowerCase().startsWith(e.label.toLowerCase())));
  const flat = r.bonus - extras.reduce((n, e) => n + e.dice.reduce((a, d) => a + d, 0), 0);
  const parts = r.spec.parts && r.spec.parts.reduce((n, p) => n + p.value, 0) === flat && r.spec.parts.length > 0 ? r.spec.parts.filter((p) => p.value !== 0) : [{ label: 'bonus', value: flat }];
  const diceDone = t0 + own.length * DIE_GAP + 40;
  const joinAt = (i: number) => diceDone + 40 + i * JOIN_GAP;
  const sumAt = joinAt(parts.length + extras.length + added.length);
  const boosted = (r.boosts?.length ?? 0) > 0;
  const shown = useReveal(r.seq, (boosted ? 430 : sumAt) + REVEAL_GAP, still);
  const quiet = still || shown;
  const verdict = live.verdict;
  const sneak = isAttack && !r.nat1 && verdict?.result !== 'miss' ? (plan?.sneak ?? null) : null;
  // how it was rolled: straps beside the card, known before a die lands
  const adv = plainReasons(r.outlook.adv, 'advantage', r.spec.advantage);
  const dis = plainReasons(r.outlook.dis, 'disadvantage');
  const straps: { text: string; tone?: 'good' | 'bad' }[] = [];
  if (r.outlook.flat10) {
    straps.push({ text: 'Clockwork Amulet: no die, it counts as 10' });
    // the amulet replaces the die, not the situation: what gives disadvantage still does (and still stops Sneak Attack)
    if (dis.length > 0 && !r.outlook.canceled) straps.push({ text: `Disadvantage: ${dis.join(', ')}`, tone: 'bad' });
  } else if (r.outlook.canceled) straps.push({ text: `Advantage (${adv.join(', ')}) and disadvantage (${dis.join(', ')}) cancel` });
  else if (r.outlook.mode === 'adv') {
    straps.push({ text: `Advantage: ${adv.join(', ')}`, tone: 'good' });
    if (r.outlook.pool === 3) straps.push({ text: 'Elven Accuracy: third die', tone: 'good' });
  } else if (r.outlook.mode === 'dis') straps.push({ text: `Disadvantage: ${dis.join(', ')}`, tone: 'bad' });
  if (luckyCount > 0) straps.push({ text: r.outlook.mode === 'dis' && !r.outlook.canceled ? 'Lucky under disadvantage: three dice, you choose' : 'Lucky: one more d20, the better is used', tone: 'good' });
  // on his own turn only: an opportunity attack on their turn is another turn, and its Sneak Attack is by the book
  const twice = !!sneak?.applies && sneak.usedThisTurn && live.rules.sneakEveryAttack && live.turn.phase === 'mine';
  const copied = dmText !== '' && live.copiedText === dmText;
  const hidden = view.states.self.find((d) => d.tag === 'unseen' && live.states.includes(d.id));
  const stealth = r.spec.kind === 'skill' && /stealth/i.test(r.spec.label);
  const theirs = live.tab === 'combat' && live.turn.phase === 'theirs';
  const damage = (hit: boolean) => {
    if (!attack) return;
    if (hit && !verdict) act.judge('hit');
    act.rollDamage(attack.id);
  };
  const known = live.target.ac !== null ? `AC ${live.target.ac}` : live.target.hitAt !== null || live.target.missAt !== null ? `AC ${live.target.missAt !== null ? `above ${live.target.missAt}` : ''}${live.target.missAt !== null && live.target.hitAt !== null ? ', ' : ''}${live.target.hitAt !== null ? `${live.target.hitAt} or less` : ''}` : null;
  // nobody knows yet whether it hit: the question for the DM is the last line before the two answers
  const asking = !!attack && isAttack && !r.nat1 && !r.nat20 && !verdict;
  const n = own.length + luckyCount;
  const dieSize = n > 4 ? 'sm' : n > 3 ? 'md' : 'lg';
  // what only the fiction knows about this roll: a fact that would add Sneak Attack, or one that would take it off
  const adds = sneak && plan ? plan.asks.slice(0, 1) : [];
  const denies = sneak?.applies && plan ? plan.denies.filter((f) => !answered.includes(f.id)).slice(0, 1) : [];
  const forget = () => act.command('setRuling', { id: 'luckyFavoredForgetAdvantage', value: false });
  // the death save after Lucky or Favored: the mark of the first roll stays at his table until he says otherwise
  const firstKept = r.outlook.mode === 'adv' ? Math.max(...own) : r.outlook.mode === 'dis' ? Math.min(...own) : (own[0] ?? r.kept);
  const firstTotal = firstKept + flat + extras.reduce((s, e) => s + e.dice.reduce((a, d) => a + d, 0), 0);
  const turned = death && boosted && live.rules.luckyLeavesDeathMarks && ok === true && firstTotal < 10 && !r.nat20;
  const firstMarks = firstKept === 1 ? 2 : 1;
  const hidePending = stealth && !!hide && !!hidden;

  const why: ReactNode[] = [];
  if (isAttack && r.nat1) why.push(<span key="n1" data-tone="bad">A natural 1 misses whatever the total.</span>);
  if (r.note) why.push(<span key="note">{plainLine(r.note)}.</span>);
  if (sneak?.boostCost === 'did')
    why.push(
      <Ruling key="did" press="Count the advantage" onPress={forget}>
        No Sneak Attack: Lucky or Favored was spent, so the advantage no longer counts. By the book it does.
      </Ruling>,
    );
  else if (sneak && !twice) why.push(<span key="sa" data-tone={sneak.applies ? 'good' : undefined}>{properAfterColon(sneak.reason)}.</span>);
  if (twice)
    why.push(
      <Ruling key="twice" press="Hold it back" onPress={() => act.setSneakMode('hold')}>
        Sneak Attack is added a second time this turn. By the book it is once a turn.
      </Ruling>,
    );
  if (sneak?.boostCost === 'would' && boosts.length > 0)
    why.push(
      <Ruling key="would" press="Keep it: by the book" onPress={forget}>
        Lucky or Favored here drops this roll’s Sneak Attack ({sneak.dice}d6).
      </Ruling>,
    );

  return (
    <Arena
      kind="roll"
      shown={quiet}
      dock={<Dock card={card} kind={r.spec.kind} />}
      head={
        // an attack is named for its card; a check a card asked for (Cunning Action's Hide) keeps its own name, under the card's
        <Head
          title={card && isAttack ? cardLabel(card) : r.spec.label}
          kind={death ? 'Death save' : conc ? 'Concentration' : card && !isAttack && card.name !== r.spec.label ? `${KIND[r.spec.kind] ?? 'Roll'} · ${card.name}` : (KIND[r.spec.kind] ?? 'Roll')}
          term={(isAttack ? card?.term : null) ?? r.spec.term ?? card?.term ?? null}
        />
      }
      lead={
        <>
          {/* the one board of death saves, beside the die that fills it */}
          {death && <DeathBoard />}
          {straps.length > 0 && (
            <p className="ev__straps">
              {straps.map((w) => (
                <span key={w.text} data-tone={w.tone}>
                  {w.text}
                </span>
              ))}
            </p>
          )}
        </>
      }
      mid={
        <>
          <div className="ev__throw">
            <div className="ev__dice" data-mode={r.outlook.mode} data-n={n} data-size={dieSize}>
              {own.map((d, i) => (
                <StageDie key={i} value={d} sides={20} delay={t0 + (i + 1) * DIE_GAP} still={quiet} state={n > 1 ? (!luckyKept && i === keptAt ? 'kept' : 'dropped') : 'kept'} natural={(isAttack || death) && d === r.kept && i === keptAt ? (r.nat20 ? 'high' : r.nat1 ? 'low' : undefined) : undefined} />
              ))}
              {lucky.flatMap((b) => b.dice.map((d, i) => <StageDie key={`${b.name}${i}`} value={d} sides={20} delay={still ? 0 : 260} still={still} state={luckyKept && d === r.kept ? 'kept' : 'dropped'} boost={b.name} natural={(isAttack || death) && luckyKept && d === r.kept ? (r.nat20 ? 'high' : r.nat1 ? 'low' : undefined) : undefined} />))}
              {/* the total slams once, at the end of the row; it slams again when a reroll or added dice change it */}
              <Joins key={r.total} delay={boosted ? 430 : sumAt} still={still} tone="sum">
                <i>=</i>
                <b>{r.total}</b>
              </Joins>
            </div>
          </div>
          <span className="ev__sum">
            {parts.map((p, i) => (
              <Joins key={p.label} delay={joinAt(i)} still={quiet} step={i}>
                <b>{signed(p.value)}</b>
                <small>{partName(p.label)}</small>
              </Joins>
            ))}
            {extras.map((e, i) => (
              <Joins key={e.label} delay={joinAt(parts.length + i)} still={quiet} tone="add" step={parts.length + i}>
                <b>+{e.dice.reduce((a, d) => a + d, 0)}</b>
                <small>
                  {e.label} {e.dice.length}d{e.sides}
                </small>
              </Joins>
            ))}
            {added.map((b, i) => (
              <Joins key={b.name} delay={still ? 0 : 200 + i * JOIN_GAP} still={still} tone="add" step={parts.length + extras.length + i}>
                <b>+{b.dice.reduce((a, d) => a + d, 0)}</b>
                <small>
                  {b.name} ({b.dice.join(' + ')})
                </small>
              </Joins>
            ))}
          </span>
          {shown && why.length > 0 && <p className="ev__why">{why}</p>}
          {shown && (boosts.length > 0 || adds.length > 0 || denies.length > 0) && (
            // one row, always: what he may still spend on this roll comes to the dice as the tokens themselves
            <div className="ev__offers" role="group" aria-label="What you can still spend on this roll, and what the table needs to know">
              {boosts.map((b) => (
                <button key={b.id} type="button" className="offer" data-territory="tempo" data-boost={b.id} aria-keyshortcuts={b.hotkey} title={`${b.name}: ${live.pools[b.poolId]} left. ${b.effect}`} aria-label={`${b.name}: ${live.pools[b.poolId]} left. ${b.effect}`} onClick={() => act.boostRoll(b.id)}>
                  <span className="offer__coin" aria-hidden="true">
                    <Art art={b.kind === 'extra-d20' ? { glyph: 'luck' } : { glyph: 'star' }} size={22} tone="key" />
                  </span>
                  <span className="offer__words">
                    <b>{b.name}</b>
                    <small>{b.kind === 'extra-d20' ? '+1 d20, keep the best' : `+${b.dice?.count ?? 2}d${b.dice?.sides ?? 4} to the total`}</small>
                  </span>
                  {b.hotkey && <Key>{b.hotkey}</Key>}
                </button>
              ))}
              {/* what only the fiction knows and would add Sneak Attack to this very roll is asked here; a fact that would have changed the dice is not */}
              {adds.map((f) => (
                <span key={f.id} className="askrow" data-valence="favour">
                  <small>{f.name}?</small>
                  <button type="button" className="ask" onClick={() => act.toggleState(f.group, f.id)}>
                    Yes
                  </button>
                </span>
              ))}
              {/* and what would take it off: asked once for this target, never assumed in his favour */}
              {denies.map((f) => (
                <span key={f.id} className="askrow" data-valence="harm">
                  <small>{f.name}?</small>
                  <button type="button" className="ask" data-ask="no" onClick={() => answer(f.id)}>
                    No
                  </button>
                  <button
                    type="button"
                    className="ask"
                    data-ask="yes"
                    onClick={() => {
                      answer(f.id);
                      act.toggleState(f.group, f.id);
                    }}
                  >
                    Yes
                  </button>
                </span>
              ))}
            </div>
          )}
        </>
      }
      foot={
        shown && (
          <div className="ev__next" data-pair={asking || undefined}>
            {attack && isAttack && plan ? (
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
                  <button type="button" className="go go--hit" data-territory="offence" data-crit={r.nat20 || undefined} aria-keyshortcuts="Enter" onClick={() => damage(true)}>
                    <b>{r.nat20 ? 'Critical damage' : 'Roll damage'}</b>
                    <PlanLine plan={plan} />
                    <Key>Enter</Key>
                  </button>
                  {verdict?.by !== 'dice' && (
                    <button type="button" className="go go--no go--small" aria-keyshortcuts="Backspace" onClick={() => act.judge('miss')} aria-label="It missed after all">
                      <b>It missed</b>
                      <Key>⌫</Key>
                    </button>
                  )}
                  {verdict?.by === 'ac' && <span className="ev__say">Hit: {r.total} against {known}.</span>}
                </>
              ) : (
                <>
                  <span className="ev__q">
                    Ask the DM: does <b>{r.total}</b> hit?{known ? ` So far: ${known}.` : ''}
                  </span>
                  <button type="button" className="go go--hit" data-territory="heal" data-judge="hit" aria-keyshortcuts="Enter" onClick={() => damage(true)}>
                    <b>Hit</b>
                    <PlanLine plan={plan} />
                    <Key>Enter</Key>
                  </button>
                  <button type="button" className="go go--no" data-judge="miss" aria-keyshortcuts="Backspace" onClick={() => act.judge('miss')}>
                    <b>Miss</b>
                    <Key>⌫</Key>
                  </button>
                </>
              )
            ) : death ? (
              <>
                {turned && marked === null ? (
                  <>
                    <span className="ev__say" data-tone="good">
                      {r.total} against 10 after {(r.boosts ?? []).map((b) => b.name).join(' and ')}. The first roll failed: which mark stands?
                    </span>
                    <button
                      type="button"
                      className="go go--hit"
                      data-territory="heal"
                      data-deathmark="pass"
                      onClick={() => {
                        act.setDeathSaves(live.deathSaves.successes + 1, live.deathSaves.failures - firstMarks);
                        setMarked('pass');
                      }}
                    >
                      <b>Count it as a pass</b>
                      <small>by the book</small>
                    </button>
                    <button type="button" className="go go--no" data-deathmark="keep" onClick={() => setMarked('kept')}>
                      <b>Keep the failure</b>
                      <small>the old sheet</small>
                    </button>
                  </>
                ) : (
                  <span className="ev__say" data-tone={marked === 'pass' || ok ? 'good' : 'bad'}>
                    {marked === 'pass'
                      ? `${r.total} against 10: counted as a pass.`
                      : marked === 'kept'
                        ? `${r.total} against 10: the failure of the first roll stands.`
                        : r.nat20
                          ? 'A natural 20: you are back up with 1 hit point.'
                          : r.nat1
                            ? 'A natural 1: two failures.'
                            : ok
                              ? `${r.total} against 10: passed.`
                              : boosts.length > 0
                                ? `${r.total} against 10: it fails unless you add to it.`
                                : `${r.total} against 10: failed.`}
                  </span>
                )}
                {live.fate?.kind === 'dead' ? (
                  <>
                    <span className="ev__say ev__say--fate" data-tone="bad">
                      Three failures: dead. No more saves are rolled.
                    </span>
                    <Btn size="sm" tone="paper" k="Z" onClick={() => act.undo()}>
                      Undo
                    </Btn>
                    <button type="button" className="ev__inline" onClick={() => act.revive()}>
                      The DM brought me back
                    </button>
                  </>
                ) : live.fate?.kind === 'stable' ? (
                  <span className="ev__say ev__say--fate" data-tone="good">
                    Three passed: stable. Unconscious until healed, no more saves.
                  </span>
                ) : live.atZero && !(turned && marked === null) ? (
                  <button type="button" className="go go--hit go--small" data-territory="offence" aria-keyshortcuts="0" onClick={() => act.rollDeathSave()}>
                    <b>Next death save</b>
                    <Key>0</Key>
                  </button>
                ) : null}
              </>
            ) : conc && dc !== null ? (
              <span className="ev__say" data-tone={ok ? 'good' : 'bad'}>
                {ok ? `${r.total} against DC ${dc}: concentration holds.` : boosts.length > 0 ? `${r.total} against DC ${dc}: it fails unless you add to it.` : `${r.total} against DC ${dc}: concentration is lost.`}
              </span>
            ) : hidePending ? (
              // whether hiding worked is the DM's call: two equal answers, and until one is given Hidden reads as not confirmed
              <>
                <span className="ev__q">
                  Tell the DM: Stealth <b>{r.total}</b>. Did it work?
                </span>
                <button type="button" className="go go--hit" data-territory="tempo" data-hide="yes" aria-keyshortcuts="Enter" onClick={() => setHide(null)}>
                  <b>Hidden</b>
                  <Key>Enter</Key>
                </button>
                <button
                  type="button"
                  className="go go--no"
                  data-hide="no"
                  aria-keyshortcuts="Backspace"
                  onClick={() => {
                    setHide(null);
                    if (hidden) act.toggleState('states', hidden.id);
                  }}
                >
                  <b>They saw me</b>
                  <Key>⌫</Key>
                </button>
              </>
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
            {theirs && !live.atZero && (
              <Btn size="sm" tone="paper" k="D" onClick={() => setAsk({ kind: 'incoming' })}>
                An attack on you
              </Btn>
            )}
          </div>
        )
      }
    />
  );
}

// ---- damage, healing, loose dice ----------------------------------------------------------------

/** What a follow-up waits for, in a few words. */
const riderWait = (id: string, label: string, attackName: string): string => (/move/i.test(id) || /mov/i.test(label) ? 'If the target moves willingly' : riderName(label, attackName));

function AmountEvent({ r, still, t0, card, attack }: { r: AmountResult; still: boolean; t0: number; card: TableCard | undefined; attack: AttackView | undefined }) {
  const { act, live } = usePlay();
  const setRider = useTable((s) => s.setRider);
  const setAsk = useTable((s) => s.setAsk);
  const loose = r.kind === 'damage' && r.type === 'dice';
  const typed = r.type && r.type !== 'damage' ? `${r.type} ` : '';
  const split = splitByType(r);
  let k = 0;
  const dieAt = () => t0 + Math.min(k++, 7) * 55 + 55;
  const count = r.groups.reduce((n, g) => n + g.dice.length, 0);
  const doneAt = t0 + Math.min(count, 8) * 55 + 70;
  const shown = useReveal(r.seq, doneAt + JOIN_GAP + REVEAL_GAP, still);
  const quiet = still || shown;
  const riders = r.kind === 'damage' ? (attack?.riders ?? []) : [];
  const theirs = live.tab === 'combat' && live.turn.phase === 'theirs';
  const hitDie = /hit die/i.test(r.title);
  // the attack roll this damage answers stays on the stage as one strip: what was rolled, and that it hit
  const toHit = r.kind === 'damage' && attack && live.lastAttack?.spec.attack?.id === attack.id ? live.lastAttack : null;
  // a follow-up that waits for what the target does stays on the target until his next turn
  useEffect(() => {
    if (still || !attack || riders.length === 0 || r.kind !== 'damage') return;
    const first = riders[0]!;
    setRider({ attackId: attack.id, riderId: first.id, label: riderWait(first.id, first.label, attack.name), dice: diceText(first.damage) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.seq]);
  return (
    <Arena
      kind="amount"
      shown={quiet}
      dock={<Dock card={hitDie ? undefined : card} kind={r.kind} />}
      head={<Head title={hitDie ? 'Hit die' : card ? cardLabel(card) : r.title} kind={loose ? 'Dice' : hitDie ? 'Short rest' : r.kind === 'healing' ? 'Healing' : r.crit ? 'Critical damage' : 'Damage'} term={hitDie ? null : (card?.term ?? null)} />}
      lead={
        toHit && (
          <p className="ev__tohit" data-crit={toHit.nat20 || undefined}>
            <b>{toHit.total}</b>
            <span>to hit</span>
            <em>{toHit.nat20 ? 'Critical hit' : 'Hit'}</em>
          </p>
        )
      }
      mid={
        <>
          <div className="ev__throw">
            <div className="ev__dice" data-kind={r.kind} data-many={count > 6 || undefined}>
              {r.groups.map((g, gi) => {
                const doubled = r.crit && !!g.doubled && g.dice.length % 2 === 0;
                return (
                  <span key={gi} className="ev__grp" data-kind={g.kind} data-territory={g.kind === 'healing' ? 'heal' : (territoryOf({ damageTypes: g.type ? [g.type] : [] }) ?? undefined)}>
                    <span className="ev__grp-dice">
                      {g.dice.map((d, i) => (
                        <StageDie key={i} value={d} sides={g.sides} delay={dieAt()} still={quiet} size={count > 6 ? 'sm' : 'md'} />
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
              {r.flat !== 0 && (
                <Joins delay={doneAt} still={quiet}>
                  <b>{signed(r.flat)}</b>
                </Joins>
              )}
              <Joins delay={doneAt + JOIN_GAP} still={quiet} tone="sum">
                <i>=</i>
                <b>{r.total}</b>
              </Joins>
            </div>
          </div>
          {shown && (
            <p className="ev__why">
              <span data-tone="good">{r.kind === 'healing' ? `${r.total} hit points regained.` : loose ? `Loose dice: ${r.total}.` : split.length > 1 ? `${r.total} damage: ${split.map(([t, v]) => `${v} ${t}`).join(' + ')}.` : `${r.total} ${typed}damage.`}</span>
              {r.crit && <span>Critical hit: weapon, spell and Sneak Attack dice are doubled.</span>}
            </p>
          )}
        </>
      }
      foot={
        shown && (
          <div className="ev__next">
            {attack &&
              riders.map((rd, i) => (
                <button key={rd.id} type="button" className="go go--rider" data-territory="offence" aria-keyshortcuts={i === 0 ? 'R' : undefined} aria-label={`${rd.label}: roll`} onClick={() => act.rollRider(attack.id, rd.id)}>
                  <b>{riderWait(rd.id, rd.label, attack.name)}</b>
                  <small>{diceText(rd.damage)}</small>
                  {i === 0 && <Key>R</Key>}
                </button>
              ))}
            <Left />
            {theirs && (
              <Btn size="sm" tone="paper" k="D" onClick={() => setAsk({ kind: 'incoming' })}>
                An attack on you
              </Btn>
            )}
          </div>
        )
      }
    />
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

/** What an option of a card does, in a few words, from the engine's own state rules where it has one. */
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

function AskOption({ card }: { card: TableCard }) {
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
            <button key={o.id} type="button" className="go go--opt" style={{ ['--i' as string]: i }} data-territory={card.territory ?? 'tempo'} onClick={() => play(card, { option: o.id })}>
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

function AskSource({ card }: { card: TableCard }) {
  const play = useCardPlay();
  const { ref, onKey } = useFirstFocus();
  // what costs him least first: the spell stored in the ring before one of his own slots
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
            <button key={s.id} type="button" className="go go--opt" style={{ ['--i' as string]: i }} data-territory="arcane" disabled={s.left <= 0 || !!s.blocked} onClick={() => play(card, { sourceId: s.id })}>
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

function AskSave({ card, attack }: { card: TableCard; attack: AttackView }) {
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
            onClick={() => {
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

/** A change as a plate: "Armor class 21 → 19" prints its name small and its two numbers large. */
export function ChangePlate({ text, tone }: { text: string; tone?: string | undefined }) {
  const m = /^(.+?)\s+([+\-−]?[\w.]+(?: [a-z]+)?)\s+→\s+(.+)$/.exec(text);
  if (!m) {
    return (
      <span className="chg chg--line" data-tone={tone}>
        {text}
      </span>
    );
  }
  return (
    <span className="chg" data-tone={tone}>
      <small>{m[1]}</small>
      <b>
        <s>{m[2]}</s>
        <i aria-hidden="true">→</i>
        {m[3]}
      </b>
    </span>
  );
}

/** A card that cannot be played was pressed: one answer, on the stage. */
function Blocked({ card }: { card: TableCard }) {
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

/** A card that rolled nothing: what it did and what it cost, until the next card. */
function LandedEvent({ card }: { card: TableCard | undefined }) {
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

// ---- an attack against him ----------------------------------------------------------------------

/** What a reaction would make of the attack, in a few words. */
export function answerWords(o: DefenseOption): string {
  if (o.outcome.kind === 'miss') return `${o.note}: it misses`;
  if (o.outcome.kind === 'hit') return `${o.note}: it still hits`;
  return `Take ${o.outcome.amount}`;
}

/** Carries out one answer to the attack on the stage. */
export function useIncoming(): { defense: ReturnType<PlayController['defense']>; rolled: number | null; damage: number | null; resolve(optionId: string, sourceId?: string): void; clear(): void } {
  const { act, defense, view, ac } = usePlay();
  const incoming = useTable((s) => s.incoming);
  const setIncoming = useTable((s) => s.setIncoming);
  const setAsk = useTable((s) => s.setAsk);
  const end = useTable((s) => s.end);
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
      // what the DM rolled goes into the line for the DM first, so the reaction that answers it reads after it
      if (rolled !== null) act.note(`Attacked: ${rolled} vs AC ${ac}${damage !== null ? `, ${damage} dmg` : ''}${o.usesReaction ? ` · ${o.name} (reaction)` : ''}`);
      act.resolveDefense(optionId, source, damage);
      // a ward that turns it into a miss ends the attack; one that does not leaves the damage to take
      if (o.outcome.kind === 'hit') return;
      // what the DM rolled stays printed on the stage under the stamp of how it ended
      if (o.outcome.kind === 'miss') {
        sfx('deflect', 0, 0.9);
        end({ stamp: 'Miss', tone: 'good', text: `${rolled} against ${o.note} (${o.name}).`, roll: rolled, damage });
      } else {
        if (o.usesReaction) sfx('deflect', 0, 0.7);
        end({ stamp: `Took ${o.outcome.amount}`, tone: 'bad', text: o.usesReaction ? `${o.name}: ${damage} becomes ${o.outcome.amount}.` : `${rolled !== null ? `${rolled} hit AC ${ac}. ` : ''}${o.note}.`, roll: rolled, damage });
      }
      clear();
    },
  };
}

function Incoming({ rest }: { rest?: boolean }) {
  const c = usePlay();
  const { ac, live, view, sourceCount, act } = c;
  const incoming = useTable((s) => s.incoming);
  const setIncoming = useTable((s) => s.setIncoming);
  const aftermath = useTable((s) => s.aftermath);
  const rider = useTable((s) => s.rider);
  const setRider = useTable((s) => s.setRider);
  const cloakWhy = useTable((s) => s.cloakWhy);
  const { defense: def, rolled, damage, resolve, clear } = useIncoming();
  const none = def.options.find((o) => o.id === 'none');
  const answers = def.options.filter((o) => o.id !== 'none');
  const spent = live.economy.reaction;
  const typing = incoming.roll !== '' || incoming.damage !== '';
  const cloak = view.vitals.cloak?.name;
  // how the last one ended stays printed until the next is typed
  const ended = aftermath && !typing ? aftermath : null;
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    const best = answers.find((o) => o.best && !o.unavailable);
    if (e.shiftKey && best) resolve(best.id);
    else if (none) resolve('none');
    else (e.currentTarget.closest('.ev__main')?.querySelector<HTMLInputElement>('[data-incoming-damage]') ?? e.currentTarget).focus();
  };
  const cloakLine = !cloak || live.atZero ? null : live.cloakOn ? { tone: 'good', text: `The attacker rolls with disadvantage: ${cloak}` } : { tone: 'bad', text: cloakWhy?.by === 'condition' ? `${cloak} is off (${cloakWhy.name.toLowerCase()}): the attacker rolls as usual` : `${cloak} is off until your next turn: the attacker rolls as usual` };
  // nothing is called a hit before the DM's roll (or its damage) is on the stage
  const verdict = ended ? (ended.roll == null ? 'none' : ended.stamp === 'Miss' ? 'miss' : 'hit') : !typing ? 'none' : (def.verdict ?? 'none');
  return (
    <div className="ev__main arena arena--in" data-arena="incoming">
      <Head title={rest ? 'Their turn' : 'An attack on you'} kind={rest ? 'Off your turn' : 'Incoming'} />
      <div className="inc" data-verdict={verdict} data-ended={ended ? ended.tone : undefined} data-struck={ended?.roll != null && ended.tone === 'good' ? 'true' : undefined}>
        <label className="inc__plate inc__plate--roll" data-filled={incoming.roll !== '' || (ended?.roll ?? null) !== null || undefined}>
          <span className="cap">Their roll</span>
          <input className="inc__input" inputMode="numeric" placeholder={ended?.roll != null ? String(ended.roll) : 'd20'} data-hotkey="d" data-printed={ended?.roll != null || undefined} aria-label="The attack roll against you" value={incoming.roll} onKeyDown={onKey} onChange={(e) => setIncoming({ roll: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
          <Key>D</Key>
        </label>
        <span className="inc__vs" data-verdict={verdict}>
          {verdict === 'hit' ? 'Hits' : verdict === 'miss' ? 'Misses' : 'against'}
        </span>
        <span className="inc__plate inc__plate--ac" data-stage-dock aria-label={`Your armor class: ${ac}`}>
          <span className="cap">Your AC</span>
          <b>{ac}</b>
        </span>
        <label className="inc__plate inc__plate--dmg" data-filled={incoming.damage !== '' || (ended?.damage ?? null) !== null || undefined}>
          <span className="cap">Damage</span>
          <input className="inc__input" inputMode="numeric" placeholder={ended?.damage != null ? String(ended.damage) : '0'} data-incoming-damage data-printed={ended?.damage != null || undefined} aria-label="The damage of the attack" value={incoming.damage} onKeyDown={onKey} onChange={(e) => setIncoming({ damage: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
        </label>
        {typing && (
          <button type="button" className="inc__clear" onClick={clear} aria-label="Clear the attack">
            Clear <Key>Esc</Key>
          </button>
        )}
        {/* how their attack ended is stamped across the plates; the turn's own receipt is said at the foot */}
        {ended && ended.roll != null && (
          <b key={ended.n} className="inc__stamp" data-tone={ended.tone} data-long={ended.stamp.length > 8 || undefined}>
            {ended.stamp}
          </b>
        )}
      </div>
      {/* what the attacker has to be told: the cloak gives the DM's roll disadvantage */}
      {cloakLine && (
        <p className="ev__straps">
          <span data-tone={cloakLine.tone}>{cloakLine.text}</span>
        </p>
      )}
      <div className="arena__foot">
        {def.verdict === 'miss' ? (
          <p className="ev__why">
            <span data-tone="good">It misses. Nothing to do.</span>
          </p>
        ) : answers.length === 0 && !none ? (
          <>
            {ended && (
              <p className="ev__end" data-tone={ended.tone}>
                {ended.roll == null && <b>{ended.stamp}</b>}
                <span>{ended.text}</span>
              </p>
            )}
            {rider && rest && (
              <p className="ev__rider">
                <span>
                  <b>{view.attacks.find((a) => a.id === rider.attackId)?.name ?? 'A follow-up'}</b> is on the target. {rider.label}:
                </span>
                <button
                  type="button"
                  className="go go--rider"
                  data-territory="offence"
                  aria-keyshortcuts="R"
                  onClick={() => {
                    act.rollRider(rider.attackId, rider.riderId);
                    setRider(null);
                  }}
                >
                  <b>Roll {rider.dice}</b>
                  <Key>R</Key>
                </button>
              </p>
            )}
            {!ended && !rider && (
              <p className="ev__wait">
                <b>{rest ? 'When the DM attacks you, type the roll.' : 'Type the roll the DM gave, then the damage.'}</b>
                <span>{spent ? 'Your reaction is spent until your next turn.' : 'Your reactions answer here, each with what it would make of the attack.'}</span>
              </p>
            )}
          </>
        ) : (
          <div className="ev__answers" role="group" aria-label="How to answer it" style={{ ['--n' as string]: answers.length + (none && none.outcome.kind === 'take' ? 1 : 0) }}>
            {answers.map((o) => {
              const row = view.reactions.find((x) => x.id === o.id);
              const sources = bySourceCost((row?.sources ?? []).filter((s) => !s.caveat && !s.blockedBy).map((s) => ({ id: s.id, kind: (s.kind === 'slot' ? 'slot' : 'ring') as 'slot' | 'ring', label: s.label, left: sourceCount(o.id, s.id) })));
              const off = spent || !!o.unavailable;
              return (
                <span key={o.id} className="answer" data-territory="defence" data-best={o.best || undefined} data-out={o.outcome.kind} data-off={off || undefined}>
                  <span className="answer__words">
                    <small>{o.name}</small>
                    <b>{off ? (o.unavailable ?? 'Reaction used') : o.outcome.kind === 'take' ? `Take ${o.outcome.amount}` : `${o.note} · ${o.outcome.kind === 'miss' ? 'misses' : 'still hits'}`}</b>
                  </span>
                  <span className="answer__pay">
                    {sources.length > 0 ? (
                      sources.map((s) => (
                        <button key={s.id} type="button" className="answer__go" data-territory="arcane" disabled={off || s.left <= 0} onClick={() => resolve(o.id, s.id)} aria-label={`${o.name} from ${s.label.toLowerCase()}: ${s.left} left. ${answerWords(o)}`}>
                          {s.label} <i>{s.left}</i>
                        </button>
                      ))
                    ) : (
                      <button type="button" className="answer__go" disabled={off} onClick={() => resolve(o.id)} aria-label={`${o.name}: use your reaction. ${answerWords(o)}`}>
                        Reaction
                      </button>
                    )}
                  </span>
                </span>
              );
            })}
            {none && none.outcome.kind === 'take' && (
              <button type="button" className="answer answer--take go--take" data-territory="offence" aria-keyshortcuts="Enter" onClick={() => resolve('none')}>
                <span className="answer__words">
                  <small>{none.note}</small>
                  <b>Take {none.outcome.amount}</b>
                </span>
                <Key>Enter</Key>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- prompts and rest ---------------------------------------------------------------------------

function ConcentrationPrompt() {
  const { act, live, view } = usePlay();
  const spec = view.vitals.concentrationSave;
  const name = view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ?? (view.spells ?? []).find((s) => s.id === live.concentration)?.name ?? 'your spell';
  return (
    <Arena
      kind="prompt"
      dock={
        <span className="dock dock--prompt" data-stage-dock data-territory="arcane" aria-hidden="true">
          <Mark group="situation" id="concentration" size={52} tone="spot" />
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
          <button type="button" className="go go--hit" data-territory="arcane" data-concentration-roll aria-keyshortcuts="C" onClick={() => act.roll(spec)}>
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

function DeathPrompt() {
  const { act, live, view } = usePlay();
  const fate = live.fate;
  const conc = live.concentration ? (view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ?? (view.spells ?? []).find((s) => s.id === live.concentration)?.name ?? 'your spell') : null;
  return (
    <Arena
      kind="down"
      dock={
        <span className="dock dock--prompt dock--down" data-stage-dock data-territory="offence" aria-hidden="true">
          <Mark group="condition" id="unconscious" size={52} tone="spot" />
        </span>
      }
      head={<Head title={fate?.kind === 'dead' ? 'Dead' : fate?.kind === 'stable' ? 'Stable' : 'You are down'} kind="0 hit points" term={view.terms?.deathSave ?? null} />}
      lead={
        fate?.kind === 'dead' ? (
          <p className="ev__ask">
            <b>{fate.by === 'massive' ? `Killed outright: ${fate.left} damage left over at 0 hit points, and your maximum is ${fate.max}.` : 'Three failed death saves.'}</b>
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
            <button type="button" className="go go--hit" data-territory="offence" aria-keyshortcuts="0" onClick={() => act.rollDeathSave()}>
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

/** Back on his feet after a death save was on the stage: its own beat, with what his table keeps of the marks. */
function BackUp() {
  const { act, live } = usePlay();
  const { successes, failures } = live.deathSaves;
  const marks = successes + failures > 0;
  return (
    <Arena
      kind="landed"
      dock={
        <span className="dock dock--prompt" data-stage-dock data-territory="heal" aria-hidden="true">
          <Art art={{ glyph: 'heal' }} size={52} tone="spot" />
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

/** At rest the stage is the table laid out: centered tactical Arena Crest, live Sneak Attack readout, and economy coins. */
function Rest({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live } = c;
  const scene = live.tab !== 'combat';
  const focus = useFocus(cards);
  const sa = !scene && focus?.attack ? c.sneak(focus.attack) : null;
  const dealt = !!sa && live.economy.sneak && live.turn.phase === 'mine';
  return (
    <div className="ev__main arena arena--rest" data-arena="rest">
      <div className="rest__crest">
        <span className="rest__eyebrow">
          {scene ? (live.tab === 'explore' ? 'FIELD & SENSES' : 'INTRIGUE & PARLEY') : 'COMBAT ARENA'}
        </span>
        <h3 className="rest__title">
          {scene ? (live.tab === 'explore' ? 'SURVEY THE SCENE' : 'WORK THE ROOM') : 'YOUR TURN'}
        </h3>
        {!scene && sa && focus && (
          <p className="rest__sneak" data-applies={sa.applies && !dealt} data-dealt={dealt || undefined}>
            <b>Sneak Attack</b>
            <em>
              {dealt
                ? 'DEALT'
                : sa.applies
                  ? focus.attack?.sneak?.dice
                    ? `READY · +${focus.attack.sneak.dice}D6`
                    : 'READY'
                  : 'NOT ARMED'}
            </em>
            <small>{focus.name}{focus.stat ? ` (${focus.stat.value})` : ''}</small>
          </p>
        )}
        {!scene && (
          <div className="rest__coins" role="group" aria-label="What pays for this turn">
            <TurnToken id="action" />
            <TurnToken id="bonus" />
            <TurnToken id="reaction" />
          </div>
        )}
        <div className="rest__drop" data-stage-dock aria-hidden="true">
          <span>
            {scene
              ? 'Click any skill card below, drag it onto the mat, or press its hotkey'
              : 'Click a card, drag it onto Target, or press STRIKE ME [D] when attacked'}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The event strip. `cards` is the hand; `still` and `t0` say whether the result on it is performed and when it starts. */
export function Event({ cards, still, t0, dc, children }: { cards: TableCard[]; still: boolean; t0: number; dc: number | null; children?: ReactNode }) {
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
  // a line the stage says about an undo or a pressed thing goes by itself after a few seconds
  useEffect(() => {
    if (!say) return;
    const id = window.setTimeout(() => useTable.setState((s) => (s.say?.n === say.n ? { say: null } : s)), 3600);
    return () => window.clearTimeout(id);
  }, [say]);
  let body: ReactNode;
  let beat: string;
  if (ask?.kind === 'incoming') [body, beat] = [<Incoming key="in" />, 'incoming'];
  else if (ask?.kind === 'option' && askCard) [body, beat] = [<AskOption key={`o${askCard.id}`} card={askCard} />, 'ask'];
  else if (ask?.kind === 'source' && askCard) [body, beat] = [<AskSource key={`s${askCard.id}`} card={askCard} />, 'ask'];
  else if (ask?.kind === 'save' && askCard?.attack) [body, beat] = [<AskSave key={`v${askCard.id}`} card={askCard} attack={askCard.attack} />, 'ask'];
  else if (ask?.kind === 'blocked' && askCard) [body, beat] = [<Blocked key={`b${askCard.id}`} card={askCard} />, 'blocked'];
  else if (live.atZero && !deathRoll) [body, beat] = [<DeathPrompt key="death" />, 'down'];
  // healed while a death save was on the stage: the save is over, he is back up
  else if (!live.atZero && deathRoll && !r.nat20) [body, beat] = [<BackUp key="up" />, 'landed'];
  else if (live.concentrationDc !== null && !concRoll) [body, beat] = [<ConcentrationPrompt key="conc" />, 'prompt'];
  else if (landedNow) [body, beat] = [<LandedEvent key={`l${landedNow.n}`} card={cards.find((k) => k.id === landedNow.cardId)} />, 'landed'];
  else if (r?.kind === 'd20') [body, beat] = [<D20Event key={`d${chainKey(r)}`} r={r} still={still} t0={t0} dc={dc} card={card} attack={attack} />, 'roll'];
  else if (r) [body, beat] = [<AmountEvent key={`a${r.seq}`} r={r} still={still} t0={t0} card={card} attack={attack} />, r.kind];
  else if (live.tab === 'combat' && live.turn.phase === 'theirs') [body, beat] = [<Incoming key="in" rest />, 'theirs'];
  else [body, beat] = [<Rest key="rest" cards={cards} />, 'rest'];
  const bark = say ? { key: `s${say.n}`, title: say.title, text: say.text, tone: 'plain' } : null;
  // the target stands at the stage's far end while he is the one attacking: off his turn and at 0
  // hit points the stage is his own, at its full width
  const wide = beat === 'incoming' || beat === 'theirs' || beat === 'down' || live.atZero || live.tab !== 'combat';
  return (
    <section className="ev" data-beat={beat} data-rolling={rolling || undefined} data-wide={wide || undefined} data-stage-drop aria-live="polite" aria-label="The stage">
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

/** A roll and the rerolls spent on it are one event: the dice already on the stage stay where they are. */
function chainKey(r: D20Result): number {
  return r.seq - (r.boosts?.length ?? 0);
}
