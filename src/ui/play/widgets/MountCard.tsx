/**
 * The mount (the steed of Find Greater Steed, or any creature the character rides): a bar that is
 * always on the reference rail and opens in place into its card.
 *
 *   The bar   name, hit points, armor class and its attack as a one-press roll.
 *   The card  hit points with damage and healing, armor class (with the Shield spell when he
 *             shares it), the attack and its damage, its saving throws, its speed, and getting on
 *             and off, which is the same switch as the movement modes on the ticket.
 *
 * Its rolls go to the outcome strip like every roll, and they stand apart from the rider: his
 * states, his advantage and his roll mode do not touch them (the engine's mount contexts).
 * Everything printed here comes from `view.mount`; nothing names a creature.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { create } from 'zustand';
import { CONCENTRATION_ROLL_RULES } from '../../../engine/rolls/registry';
import { rulingsOf } from '../../../engine/rulings';
import { useSheet } from '../../../store/store';
import { usePlay } from '../../view/PlayContext';
import { Btn, DamageLine, Num, Stamp, useRoll } from '../../primitives/kit';
import { Term, useTip } from '../../primitives/Tooltip';
import { Icon } from '../../icons';
import { sfx } from '../../seams/sound';
import { punch } from '../../seams/fx';
import { signed } from '../../view/format';
import { TerritoryMark } from '../../theme/TerritoryMark';
import '../../../styles/widgets.css';

const KEY = 'sheet.mount.v1';
interface MountUi {
  open: boolean;
  set(open: boolean): void;
}
const load = (): boolean => {
  try {
    return localStorage.getItem(KEY) === 'open';
  } catch {
    return false;
  }
};
/** Whether the card is open. Screen state, kept in this browser. */
export const useMountCard = create<MountUi>()((set) => ({
  open: load(),
  set: (open) => {
    set({ open });
    try {
      localStorage.setItem(KEY, open ? 'open' : 'shut');
    } catch {
      /* not saved */
    }
  },
}));

const ABILITY_SHORT = (label: string): string => label.replace(/^.*:\s*/, '').replace(/\s+save$/i, '');

export function MountCard() {
  const { view, live, act } = usePlay();
  const character = useSheet((s) => s.character);
  const roll = useRoll();
  const tip = useTip();
  const { open, set } = useMountCard();
  const [amount, setAmount] = useState('');
  const hpRef = useRef<HTMLSpanElement>(null);
  const mount = view.mount ?? null;
  const riding = live.moveMode === 'mount';
  // the mode he was in before he got on, so getting off puts him back there
  const before = useRef<'foot' | 'boots'>(live.moveMode === 'mount' ? 'foot' : live.moveMode);
  useEffect(() => {
    if (live.moveMode !== 'mount') before.current = live.moveMode;
  }, [live.moveMode]);
  // getting on opens the card: its numbers are now his turn's numbers
  const wasRiding = useRef(riding);
  useEffect(() => {
    if (riding && !wasRiding.current) set(true);
    wasRiding.current = riding;
  }, [riding, set]);
  const prevHp = useRef(live.mountHp);
  useEffect(() => {
    if (live.mountHp < prevHp.current) punch(hpRef.current, 'shake');
    prevHp.current = live.mountHp;
  }, [live.mountHp]);

  if (!mount) return null;
  const hp = live.mountHp;
  const n = Math.max(0, Math.floor(Number(amount)) || 0);
  const down = hp <= 0;
  // derive's figures: the §7.15 ruling (Shield shared while not riding) is applied there, so the
  // card and the DM export read the same armor class
  const shieldShared = mount.shieldShared;
  const ac = mount.acNow;
  const item = mount.sourceItemId ? live.items.find((i) => i.id === mount.sourceItemId) : undefined;
  // a spell he concentrates on that adds a die to attacks and saves (Bless): the mount's rolls stand
  // apart, so whether it is added is the table's ruling
  const extra = live.concentration ? CONCENTRATION_ROLL_RULES[live.concentration]?.extraDie : undefined;
  const extraApplies = !!extra && (extra.on.includes('attack') || extra.on.includes('save'));
  const extraAdded = extraApplies && !rulingsOf(character).mountRollsIgnoreBless;

  const apply = (kind: 'damage' | 'heal') => (e?: FormEvent) => {
    e?.preventDefault();
    if (!n) return;
    act.setMountHp(kind === 'damage' ? Math.max(0, hp - n) : Math.min(mount.hpMax, hp + n));
    setAmount('');
  };
  const ride = () => {
    sfx('click');
    act.setMoveMode(riding ? before.current : 'mount');
  };
  const hit = mount.attack.toHit;
  const state = down ? 'Down' : riding ? 'Mounted' : live.mountSummoned ? 'At your side' : 'Not summoned';

  return (
    <section className="mount" data-territory="arcane" data-open={open} data-riding={riding} data-down={down} aria-label={mount.name}>
      <div className="mount__bar">
        <button type="button" className="mount__toggle" {...tip(mount.term)} aria-expanded={open} aria-label={`${mount.name}: ${hp} of ${mount.hpMax} hit points, armor class ${ac}. ${open ? 'Close' : 'Open'} its card.`} onClick={() => set(!open)}>
          <span className="mount__tile" aria-hidden="true">
            <svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 19 C9 12 15 8 24 7 C20 11 18 13 22 14 C17 16 14 18 19 19 C13 22 8 22 5 19 Z" fill="currentColor" fillOpacity="0.28" />
              <path d="M7 19 Q14 12 22 8" strokeWidth="1.5" />
              <path d="M9 12 L11 7 L14 10" />
              <circle cx="11.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <span className="mount__id">
            <b className="mount__name">{mount.name}</b>
            <small>{state}</small>
          </span>
          <span className="mount__stat" data-low={hp <= mount.hpMax / 4}>
            <small>HP</small>
            <b>
              <Num value={hp} />
              <i>/{mount.hpMax}</i>
            </b>
          </span>
          <span className="mount__stat" data-shield={shieldShared}>
            <small>AC</small>
            <b>
              <Num value={ac} />
            </b>
          </span>
          <Icon name="chevron-down" size={11} />
        </button>
        <button type="button" className="mount__hit plate" data-roll={hit.id} aria-label={`Roll ${mount.attack.name} for ${mount.name}, ${signed(hit.bonus)} to hit, with its damage`} onClick={(e) => roll(hit, e)} {...tip(`roll:${hit.id}`)}>
          <b>{signed(hit.bonus)}</b>
          <span>{mount.attack.name}</span>
        </button>
      </div>

      {open && (
        <div className="mount__card">
          <p className="mount__kind">
            <Term k={mount.term} quiet>
              {mount.size} {mount.creatureType.toLowerCase()}
            </Term>
            <span>{mount.speed}</span>
            <small>{mount.source}</small>
          </p>

          <div className="mount__hp">
            <span className="cap">Hit points</span>
            <span ref={hpRef} className="mount__hp-n" data-low={hp <= mount.hpMax / 4}>
              <Num value={hp} />
              <i>/{mount.hpMax}</i>
            </span>
            <span className="mount__meter" aria-hidden="true">
              <i style={{ transform: `scaleX(${mount.hpMax ? Math.min(1, hp / mount.hpMax) : 0})` }} />
            </span>
            <form className="mount__adjust" onSubmit={apply('damage')}>
              <input
                className="field"
                inputMode="numeric"
                aria-label={`Amount of damage or healing for ${mount.name}`}
                placeholder="Amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 3))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.shiftKey) {
                    e.preventDefault();
                    apply('heal')();
                  }
                }}
              />
              <Btn tone="offence" size="sm" type="submit" disabled={!n} aria-label={`Damage ${mount.name}`}>
                Damage
              </Btn>
              <Btn tone="heal" size="sm" disabled={!n} onClick={() => apply('heal')()} aria-label={`Restore hit points to ${mount.name}`}>
                <TerritoryMark territory="heal" size={10} />
                Heal
              </Btn>
              <Btn size="sm" disabled={hp === mount.hpMax} onClick={() => act.setMountHp(mount.hpMax)} aria-label={`${mount.name}: back to full hit points`}>
                Full
              </Btn>
            </form>
          </div>

          <dl className="mount__facts">
            <div data-territory="defence" data-on={shieldShared}>
              <dt>Armor class</dt>
              <dd>
                <b>{mount.ac}</b>
                {mount.acWithShield !== null && (
                  <span className="mount__shield" data-on={shieldShared}>
                    <TerritoryMark territory="defence" size={10} /> {mount.acWithShield} with <Term k="shield-spell" quiet>Shield</Term>
                    {shieldShared ? ': up now' : riding || rulingsOf(character).mountSharesShieldUnmounted ? '' : ' while mounted'}
                  </span>
                )}
              </dd>
            </div>
          </dl>

          <div className="mount__atk" data-territory="offence">
            <button type="button" className="mount__plate plate" data-roll={hit.id} aria-label={`Roll ${mount.attack.name}: ${signed(hit.bonus)} to hit, and its damage in the same roll`} onClick={(e) => roll(hit, e)} {...tip(`roll:${hit.id}`)}>
              <b>{signed(hit.bonus)}</b>
              <small>to hit</small>
            </button>
            <div className="mount__atk-body">
              <b className="mount__atk-name">{mount.attack.name}</b>
              <DamageLine spec={mount.attack.damage} />
              <small>One press rolls to hit and the damage. A natural 20 is a critical hit.</small>
            </div>
          </div>

          <div className="mount__saves" data-territory="defence">
            <span className="cap">
              <TerritoryMark territory="defence" size={10} /> Saves
            </span>
            {mount.saves.map((s) => (
              <button key={s.id} type="button" className="mount__save" data-roll={s.id} data-prof={s.proficient || undefined} aria-label={`${s.label}, ${signed(s.bonus)}${s.proficient ? ', proficient' : ''}`} onClick={(e) => roll(s, e)} {...tip(`roll:${s.id}`)}>
                {ABILITY_SHORT(s.label).slice(0, 3)} <b>{signed(s.bonus)}</b>
                {s.proficient && <i className="mount__prof" aria-hidden="true" />}
              </button>
            ))}
          </div>
          {extraApplies && extra && (
            <p className="mount__note mount__note--extra" data-on={extraAdded}>
              <span>
                {extraAdded
                  ? `${extra.label}: +${extra.dice.count}d${extra.dice.sides} is added to its attack and saves.`
                  : `${extra.label} is not added to its rolls.`}
              </span>
              {/* the §7.15 ruling itself, one press either way (Z takes it back) */}
              <Btn size="sm" tone="arcane" aria-pressed={extraAdded} onClick={() => act.command('setRuling', { id: 'mountRollsIgnoreBless', value: extraAdded })} aria-label={`${extra.label} includes ${mount.name}: ${extraAdded ? 'on' : 'off'}. Press to ${extraAdded ? 'leave it out' : 'add it'}.`}>
                {extraAdded ? `${extra.label} includes it` : `Add ${extra.label} to it`}
              </Btn>
            </p>
          )}
          <p className="mount__note">Its rolls stand apart from yours: your states and roll mode do not change them.</p>

          <div className="mount__foot">
            <Stamp tone={down ? 'offence' : riding ? 'tempo' : 'ink'} size="sm">
              {state}
            </Stamp>
            {!live.mountSummoned && item?.use && item.qty > 0 && (
              <Btn size="sm" tone="arcane" onClick={() => act.useItem(item.id)} aria-label={`Summon ${mount.name}: ${item.name}`}>
                Summon
              </Btn>
            )}
            <Btn size="sm" tone="tempo" aria-pressed={riding} onClick={ride} aria-label={riding ? `Get off ${mount.name}` : `Get on ${mount.name}`}>
              {riding ? 'Dismount' : 'Mount'}
            </Btn>
          </div>
        </div>
      )}
    </section>
  );
}
