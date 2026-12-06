import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { CentreTab, RollMode, RollOutlook, StateGroup } from '../view/controller';
import type { AttackView, CheckCard, KitLine, StateDef } from '../view/types';
import { Icon } from '../icons';
import { Button } from '../primitives/Button';
import { DamageLine, Pool, averageOf } from '../primitives/Dice';
import { Pips } from '../primitives/Pips';
import { Section } from '../primitives/Section';
import { Tabs } from '../primitives/Tabs';
import { Term } from '../primitives/Tooltip';
import { signed } from '../session/dice';
import { RollDisc } from './RollDisc';

const TABS: { id: CentreTab; name: string; hotkey: string }[] = [
  { id: 'combat', name: 'Combat', hotkey: '1' },
  { id: 'explore', name: 'Explore', hotkey: '2' },
  { id: 'social', name: 'Social', hotkey: '3' },
];
const ORDER: Record<CentreTab, number> = { combat: 0, explore: 1, social: 2 };

const MODES: { id: RollMode; name: string; tone?: 'danger' | 'buff'; outlook: RollOutlook }[] = [
  { id: 'dis', name: 'Disadvantage', tone: 'danger', outlook: { pool: 2, mode: 'dis', adv: [], dis: ['set manually'], canceled: false } },
  { id: 'normal', name: 'Normal', outlook: { pool: 1, mode: 'normal', adv: [], dis: [], canceled: false } },
  { id: 'adv', name: 'Advantage', tone: 'buff', outlook: { pool: 2, mode: 'adv', adv: ['set manually'], dis: [], canceled: false } },
];

/** What the dice will be and why, in a few words, before the roll is made. */
function poolWords(o: RollOutlook): string {
  if (o.canceled) return '1d20: advantage and disadvantage cancel';
  if (o.mode === 'adv') return `${o.pool}d20, keep highest: ${o.adv.join(', ')}`;
  if (o.mode === 'dis') return `2d20, keep lowest: ${o.dis.join(', ')}`;
  return '1d20';
}

/** One attack as a timetable row: to-hit and dice, name, damage with every rider, and the reasons. */
export function AttackRow({ attack }: { attack: AttackView }) {
  const { act, outlook, sneak, preview } = usePlay();
  const o = attack.toHit ? outlook(attack.toHit) : null;
  const would = attack.toHit ? preview.outlook(attack.toHit) : null;
  const sa = preview.sneak(attack) ?? sneak(attack);
  const avg = averageOf(attack.damage, attack.sneak && sa?.applies ? attack.sneak.dice : 0);
  const shown = would ?? o;
  return (
    <li className="atk" data-band={shown && shown.mode !== 'normal' ? shown.mode : undefined} data-would={would ? 'true' : undefined}>
      {attack.toHit ? (
        <RollDisc spec={attack.toHit} label={`Roll to hit with ${attack.name}`} />
      ) : (
        <div className="disc disc--static" title={attack.save?.effect}>
          <span className="disc__num">{attack.save?.dc}</span>
          <span className="disc__cap">{attack.save?.ability} save</span>
        </div>
      )}
      <div className="atk__main">
        <div className="atk__l1">
          <span className="atk__name">
            {attack.term ? (
              <Term k={attack.term} quiet>
                {attack.name}
              </Term>
            ) : (
              attack.name
            )}
          </span>
          <span className="atk__weapon">{attack.weapon}</span>
          <span className="atk__grow" />
          <button type="button" className="atk__dmg" onClick={() => act.rollDamage(attack.id)} aria-label={`Roll damage for ${attack.name}`} title={`Roll damage. Average ${avg.toFixed(1)}`}>
            <DamageLine spec={attack.damage} sneak={attack.sneak && sa ? { dice: attack.sneak.dice, applies: sa.applies } : undefined} />
          </button>
        </div>
        <div className="atk__l2">
          <span className="atk__range">{attack.range}</span>
          {shown && (
            <span className="atk__pool" data-mode={shown.mode}>
              {poolWords(shown)}
            </span>
          )}
          {attack.save && <span className="atk__pool">{attack.save.effect}</span>}
          {sa && (
            <span className="atk__sneak" data-on={sa.applies}>
              {sa.reason}
            </span>
          )}
          <span className="atk__grow" />
          <span className="atk__avg">avg {avg.toFixed(1)}</span>
        </div>
        {(attack.riders?.length || attack.notes.length > 0 || attack.where) && (
          <div className="atk__l3">
            {attack.where && (
              <span className="atk__where">
                <Icon name="bag" size={11} />
                {attack.where}: 1 action to draw
              </span>
            )}
            {attack.notes.map((n) => (
              <span key={n}>{n}</span>
            ))}
            {attack.riders?.map((r) => (
              <button key={r.id} type="button" className="atk__rider" onClick={() => act.rollRider(attack.id, r.id)} aria-label={`${r.label}: roll`}>
                <span>{r.label}</span>
                <DamageLine spec={r.damage} />
              </button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** The states that change a fight, one press each: yours on the top rows, the target's below. */
function Situation() {
  const { view, live, act } = usePlay();
  const cell = (group: StateGroup, d: StateDef) => {
    const on = live[group].includes(d.id);
    return (
      <button
        key={d.id}
        type="button"
        className="sit__cell"
        data-valence={d.valence}
        aria-pressed={on}
        title={`${d.name}. ${d.effect}`}
        onClick={() => act.toggleState(group, d.id)}
        onPointerEnter={() => act.setPreview({ kind: 'state', group, id: d.id })}
        onPointerLeave={() => act.setPreview(null)}
        onFocus={() => act.setPreview({ kind: 'state', group, id: d.id })}
        onBlur={() => act.setPreview(null)}
      >
        <i className="sit__box" />
        {d.short ?? d.name}
      </button>
    );
  };
  return (
    <div className="sit" role="group" aria-label="Situation">
      <span className="caps sit__label">You</span>
      <div className="sit__cells">{view.states.self.map((d) => cell('states', d))}</div>
      <span className="caps sit__label">Target</span>
      <div className="sit__cells">{view.states.target.map((d) => cell('targetStates', d))}</div>
    </div>
  );
}

function Combat() {
  const { view, live, act } = usePlay();
  const actions = view.attacks.filter((a) => a.cost === 'action');
  return (
    <>
      <Section label="Situation" meta="Point to see what changes, press to set">
        <Situation />
      </Section>

      <Section label="Action" shape="action" meta={`Spell save DC ${view.vitals.spellSaveDc} · spell attack ${signed(view.vitals.spellAttack)}`}>
        <ul className="atks">
          {actions.map((a) => (
            <AttackRow key={a.id} attack={a} />
          ))}
        </ul>
      </Section>

      <Section label="Bonus action" shape="bonus">
        <ul className="bonus">
          {view.bonusActions.map((b) => {
            const pool = b.poolId ? view.pools.find((p) => p.id === b.poolId) : undefined;
            const left = pool ? (live.pools[pool.id] ?? 0) : null;
            const heal = b.heal ? { min: b.heal.terms.reduce((s, t) => s + t.count, 0) + b.heal.flat, max: b.heal.terms.reduce((s, t) => s + t.count * t.sides, 0) + b.heal.flat } : null;
            return (
              <li key={b.id} className="bonus__row">
                <span className="bonus__name">
                  {b.term ? (
                    <Term k={b.term} quiet>
                      {b.name}
                    </Term>
                  ) : (
                    b.name
                  )}
                </span>
                <span className="bonus__effect">{b.effect}</span>
                {pool && left !== null && <Pips name={pool.name} max={pool.max} value={left} onChange={(v) => act.setPool(pool.id, v)} />}
                <span className="bonus__act">
                  {b.options ? (
                    b.options.map((o) => (
                      <Button key={o} size="sm" onClick={() => act.useBonusAction(b.id, o)}>
                        {o}
                      </Button>
                    ))
                  ) : (
                    <Button
                      size="sm"
                      tone={heal ? 'good' : undefined}
                      disabled={left === 0}
                      onClick={() => {
                        act.setPreview(null);
                        act.useBonusAction(b.id);
                      }}
                      onPointerEnter={() => heal && left !== 0 && act.setPreview({ kind: 'heal', ...heal })}
                      onPointerLeave={() => heal && act.setPreview(null)}
                    >
                      {b.heal ? 'Roll' : 'Use'}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

function Check({ card }: { card: CheckCard }) {
  return (
    <li className="check">
      <RollDisc spec={card.roll} label={card.name} />
      <span className="check__body">
        <span className="check__name">
          {card.name}
          <i className="rank" data-rank={card.rank} />
          <span className="check__key">{card.ability}</span>
        </span>
        <span className="check__use">{card.use}</span>
      </span>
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
              <span className="kit__name">{k.name}</span>
              <span className="kit__detail">{k.detail}</span>
              {k.where && (
                <span className="kit__where">
                  <Icon name="bag" size={11} />
                  {k.where}: 1 action
                </span>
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
  return (
    <>
      <Section label="Checks">
        <ul className="checks">
          {ex.checks.map((c) => (
            <Check key={c.name} card={c} />
          ))}
        </ul>
      </Section>
      <Section label="Movement">
        <dl className="lrows lrows--2">
          {view.vitals.moveModes.map((m) => (
            <div key={m.id} className="lrow" data-on={live.moveMode === m.id}>
              <dt>
                {m.name} <small>{m.note}</small>
              </dt>
              <i className="lead" />
              <dd>{m.speed}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section label="Cantrip">
        <ul className="bonus">
          <li className="bonus__row">
            <span className="bonus__name">{ex.guidance.name}</span>
            <span className="bonus__effect">{ex.guidance.effect}</span>
            <span className="bonus__act">
              <Button size="sm" tone="magic" aria-pressed={live.concentration === ex.guidance.id} onClick={() => act.setConcentration(live.concentration === ex.guidance.id ? null : ex.guidance.id)}>
                {live.concentration === ex.guidance.id ? 'Concentrating' : 'Cast'}
              </Button>
            </span>
          </li>
        </ul>
      </Section>
      <Section label="Gear">
        <Kit lines={ex.kit} />
      </Section>
    </>
  );
}

function Social() {
  const { view } = usePlay();
  const so = view.social;
  return (
    <>
      <Section label="Checks">
        <ul className="checks">
          {so.checks.map((c) => (
            <Check key={c.name} card={c} />
          ))}
        </ul>
      </Section>
      <Section label="Disguise and papers">
        <Kit lines={so.kit} />
      </Section>
      <Section label="Languages">
        <ul className="langs">
          {so.languages.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Section>
      <Section label="Role">
        <div className="role">
          <span className="role__title">{so.role.title}</span>
          <span className="role__place">{so.role.place}</span>
        </div>
      </Section>
      <Section label="Character">
        <dl className="traits">
          {so.traits.map((t) => (
            <div key={t.label}>
              <dt className="caps">{t.label}</dt>
              <dd>{t.text}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}

let lastTab: CentreTab = 'combat';

export function Centre() {
  const { live, act } = usePlay();
  const dir = ORDER[live.tab] >= ORDER[lastTab] ? 1 : -1;
  lastTab = live.tab;
  return (
    <main className="col col--centre">
      <div className="centre__head">
        <Tabs label="Scene" tabs={TABS} value={live.tab} onChange={act.setTab} />
        <div className="seg seg--modes" role="radiogroup" aria-label="Roll mode">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={live.rollMode === m.id} aria-label={m.name} title={m.name} data-tone={m.tone} className="seg__btn" onClick={() => act.setRollMode(m.id)}>
              <Pool outlook={m.outlook} />
              <span>{m.name}</span>
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <motion.div
          key={live.tab}
          className="centre__body"
          role="tabpanel"
          custom={dir}
          initial={{ opacity: 0, x: 26 * dir }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -26 * dir, transition: { duration: 0.09 } }}
          transition={{ type: 'spring', stiffness: 640, damping: 44 }}
        >
          {live.tab === 'combat' && <Combat />}
          {live.tab === 'explore' && <Explore />}
          {live.tab === 'social' && <Social />}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}
