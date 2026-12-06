import { useState } from 'react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { AmountResult, D20Result } from '../view/controller';
import { Icon, itemIcon } from '../icons';
import { Button } from '../primitives/Button';
import { Section } from '../primitives/Section';
import { describeWhere } from '../session/session';
import { signed } from '../session/dice';

const land = {
  initial: { y: -18, opacity: 0, scale: 0.94 },
  animate: { y: 0, opacity: 1, scale: 1 },
  transition: { type: 'spring' as const, stiffness: 420, damping: 26, mass: 0.8 },
};

function D20Roll({ r }: { r: D20Result }) {
  const { act, view } = usePlay();
  const attack = r.spec.attack ? view.attacks.find((a) => a.id === r.spec.attack?.id) : undefined;
  const keptIndex = r.dice.indexOf(r.kept);
  const why = r.outlook.canceled
    ? `Advantage (${r.outlook.adv.join(', ')}) and disadvantage (${r.outlook.dis.join(', ')}) cancel`
    : r.outlook.mode === 'adv'
      ? `Advantage: ${r.outlook.adv.join(', ')}`
      : r.outlook.mode === 'dis'
        ? `Disadvantage: ${r.outlook.dis.join(', ')}`
        : null;
  return (
    <>
      <div className="lastroll__title">{r.title}</div>
      <motion.div key={r.seq} className={clsx('num lastroll__total', r.nat20 && 'is-crit', r.nat1 && 'is-fumble')} {...land}>
        {r.total}
      </motion.div>
      <div className="lastroll__dice">
        {r.dice.map((d, i) => (
          <motion.span
            key={`${r.seq}-${i}`}
            className="die die--d20"
            data-kept={i === keptIndex}
            initial={{ rotate: -40, scale: 0.6, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 20, delay: i * 0.05 }}
          >
            {d}
          </motion.span>
        ))}
        <span className="lastroll__mod">{signed(r.bonus)}</span>
      </div>
      {(why || r.nat20 || r.nat1) && (
        <div className="lastroll__why">
          {r.nat20 && <b className="lastroll__flag lastroll__flag--crit">Natural 20: critical hit</b>}
          {r.nat1 && <b className="lastroll__flag lastroll__flag--fumble">Natural 1</b>}
          {why && <span>{why}</span>}
        </div>
      )}
      <div className="lastroll__actions">
        {attack && (
          <Button variant="solid" onClick={() => act.rollDamage(attack.id)}>
            {r.nat20 ? 'Roll critical damage' : 'Roll damage'}
          </Button>
        )}
        <CopyButton />
      </div>
    </>
  );
}

function AmountRoll({ r }: { r: AmountResult }) {
  const { act, view } = usePlay();
  const attack = r.attackId ? view.attacks.find((a) => a.id === r.attackId) : undefined;
  return (
    <>
      <div className="lastroll__title">{r.title}</div>
      <motion.div key={r.seq} className={clsx('num lastroll__total', r.kind === 'healing' && 'is-heal', r.crit && 'is-crit')} {...land}>
        {r.total}
      </motion.div>
      <div className="lastroll__groups">
        {r.groups.map((g, gi) => (
          <span key={gi} className="lastroll__group" data-kind={g.kind}>
            {g.dice.map((d, i) => (
              <motion.span
                key={`${r.seq}-${gi}-${i}`}
                className="die"
                data-kind={g.kind}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22, delay: (gi * 2 + i) * 0.03 }}
              >
                {d}
              </motion.span>
            ))}
            <small>
              {g.dice.length}d{g.sides} {g.label}
            </small>
          </span>
        ))}
        {r.flat !== 0 && <span className="lastroll__mod">{signed(r.flat)}</span>}
      </div>
      {r.crit && (
        <div className="lastroll__why">
          <b className="lastroll__flag lastroll__flag--crit">Critical hit: dice doubled</b>
        </div>
      )}
      <div className="lastroll__actions">
        {r.kind === 'damage' &&
          attack?.riders?.map((rd) => (
            <Button key={rd.id} onClick={() => act.rollRider(attack.id, rd.id)} title={rd.label}>
              {rd.label.split(' ').slice(0, 2).join(' ')}: roll
            </Button>
          ))}
        <CopyButton />
      </div>
    </>
  );
}

function CopyButton() {
  const { act } = usePlay();
  const [done, setDone] = useState(false);
  return (
    <Button
      icon={done ? 'check' : 'copy'}
      onClick={async () => {
        const ok = await act.copyLastRoll();
        setDone(ok);
        if (ok) window.setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? 'Copied' : 'Copy for DM'}
    </Button>
  );
}

function LastRoll() {
  const { live } = usePlay();
  const r = live.lastRoll;
  return (
    <section className="lastroll" aria-live="polite" data-kind={r?.kind ?? 'none'}>
      <header className="sec">
        <h3 className="caps">Last roll</h3>
        <span className="sec__rule" />
      </header>
      <div className="lastroll__stage">
        {!r && (
          <div className="lastroll__empty">
            <Icon name="d20" size={44} strokeWidth={0.6} />
            <p>Click any number on the sheet to roll it.</p>
          </div>
        )}
        {r?.kind === 'd20' && <D20Roll r={r} />}
        {r && r.kind !== 'd20' && <AmountRoll r={r} />}
      </div>
    </section>
  );
}

function Defend() {
  const { view, live, act, ac } = usePlay();
  const [attackRoll, setAttackRoll] = useState('');
  const [damage, setDamage] = useState('');
  const roll = attackRoll === '' ? null : Number(attackRoll);
  const dmg = damage === '' ? null : Number(damage);
  const resisted = (n: number) => (live.resistAll ? Math.floor(n / 2) : n);
  const shieldAc = ac + (live.shieldUp ? 0 : view.vitals.shieldSpellBonus);
  const hits = roll === null ? null : roll >= ac;
  const shieldSaves = roll !== null && roll >= ac && roll < shieldAc && !live.shieldUp;
  const shield = view.reactions.find((r) => r.id === 'shield');
  const ringShields = (view.pools.find((p) => p.id === 'ring')?.pips ?? []).filter((p, i) => p.label === 'S' && live.ringStored[i]).length;
  const reactionSpent = live.economy.reaction;

  const done = () => {
    setAttackRoll('');
    setDamage('');
  };
  const take = (n: number, note: string) => {
    act.damage(n, note);
    done();
  };

  return (
    <Section label="Defend" meta={live.resistAll ? 'Resistance to all damage' : undefined} className="block defend">
      <div className="defend__in">
        <label>
          <span className="caps">Attack roll</span>
          <input className="field" inputMode="numeric" placeholder="0" value={attackRoll} onChange={(e) => setAttackRoll(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        </label>
        <label>
          <span className="caps">Damage</span>
          <input className="field" inputMode="numeric" placeholder="0" value={damage} onChange={(e) => setDamage(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </label>
      </div>

      {roll === null && dmg === null && <p className="defend__hint">Enter what the DM rolled. Each reaction shows what it would do.</p>}

      {hits === false && (
        <p className="defend__verdict defend__verdict--miss">
          {roll} against AC {ac}: <b>miss</b>
        </p>
      )}

      {(hits || (roll === null && dmg !== null)) && (
        <>
          {hits && (
            <p className="defend__verdict">
              {roll} against AC {ac}: <b>hit</b>
            </p>
          )}
          <ul className="defend__opts">
            {hits && shield && !live.shieldUp && (
              <li className="defend__opt" data-best={shieldSaves}>
                <span className="defend__opt-name">
                  <Icon name="reaction" size={10} /> Shield
                  <small>
                    AC {shieldAc}: {shieldSaves ? 'the attack misses' : 'still hits'}
                  </small>
                </span>
                <span className="defend__opt-act">
                  <Button
                    size="sm"
                    count={live.pools.sorc ?? 0}
                    disabled={reactionSpent || (live.pools.sorc ?? 0) === 0}
                    onClick={() => {
                      act.castReaction('shield', 'shield-slot');
                      if (shieldSaves) done();
                    }}
                  >
                    Slot
                  </Button>
                  <Button
                    size="sm"
                    count={ringShields}
                    disabled={reactionSpent || ringShields === 0}
                    onClick={() => {
                      act.castReaction('shield', 'shield-ring');
                      if (shieldSaves) done();
                    }}
                  >
                    Ring
                  </Button>
                </span>
              </li>
            )}
            {dmg !== null && (
              <>
                <li className="defend__opt">
                  <span className="defend__opt-name">
                    <Icon name="reaction" size={10} /> Uncanny Dodge
                    <small>halve the attack's damage</small>
                  </span>
                  <span className="defend__opt-act">
                    <Button
                      size="sm"
                      tone="danger"
                      disabled={reactionSpent}
                      onClick={() => {
                        act.castReaction('uncanny-dodge');
                        take(Math.floor(resisted(dmg) / 2), 'Uncanny Dodge');
                      }}
                    >
                      Take <b className="defend__num">{Math.floor(resisted(dmg) / 2)}</b>
                    </Button>
                  </span>
                </li>
                <li className="defend__opt">
                  <span className="defend__opt-name">
                    No reaction
                    <small>{live.resistAll ? 'halved by resistance' : 'full damage'}</small>
                  </span>
                  <span className="defend__opt-act">
                    <Button size="sm" tone="danger" onClick={() => take(resisted(dmg), live.resistAll ? 'resisted' : '')}>
                      Take <b className="defend__num">{resisted(dmg)}</b>
                    </Button>
                  </span>
                </li>
              </>
            )}
          </ul>
          {reactionSpent && <p className="defend__hint">Reaction already used this round.</p>}
        </>
      )}
    </Section>
  );
}

function Turn() {
  const { live, act } = usePlay();
  const marks: { key: 'action' | 'bonus' | 'reaction' | 'sneak'; name: string; icon: string }[] = [
    { key: 'action', name: 'Action', icon: 'action' },
    { key: 'bonus', name: 'Bonus', icon: 'bonus' },
    { key: 'reaction', name: 'Reaction', icon: 'reaction' },
    { key: 'sneak', name: 'Sneak Attack', icon: 'dagger' },
  ];
  return (
    <Section
      label="Turn"
      className="block"
      meta={
        <Button size="sm" hotkey="N" onClick={act.newTurn}>
          New turn
        </Button>
      }
    >
      <div className="turn">
        {marks.map((m) => (
          <button key={m.key} type="button" className="turn__mark" data-used={live.economy[m.key]} aria-pressed={live.economy[m.key]} onClick={() => act.toggleEconomy(m.key)} title={live.economy[m.key] ? `${m.name}: used` : `${m.name}: available`}>
            <Icon name={m.icon} size={12} />
            {m.name}
          </button>
        ))}
      </div>
    </Section>
  );
}

function QuickItems() {
  const { view, live, act } = usePlay();
  const items = view.quickItemIds.map((id) => live.items.find((i) => i.id === id)).filter((i) => i !== undefined);
  return (
    <Section label="Quick items" className="block">
      <ul className="quick">
        {items.map((it) => {
          const inContainer = it.where.at === 'container';
          return (
            <li key={it.id} className="quick__row" data-empty={it.qty === 0}>
              <span className="quick__icon">
                <Icon name={itemIcon(it.id, it.kind)} size={14} />
              </span>
              <button
                type="button"
                className="quick__main"
                onClick={() => {
                  act.selectItem(it.id);
                  if (live.panel !== 'inventory') act.togglePanel('inventory');
                }}
              >
                <span className="quick__name">
                  {it.name} <span className="quick__qty">{it.qty}</span>
                </span>
                <span className="quick__where" data-at={it.where.at}>
                  {describeWhere(it, live.items)}
                  {inContainer ? ': 1 action to retrieve' : ''}
                </span>
              </button>
              {it.use && (
                <Button size="sm" tone="good" disabled={it.qty === 0} onClick={() => act.useItem(it.id)}>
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

function Log() {
  const { live } = usePlay();
  return (
    <Section label="Log" className="block log-block">
      {live.log.length === 0 ? (
        <p className="log__empty">Rolls, damage and changes are listed here.</p>
      ) : (
        <ol className="log">
          <AnimatePresence initial={false}>
            {live.log.slice(0, 12).map((l) => (
              <motion.li key={l.seq} data-tone={l.tone} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}>
                {l.text}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
    </Section>
  );
}

export function RightColumn() {
  return (
    <aside className="col col--right" aria-label="Rolls and turn">
      <LastRoll />
      <Defend />
      <Turn />
      <QuickItems />
      <Log />
    </aside>
  );
}
