/**
 * The right side: the defend block under the armor class emblem, and below it the reference,
 * set small, dense and exact like a timetable: abilities and saves, passives, all skills, the
 * items at hand and the features. Nothing here changes place; every number that rolls is a button.
 */
import { useState } from 'react';
import { usePlay } from '../view/PlayContext';
import type { DefenseOption } from '../view/controller';
import type { ReactionView, RollSpec } from '../view/types';
import { Icon } from '../icons';
import { Mark, PoolMark } from '../seams/marks';
import { Btn, DamageLine, Key, Stamp, averageOf, rangeOf, useRoll } from '../primitives/kit';
import { ItemMark } from '../primitives/ItemCard';
import { Term, useTip } from '../primitives/Tooltip';
import { describeWhere, signed } from '../view/format';
import { sfx } from '../seams/sound';
import { PANELS } from './panels';
import { TerritoryMark } from '../theme/TerritoryMark';
import { itemTags, reactionTags, territoryOf } from '../theme/territory';
import { skillKeyFromName } from '../../model/catalog/rules';
import { outlookWords, plainLine } from './combat/words';
import { useMoment } from './combat/moment';
import { useEditing } from './editing/editMode';
import { Pencil } from './editing/parts';
import { AbilitiesEdit, Proficiencies, SkillsEdit } from './editing/railEdits';
import { MountCard } from './widgets/MountCard';
import { WarnMark, useRuleWarnings } from './widgets/RuleWarnings';

/**
 * Off your turn: type what the DM rolled, and every reaction shows what it would do and what it
 * costs before you commit. With nothing typed it is the list of reactions and their sources.
 * Every row is always printed, so typing changes ink and never layout.
 */
export function Defend() {
  const { view, live, act, ac, defense, sourceCount, sneak } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const [attackRoll, setAttackRoll] = useState('');
  const [damage, setDamage] = useState('');
  const [caveat, setCaveat] = useState<string | null>(null);
  const rolled = attackRoll === '' ? null : Number(attackRoll);
  const dmg = damage === '' ? null : Number(damage);
  const def = defense(rolled, dmg);
  const option = (id: string): DefenseOption | undefined => def.options.find((o) => o.id === id);
  const none = option('none');
  const clear = () => {
    setAttackRoll('');
    setDamage('');
    act.setPreview(null);
  };
  const takeNone = () => {
    if (!none || none.outcome.kind !== 'take') return;
    act.resolveDefense('none', undefined, dmg);
    clear();
  };
  const spent = live.economy.reaction;
  // the reaction that answers best (the lit row) and the first source that can pay for it now: Shift+Enter in a field uses it
  const bestOption = def.options.find((o) => o.best && o.id !== 'none');
  const bestRow = bestOption ? view.reactions.find((r) => r.id === bestOption.id) : undefined;
  const bestSource = bestRow?.sources?.find((s) => sourceCount(bestRow.id, s.id) > 0 && !s.caveat);
  const canBest = !!bestOption && !!bestRow && !spent && (bestRow.sources ? !!bestSource : true);
  const useBest = () => {
    if (!canBest || !bestOption || !bestRow) return;
    act.setPreview(null);
    act.resolveDefense(bestOption.id, bestSource?.id, dmg);
    if (!bestRow.sources) useMoment.getState().show({ title: bestRow.name, sub: bestOption.note, territory: 'defence', rollSeq: live.lastRoll?.seq ?? null });
    if (bestOption.outcome.kind !== 'hit') clear();
  };
  /** Enter takes the damage in full; Shift+Enter uses the best reaction. From either field. */
  const onFieldKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) useBest();
    else takeNone();
  };

  const row = (r: ReactionView) => {
    const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
    const o = option(r.id);
    const sa = attack ? sneak(attack) : null;
    // an attack made as a reaction is offence; a reaction with nothing else to say is what this block is for: defence
    const territory = attack ? territoryOf(reactionTags(r, attack), 'offence') : territoryOf(reactionTags(r), 'defence');
    const fx = caveat && r.sources?.some((s) => s.caveat === caveat) ? caveat : o && o.outcome.kind !== 'take' ? `${o.note}: ${o.outcome.kind === 'miss' ? 'the attack misses' : 'it still hits'}.` : o && o.outcome.kind === 'take' ? `${o.note}: take ${o.outcome.amount}.` : plainLine(r.effect);
    return (
      <li key={r.id} className="react" data-territory={territory ?? undefined} data-best={o?.best} data-out={o?.outcome.kind} data-spent={spent}>
        <span className="react__tile" aria-hidden="true">
          {r.school ? <Mark group="school" id={r.school} size={27} /> : attack ? <Mark group="delivery" id={attack.delivery} size={27} /> : <Mark group="action" id="reaction" size={24} />}
        </span>
        <div className="react__top">
          <span className="react__name">
            {/* the name is not a tab stop: Tab from the damage field lands on what can be pressed */}
            {r.term ? (
              <Term k={r.term} quiet tab={false}>
                {r.name}
              </Term>
            ) : (
              r.name
            )}
          </span>
          <span className="react__act">
            {attack?.toHit ? (
              <>
                <button type="button" className="src src--hit plate" data-roll={attack.toHit.id} aria-label={`Roll to hit with ${attack.name}, ${signed(attack.toHit.bonus)}`} onClick={(e) => attack.toHit && roll(attack.toHit, e)} {...tip(`roll:${attack.toHit.id}`)}>
                  <b>{signed(attack.toHit.bonus)}</b> to hit
                </button>
                <button type="button" className="src plate" onClick={() => act.rollDamage(attack.id)} aria-label={`Roll damage for ${attack.name}, average ${averageOf(attack.damage, attack.sneak && sa?.applies ? attack.sneak.dice : 0).toFixed(1)}`}>
                  {/* the same dice the roll adds: Sneak Attack is printed when the row carries it, struck through while it does not apply */}
                  <DamageLine spec={attack.damage} compact {...(attack.sneak && sa ? { sneak: { dice: attack.sneak.dice, applies: sa.applies } } : {})} />
                </button>
              </>
            ) : r.sources ? (
              r.sources.map((s) => {
                const count = sourceCount(r.id, s.id);
                const off = count === 0 || spent || !!s.caveat;
                const point = () => (s.caveat ? setCaveat(s.caveat) : act.setPreview({ kind: 'reaction', reactionId: r.id, sourceId: s.id }));
                const away = () => {
                  setCaveat(null);
                  act.setPreview(null);
                };
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="src plate"
                    data-territory="arcane"
                    data-caveat={!!s.caveat}
                    aria-disabled={off}
                    aria-label={`${r.name} from ${s.label.toLowerCase()}: ${count} left${s.caveat ? `. ${s.caveat}` : ''}`}
                    onPointerEnter={point}
                    onPointerLeave={away}
                    onFocus={point}
                    onBlur={away}
                    onClick={() => {
                      if (off) return;
                      sfx('click');
                      act.setPreview(null);
                      if (o) {
                        act.resolveDefense(o.id, s.id, dmg);
                        if (o.outcome.kind === 'miss') clear();
                      } else act.castReaction(r.id, s.id);
                    }}
                  >
                    {s.caveat && <Icon name="bag" size={10} />}
                    {s.label}
                    {count <= 5 && !s.caveat ? (
                      <span className="src__pips">
                        {Array.from({ length: Math.max(count, Math.min(s.count, 5)) }, (_, i) => (
                          <i key={i} data-spent={i >= count} />
                        ))}
                      </span>
                    ) : (
                      <b>{count}</b>
                    )}
                  </button>
                );
              })
            ) : o && o.outcome.kind === 'take' ? (
              <Btn
                size="sm"
                tone="offence"
                disabled={spent}
                onClick={() => {
                  act.resolveDefense(o.id, undefined, dmg);
                  clear();
                }}
              >
                Take {o.outcome.amount}
              </Btn>
            ) : (
              <Btn
                size="sm"
                tone={territory ?? 'paper'}
                disabled={spent}
                onClick={() => {
                  act.castReaction(r.id);
                  useMoment.getState().show({ title: r.name, sub: plainLine(r.effect), territory: territory ?? 'defence', rollSeq: live.lastRoll?.seq ?? null });
                }}
              >
                Use
              </Btn>
            )}
          </span>
        </div>
        <p className="react__fx">
          {fx}
          {attack && <span className="react__avg">. Average {averageOf(attack.damage, attack.sneak && sa?.applies ? attack.sneak.dice : 0).toFixed(1)}.</span>}
          {canBest && bestRow?.id === r.id && (
            <span className="react__best">
              <Key>⇧Enter</Key>
            </span>
          )}
        </p>
      </li>
    );
  };

  return (
    <section className="defend" aria-label="Off your turn" data-territory="defence" data-verdict={def.verdict ?? 'none'}>
      <header className="defend__head">
        <span className="lab lab--plate" data-used={spent || undefined}>
          <TerritoryMark territory="defence" size={12} /> {spent ? 'Reaction used' : 'Off your turn'}
        </span>
        <label>
          <span className="cap">Attack</span>
          <input className="field" inputMode="numeric" placeholder="vs AC" aria-label="The attack roll against you" data-hotkey="d" value={attackRoll} onKeyDown={onFieldKey} onChange={(e) => setAttackRoll(e.target.value.replace(/\D/g, '').slice(0, 2))} />
          <Key>D</Key>
        </label>
        <label>
          <span className="cap">Damage</span>
          <input
            className="field"
            inputMode="numeric"
            placeholder="0"
            value={damage}
            onChange={(e) => setDamage(e.target.value.replace(/\D/g, '').slice(0, 3))}
            aria-label="The damage of the attack"
            onKeyDown={onFieldKey}
          />
        </label>
        <span className="defend__verdict" aria-live="polite">
          {/* one slot, one width: the armor class, or whether the typed roll hits it */}
          {def.verdict ? (
            <Stamp tone={def.verdict === 'hit' ? 'offence' : 'defence'} size="sm">
              <span className="sr-only">{def.verdict === 'hit' ? `Hits armor class ${ac}` : `Misses armor class ${ac}`}</span>
              <span aria-hidden="true">{def.verdict === 'hit' ? 'Hits' : 'Miss'}</span>
            </Stamp>
          ) : (
            <span className="defend__ac">AC {ac}</span>
          )}
        </span>
      </header>
      <ul className="reacts">{view.reactions.map(row)}</ul>
      <div className="defend__none" data-on={!!none}>
        <span className="react__name">No reaction</span>
        <span className="react__fx">{none ? `${none.note}.` : 'Type the damage, then Enter takes it in full.'}</span>
        <Btn size="sm" tone="offence" k="Enter" disabled={!none} onClick={takeNone}>
          Take {none && none.outcome.kind === 'take' ? none.outcome.amount : ''}
        </Btn>
      </div>
    </section>
  );
}

/** A reference row that rolls. The numeral stays in its ink; the dice mark carries advantage or disadvantage. */
function RollRow({ spec, name, sub, rank, warn }: { spec: RollSpec; name: string; sub?: string; rank?: 0 | 1 | 2; warn?: string }) {
  const { outlook, preview } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const warned = useRuleWarnings().some((x) => warn !== undefined && x.recordId === warn);
  const o = outlook(spec);
  const w = preview.outlook(spec);
  const shown = w ?? o;
  const row = (
    <button type="button" className="rr" data-mode={o.mode} data-would={w?.mode} data-roll={spec.id} aria-label={`${spec.label}, ${signed(spec.bonus)}, ${outlookWords(o)}`} onClick={(e) => roll(spec, e)} {...tip(`roll:${spec.id}`)}>
      {rank !== undefined && <i className="rank" data-rank={rank} />}
      <span className="rr__name">{name}</span>
      {sub && <span className="rr__key">{sub}</span>}
      <i className="lead" />
      <span className="rr__pool" data-mode={shown.mode} data-would={!!w}>
        {shown.mode !== 'normal' && <PoolMark pool={shown.pool} mode={shown.mode} size={11} />}
      </span>
      <span className="rr__val">{signed(spec.bonus)}</span>
    </button>
  );
  // a value that bends a rule carries its mark beside the row (the row itself still rolls)
  if (!warned || warn === undefined) return row;
  return (
    <span className="rr-warned">
      {row}
      <WarnMark match={warn} />
    </span>
  );
}

/** Senses that have an entry in the rules glossary, by the word the sheet prints. */
const SENSE_TERM: Record<string, string> = { blindsight: 'blind-fighting', darkvision: 'shadar-kai-race' };

/**
 * The reference. `foot` (default) keeps the items at hand and the index of features at its end;
 * the sheet turns it off where it prints those two under the stage instead (`ReferenceFoot`).
 */
export function Reference({ foot = true }: { foot?: boolean }) {
  const { view } = usePlay();
  const editAbilities = useEditing('abilities');
  const editSkills = useEditing('skills');
  const editProfs = useEditing('proficiencies');
  const v = view.vitals;
  const facts: [string, string, string?, string?][] = [
    ...v.passives.map((p): [string, string, undefined, string] => [`Passive ${p.label}`, String(p.value), undefined, `card:passive-${p.label.toLowerCase()}`]),
    ['Proficiency bonus', signed(v.proficiencyBonus), undefined, view.terms?.proficiencyBonus],
    // a sense's source is on its card; the line keeps to the sense and its range
    ...v.senses.map((s): [string, string, undefined, string?] => [s.name, s.range, undefined, SENSE_TERM[s.name.toLowerCase()]]),
    ['Spell save DC', String(v.spellSaveDc), undefined, view.terms?.spellSaveDc ?? 'card:spell-dc'],
    ['Spell attack', signed(v.spellAttack), undefined, view.terms?.spellAttack ?? 'card:spell-attack'],
  ];
  return (
    <>
      {/* the mount: always on the rail, between what he does off his turn and the reference */}
      <MountCard />
      <aside className="ref" aria-label="Reference" data-editing={editAbilities || editSkills || editProfs || undefined}>

        <section className="ref__sec" data-editing={editAbilities || undefined}>
          <h3 className="lab">
            Abilities <small>{editAbilities ? 'score · modifier · check · save' : 'score · check · save'}</small>
            <Pencil section="abilities" label="ability scores and saving throws" />
          </h3>
          {editAbilities ? (
            <AbilitiesEdit />
          ) : (
            <div className="abils">
              {view.abilities.map((a) => {
                const save = view.saves.find((s) => s.key === a.key);
                return (
                  <div key={a.key} className="abil">
                    <b className="abil__key">{a.term ? <Term k={a.term} quiet>{a.key}</Term> : a.key}</b>
                    <span className="abil__score">
                      {a.score}
                      <WarnMark match={a.key} />
                    </span>
                    <RollRow spec={a.roll} name="chk" />
                    {save && <RollRow spec={save.roll} name="sav" rank={save.proficient ? 1 : 0} warn={`save:${a.key}`} />}
                  </div>
                );
              })}
            </div>
          )}
          <p className="ref__notes">{view.saveNotes.join(' · ')}</p>
        </section>

        <section className="ref__sec">
          <h3 className="lab">Passive and senses</h3>
          <dl className="facts facts--2">
            {facts.map(([k, val, src, card]) => (
              <div key={k}>
                <dt>
                  {card ? (
                    <Term k={card} quiet>
                      {k}
                    </Term>
                  ) : (
                    k
                  )}{' '}
                  {src && <small>{src}</small>}
                </dt>
                <dd>{val}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="ref__sec" data-editing={editSkills || undefined}>
          <h3 className="lab">
            Skills and tools
            <small className="lab__legend">
              <span>
                <i className="rank" data-rank="1" /> proficient
              </span>
              <span>
                <i className="rank" data-rank="2" /> expertise
              </span>
            </small>
            <Pencil section="skills" label="skill and tool ranks" />
          </h3>
          {editSkills ? (
            <SkillsEdit />
          ) : (
            <div className="skills">
              {view.skills.map((s) => (
                <RollRow key={s.name} spec={s.roll} name={s.name} sub={s.ability} rank={s.rank} warn={`skill:${skillKeyFromName(s.name)}`} />
              ))}
              <span className="skills__sub">Tools</span>
              {view.tools.map((t) => (
                <RollRow key={t.id ?? t.name} spec={t.roll} name={t.name} sub={t.note} rank={t.rank ?? 1} warn={`tool:${t.id ?? t.name}`} />
              ))}
            </div>
          )}
        </section>

        <section className="ref__sec" data-editing={editProfs || undefined}>
          <h3 className="lab">
            <Term k="prof-lang" quiet>
              Languages and proficiencies
            </Term>
            <Pencil section="proficiencies" label="languages and proficiencies" />
          </h3>
          <Proficiencies editing={editProfs} />
        </section>

        {foot && (
          <>
            <ItemsAtHand />
            <FeatureIndex />
          </>
        )}
      </aside>
    </>
  );
}

/** The items he can use from where he stands: a row each, with the key that uses it. */
function ItemsAtHand() {
  const { view, live, act } = usePlay();
  const tip = useTip();
  const items = view.quickItemIds.map((id) => live.items.find((i) => i.id === id)).filter((i) => i !== undefined);
  return (
    <section className="ref__sec">
      <h3 className="lab">
        Items at hand
        <button type="button" className="lab__go" onClick={() => act.openPanel('inventory')}>
          All <Key>I</Key>
        </button>
      </h3>
      <ul className="qis">
        {items.map((it) => {
          const heal = it.use?.heal ? rangeOf(it.use.heal) : null;
          const territory = territoryOf(itemTags(it));
          return (
            <li key={it.id} className="qi" data-territory={territory ?? undefined} data-empty={it.qty === 0}>
              <button
                type="button"
                className="qi__main"
                onClick={() => {
                  act.selectItem(it.id);
                  act.openPanel('inventory');
                }}
                {...tip(`item:${it.id}`)}
              >
                <span className="qi__icon">
                  <ItemMark item={it} size={13} />
                </span>
                <span className="qi__name">{it.name}</span>
                <i className="lead" />
                <span className="qi__meta">
                  <span className="qi__where" data-at={it.where.at}>
                    {describeWhere(it, live.items)}
                  </span>
                  <span className="qi__qty">×{it.qty}</span>
                </span>
              </button>
              {it.use ? (
                <Btn
                  size="sm"
                  tone={territory ?? 'ink'}
                  disabled={it.qty === 0}
                  onPointerEnter={() => heal && it.qty > 0 && act.setPreview({ kind: 'heal', ...heal })}
                  onPointerLeave={() => heal && act.setPreview(null)}
                  onClick={() => {
                    act.setPreview(null);
                    act.useItem(it.id);
                  }}
                >
                  {it.use.label}
                </Btn>
              ) : (
                <span className="qi__none" />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The features as an index of names: what each does is on its card and in the Features panel. */
function FeatureIndex() {
  const { view, act } = usePlay();
  return (
    <section className="ref__sec">
      <h3 className="lab">
        Features
        <button type="button" className="lab__go" onClick={() => act.openPanel('features')}>
          All <Key>F</Key>
        </button>
      </h3>
      {/* an index of names in two columns: what each does is on its card (hover or press) and in
          the Features panel (F); the full list used to make the side column ~1,000 px taller */}
      <ul className="feats feats--index">
        {view.features.map((f, i) => (
          <li key={`${f.id ?? f.name}:${i}`} title={`${f.name} (${f.source}): ${plainLine(f.brief)}`}>
            {f.term ? <Term k={f.term} quiet>{f.name}</Term> : <b>{f.name}</b>}
            <small className="feats__src">{f.source}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The items at hand and the index of features as a foot under the stage. The sheet prints it there
 * in the bands where the bonus action cards and the pools stand in the side column (Sheet.tsx), so
 * the two columns stay about as long as each other.
 */
export function ReferenceFoot() {
  return (
    <aside className="ref ref--foot" aria-label="Items at hand and features">
      <ItemsAtHand />
      <FeatureIndex />
    </aside>
  );
}

/** The other sheets of the dossier, as tabs on the page edge. */
export function PanelTabs() {
  const { live, act } = usePlay();
  return (
    <nav className="ptabs" aria-label="Panels">
      {PANELS.map((p) => (
        <button key={p.id} type="button" aria-pressed={live.panel === p.id} onClick={() => act.togglePanel(p.id)}>
          <Key>{p.hotkey}</Key>
          <span>{p.name}</span>
        </button>
      ))}
    </nav>
  );
}
