/**
 * EncounterRoster: Living Multi-Enemy Tactical Flank on the right side of the Duel Arena.
 * Replaces the empty single-bullseye column with:
 * - Active Foe Hero Standee (editable name, AC bracket slip trigger, cumulative damage dealt,
 *   active Booming Blade/rider mark, brief 1.8s comic hit burst)
 * - Multi-Foe Encounter Roster (+ Foe, switch active target, drag-to-target snapping onto ANY
 *   individual foe row, cumulative per-foe damage tally, defeated toggle, encounter reset)
 * - Target Fiction Switches (Grants Advantage, Ally in 5 ft, Crowded)
 * - Unmistakable Crimson "⚔ STRIKE ME [D]" Enemy Attack Clash Trigger
 */
import { useEffect, useRef, useState } from 'react';
import { Key } from '../primitives/kit';
import { fx } from '../seams/fx';
import { Mark } from '../seams/marks';
import { sfx } from '../seams/sound';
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

export function EncounterRoster({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live, view, act } = c;
  const slipOn = useTable((s) => s.slip?.kind === 'target');
  const rider = useTable((s) => s.rider);
  const setRider = useTable((s) => s.setRider);
  const setAsk = useTable((s) => s.setAsk);
  const struck = useTable((s) => s.struck);
  const rolling = useTable((s) => s.rolling);

  const foes = useTable((s) => s.foes);
  const activeFoeId = useTable((s) => s.activeFoeId);
  const renameFoe = useTable((s) => s.renameFoe);
  const toggleFoeDefeated = useTable((s) => s.toggleFoeDefeated);
  const resetFoes = useTable((s) => s.resetFoes);

  const dragActive = useCardDrag((s) => s.active && s.isAttack);
  const dragOver = useCardDrag((s) => s.active && s.overZone === 'target');
  const dragFoeId = useCardDrag((s) => (s.active ? s.overFoeId : null));
  const focus = useFocus(cards);

  const activeFoe = foes.find((f) => f.id === activeFoeId) ?? foes[0]!;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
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
    foes.some((f) => f.damageDealt > 0 || f.defeated || f.ac !== null || f.targetStates.length > 0);

  const triggerIncoming = () => {
    sfx('click');
    setAsk({ kind: 'incoming' });
    window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-hotkey="d"]')?.focus(), 20);
  };

  return (
    <aside
      className="tflank"
      aria-label="Encounter roster and target"
      data-target-drop
      data-drop-armed={dragActive || undefined}
      data-drop-over={dragOver || undefined}
      data-struck={hit?.kind}
    >
      {/* Active Foe Hero Standee Card */}
      <div
        className="tstand"
        data-known={live.target.ac !== null || undefined}
        data-open={slipOn || undefined}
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
                ✎
              </span>
            </button>
          )}

          {activeFoe.damageDealt > 0 && (
            <span className="tstand__dealt" title={`Total damage dealt to ${activeFoe.name}`}>
              <b>{activeFoe.damageDealt}</b> DMG
            </span>
          )}
        </div>

        <button
          type="button"
          className="tstand__body"
          data-thing="target"
          aria-expanded={slipOn}
          aria-label={`${activeFoe.name}. Armor class ${ac}. Click to set AC or switch target`}
          onClick={(e) => pressThing('target', 'target', e.currentTarget)}
        >
          <span className="tstand__fig" aria-hidden="true">
            <Mark group="situation" id="target" size={44} tone="spot" />
          </span>
          <span className="tstand__ac">
            <small>AC</small>
            <b key={ac} data-long={ac.length > 3 || undefined}>
              {ac}
            </b>
          </span>
        </button>

        <span className="tstand__hint">
          {dragOver
            ? dragFoeId === activeFoe.id
              ? `STRIKE ${activeFoe.name.toUpperCase()}!`
              : 'RELEASE TO STRIKE!'
            : 'Click AC to set · Drop attack cards here'}
        </span>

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

        <ul className="foe-roster__list">
          {foes.map((foe) => {
            const active = foe.id === activeFoe.id;
            const dropHit = dragFoeId === foe.id;
            const acBadge = active ? foeAcBadge({ ...foe, ...live.target }) : foeAcBadge(foe);
            const hasRider = active ? !!rider : !!foe.rider;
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
                  <span className="foe-row__name">{foe.name}</span>
                  {hasRider && (
                    <span className="foe-row__rider" title={`Armed rider on ${foe.name}`}>
                      ⚡
                    </span>
                  )}
                  {acBadge && <span className="foe-row__ac">{acBadge}</span>}
                  <em className="foe-row__dmg">
                    {foe.defeated ? 'DOWN' : foe.damageDealt > 0 ? `${foe.damageDealt} dmg` : active ? 'Target' : '—'}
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

      {/* Target Fiction Switches */}
      <div className="tflank__stamps">
        {stamps.map((f) => {
          const then = f.on ? null : afterRoll && f.roll ? null : consequence(afterRoll ? { ...f, roll: null } : f);
          return (
            <button
              key={f.id}
              type="button"
              className="hpost hpost--tgt"
              data-valence={f.valence ?? 'none'}
              data-state-id={f.id}
              aria-pressed={f.on}
              onClick={(e) => {
                sfx('click');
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
          onClick={() => {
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
          ⚔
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
