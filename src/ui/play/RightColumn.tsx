import { useState } from 'react';
import { usePlay } from '../view/PlayContext';
import type { DefenseOption } from '../view/controller';
import type { ReactionView } from '../view/types';
import { Icon } from '../icons';
import { Button } from '../primitives/Button';
import { DamageLine } from '../primitives/Dice';
import { ItemMark } from '../primitives/ItemCard';
import { Section } from '../primitives/Section';
import { Stamp } from '../primitives/Stamp';
import { Term } from '../primitives/Tooltip';
import { describeWhere } from '../session/session';
import { RollDisc } from './RollDisc';

/**
 * Off your turn: type what the DM rolled, and every reaction shows what it would do and what it
 * costs before you commit. With nothing typed it is the list of reactions and their sources.
 */
function OffTurn() {
  const { view, live, act, ac, defense, sourceCount } = usePlay();
  const [attackRoll, setAttackRoll] = useState('');
  const [damage, setDamage] = useState('');
  const roll = attackRoll === '' ? null : Number(attackRoll);
  const dmg = damage === '' ? null : Number(damage);
  const def = defense(roll, dmg);
  const option = (id: string): DefenseOption | undefined => def.options.find((o) => o.id === id);
  const none = option('none');
  const clear = () => {
    setAttackRoll('');
    setDamage('');
    act.setPreview(null);
  };

  const outcome = (o: DefenseOption | undefined) =>
    o && o.outcome.kind !== 'take' ? (
      <span className="react__out" data-kind={o.outcome.kind}>
        {o.note}: {o.outcome.kind === 'miss' ? 'the attack misses' : 'it still hits'}
      </span>
    ) : null;

  const row = (r: ReactionView) => {
    const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
    const o = option(r.id);
    const spent = live.economy.reaction;
    return (
      <li key={r.id} className="react" data-best={o?.best}>
        <span className="react__name">
          {r.term ? (
            <Term k={r.term} quiet>
              {r.name}
            </Term>
          ) : (
            r.name
          )}
        </span>
        <div className="react__act">
          {attack?.toHit ? (
            <>
              <button type="button" className="atk__dmg" onClick={() => act.rollDamage(attack.id)} aria-label={`Roll damage for ${attack.name}`}>
                <DamageLine spec={attack.damage} />
              </button>
              <RollDisc spec={attack.toHit} label={`Roll to hit with ${attack.name}`} size="sm" />
            </>
          ) : r.sources ? (
            r.sources.map((s) => {
              const count = sourceCount(r.id, s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className="src"
                  data-caveat={!!s.caveat}
                  disabled={count === 0 || spent || !!s.caveat}
                  aria-label={`${r.name} from ${s.label.toLowerCase()}: ${count} left`}
                  title={s.caveat ?? `Cast ${r.name} from ${s.label.toLowerCase()}`}
                  onPointerEnter={() => !s.caveat && act.setPreview({ kind: 'reaction', reactionId: r.id, sourceId: s.id })}
                  onPointerLeave={() => act.setPreview(null)}
                  onFocus={() => !s.caveat && act.setPreview({ kind: 'reaction', reactionId: r.id, sourceId: s.id })}
                  onBlur={() => act.setPreview(null)}
                  onClick={() => {
                    act.setPreview(null);
                    if (o) {
                      act.resolveDefense(o.id, s.id, dmg);
                      if (o.outcome.kind === 'miss') clear();
                    } else act.castReaction(r.id, s.id);
                  }}
                >
                  {s.caveat && <Icon name="bag" size={12} />}
                  <span className="src__label">{s.label}</span>
                  {count <= 5 && !s.caveat ? (
                    <span className="src__pips">
                      {Array.from({ length: s.count > 5 ? count : s.count }, (_, i) => (
                        <i key={i} data-spent={i >= count} />
                      ))}
                    </span>
                  ) : (
                    <span className="src__n">{count}</span>
                  )}
                </button>
              );
            })
          ) : o && o.outcome.kind === 'take' ? (
            <Button
              size="sm"
              tone="danger"
              disabled={spent}
              onClick={() => {
                act.resolveDefense(o.id, undefined, dmg);
                clear();
              }}
            >
              Take <b>{o.outcome.amount}</b>
            </Button>
          ) : (
            <Button size="sm" disabled={spent} onClick={() => act.castReaction(r.id)}>
              Use
            </Button>
          )}
        </div>
        {outcome(o) ?? <span className="react__effect">{r.effect}</span>}
      </li>
    );
  };

  return (
    <Section label="Off your turn" shape="reaction" meta={live.economy.reaction ? 'Reaction used' : live.resistAll ? 'Resistance to all damage' : undefined} className="offturn">
      <div className="defend">
        <label>
          <span className="caps">
            Attack roll <kbd>D</kbd>
          </span>
          <input className="field" inputMode="numeric" placeholder="vs AC" data-hotkey="d" value={attackRoll} onChange={(e) => setAttackRoll(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        </label>
        <label>
          <span className="caps">Damage</span>
          <input className="field" inputMode="numeric" placeholder="0" value={damage} onChange={(e) => setDamage(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </label>
        <div className="defend__verdict" aria-live="polite">
          {def.verdict ? (
            <Stamp tone={def.verdict === 'hit' ? 'danger' : 'buff'} size="sm">
              {def.verdict === 'hit' ? `Hits AC ${ac}` : `Misses AC ${ac}`}
            </Stamp>
          ) : (
            <span className="defend__hint">AC {ac}</span>
          )}
        </div>
      </div>
      <ul className="reacts">
        {view.reactions.map(row)}
        {none && none.outcome.kind === 'take' && (
          <li className="react react--none">
            <span className="react__name">No reaction</span>
            <div className="react__act">
              <Button
                size="sm"
                tone="danger"
                onClick={() => {
                  act.resolveDefense('none', undefined, dmg);
                  clear();
                }}
              >
                Take <b>{none.outcome.amount}</b>
              </Button>
            </div>
            <span className="react__effect">{none.note}</span>
          </li>
        )}
      </ul>
    </Section>
  );
}

/** The few items reached for in play. They stay here in every tab. */
function QuickItems() {
  const { view, live, act } = usePlay();
  const items = view.quickItemIds.map((id) => live.items.find((i) => i.id === id)).filter((i) => i !== undefined);
  return (
    <Section label="Items at hand" meta={<button type="button" className="tool" onClick={() => act.openPanel('inventory')}>All <kbd>I</kbd></button>}>
      <ul className="quick">
        {items.map((it) => {
          const heal = it.use?.heal ? { min: it.use.heal.terms.reduce((s, t) => s + t.count, 0) + it.use.heal.flat, max: it.use.heal.terms.reduce((s, t) => s + t.count * t.sides, 0) + it.use.heal.flat } : null;
          return (
            <li key={it.id} className="quick__row" data-empty={it.qty === 0}>
              <button
                type="button"
                className="quick__main"
                title={it.summary}
                onClick={() => {
                  act.selectItem(it.id);
                  act.openPanel('inventory');
                }}
              >
                <span className="quick__icon">
                  <ItemMark item={it} size={15} />
                </span>
                <span className="quick__name">{it.name}</span>
                <i className="lead" />
                <span className="quick__where" data-at={it.where.at}>
                  {describeWhere(it, live.items)}
                </span>
                <span className="quick__qty">{it.qty}</span>
              </button>
              {it.use && (
                <Button
                  size="sm"
                  tone="good"
                  disabled={it.qty === 0}
                  onPointerEnter={() => heal && it.qty > 0 && act.setPreview({ kind: 'heal', ...heal })}
                  onPointerLeave={() => heal && act.setPreview(null)}
                  onClick={() => {
                    act.setPreview(null);
                    act.useItem(it.id);
                  }}
                >
                  {it.use.label}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Key features as an index: a name and a few words. The rule card holds the rest. */
function Features() {
  const { view, act } = usePlay();
  return (
    <Section label="Features" meta={<button type="button" className="tool" onClick={() => act.openPanel('features')}>All <kbd>F</kbd></button>}>
      <dl className="lrows feats">
        {view.features.map((f) => (
          <div key={f.name} className="lrow" title={f.source}>
            <dt>
              {f.term ? (
                <Term k={f.term} quiet>
                  {f.name}
                </Term>
              ) : (
                f.name
              )}
            </dt>
            <i className="lead" />
            <dd>{f.brief}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function Log() {
  const { live, act, dmText } = usePlay();
  const [done, setDone] = useState(false);
  return (
    <Section
      label="Log"
      meta={
        <button
          type="button"
          className="tool"
          disabled={!dmText}
          onClick={async () => {
            setDone(await act.copyLastRoll());
            window.setTimeout(() => setDone(false), 1400);
          }}
        >
          <Icon name={done ? 'check' : 'copy'} size={11} />
          {done ? 'Copied' : 'Copy for DM'} <kbd>M</kbd>
        </button>
      }
      className="logsec"
    >
      {live.log.length === 0 ? (
        <p className="log__empty">Rolls, damage and changes are listed here.</p>
      ) : (
        <ol className="log" data-flight-target="log">
          {live.log.slice(0, 9).map((l) => (
            <li key={l.seq} data-tone={l.tone}>
              {l.text}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

export function RightColumn() {
  return (
    <aside className="col col--right" aria-label="Reactions, items, features and log">
      <OffTurn />
      <QuickItems />
      <Features />
      <Log />
    </aside>
  );
}
