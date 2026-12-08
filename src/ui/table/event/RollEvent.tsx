/**
 * D20Event & AmountEvent:
 * Centered BG3-style faceted polyhedral dice stage with magnetic modifier convergence,
 * ONE monumental VerdictCrest (zero redundant totals), Lucky/Favored offers, Sneak Attack
 * fiction checks, and chunky thumb-level next-beat action plates.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { setRollOriginFromEl } from '../../gpu/rollOrigin';
import { Btn, Key } from '../../primitives/kit';
import { Mark } from '../../seams/marks';
import { territoryOf } from '../../theme/territory';
import { signed } from '../../view/format';
import { usePlay } from '../../view/PlayContext';
import type { AmountResult, D20Result } from '../../view/controller';
import type { AttackView } from '../../view/types';
import { plainLine, plainReasons, properAfterColon, riderName } from '../../play/combat/words';
import { KIND } from '../../arena/primitives';
import { Art } from '../art';
import { Joins, StageDie } from '../Dice';
import { cardLabel, dice as diceText, type TableCard } from '../hand';
import { useTable } from '../store';
import { boostsFor, isConcentrationSave, isDeathSave, passed, splitByType, stampOf } from '../verdict';
import {
  Arena,
  DIE_GAP,
  DeathBoard,
  Dock,
  Head,
  JOIN_GAP,
  Left,
  PlanLine,
  REVEAL_GAP,
  Ruling,
  VerdictCrest,
  partName,
  useReveal,
  type CountStep,
} from './shared';

export function D20Event({
  r,
  still,
  t0,
  dc,
  card,
  attack,
}: {
  r: D20Result;
  still: boolean;
  t0: number;
  dc: number | null;
  card: TableCard | undefined;
  attack: AttackView | undefined;
}) {
  const c = usePlay();
  const { act, live, view, dmText } = c;
  const setAsk = useTable((s) => s.setAsk);
  const answered = useTable((s) => s.answered);
  const answer = useTable((s) => s.answer);
  const hide = useTable((s) => s.hide);
  const setHide = useTable((s) => s.setHide);
  const [marked, setMarked] = useState<'pass' | 'kept' | null>(null);

  const ok = passed(c, r, dc);
  const isAttack = r.spec.kind === 'attack';
  const death = isDeathSave(c, r);
  const conc = isConcentrationSave(c, r);
  const boosts = boostsFor(c, r, ok === false);
  const plan = c.stagePlan;

  const lucky = r.boosts?.filter((b) => b.kind === 'extra-d20') ?? [];
  const luckyCount = lucky.reduce((n, b) => n + b.dice.length, 0);
  const own =
    luckyCount === 0
      ? r.dice
      : r.dice.length > luckyCount
        ? r.dice.slice(0, r.dice.length - luckyCount)
        : r.outlook.flat10
          ? [10]
          : [];
  const keptAt = own.indexOf(r.kept);
  const luckyKept = keptAt < 0;
  const added = r.boosts?.filter((b) => b.kind === 'add-dice') ?? [];
  const extras = (r.extras ?? []).filter((e) => !added.some((b) => b.name.toLowerCase().startsWith(e.label.toLowerCase())));
  const flat = r.bonus - extras.reduce((n, e) => n + e.dice.reduce((a, d) => a + d, 0), 0);
  const parts =
    r.spec.parts && r.spec.parts.reduce((n, p) => n + p.value, 0) === flat && r.spec.parts.length > 0
      ? r.spec.parts.filter((p) => p.value !== 0)
      : [{ label: 'bonus', value: flat }];

  const diceDone = t0 + own.length * DIE_GAP + 45;
  const joinAt = (i: number) => diceDone + 40 + i * JOIN_GAP;
  const sumAt = joinAt(parts.length + extras.length + added.length);
  const boosted = (r.boosts?.length ?? 0) > 0;
  const shown = useReveal(r.seq, (boosted ? 430 : sumAt) + REVEAL_GAP, still);
  const quiet = still || shown;

  const verdict = live.verdict;
  const stamp = stampOf(c, r, dc);
  const sneak = isAttack && !r.nat1 && verdict?.result !== 'miss' ? (plan?.sneak ?? null) : null;

  const adv = plainReasons(r.outlook.adv, 'advantage', r.spec.advantage);
  const dis = plainReasons(r.outlook.dis, 'disadvantage');
  const straps: { text: string; tone?: 'good' | 'bad' }[] = [];
  if (r.outlook.flat10) {
    straps.push({ text: 'Clockwork Amulet: no die, counts as 10' });
    if (dis.length > 0 && !r.outlook.canceled) straps.push({ text: `Disadvantage: ${dis.join(', ')}`, tone: 'bad' });
  } else if (r.outlook.canceled) {
    straps.push({ text: `Advantage (${adv.join(', ')}) and disadvantage (${dis.join(', ')}) cancel` });
  } else if (r.outlook.mode === 'adv') {
    straps.push({ text: `Advantage: ${adv.join(', ')}`, tone: 'good' });
    if (r.outlook.pool === 3) straps.push({ text: 'Elven Accuracy: 3d20', tone: 'good' });
  } else if (r.outlook.mode === 'dis') {
    straps.push({ text: `Disadvantage: ${dis.join(', ')}`, tone: 'bad' });
  }
  if (luckyCount > 0) {
    straps.push({
      text:
        r.outlook.mode === 'dis' && !r.outlook.canceled
          ? 'Lucky under disadvantage: three dice, you choose'
          : 'Lucky: +1 d20, keep the best',
      tone: 'good',
    });
  }

  const twice = !!sneak?.applies && sneak.usedThisTurn && live.rules.sneakEveryAttack && live.turn.phase === 'mine';
  const copied = dmText !== '' && live.copiedText === dmText;
  const hidden = view.states.self.find((d) => d.tag === 'unseen' && live.states.includes(d.id));
  const stealth = r.spec.kind === 'skill' && /stealth/i.test(r.spec.label);
  const theirs = live.tab === 'combat' && live.turn.phase === 'theirs';

  const damage = (hit: boolean, el?: Element | null) => {
    if (!attack) return;
    if (el) setRollOriginFromEl(el, 'damage');
    if (hit && !verdict) act.judge('hit');
    act.rollDamage(attack.id);
  };

  const known =
    live.target.ac !== null
      ? `AC ${live.target.ac}`
      : live.target.hitAt !== null || live.target.missAt !== null
        ? `AC ${live.target.missAt !== null ? `above ${live.target.missAt}` : ''}${live.target.missAt !== null && live.target.hitAt !== null ? ', ' : ''}${live.target.hitAt !== null ? `${live.target.hitAt} or less` : ''}`
        : null;
  const asking = !!attack && isAttack && !r.nat1 && !r.nat20 && !verdict;
  const n = own.length + luckyCount;
  const dieSize = n > 4 ? 'sm' : n > 3 ? 'md' : 'lg';
  const adds = sneak && plan ? plan.asks.slice(0, 1) : [];
  const denies = sneak?.applies && plan ? plan.denies.filter((f) => !answered.includes(f.id)).slice(0, 1) : [];
  const forget = () => act.command('setRuling', { id: 'luckyFavoredForgetAdvantage', value: false });

  const firstKept = r.outlook.mode === 'adv' ? Math.max(...own) : r.outlook.mode === 'dis' ? Math.min(...own) : (own[0] ?? r.kept);
  const firstTotal = firstKept + flat + extras.reduce((s, e) => s + e.dice.reduce((a, d) => a + d, 0), 0);
  const turned = death && boosted && live.rules.luckyLeavesDeathMarks && ok === true && firstTotal < 10 && !r.nat20;
  const firstMarks = firstKept === 1 ? 2 : 1;
  const hidePending = stealth && !!hide && !!hidden;

  const why: ReactNode[] = [];
  if (isAttack && r.nat1) why.push(<span key="n1" data-tone="bad">A natural 1 misses whatever the total.</span>);
  if (r.note) why.push(<span key="note">{plainLine(r.note)}.</span>);
  if (sneak?.boostCost === 'did') {
    why.push(
      <Ruling key="did" press="Count the advantage" onPress={forget}>
        No Sneak Attack: Lucky or Favored was spent, so the advantage no longer counts. By the book it does.
      </Ruling>,
    );
  } else if (sneak && !twice) {
    why.push(<span key="sa" data-tone={sneak.applies ? 'good' : undefined}>{properAfterColon(sneak.reason)}.</span>);
  }
  if (twice) {
    why.push(
      <Ruling key="twice" press="Hold it back" onPress={() => act.setSneakMode('hold')}>
        Sneak Attack is added a second time this turn. By the book it is once a turn.
      </Ruling>,
    );
  }
  if (sneak?.boostCost === 'would' && boosts.length > 0) {
    why.push(
      <Ruling key="would" press="Keep it: by the book" onPress={forget}>
        Lucky or Favored here drops this roll’s Sneak Attack ({sneak.dice}d6).
      </Ruling>,
    );
  }

  const kindLabel = death
    ? 'Death save'
    : conc
      ? 'Concentration'
      : card && !isAttack && card.name !== r.spec.label
        ? `${KIND[r.spec.kind] ?? 'Roll'} · ${card.name}`
        : (KIND[r.spec.kind] ?? 'Roll');

  return (
    <Arena
      kind="roll"
      shown={quiet}
      dock={<Dock card={card} kind={r.spec.kind} />}
      head={
        <Head
          title={card && isAttack ? cardLabel(card) : r.spec.label}
          kind={kindLabel}
          term={(isAttack ? card?.term : null) ?? r.spec.term ?? card?.term ?? null}
        />
      }
      lead={
        <>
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
          <div className="ev__stage-row">
            <div className="ev__dice-cluster">
              <div className="ev__dice" data-mode={r.outlook.mode} data-n={n} data-size={dieSize}>
                {own.map((d, i) => (
                  <StageDie
                    key={i}
                    value={d}
                    sides={20}
                    delay={t0 + (i + 1) * DIE_GAP}
                    still={quiet}
                    size={dieSize}
                    state={n > 1 ? (!luckyKept && i === keptAt ? 'kept' : 'dropped') : 'kept'}
                    natural={(isAttack || death) && d === r.kept && i === keptAt ? (r.nat20 ? 'high' : r.nat1 ? 'low' : undefined) : undefined}
                  />
                ))}
                {lucky.flatMap((b) =>
                  b.dice.map((d, i) => (
                    <StageDie
                      key={`${b.name}${i}`}
                      value={d}
                      sides={20}
                      delay={still ? 0 : 260}
                      still={still}
                      size={dieSize}
                      state={luckyKept && d === r.kept ? 'kept' : 'dropped'}
                      boost={b.name}
                      natural={(isAttack || death) && luckyKept && d === r.kept ? (r.nat20 ? 'high' : r.nat1 ? 'low' : undefined) : undefined}
                    />
                  )),
                )}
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
            </div>

            {(() => {
              const d20Steps: CountStep[] = [];
              if (boosted) {
                d20Steps.push({ at: 150, value: firstTotal }, { at: 300, value: r.total });
              } else {
                let acc = r.kept;
                d20Steps.push({ at: Math.max(40, diceDone - 15), value: acc });
                parts.forEach((p, i) => {
                  acc += p.value;
                  d20Steps.push({ at: joinAt(i), value: acc });
                });
                extras.forEach((e, i) => {
                  acc += e.dice.reduce((a, d) => a + d, 0);
                  d20Steps.push({ at: joinAt(parts.length + i), value: acc });
                });
              }
              return (
                <VerdictCrest
                  total={r.total}
                  label={KIND[r.spec.kind] ?? 'Total'}
                  verdict={stamp?.text ?? (r.nat20 ? 'NAT 20' : r.nat1 ? 'NAT 1' : null)}
                  tone={stamp ? (stamp.good ? 'good' : 'bad') : r.nat20 ? 'good' : r.nat1 ? 'bad' : 'plain'}
                  crit={r.nat20 && isAttack}
                  rolling={!shown}
                  sub={dc !== null ? `vs DC ${dc}` : isAttack && known ? `vs ${known}` : death ? 'vs DC 10' : null}
                  steps={d20Steps}
                  rollKey={r.seq}
                />
              );
            })()}
          </div>

          {shown && why.length > 0 && <p className="ev__why">{why}</p>}

          {shown && (boosts.length > 0 || adds.length > 0 || denies.length > 0) && (
            <div className="ev__offers" role="group" aria-label="What you can still spend on this roll, and what the table needs to know">
              {boosts.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="offer"
                  data-territory="tempo"
                  data-boost={b.id}
                  aria-keyshortcuts={b.hotkey}
                  title={`${b.name}: ${live.pools[b.poolId]} left. ${b.effect}`}
                  aria-label={`${b.name}: ${live.pools[b.poolId]} left. ${b.effect}`}
                  onClick={(e) => {
                    setRollOriginFromEl(e.currentTarget, b.id);
                    act.boostRoll(b.id);
                  }}
                >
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
              {adds.map((f) => (
                <span key={f.id} className="askrow" data-valence="favour">
                  <small>{f.name}?</small>
                  <button type="button" className="ask" onClick={() => act.toggleState(f.group, f.id)}>
                    Yes
                  </button>
                </span>
              ))}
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
                  <Btn size="sm" tone="paper" onClick={(e) => damage(false, e.currentTarget)}>
                    Roll damage anyway
                  </Btn>
                </>
              ) : verdict?.result === 'miss' ? (
                <>
                  <span className="ev__say" data-tone="bad">
                    {verdict.by === 'ac' ? `Miss: ${r.total} against ${known}.` : 'Miss.'}
                  </span>
                  <Btn size="sm" tone="paper" onClick={(e) => damage(true, e.currentTarget)} aria-label="It hit after all: roll damage">
                    It hit after all
                  </Btn>
                </>
              ) : verdict || r.nat20 ? (
                <>
                  <button type="button" className="go go--hit" data-territory="offence" data-crit={r.nat20 || undefined} aria-keyshortcuts="Enter" onClick={(e) => damage(true, e.currentTarget)}>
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
                  <button type="button" className="go go--hit" data-territory="heal" data-judge="hit" aria-keyshortcuts="Enter" onClick={(e) => damage(true, e.currentTarget)}>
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
                  <button
                    type="button"
                    className="go go--hit go--small"
                    data-territory="offence"
                    aria-keyshortcuts="0"
                    onClick={(e) => {
                      setRollOriginFromEl(e.currentTarget, 'death-save');
                      act.rollDeathSave();
                    }}
                  >
                    <b>Next death save</b>
                    <Key>0</Key>
                  </button>
                ) : null}
              </>
            ) : conc && dc !== null ? (
              <span className="ev__say" data-tone={ok ? 'good' : 'bad'}>
                {ok
                  ? `${r.total} against DC ${dc}: concentration holds.`
                  : boosts.length > 0
                    ? `${r.total} against DC ${dc}: it fails unless you add to it.`
                    : `${r.total} against DC ${dc}: concentration is lost.`}
              </span>
            ) : hidePending ? (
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

const riderWait = (id: string, label: string, attackName: string): string =>
  /move/i.test(id) || /mov/i.test(label) ? 'If the target moves willingly' : riderName(label, attackName);

export function AmountEvent({
  r,
  still,
  t0,
  card,
  attack,
}: {
  r: AmountResult;
  still: boolean;
  t0: number;
  card: TableCard | undefined;
  attack: AttackView | undefined;
}) {
  const { act, live } = usePlay();
  const setRider = useTable((s) => s.setRider);
  const setAsk = useTable((s) => s.setAsk);
  const loose = r.kind === 'damage' && r.type === 'dice';
  const split = splitByType(r);

  let k = 0;
  const dieAt = () => t0 + Math.min(k++, 7) * 58 + 58;
  const count = r.groups.reduce((n, g) => n + g.dice.length, 0);
  const doneAt = t0 + Math.min(count, 8) * 58 + 75;
  const shown = useReveal(r.seq, doneAt + JOIN_GAP + REVEAL_GAP, still);
  const quiet = still || shown;

  const riders = r.kind === 'damage' ? (attack?.riders ?? []) : [];
  const theirs = live.tab === 'combat' && live.turn.phase === 'theirs';
  const hitDie = /hit die/i.test(r.title);
  const toHit = r.kind === 'damage' && attack && live.lastAttack?.spec.attack?.id === attack.id ? live.lastAttack : null;

  useEffect(() => {
    if (still || !attack || riders.length === 0 || r.kind !== 'damage') return;
    const first = riders[0]!;
    setRider({ attackId: attack.id, riderId: first.id, label: riderWait(first.id, first.label, attack.name), dice: diceText(first.damage) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.seq]);

  const crestLabel =
    r.kind === 'healing'
      ? 'HP Regained'
      : loose
        ? 'Loose Dice'
        : r.type && r.type !== 'damage'
          ? `${r.type} damage`
          : 'Damage';

  const splitSub = split.length > 1 ? split.map(([t, v]) => `${v} ${t}`).join(' + ') : null;

  return (
    <Arena
      kind="amount"
      shown={quiet}
      dock={<Dock card={hitDie ? undefined : card} kind={r.kind} />}
      head={
        <Head
          title={hitDie ? 'Hit die' : card ? cardLabel(card) : r.title}
          kind={loose ? 'Dice' : hitDie ? 'Short rest' : r.kind === 'healing' ? 'Healing' : r.crit ? 'Critical damage' : 'Damage'}
          term={hitDie ? null : (card?.term ?? null)}
        />
      }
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
          <div className="ev__stage-row ev__stage-row--amount">
            <div className="ev__dice-cluster">
              <div className="ev__dice" data-kind={r.kind} data-many={count > 6 || undefined}>
                {r.groups.map((g, gi) => {
                  const doubled = r.crit && !!g.doubled && g.dice.length % 2 === 0;
                  const dt = (g.type ?? '').toLowerCase();
                  const mat =
                    g.kind === 'sneak'
                      ? 'sneak'
                      : g.kind === 'healing'
                        ? 'heal'
                        : dt === 'thunder' || dt === 'lightning'
                          ? 'thunder'
                          : dt === 'fire'
                            ? 'fire'
                            : dt === 'psychic' || dt === 'force'
                              ? 'psychic'
                              : dt === 'radiant'
                                ? 'radiant'
                                : 'default';
                  return (
                    <span
                      key={gi}
                      className="ev__grp"
                      data-kind={g.kind}
                      data-territory={g.kind === 'healing' ? 'heal' : (territoryOf({ damageTypes: g.type ? [g.type] : [] }) ?? undefined)}
                    >
                      <span className="ev__grp-dice">
                        {g.dice.map((d, i) => (
                          <StageDie key={i} value={d} sides={g.sides} delay={dieAt()} still={quiet} material={mat} size={count > 6 ? 'sm' : 'md'} />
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
                    <small>Mod</small>
                  </Joins>
                )}
              </div>
            </div>

            {(() => {
              const amountSteps: CountStep[] = [];
              let acc = 0;
              let idx = 0;
              for (const g of r.groups) {
                for (const d of g.dice) {
                  acc += d;
                  amountSteps.push({ at: t0 + Math.min(idx++, 7) * 58 + 58, value: acc });
                }
              }
              if (r.flat !== 0) {
                acc += r.flat;
                amountSteps.push({ at: doneAt, value: acc });
              }
              return (
                <VerdictCrest
                  total={r.total}
                  label={crestLabel}
                  verdict={r.crit ? 'CRITICAL!' : r.kind === 'healing' ? 'HEALED' : null}
                  tone={r.kind === 'healing' ? 'good' : r.crit ? 'good' : 'plain'}
                  crit={r.crit}
                  rolling={!shown}
                  sub={splitSub}
                  steps={amountSteps}
                  rollKey={r.seq}
                />
              );
            })()}
          </div>

          {shown && r.crit && (
            <p className="ev__why">
              <span data-tone="good">Critical hit: weapon, spell and Sneak Attack dice are doubled.</span>
            </p>
          )}
        </>
      }
      foot={
        shown && (
          <div className="ev__next">
            {attack &&
              riders.map((rd, i) => (
                <button
                  key={rd.id}
                  type="button"
                  className="go go--rider"
                  data-territory="offence"
                  aria-keyshortcuts={i === 0 ? 'R' : undefined}
                  aria-label={`${rd.label}: roll`}
                  onClick={(e) => {
                    setRollOriginFromEl(e.currentTarget, rd.id);
                    act.rollRider(attack.id, rd.id);
                  }}
                >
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
