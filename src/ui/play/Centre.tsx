import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { CentreTab, RollMode } from '../view/controller';
import type { AttackView, CheckCard, KitLine } from '../view/types';
import { Icon } from '../icons';
import { Button } from '../primitives/Button';
import { Chip } from '../primitives/Chip';
import { DamageLine, Pool, averageOf } from '../primitives/Dice';
import { Pips } from '../primitives/Pips';
import { Section } from '../primitives/Section';
import { Tabs } from '../primitives/Tabs';
import { Term } from '../primitives/Tooltip';
import { signed } from '../session/dice';

const TABS: { id: CentreTab; name: string; hotkey: string }[] = [
  { id: 'combat', name: 'Combat', hotkey: '1' },
  { id: 'explore', name: 'Explore', hotkey: '2' },
  { id: 'social', name: 'Social', hotkey: '3' },
];

const MODES: { id: RollMode; name: string; tone?: 'ox' }[] = [
  { id: 'dis', name: 'Disadvantage', tone: 'ox' },
  { id: 'normal', name: 'Normal' },
  { id: 'adv', name: 'Advantage' },
];

function AttackRow({ attack, compact }: { attack: AttackView; compact?: boolean }) {
  const { act, outlook, sneak } = usePlay();
  const o = attack.toHit ? outlook(attack.toHit) : null;
  const sa = sneak(attack);
  const avg = averageOf(attack.damage, attack.sneak && sa?.applies ? attack.sneak.dice : 0);
  return (
    <li className={clsx('atk', compact && 'atk--compact')}>
      <div className="atk__body">
        <div className="atk__top">
          <div className="atk__name">
            {attack.term ? (
              <Term k={attack.term} quiet>
                {attack.name}
              </Term>
            ) : (
              attack.name
            )}
            <span className="atk__weapon">{attack.weapon}</span>
          </div>
          <button type="button" className="atk__dmg" onClick={() => act.rollDamage(attack.id)} aria-label={`Roll damage for ${attack.name}`}>
            <DamageLine spec={attack.damage} sneak={attack.sneak && sa ? { dice: attack.sneak.dice, applies: sa.applies } : undefined} />
          </button>
        </div>
        <div className="atk__bottom">
          <div className="atk__sub">
            <span>{attack.range}</span>
            {attack.where && (
              <span className="atk__where">
                <Icon name="bag" size={11} />
                {attack.where} (1 action)
              </span>
            )}
            {attack.save && <span>{attack.save.effect}</span>}
            {sa && (
              <span className="atk__sneak" data-on={sa.applies}>
                {sa.applies && <Icon name="check" size={10} />}
                {sa.reason}
              </span>
            )}
            {!sa && attack.notes[0] && <span>{attack.notes[0]}</span>}
          </div>
          <div className="atk__extra">
            {attack.riders?.map((r) => (
              <button key={r.id} type="button" className="atk__rider" title={`${r.label}: roll`} onClick={() => act.rollRider(attack.id, r.id)}>
                +<DamageLine spec={r.damage} />
              </button>
            ))}
            <span className="atk__avg">avg {avg.toFixed(1)}</span>
          </div>
        </div>
      </div>

      {attack.toHit && o ? (
        <button type="button" className="atk__hit roll" data-mode={o.mode} onClick={() => attack.toHit && act.roll(attack.toHit)} aria-label={`Roll to hit with ${attack.name}, ${signed(attack.toHit.bonus)}`}>
          <span className="num atk__bonus">{signed(attack.toHit.bonus)}</span>
          <Pool outlook={o} />
        </button>
      ) : (
        <div className="atk__hit atk__hit--save">
          <span className="num atk__bonus">{attack.save?.dc}</span>
          <span className="pool">
            <span className="pool__label">{attack.save?.ability} save</span>
          </span>
        </div>
      )}
    </li>
  );
}

function Combat() {
  const { view, live, act } = usePlay();
  const actions = view.attacks.filter((a) => a.cost === 'action');
  return (
    <>
      <div className="situation" role="group" aria-label="Situation">
        {view.situation.map((t) => {
          const group = t.group === 'self' ? 'states' : 'targetStates';
          return (
            <Chip key={t.id} pressed={live[group].includes(t.id)} tone={t.id === 'hidden' ? 'cold' : 'brass'} onClick={() => act.toggleState(group, t.id)}>
              {t.name}
            </Chip>
          );
        })}
      </div>

      <Section label="Action" glyph="action" meta={`Spell save DC ${view.vitals.spellSaveDc} · spell attack ${signed(view.vitals.spellAttack)}`} className="block">
        <ul className="atks">
          {actions.map((a) => (
            <AttackRow key={a.id} attack={a} />
          ))}
        </ul>
      </Section>

      <Section label="Bonus action" glyph="bonus" className="block">
        <div className="bonus-grid">
          {view.bonusActions.map((b) => {
            const left = b.poolId ? (live.pools[b.poolId] ?? 0) : null;
            const pool = b.poolId ? view.pools.find((p) => p.id === b.poolId) : undefined;
            return (
              <div key={b.id} className="bonus">
                <div className="bonus__text">
                  <div className="bonus__name">
                    {b.term ? (
                      <Term k={b.term} quiet>
                        {b.name}
                      </Term>
                    ) : (
                      b.name
                    )}
                    {pool && left !== null && <Pips name={pool.name} max={pool.max} value={left} onChange={(v) => act.setPool(pool.id, v)} />}
                  </div>
                  <p className="bonus__effect">{b.effect}</p>
                </div>
                <div className="bonus__act">
                  {b.options ? (
                    b.options.map((o) => (
                      <Button key={o} size="sm" onClick={() => act.useBonusAction(b.id, o)}>
                        {o}
                      </Button>
                    ))
                  ) : (
                    <Button size="sm" disabled={left === 0} onClick={() => act.useBonusAction(b.id)}>
                      {b.heal ? 'Roll' : 'Use'}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section label="Reaction" glyph="reaction" className="block">
        <ul className="reacts">
          {view.reactions.map((r) => {
            const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
            if (attack) return <AttackRow key={r.id} attack={attack} compact />;
            return (
              <li key={r.id} className="react">
                <div className="react__text">
                  <div className="react__name">
                    {r.term ? (
                      <Term k={r.term} quiet>
                        {r.name}
                      </Term>
                    ) : (
                      r.name
                    )}
                  </div>
                  <p className="react__effect">{r.effect}</p>
                </div>
                <div className="react__src">
                  {r.sources ? (
                    r.sources.map((s) => {
                      const count =
                        s.kind === 'slot'
                          ? (live.pools.sorc ?? 0)
                          : s.kind === 'ring'
                            ? (view.pools.find((p) => p.id === 'ring')?.pips ?? []).filter((p, i) => p.label === r.name.charAt(0) && live.ringStored[i]).length
                            : (live.items.find((it) => it.kind === 'scroll' && it.name.endsWith(r.name))?.qty ?? 0);
                      return (
                        <Button
                          key={s.id}
                          size="sm"
                          className={clsx(s.caveat && 'btn--caveat')}
                          icon={s.caveat ? 'bag' : undefined}
                          disabled={count === 0}
                          count={count}
                          title={s.caveat ?? `Cast ${r.name} from ${s.label.toLowerCase()}`}
                          onClick={() => act.castReaction(r.id, s.id)}
                        >
                          {s.label}
                        </Button>
                      );
                    })
                  ) : (
                    <Button size="sm" onClick={() => act.castReaction(r.id)}>
                      Use
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

function Check({ card }: { card: CheckCard }) {
  const { act, outlook } = usePlay();
  const o = outlook(card.roll);
  return (
    <button type="button" className="check roll" onClick={() => act.roll(card.roll)}>
      <span className="num check__bonus">{signed(card.roll.bonus)}</span>
      <span className="check__body">
        <span className="check__name">
          {card.name}
          <i className="rank" data-rank={card.rank} />
        </span>
        <span className="check__use">{card.use}</span>
      </span>
      <span className="check__side">
        <span className="caps">{card.ability}</span>
        <Pool outlook={o} />
      </span>
    </button>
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
                if (item) {
                  act.selectItem(item.id);
                  if (live.panel !== 'inventory') act.togglePanel('inventory');
                }
              }}
            >
              <span className="kit__name">{k.term ? <span>{k.name}</span> : k.name}</span>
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
      <Section label="Checks" className="block">
        <div className="checks">
          {ex.checks.map((c) => (
            <Check key={c.name} card={c} />
          ))}
        </div>
      </Section>
      <Section label="Senses and movement" className="block">
        <div className="facts">
          {view.vitals.senses.map((s) => (
            <div key={s.name} className="fact">
              <span className="num fact__num">{s.range.replace(' ft', '')}</span>
              <span className="fact__text">
                <span className="fact__name">{s.name}, ft</span>
                <span className="fact__src">{s.source}</span>
              </span>
            </div>
          ))}
          {view.vitals.moveModes.map((m) => (
            <div key={m.id} className="fact" data-on={live.moveMode === m.id}>
              <span className="num fact__num">{m.speed.match(/\d+/)?.[0]}</span>
              <span className="fact__text">
                <span className="fact__name">{m.speed.replace(/\d+\s*/, '').replace('ft', 'ft,')} {m.note.toLowerCase()}</span>
                <span className="fact__src">{m.name}</span>
              </span>
            </div>
          ))}
        </div>
      </Section>
      <Section label="Cantrip" className="block">
        <div className="react">
          <div className="react__text">
            <div className="react__name">{ex.guidance.name}</div>
            <p className="react__effect">{ex.guidance.effect}</p>
          </div>
          <div className="react__src">
            <Button size="sm" aria-pressed={live.concentration === 'guidance'} onClick={() => act.setConcentration(live.concentration === 'guidance' ? null : 'guidance')}>
              {live.concentration === 'guidance' ? 'Concentrating' : 'Cast'}
            </Button>
          </div>
        </div>
      </Section>
      <Section label="Gear" className="block">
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
      <Section label="Checks" className="block">
        <div className="checks">
          {so.checks.map((c) => (
            <Check key={c.name} card={c} />
          ))}
        </div>
      </Section>
      <Section label="Disguise and papers" className="block">
        <Kit lines={so.kit} />
      </Section>
      <Section label="Languages" className="block">
        <ul className="langs">
          {so.languages.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Section>
      <Section label="Role" className="block">
        <div className="role">
          <span className="role__title">{so.role.title}</span>
          <span className="role__place">{so.role.place}</span>
        </div>
      </Section>
      <Section label="Character" className="block">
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

export function Centre() {
  const { live, act } = usePlay();
  return (
    <main className="col col--centre">
      <div className="centre__head">
        <Tabs label="Scene" tabs={TABS} value={live.tab} onChange={act.setTab} />
        <div className="seg" role="radiogroup" aria-label="Roll mode">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={live.rollMode === m.id} data-tone={m.tone} className="seg__btn" onClick={() => act.setRollMode(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={live.tab}
          className="centre__body"
          role="tabpanel"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14, ease: [0.2, 0.8, 0.2, 1] }}
        >
          {live.tab === 'combat' && <Combat />}
          {live.tab === 'explore' && <Explore />}
          {live.tab === 'social' && <Social />}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}
