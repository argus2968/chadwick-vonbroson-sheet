/**
 * The stage: what he does in a fight, at scale. Attacks are large panels standing on the blade
 * (the vermilion stem under the sun that carries every to-hit number); the fight states are a
 * rail of signal switches; bonus actions are pressable tiles; the pools are punch rows.
 * States and previews change ink, never layout; content (more attacks, pools, tiles) grows the zone.
 */
import { useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { CentreTab, StateGroup } from '../view/controller';
import type { AttackView, CheckCard, DamageType, KitLine, StateDef } from '../view/types';
import { Icon } from '../icons';
import { Mark, PoolMark } from '../seams/marks';
import { Btn, DamageLine, Key, LetteredPips, Pips, averageOf, poolWords, rangeOf, useRoll } from '../primitives/kit';
import { Term, useTip } from '../primitives/Tooltip';
import { sfx } from '../seams/sound';
import { fx } from '../seams/fx';
import { signed } from '../view/format';
import { TerritoryMark } from '../theme/TerritoryMark';
import { attackTags, bonusTags, territoryOf, territoryOfPool, territoryRank } from '../theme/territory';

const TABS: { id: CentreTab; name: string; hotkey: string }[] = [
  { id: 'combat', name: 'Combat', hotkey: '1' },
  { id: 'explore', name: 'Explore', hotkey: '2' },
  { id: 'social', name: 'Social', hotkey: '3' },
];

function HitPlate({ attack }: { attack: AttackView }) {
  const { outlook, preview } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const spec = attack.toHit;
  if (!spec)
    return (
      <div className="hit hit--save">
        <span className="hit__n">{attack.save?.dc}</span>
        <span className="hit__pool">
          <b>{attack.save?.ability} save</b>
        </span>
      </div>
    );
  const o = outlook(spec);
  const would = preview.outlook(spec);
  return (
    <button type="button" className="hit plate" data-mode={o.mode} data-roll={spec.id} aria-label={`Roll to hit with ${attackLabel(attack)}, ${signed(spec.bonus)}, ${poolWords(o)}`} onClick={(e) => roll(spec, e)} {...tip(`roll:${spec.id}`)}>
      <span className="hit__n">{signed(spec.bonus)}</span>
      <span className="hit__pool">
        <PoolMark pool={o.pool} mode={o.mode} size={15} />
        <b>{o.pool}d20</b>
      </span>
      {would && (
        <span className="hit__would" data-mode={would.mode}>
          <PoolMark pool={would.pool} mode={would.mode} size={12} />
          {would.pool}d20
        </span>
      )}
    </button>
  );
}

/** The attack's name for labels, with its mode ("Silvered Dagger, Thrown") when one weapon has a row per mode. */
const attackLabel = (a: AttackView): string => (a.modeLabel ? `${a.name}, ${a.modeLabel}` : a.name);

/** One attack: the to-hit plate on the blade, its marks, what it is and why, and the damage button. */
function AttackPanel({ attack }: { attack: AttackView }) {
  const { act, live, outlook, sneak, preview } = usePlay();
  const tip = useTip();
  const o = attack.toHit ? outlook(attack.toHit) : null;
  const would = attack.toHit ? preview.outlook(attack.toHit) : null;
  const sa = sneak(attack);
  const saWould = preview.sneak(attack);
  const avg = averageOf(attack.damage, attack.sneak && sa?.applies ? attack.sneak.dice : 0);
  const types = [...new Set(attack.damage.terms.map((t) => t.type).filter((t): t is DamageType => !!t))];
  // after this attack's roll to hit, Enter rolls this damage
  const next = live.lastRoll?.kind === 'd20' && live.lastRoll.spec.attack?.id === attack.id;
  return (
    <li className="atk" data-territory={territoryOf(attackTags(attack), 'offence')} data-mode={o?.mode ?? 'none'} data-would={would?.mode} data-next={next}>
      <HitPlate attack={attack} />
      <div className="atk__tile" aria-hidden="true">
        <Mark group="damage" id={types[0]} size={64} tone="spot" className="atk__m1" />
        {types[1] && (
          <span className="atk__m2">
            <Mark group="damage" id={types[1]} size={24} />
          </span>
        )}
      </div>
      <div className="atk__body">
        <div className="atk__l1">
          <h3 className="atk__name" data-text={attack.name}>
            {attack.term ? (
              <Term k={attack.term} quiet>
                {attack.name}
              </Term>
            ) : (
              attack.name
            )}
          </h3>
          <span className="atk__weapon">{attack.weapon}</span>
        </div>
        <p className="atk__l2">
          <span className="atk__range">
            <Mark group="delivery" id={attack.delivery} size={14} />
            {attack.school && <Mark group="school" id={attack.school} size={14} />}
            {attack.range}
          </span>
          {o && (
            <span className="atk__pool" data-mode={o.mode}>
              {poolWords(o)}
            </span>
          )}
          {attack.save && (
            <span className="atk__pool">
              {attack.save.ability} save DC {attack.save.dc}
            </span>
          )}
          {sa && (
            <span className="atk__sneak" data-on={sa.applies}>
              {sa.reason}
            </span>
          )}
        </p>
        <p className="atk__l3">
          {attack.save && <span>{attack.save.effect}</span>}
          {attack.where && (
            <span className="atk__where">
              <Icon name="bag" size={10} /> {attack.where}: 1 action to draw.
            </span>
          )}
          {attack.notes.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </p>
        {/* what pointing at a switch would change: laid over the row's corner, so a preview never moves a box */}
        {(would || saWould) && (
          <p className="atk__woulds">
            {would && <span className="atk__would">If set: {poolWords(would)}</span>}
            {saWould && <span className="atk__would">If set: {saWould.reason}</span>}
          </p>
        )}
      </div>
      <div className="atk__dmg">
        <button type="button" className="dmgbtn plate" onClick={() => act.rollDamage(attack.id)} aria-label={`Roll damage for ${attackLabel(attack)}, average ${avg.toFixed(1)}`} {...tip(`card:attack-damage-${attack.id}`)}>
          <DamageLine spec={attack.damage} sneak={attack.sneak && sa ? { dice: attack.sneak.dice, applies: sa.applies } : undefined} />
          <span className="dmgbtn__foot">
            <b>Damage</b>
            <span>avg {avg.toFixed(1)}</span>
            {next && <Key>Enter</Key>}
          </span>
        </button>
        {attack.riders?.map((r) => (
          <button key={r.id} type="button" className="rider" onClick={() => act.rollRider(attack.id, r.id)} aria-label={`${r.label}: roll`}>
            <span>{r.label}</span>
            <DamageLine spec={r.damage} compact />
          </button>
        ))}
      </div>
    </li>
  );
}

function Check({ card }: { card: CheckCard }) {
  const { outlook, preview } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const o = outlook(card.roll);
  const would = preview.outlook(card.roll);
  return (
    <li className="chk" data-mode={o.mode}>
      <button type="button" className="hit plate" data-mode={o.mode} data-roll={card.roll.id} aria-label={`${card.name}, ${signed(card.roll.bonus)}, ${poolWords(o)}`} onClick={(e) => roll(card.roll, e)} {...tip(`roll:${card.roll.id}`)}>
        <span className="hit__n">{signed(card.roll.bonus)}</span>
        <span className="hit__pool">
          <PoolMark pool={o.pool} mode={o.mode} size={15} />
          <b>{o.pool}d20</b>
        </span>
        {would && (
          <span className="hit__would" data-mode={would.mode}>
            <PoolMark pool={would.pool} mode={would.mode} size={12} />
            {would.pool}d20
          </span>
        )}
      </button>
      <div className="chk__body">
        <h3 className="atk__name">
          {card.name}
          <i className="rank" data-rank={card.rank} />
          <small>{card.ability}</small>
        </h3>
        <p className="atk__l2">
          <span className="atk__pool" data-mode={o.mode}>
            {poolWords(o)}
          </span>
        </p>
        <p className="atk__l3">{card.use}</p>
      </div>
    </li>
  );
}

function Kit({ lines }: { lines: KitLine[] }) {
  const { act, live } = usePlay();
  return (
    <ul className="kit">
      {lines.map((k) => {
        const item = k.itemId ? live.items.find((i) => i.id === k.itemId) : undefined;
        return (
          <li key={k.name}>
            <button
              type="button"
              className="kit__row"
              onClick={() => {
                if (!item) return;
                act.selectItem(item.id);
                act.openPanel('inventory');
              }}
            >
              <b>{k.term ? <Term k={k.term} quiet>{k.name}</Term> : k.name}</b>
              <span>{k.detail}</span>
              {k.where && (
                <em>
                  <Icon name="bag" size={10} /> {k.where}: 1 action
                </em>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Explore() {
  const { view, live, act } = usePlay();
  const ex = view.explore;
  const on = live.concentration === ex.guidance.id;
  return (
    <div className="scene">
      <ul className="chks">
        {ex.checks.map((c) => (
          <Check key={c.name} card={c} />
        ))}
      </ul>
      <div className="scene__cols">
        <section>
          <h4 className="lab">Gear</h4>
          <Kit lines={ex.kit} />
        </section>
        <section>
          <h4 className="lab">Cantrip</h4>
          <div className="cast" data-territory="arcane" data-on={on}>
            <Mark group="school" id="divination" size={22} />
            <p>
              <b>{ex.guidance.name}</b>
              {ex.guidance.effect}
            </p>
            <Btn tone="arcane" size="sm" aria-pressed={on} onClick={() => act.setConcentration(on ? null : ex.guidance.id)}>
              {on ? 'Concentrating' : 'Cast'}
            </Btn>
          </div>
          <h4 className="lab">Movement</h4>
          <dl className="facts">
            {view.vitals.moveModes.map((m) => (
              <div key={m.id} data-on={live.moveMode === m.id}>
                <dt>
                  <Mark group="move" id={m.type} size={11} /> {m.name} <small>{m.note}</small>
                </dt>
                <dd>{m.speed}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

function Social() {
  const { view } = usePlay();
  const so = view.social;
  return (
    <div className="scene">
      <ul className="chks">
        {so.checks.map((c) => (
          <Check key={c.name} card={c} />
        ))}
        <li className="chk chk--role">
          <div className="chk__body">
            <h3 className="atk__name">{so.role.title}</h3>
            <p className="atk__l3">{so.role.place}</p>
            <p className="atk__l3">
              <b>Languages</b> {so.languages.join(' · ')}
            </p>
          </div>
        </li>
      </ul>
      <div className="scene__cols">
        <section>
          <h4 className="lab">Disguise and papers</h4>
          <Kit lines={so.kit} />
        </section>
        <section>
          <h4 className="lab">Character</h4>
          <dl className="traits">
            {so.traits.map((t) => (
              <div key={t.label}>
                <dt>{t.label}</dt>
                <dd>{t.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

/**
 * The fight states, as a rail of signal switches in three groups: yours (ochre key), the target's
 * (vermilion key) and the conditions below. The states used in most fights lead, at twice the size.
 */
function Rail() {
  const { view, live, act } = usePlay();
  const tip = useTip();
  // the switch just thrown shows the fact, not the preview of throwing it back
  const [just, setJust] = useState<string | null>(null);
  const cell = (group: StateGroup, d: StateDef, kind: 'lead' | 'minor' | 'cond', first = false) => {
    const on = live[group].includes(d.id);
    const t = tip(`state:${d.id}`);
    const point = () => just !== d.id && act.setPreview({ kind: 'state', group, id: d.id });
    return (
      <button
        key={d.id}
        type="button"
        className={`sw sw--${kind}`}
        data-valence={d.valence ?? 'none'}
        data-first-condition={first || undefined}
        aria-pressed={on}
        aria-label={`${d.name}: ${on ? 'on' : 'off'}`}
        onClick={(e) => {
          fx.play(group === 'conditions' ? (on ? 'condition-off' : 'condition-on') : on ? 'disarm' : 'arm', { at: e.currentTarget, valence: d.valence, ...(group === 'conditions' ? { condition: d.tag } : {}) });
          setJust(d.id);
          act.setPreview(null);
          act.toggleState(group, d.id);
        }}
        onPointerEnter={(e) => {
          point();
          t?.onPointerEnter(e);
        }}
        onPointerLeave={(e) => {
          setJust(null);
          act.setPreview(null);
          t?.onPointerLeave(e);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) point();
          t?.onFocus(e);
        }}
        onBlur={() => {
          act.setPreview(null);
          t?.onBlur();
        }}
      >
        <span className="sw__knob">
          <Mark group={group === 'conditions' ? 'condition' : 'situation'} id={d.tag} size={kind === 'lead' ? 34 : kind === 'cond' ? 17 : 19} />
        </span>
        <span className="sw__label">{d.short ?? d.name}</span>
      </button>
    );
  };
  const arm = (pressed: boolean, name: string, mark: string, valence: 'favour' | 'harm', press: () => void) => (
    <button
      type="button"
      className="sw sw--lead sw--arm"
      data-valence={valence}
      aria-pressed={pressed}
      aria-label={`${name}: ${pressed ? 'on' : 'off'}`}
      onClick={(e) => {
        fx.play(pressed ? 'disarm' : 'arm', { at: e.currentTarget, valence });
        press();
      }}
    >
      <span className="sw__knob">
        <Mark group="situation" id={mark} size={34} />
      </span>
      <span className="sw__label">{name}</span>
    </button>
  );
  // arrow keys walk the rail by position, so the three groups behave as one field
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === 'ArrowRight' ? [1, 0] : e.key === 'ArrowLeft' ? [-1, 0] : e.key === 'ArrowDown' ? [0, 1] : e.key === 'ArrowUp' ? [0, -1] : null;
    const from = document.activeElement as HTMLElement | null;
    if (!dir || !from?.classList.contains('sw')) return;
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let bestD = Infinity;
    for (const el of e.currentTarget.querySelectorAll<HTMLElement>('button.sw')) {
      if (el === from) continue;
      const b = el.getBoundingClientRect();
      const dx = b.x + b.width / 2 - (a.x + a.width / 2);
      const dy = b.y + b.height / 2 - (a.y + a.height / 2);
      const along = dx * (dir[0] ?? 0) + dy * (dir[1] ?? 0);
      const across = Math.abs(dx * (dir[1] ?? 0)) + Math.abs(dy * (dir[0] ?? 0));
      if (along < 6) continue;
      const dist = along + across * 3;
      if (dist < bestD) {
        bestD = dist;
        best = el;
      }
    }
    if (!best) return;
    e.preventDefault();
    best.focus();
  };
  const self = view.states.self;
  const target = view.states.target;
  return (
    <div className="rail" role="group" aria-label="Fight states" onKeyDown={onKey}>
      <i className="rail__slab" aria-hidden="true" />
      <div className="rail__grp rail__grp--you">
        <span className="rail__tab">You</span>
        <div className="rail__lead">{self.filter((d) => d.lead).map((d) => cell('states', d, 'lead'))}</div>
        <div className="rail__minor">
          {self.filter((d) => !d.lead).map((d) => cell('states', d, 'minor'))}
          <div className="sw sw--minor sw--exh" data-on={live.exhaustion > 0}>
            <span className="sw__knob">
              <Mark group="condition" id="exhaustion" size={13} />
            </span>
            <span className="sw__label">Exhaustion</span>
            <button type="button" aria-label="Lower exhaustion" disabled={live.exhaustion === 0} onClick={() => act.setExhaustion(live.exhaustion - 1)}>
              −
            </button>
            <b>{live.exhaustion}</b>
            <button type="button" aria-label="Raise exhaustion" disabled={live.exhaustion === 6} onClick={() => act.setExhaustion(live.exhaustion + 1)}>
              +
            </button>
          </div>
        </div>
      </div>
      <div className="rail__grp rail__grp--target">
        <span className="rail__tab">Target</span>
        <div className="rail__lead">{target.filter((d) => d.lead).map((d) => cell('targetStates', d, 'lead'))}</div>
        <div className="rail__minor">{target.filter((d) => !d.lead).map((d) => cell('targetStates', d, 'minor'))}</div>
        <div className="rail__lead rail__lead--arms">
          {arm(live.rollMode === 'dis', 'Disadvantage', 'disadvantage', 'harm', () => act.setRollMode(live.rollMode === 'dis' ? 'normal' : 'dis'))}
          {arm(live.rollMode === 'adv', 'Advantage', 'advantage', 'favour', () => act.setRollMode(live.rollMode === 'adv' ? 'normal' : 'adv'))}
          {arm(live.inspiration, 'Inspiration', 'inspiration', 'favour', act.toggleInspiration)}
        </div>
      </div>
      <div className="rail__cond">
        <span className="rail__ctab">
          Conditions <Key>K</Key>
        </span>
        {view.states.conditions.map((d, i) => cell('conditions', d, 'cond', i === 0))}
      </div>
    </div>
  );
}

function BonusTiles() {
  const { view, live, act } = usePlay();
  return (
    <ul className="bonus" aria-label="Bonus actions">
      {view.bonusActions.map((b) => {
        const pool = b.poolId ? view.pools.find((p) => p.id === b.poolId) : undefined;
        const left = pool ? (live.pools[pool.id] ?? 0) : null;
        const heal = b.heal ? rangeOf(b.heal) : null;
        // what the action does decides its ink; its cost (a bonus action) is the mark on its sigil
        const territory = territoryOf(bonusTags(b));
        const use = () => {
          sfx('click');
          act.setPreview(null);
          act.useBonusAction(b.id);
        };
        return (
          <li key={b.id} className="tile" data-territory={territory ?? undefined} data-spent={left === 0} data-used={live.economy.bonus} data-options={!!b.options}>
            {!b.options && (
              <button
                type="button"
                className="tile__press"
                disabled={left === 0}
                aria-label={`${b.name}: ${b.heal ? 'roll' : 'use'}`}
                onClick={use}
                onPointerEnter={() => heal && left !== 0 && act.setPreview({ kind: 'heal', ...heal })}
                onPointerLeave={() => heal && act.setPreview(null)}
              />
            )}
            <TerritoryMark territory={territory} size={15} className="tile__tmark" />
            <div className="tile__head">
              <Mark group="action" id="bonus" size={15} />
              <h4>{b.term ? <Term k={b.term} quiet>{b.name}</Term> : b.name}</h4>
            </div>
            <p className="tile__fx">{b.effect}</p>
            <div className="tile__act">
              {b.options ? (
                b.options.map((o) => (
                  <Btn key={o} tone="tempo" size="sm" onClick={() => act.useBonusAction(b.id, o)}>
                    {o}
                  </Btn>
                ))
              ) : (
                <span className="tile__go">{left === 0 ? 'Spent' : b.heal ? 'Press to roll' : 'Press to use'}</span>
              )}
              {pool && left !== null && <Pips name={pool.name} max={pool.max} value={left} territory={territory} onChange={(v) => act.setPool(pool.id, v)} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const RECHARGE: Record<string, string> = { 'short rest': 'Short rest', 'long rest': 'Long rest', dawn: 'Dawn', sunset: 'Sunset', manual: 'Recast' };

/** Every pool of uses as a punch row, and hit dice as tear-off stubs. */
function Pools() {
  const { view, live, act, preview } = usePlay();
  // a stable sort: pools keep the character's order inside each territory
  const pools = view.pools.map((p) => ({ p, territory: territoryOfPool(p, view) })).sort((a, b) => territoryRank(a.territory) - territoryRank(b.territory));
  return (
    <section className="pools" aria-label="Resources">
      {pools.map(({ p, territory }, i) => {
        const pv = preview.spend?.poolId === p.id ? preview.spend.index : null;
        return (
          <div key={p.id} className="pool" data-territory={territory ?? undefined} data-first={territory !== pools[i - 1]?.territory || undefined}>
            <div className="pool__name">
              <TerritoryMark territory={territory} size={10} />
              {p.term ? <Term k={p.term} quiet>{p.name}</Term> : p.name}
            </div>
            {p.pips ? (
              <LetteredPips name={p.name} pips={p.pips} stored={live.ringStored} territory={territory} preview={pv} onToggle={act.setRingStored} />
            ) : (
              <Pips name={p.name} max={p.max} value={live.pools[p.id] ?? 0} territory={territory} preview={pv} onChange={(v) => act.setPool(p.id, v)} />
            )}
            <div className="pool__re">{RECHARGE[p.recharge]}</div>
          </div>
        );
      })}
      <div className="pool pool--hd" data-territory="heal" data-first="true">
        <div className="pool__name">
          <TerritoryMark territory="heal" size={10} />
          Hit dice
        </div>
        <div className="stubs">
          {view.hitDice.map((h) => {
            const left = live.hitDice[h.die] ?? 0;
            return Array.from({ length: h.max }, (_, i) => (
              <button
                key={`${h.die}${i}`}
                type="button"
                className="stub"
                data-torn={i >= left}
                aria-label={i >= left ? `Restore a ${h.die} (${h.source})` : `Roll a ${h.die} hit die (${h.source}) and heal. Shift: only mark it spent.`}
                onClick={(e) => {
                  sfx('click');
                  if (i >= left) act.setHitDie(h.die, left + 1);
                  else if (e.shiftKey) act.setHitDie(h.die, left - 1);
                  else act.rollHitDie(h.die);
                }}
              >
                {h.die}
              </button>
            ));
          })}
        </div>
        <div className="pool__re">Press rolls and heals · Shift marks</div>
      </div>
    </section>
  );
}

/** What is on the clipboard for the DM, and the last changes. */
function Foot() {
  const { live, dmText } = usePlay();
  const copied = live.lastRoll !== null && live.copiedSeq === live.lastRoll.seq;
  return (
    <footer className="foot">
      <div className="foot__dm" data-copied={copied}>
        <span className="lab">
          For the DM <Key>M</Key>
          {copied && <b>on the clipboard</b>}
        </span>
        <pre>{dmText || 'Nothing rolled yet.'}</pre>
      </div>
      <ol className="foot__log" aria-label="Log">
        {live.log.length === 0 && <li>Rolls, damage and changes are listed here.</li>}
        {live.log.slice(0, 4).map((l) => (
          <li key={l.seq} data-tone={l.tone}>
            {l.text}
          </li>
        ))}
      </ol>
    </footer>
  );
}

/** The scene tabs: they stand at the end of the outcome strip, where the stage begins. */
export function SceneTabs() {
  const { live, act } = usePlay();
  return (
    <div className="tabs" role="tablist" aria-label="Scene">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={live.tab === t.id}
          className="tab"
          onClick={() => {
            sfx('click');
            act.setTab(t.id);
          }}
        >
          <Key>{t.hotkey}</Key>
          {t.name}
        </button>
      ))}
    </div>
  );
}

/**
 * The stage zone, top to bottom: the blade with the attacks (or the Explore / Social page), the
 * rail of fight states, bonus actions, pools, and the line for the DM. Every list grows with its
 * content. The first child of `.combat` may be a bar of roll controls (`.combat__bar`): the grid
 * gives it a full-width row between the "To hit" neck and the first attack.
 */
export function Stage() {
  const { view, live, outlook } = usePlay();
  const firstHit = view.attacks.find((a) => a.toHit)?.toHit;
  const o = firstHit ? outlook(firstHit) : null;
  return (
    <main className="stage" aria-label="Stage">
      <i className="stage__alarm" aria-hidden="true" />
      <div className="combat">
        <i className="blade" aria-hidden="true" />
        <div className="neck" data-mode={o?.mode ?? 'normal'}>
          <span className="cap">To hit</span>
          {o && (
            <span className="neck__pool">
              <PoolMark pool={o.pool} mode={o.mode} size={18} />
              {o.mode === 'adv' ? 'Advantage' : o.mode === 'dis' ? 'Disadvantage' : 'Straight roll'}
            </span>
          )}
        </div>
        <div className="swap">
          <AnimatePresence initial={false}>
            <motion.div key={live.tab} className="swap__page" role="tabpanel" initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} exit={{ clipPath: 'inset(0 0 0 100%)', transition: { duration: 0.09 } }} transition={{ duration: 0.14, ease: [0.2, 0.8, 0.2, 1] }}>
              {live.tab === 'combat' && (
                <ul className="atks">
                  {view.attacks
                    .filter((a) => a.cost === 'action')
                    .map((a) => (
                      <AttackPanel key={a.id} attack={a} />
                    ))}
                </ul>
              )}
              {live.tab === 'explore' && <Explore />}
              {live.tab === 'social' && <Social />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <Rail />
      <BonusTiles />
      <Pools />
      <Foot />
    </main>
  );
}
