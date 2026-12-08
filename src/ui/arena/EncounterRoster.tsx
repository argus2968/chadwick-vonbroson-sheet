/**
 * EncounterRoster: Living Multi-Enemy Tactical Flank on the right side of the Duel Arena.
 * - Active Foe Hero Standee with ZERO-SHIFT Live Hit-Odds Targeting Reticle when hovering attacks
 * - Multi-Foe Encounter Roster (+ Foe, switch active target, drag-to-foe snapping, per-foe AC/state/dmg)
 * - Target Situation Switches (hovering Advantage/Sneak switches ignites weapon cards in the hand!)
 * - Crisp bespoke inline SVG icons (zero raw emojis) + Unmistakable Crimson STRIKE ME [D] button
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { setRollOriginFromEl } from '../gpu/rollOrigin';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { fx } from '../seams/fx';
import { Mark } from '../seams/marks';
import { sfx } from '../seams/sound';
import { signed } from '../view/format';
import { usePlay } from '../view/PlayContext';
import type { TableCard } from '../table/hand';
import {
  addEncounterFoe,
  pressThing,
  removeEncounterFoe,
  switchEncounterFoe,
  useTable,
  type EncounterFoe,
} from '../table/store';
import { attackOf } from '../table/verdict';
import { consequence, stampsOf, targetWords, useFocus } from './primitives';
import { useCardDrag } from './TargetRibbon';

function foeAcBadge(foe: EncounterFoe): string | null {
  if (foe.ac !== null) return `AC ${foe.ac}`;
  if (foe.missAt !== null && foe.hitAt !== null) return `${foe.missAt + 1}–${foe.hitAt}`;
  if (foe.hitAt !== null) return `≤${foe.hitAt}`;
  if (foe.missAt !== null) return `>${foe.missAt}`;
  return null;
}

/** Exact 5e d20 hit probability accounting for 1d20 / 2d20 Adv / 3d20 Elven / 2d20 Dis / flat 10. */
function computeHitChance(
  ac: number,
  bonus: number,
  mode: 'normal' | 'adv' | 'dis',
  pool: 1 | 2 | 3,
  flat10?: boolean,
): { need: number; pct: number } {
  if (flat10) {
    const hit = 10 + bonus >= ac;
    return { need: Math.max(2, Math.min(20, ac - bonus)), pct: hit ? 100 : 0 };
  }
  const need = Math.max(2, Math.min(20, ac - bonus));
  const pSingleHit = (21 - need) / 20;
  let pHit = pSingleHit;
  if (mode === 'adv') {
    pHit = 1 - Math.pow(1 - pSingleHit, pool);
  } else if (mode === 'dis') {
    pHit = Math.pow(pSingleHit, 2);
  }
  return { need, pct: Math.round(pHit * 100) };
}

export function EncounterRoster({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live, view, act } = c;
  const slipOn = useTable((s) => s.slip?.kind === 'target');
  const rider = useTable((s) => s.rider);
  const setRider = useTable((s) => s.setRider);
  const setAsk = useTable((s) => s.setAsk);
  const struck = useTable((s) => s.struck);
  const rolling = useTable((s) => s.rolling);
  const liftedId = useTable((s) => s.lifted);
  const setHoverIgnite = useTable((s) => s.setHoverIgnite);
  const setProv = useTable((s) => s.setProv);

  const foes = useTable((s) => s.foes);
  const activeFoeId = useTable((s) => s.activeFoeId);
  const renameFoe = useTable((s) => s.renameFoe);
  const setFoeStats = useTable((s) => s.setFoeStats);
  const sortFoesByInitiative = useTable((s) => s.sortFoesByInitiative);
  const toggleFoeDefeated = useTable((s) => s.toggleFoeDefeated);
  const resetFoes = useTable((s) => s.resetFoes);

  const dragActive = useCardDrag((s) => s.active && s.isAttack);
  const dragOver = useCardDrag((s) => s.active && s.overZone === 'target');
  const dragFoeId = useCardDrag((s) => (s.active ? s.overFoeId : null));
  const focus = useFocus(cards);

  const activeFoe = foes.find((f) => f.id === activeFoeId) ?? foes[0]!;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [statsOpen, setStatsOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingId]);

  const startRename = (id: string, current: string) => {
    setEditingId(id);
    setDraftName(current);
  };

  const commitRename = () => {
    if (editingId) {
      renameFoe(editingId, draftName);
      setEditingId(null);
    }
  };

  const facts = focus?.attack ? c.facts(focus.attack.id) : [];
  const stamps = stampsOf(view.states.target, live.targetStates, facts, 'targetStates');
  const afterRoll =
    live.lastRoll?.kind === 'd20' &&
    live.lastRoll.spec.kind === 'attack' &&
    !!focus?.attack &&
    attackOf(c, live.lastRoll)?.id === focus.attack.id;
  const ac = targetWords(live.target);
  const hit = struck && !rolling && (!struck.foeId || struck.foeId === activeFoe.id) ? struck : null;
  const hasEncounterProgress =
    foes.length > 1 ||
    foes.some((f) => f.damageDealt > 0 || f.defeated || f.ac !== null || f.targetStates.length > 0 || f.maxHp !== null);
  const activeHpLeft =
    activeFoe.maxHp !== null ? Math.max(0, activeFoe.maxHp - activeFoe.damageDealt) : null;
  const activeHpPct =
    activeFoe.maxHp !== null && activeFoe.maxHp > 0
      ? Math.max(0, Math.min(100, Math.round((activeHpLeft! / activeFoe.maxHp) * 100)))
      : null;

  // Live Hit-Odds Targeting Reticle when hovering any attack card!
  const hoveredAttackCard = useMemo(
    () => (liftedId ? cards.find((k) => k.id === liftedId && !!k.attack) : undefined),
    [liftedId, cards],
  );

  const oddsPreview = useMemo(() => {
    if (!hoveredAttackCard?.attack) return null;
    const atk = hoveredAttackCard.attack;
    const toHit = atk.toHit;
    const out = toHit ? c.outlook(toHit) : null;
    const sa = c.sneak(atk);
    const dmg = hoveredAttackCard.aside ?? '';
    const sneakTxt = sa?.applies && atk.sneak ? ` +${atk.sneak.dice}d6 Sneak` : '';
    if (!toHit || !out) {
      return {
        pct: null as number | null,
        headline: `${hoveredAttackCard.name} · ${hoveredAttackCard.stat?.value ?? 'Save'}`,
        sub: `${dmg}${sneakTxt}`.trim() || 'Target saving throw',
      };
    }
    const modeLabel = out.flat10
      ? 'Clockwork 10'
      : out.canceled
        ? '1d20 (Adv/Dis cancel)'
        : out.mode === 'adv'
          ? out.pool === 3
            ? '3d20 Elven Adv'
            : '2d20 Adv'
          : out.mode === 'dis'
            ? '2d20 Disadv'
            : '1d20';

    if (live.target.ac !== null) {
      const { need, pct } = computeHitChance(
        live.target.ac,
        toHit.bonus,
        out.canceled ? 'normal' : out.mode,
        out.pool,
        out.flat10,
      );
      return {
        pct,
        headline: `Need ${need}+ vs AC ${live.target.ac}`,
        sub: `${modeLabel} · ${dmg}${sneakTxt}`,
      };
    }
    return {
      pct: null as number | null,
      headline: `${hoveredAttackCard.name} · ${signed(toHit.bonus)} to hit`,
      sub: `${modeLabel} · ${dmg}${sneakTxt} · Click AC for %`,
    };
  }, [hoveredAttackCard, c, live.target.ac]);

  const triggerIncoming = () => {
    sfx('click');
    setAsk({ kind: 'incoming' });
    window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-hotkey="d"]')?.focus(), 20);
  };

  const pctTier =
    oddsPreview?.pct == null ? undefined : oddsPreview.pct >= 70 ? 'high' : oddsPreview.pct >= 45 ? 'mid' : 'low';
  const arcR = 14;
  const arcCirc = 2 * Math.PI * arcR;
  const arcDash = oddsPreview?.pct != null ? arcCirc * (1 - oddsPreview.pct / 100) : arcCirc;

  return (
    <aside
      className="tflank"
      aria-label="Encounter roster and target"
      data-target-drop
      data-drop-armed={dragActive || undefined}
      data-drop-over={dragOver || undefined}
      data-struck={hit?.kind}
    >
      {/* Active Foe Hero Standee Card + Live Hit-Odds Radial Gauge */}
      <div
        className="tstand"
        data-known={live.target.ac !== null || undefined}
        data-open={slipOn || undefined}
        data-locked={!!oddsPreview || undefined}
        data-bloodied={activeFoe.damageDealt > 0 || undefined}
        data-defeated={activeFoe.defeated || undefined}
        data-foe-drop={activeFoe.id}
        data-foe-name={activeFoe.name}
        data-foe-over={dragFoeId === activeFoe.id || undefined}
      >
        <i className="tstand__bg" aria-hidden="true" />

        <div className="tstand__top">
          {editingId === activeFoe.id ? (
            <input
              ref={inputRef}
              className="tstand__rename"
              aria-label="Rename active foe"
              value={draftName}
              maxLength={28}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                else if (e.key === 'Escape') setEditingId(null);
              }}
            />
          ) : (
            <button
              type="button"
              className="tstand__name-btn"
              title="Click to rename active foe"
              onClick={() => startRename(activeFoe.id, activeFoe.name)}
            >
              <span className="tstand__cap">{activeFoe.name}</span>
              <span className="tstand__edit-ico" aria-hidden="true">
                <Icon name="edit" size={11} />
              </span>
            </button>
          )}

          {activeHpLeft !== null ? (
            <span className="tstand__dealt" title={`Remaining HP for ${activeFoe.name}`}>
              <b>
                {activeHpLeft}/{activeFoe.maxHp}
              </b>{' '}
              HP
            </span>
          ) : (
            activeFoe.damageDealt > 0 && (
              <span className="tstand__dealt" title={`Total damage dealt to ${activeFoe.name}`}>
                <b>{activeFoe.damageDealt}</b> DMG
              </span>
            )
          )}
        </div>

        {activeHpPct !== null && (
          <div className="tstand__hpbar" aria-label={`Foe HP ${activeHpLeft} of ${activeFoe.maxHp}`}>
            <i style={{ width: `${activeHpPct}%` }} />
          </div>
        )}

        <button
          type="button"
          className="tstand__body"
          data-thing="target"
          aria-expanded={slipOn}
          aria-label={`${activeFoe.name}. Armor class ${ac}. Click to set AC or switch target`}
          onClick={(e) => pressThing('target', 'target', e.currentTarget)}
        >
          <span className="tstand__fig" aria-hidden="true">
            <svg className="tstand__reticle" viewBox="0 0 48 48" width="42" height="42">
              <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
              <circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.82" />
              <polygon points="24,13 33,24 24,35 15,24" fill="none" stroke="currentColor" strokeWidth="1.35" />
              <line x1="24" y1="3" x2="24" y2="11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="24" y1="37" x2="24" y2="45" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="3" y1="24" x2="11" y2="24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="37" y1="24" x2="45" y2="24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <polygon points="24,20 28,24 24,28 20,24" fill="currentColor" />
            </svg>
          </span>
          <span className="tstand__ac">
            <small>AC</small>
            <b key={ac} data-long={ac.length > 3 || undefined}>
              {ac}
            </b>
          </span>
        </button>

        {/* Zero-Shift Fixed-Height Live Hit-Odds Radial Gauge */}
        <div className="tstand__odds" data-active={!!oddsPreview || undefined} data-tier={pctTier} aria-live="polite">
          {dragOver ? (
            <div className="tstand__odds-txt">
              <b>{dragFoeId === activeFoe.id ? `STRIKE ${activeFoe.name.toUpperCase()}!` : 'RELEASE TO STRIKE!'}</b>
              <span>Drop to roll attack against this target</span>
            </div>
          ) : oddsPreview ? (
            <>
              {oddsPreview.pct !== null && (
                <span className="tstand__gauge" data-tier={pctTier} aria-label={`${oddsPreview.pct}% hit chance`}>
                  <svg viewBox="0 0 36 36" width="34" height="34" aria-hidden="true">
                    <circle className="tstand__gauge-track" cx="18" cy="18" r={arcR} />
                    <circle
                      className="tstand__gauge-arc"
                      cx="18"
                      cy="18"
                      r={arcR}
                      strokeDasharray={arcCirc.toFixed(2)}
                      strokeDashoffset={arcDash.toFixed(2)}
                    />
                  </svg>
                  <em>{oddsPreview.pct}%</em>
                </span>
              )}
              <div className="tstand__odds-txt">
                <b>{oddsPreview.headline}</b>
                <span>{oddsPreview.sub}</span>
              </div>
            </>
          ) : (
            <span className="tstand__odds-idle">
              Hover any attack card for live hit odds · Click AC to set
            </span>
          )}
        </div>

        {hit && (
          <em key={hit.n} className="tstand__struck" data-kind={hit.kind} aria-hidden="true">
            {hit.text}
          </em>
        )}
      </div>

      {/* Multi-Enemy Encounter Roster */}
      <div className="foe-roster" aria-label="Encounter foes">
        <div className="foe-roster__head">
          <span className="hflank__cap">Foes ({foes.filter((f) => !f.defeated).length})</span>
          <div className="foe-roster__tools">
            <button
              type="button"
              className="foe-roster__mini"
              aria-pressed={statsOpen}
              title="Set optional Foe Max HP & Initiative order"
              onClick={() => {
                sfx('click');
                setStatsOpen((v) => !v);
              }}
            >
              HP/Init
            </button>
            {foes.some((f) => f.initiative !== null) && (
              <button
                type="button"
                className="foe-roster__mini"
                title="Sort foes by Initiative (highest first)"
                onClick={() => {
                  sfx('click');
                  sortFoesByInitiative();
                }}
              >
                Sort
              </button>
            )}
            {hasEncounterProgress && (
              <button
                type="button"
                className="foe-roster__mini"
                title="Reset encounter foes and damage tally"
                onClick={() => {
                  sfx('click');
                  resetFoes();
                  act.newTarget();
                }}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="foe-roster__add"
              aria-label="Add another foe to the encounter"
              onClick={() => {
                sfx('click');
                addEncounterFoe(undefined, act, live);
              }}
            >
              + Foe
            </button>
          </div>
        </div>

        {statsOpen && (
          <div className="foe-stats-bar">
            <label>
              <span>Max HP</span>
              <input
                type="number"
                min={1}
                max={9999}
                placeholder="—"
                aria-label={`${activeFoe.name} Max HP`}
                value={activeFoe.maxHp ?? ''}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setFoeStats(activeFoe.id, { maxHp: v ? Math.max(1, Number(v) || 1) : null });
                }}
              />
            </label>
            <label>
              <span>Init</span>
              <input
                type="number"
                min={-10}
                max={50}
                placeholder="—"
                aria-label={`${activeFoe.name} Initiative`}
                value={activeFoe.initiative ?? ''}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setFoeStats(activeFoe.id, { initiative: v !== '' ? Number(v) || 0 : null });
                }}
              />
            </label>
          </div>
        )}

        <ul className="foe-roster__list">
          {foes.map((foe) => {
            const active = foe.id === activeFoe.id;
            const dropHit = dragFoeId === foe.id;
            const acBadge = active ? foeAcBadge({ ...foe, ...live.target }) : foeAcBadge(foe);
            const hasRider = active ? !!rider : !!foe.rider;
            const foeHpLeft = foe.maxHp !== null ? Math.max(0, foe.maxHp - foe.damageDealt) : null;
            return (
              <li
                key={foe.id}
                className="foe-row"
                data-active={active || undefined}
                data-defeated={foe.defeated || undefined}
                data-foe-drop={foe.id}
                data-foe-name={foe.name}
                data-drop-over={dropHit || undefined}
              >
                <button
                  type="button"
                  className="foe-row__pick"
                  aria-pressed={active}
                  onClick={() => {
                    sfx('click');
                    switchEncounterFoe(foe.id, act, live);
                  }}
                >
                  <i className="foe-row__dot" aria-hidden="true" />
                  {foe.initiative !== null && <span className="foe-row__init">#{foe.initiative}</span>}
                  <span className="foe-row__name">{foe.name}</span>
                  {hasRider && (
                    <span className="foe-row__rider" title={`Armed rider on ${foe.name}`}>
                      <Icon name="bolt" size={11} />
                    </span>
                  )}
                  {acBadge && <span className="foe-row__ac">{acBadge}</span>}
                  <em className="foe-row__dmg">
                    {foe.defeated
                      ? 'DOWN'
                      : foeHpLeft !== null
                        ? `${foeHpLeft}/${foe.maxHp}`
                        : foe.damageDealt > 0
                          ? `${foe.damageDealt} dmg`
                          : active
                            ? 'Target'
                            : '—'}
                  </em>
                </button>
                <button
                  type="button"
                  className="foe-row__ko"
                  aria-label={foe.defeated ? `Revive ${foe.name}` : `Mark ${foe.name} defeated`}
                  title={foe.defeated ? 'Restore foe' : 'Mark defeated'}
                  onClick={() => {
                    sfx('click');
                    toggleFoeDefeated(foe.id);
                  }}
                >
                  {foe.defeated ? '↺' : '✕'}
                </button>
                {foes.length > 1 && (
                  <button
                    type="button"
                    className="foe-row__rm"
                    aria-label={`Remove ${foe.name}`}
                    title="Remove foe"
                    onClick={() => {
                      sfx('click');
                      removeEncounterFoe(foe.id, act);
                    }}
                  >
                    −
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Target Situation Switches (Hover ignites weapon cards in hand!) */}
      <div className="tflank__stamps">
        {stamps.map((f) => {
          const then = f.on ? null : afterRoll && f.roll ? null : consequence(afterRoll ? { ...f, roll: null } : f);
          const grantsOffense = f.valence === 'favour' || /adv|sneak|ally|prone/i.test(`${f.name} ${then ?? ''}`);
          return (
            <button
              key={f.id}
              type="button"
              className="hpost hpost--tgt"
              data-valence={f.valence ?? 'none'}
              data-state-id={f.id}
              aria-pressed={f.on}
              onPointerEnter={() => {
                if (grantsOffense && !f.on) setHoverIgnite(true);
                setProv({
                  title: `Target · ${f.name}`,
                  detail: f.on ? 'Active on current target. Click to clear.' : then ? `Grants: ${then}` : 'Toggle target situation.',
                });
              }}
              onPointerLeave={() => {
                setHoverIgnite(false);
                setProv(null);
              }}
              onClick={(e) => {
                sfx('click');
                setHoverIgnite(false);
                fx.play(f.on ? 'disarm' : 'arm', {
                  at: e.currentTarget,
                  valence: f.valence === 'harm' ? 'harm' : 'favour',
                });
                act.toggleState(f.group, f.id);
              }}
            >
              <span className="hpost__mark" aria-hidden="true">
                <Mark group="situation" id={f.tag} size={16} />
              </span>
              <span className="hpost__txt">
                <b>{f.short}</b>
                <small>{f.on ? 'Active' : (then ?? 'Off')}</small>
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Follow-Up Rider (Booming Blade / Green-Flame) */}
      {rider && (
        <button
          type="button"
          className="tflank__rider"
          aria-keyshortcuts="R"
          onClick={(e) => {
            setRollOriginFromEl(e.currentTarget, rider.riderId);
            act.rollRider(rider.attackId, rider.riderId);
            setRider(null);
          }}
        >
          <small>{view.attacks.find((a) => a.id === rider.attackId)?.name ?? 'Rider'}</small>
          <b>
            {/move/i.test(rider.label) ? 'Target Moved!' : rider.label} · {rider.dice}
          </b>
          <Key>R</Key>
        </button>
      )}

      {/* Unmistakable Crimson Enemy Attack Clash Trigger */}
      <button
        type="button"
        className="strike-me"
        disabled={live.atZero}
        aria-keyshortcuts="D"
        aria-label="Enemy attacks you: enter their attack roll and damage"
        onClick={triggerIncoming}
      >
        <span className="strike-me__ico" aria-hidden="true">
          <Icon name="sword" size={16} />
        </span>
        <span className="strike-me__txt">
          <b>STRIKE ME</b>
          <small>Enemy attack clash</small>
        </span>
        <Key>D</Key>
      </button>
    </aside>
  );
}
