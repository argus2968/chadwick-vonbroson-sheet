/**
 * DuelArena: Full-viewport (100dvh) AAA D&D 5e Tabletop Arena.
 * - Left Flank: Living HeroStandee (universal 5e visual tells + posture + Boon coin rack)
 * - Center Duel Mat: Synchronized Event resolution, Result Medallion (zero desync),
 *   Card Hover Tactical Preview, non-blocking 420ms Critical Hit Finishing Splash
 * - Scene-Adaptive Right Flank:
 *     * Combat  -> Encounter Target Standee (drag-drop target, AC bracket, Strike Stamps,
 *                  target fiction switches, Rider trigger, bold "⚔ STRIKE ME [D]" button!)
 *     * Explore -> Senses & Travel Horizon (giant Passive Perception/Insight/Investigation,
 *                  Blindsight/Darkvision arcs, quick Movement/Mount switcher, Exploration Kit)
 *     * Social  -> Persona & Disguise Dossier (Shiftweave 5-outfit switcher, Disguise Kit,
 *                  Standing/Role, Languages, Traits)
 * - Anchored Stage Footer: Scene Tabs (1/2/3), compact FOR THE DM receipt tape,
 *   Quick Dice Popover (🎲 [P]), and bold END TURN [N] lever.
 * - Bottom Dock: Full-size fanned CardHand.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { Mark } from '../seams/marks';
import { fx } from '../seams/fx';
import { sfx, resetCombo } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import type { FactView } from '../view/controller';
import type { StateDef } from '../view/types';
import { onPlayEvent } from '../view/feedback';
import { ConditionPicker } from '../play/combat/Conditions';
import { DicePad } from '../play/combat/DicePad';
import { useStateFeedback } from '../play/combat/feedback';
import { useMoment } from '../play/combat/moment';
import { Pools } from '../play/combat/Resources';
import { plainLine } from '../play/combat/words';
import { AttacksEdit } from '../play/editing/AttacksEdit';
import { useEditing } from '../play/editing/editMode';
import { KIND, useMoments } from '../play/Outcome';
import { SceneTabs } from '../play/Stage';
import { Event, settleOf } from '../table/Event';
import { useStageFeedback } from '../table/feedback';
import { buildHand, type TableCard } from '../table/hand';
import { useTableKeys } from '../table/keys';
import { FLIGHT_MS } from '../table/play';
import { EndTurn } from '../table/Rail';
import { targetWords, useFocus } from '../table/Situation';
import { Slip } from '../table/Slip';
import { pressThing, useTable } from '../table/store';
import { useRollDc } from '../table/TableStage';
import { TurnLine } from '../table/TurnLine';
import { attackOf, boostsFor, isConcentrationSave, isDeathSave, passed, stampOf } from '../table/verdict';
import { reducedMotion } from '../fx';
import { territoryOfRoll } from '../theme/territory';
import { CardHand } from './CardHand';
import { HeroStandee } from './HeroStandee';
import { TargetRibbon, useCardDrag } from './TargetRibbon';

function HandEdits() {
  const attacks = useEditing('attacks');
  const pools = useEditing('pools');
  if (!attacks && !pools) return null;
  return (
    <section className="aedit-bar" aria-label="Edit attacks and pools">
      {attacks && <AttacksEdit />}
      {pools && <Pools />}
    </section>
  );
}

function consequence(f: FactView): string | null {
  const parts: string[] = [];
  if (f.roll) parts.push(f.roll.flat10 ? 'counts as 10' : f.roll.mode === 'adv' ? `${f.roll.pool}d20` : f.roll.mode === 'dis' ? 'disadvantage' : '1d20');
  if (f.sneak) parts.push(f.sneak.applies ? 'Sneak' : 'no Sneak');
  return parts.length ? parts.join(' · ') : null;
}

function targetStampsOf(defs: readonly StateDef[], on: readonly string[], facts: FactView[]): FactView[] {
  const out: FactView[] = [];
  const make = (d: StateDef): FactView =>
    facts.find((f) => f.group === 'targetStates' && f.id === d.id) ?? {
      group: 'targetStates',
      id: d.id,
      name: d.name,
      short: d.short ?? d.name,
      tag: d.tag,
      on: on.includes(d.id),
      lead: !!d.lead,
      ...(d.valence ? { valence: d.valence } : {}),
      roll: null,
      sneak: null,
    };
  for (const d of defs) if (d.lead) out.push(make(d));
  for (const d of defs) if (!d.lead && on.includes(d.id)) out.push(make(d));
  return out;
}

/** Combat Right Flank: Encounter Target Standee + Fiction Toggles + Rider + Crimson "STRIKE ME [D]" */
function TargetStandee({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live, view, act } = c;
  const slipOn = useTable((s) => s.slip?.kind === 'target');
  const rider = useTable((s) => s.rider);
  const setRider = useTable((s) => s.setRider);
  const setAsk = useTable((s) => s.setAsk);
  const struck = useTable((s) => s.struck);
  const rolling = useTable((s) => s.rolling);
  const dragOver = useCardDrag((s) => s.active && s.overZone === 'target');
  const dragActive = useCardDrag((s) => s.active && s.isAttack);
  const focus = useFocus(cards);

  const facts = focus?.attack ? c.facts(focus.attack.id) : [];
  const stamps = targetStampsOf(view.states.target, live.targetStates, facts);
  const afterRoll =
    live.lastRoll?.kind === 'd20' &&
    live.lastRoll.spec.kind === 'attack' &&
    !!focus?.attack &&
    attackOf(c, live.lastRoll)?.id === focus.attack.id;
  const ac = targetWords(live.target);
  const hit = struck && !rolling ? struck : null;

  const triggerIncoming = () => {
    sfx('click');
    setAsk({ kind: 'incoming' });
    window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-hotkey="d"]')?.focus(), 20);
  };

  return (
    <aside
      className="tflank"
      aria-label="Encounter target"
      data-target-drop
      data-drop-armed={dragActive || undefined}
      data-drop-over={dragOver || undefined}
      data-struck={hit?.kind}
    >
      <button
        type="button"
        className="tstand"
        data-thing="target"
        data-known={live.target.ac !== null || undefined}
        data-open={slipOn || undefined}
        aria-expanded={slipOn}
        aria-label={`Encounter target. Armor class ${ac}. Click to set AC or switch target`}
        onClick={(e) => pressThing('target', 'target', e.currentTarget)}
      >
        <i className="tstand__bg" aria-hidden="true" />
        <i className="tstand__crosshair" aria-hidden="true" />
        <span className="tstand__cap">Encounter Target</span>
        <span className="tstand__fig" aria-hidden="true">
          <Mark group="situation" id="target" size={56} tone="spot" />
        </span>
        <span className="tstand__ac">
          <small>AC</small>
          <b key={ac} data-long={ac.length > 3 || undefined}>
            {ac}
          </b>
        </span>
        <span className="tstand__hint">{dragOver ? 'RELEASE TO STRIKE!' : 'Click AC · Drop attacks here'}</span>
        {hit && (
          <em key={hit.n} className="tstand__struck" data-kind={hit.kind} aria-hidden="true">
            {hit.text}
          </em>
        )}
      </button>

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
                <Mark group="situation" id={f.tag} size={17} />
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

      {/* Unmistakable Crimson Enemy Attack Trigger */}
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
          <small>Enemy attack roll</small>
        </span>
        <Key>D</Key>
      </button>
    </aside>
  );
}

/** Explore Right Flank: Senses & Travel Horizon */
function ExploreFlank() {
  const { view, live, act } = usePlay();
  return (
    <aside className="tflank tflank--scene" aria-label="Senses and travel">
      <div className="sflank__card">
        <span className="sflank__cap">Passive Senses</span>
        <div className="sflank__passives">
          {view.vitals.passives.map((p) => (
            <div key={p.label} className="spass">
              <b>{p.value}</b>
              <small>{p.label}</small>
            </div>
          ))}
        </div>
        {view.vitals.senses.length > 0 && (
          <div className="sflank__senses">
            {view.vitals.senses.map((s) => (
              <span key={s.name} className="ssense" title={s.source}>
                <b>{s.name}</b>
                <em>{s.range}</em>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="sflank__card">
        <span className="sflank__cap">Travel &amp; Speed</span>
        <div className="sflank__moves" role="radiogroup" aria-label="Movement mode">
          {view.vitals.moveModes.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              className="smove"
              aria-checked={live.moveMode === m.id}
              onClick={() => {
                sfx('click');
                act.setMoveMode(m.id);
              }}
            >
              <Mark group="move" id={m.type} size={15} />
              <span className="smove__txt">
                <b>{m.name}</b>
                <small>{m.note}</small>
              </span>
              <em>{m.speed}</em>
            </button>
          ))}
        </div>
      </div>

      {view.explore.kit.length > 0 && (
        <div className="sflank__card">
          <span className="sflank__cap">Field Kit</span>
          <ul className="sflank__kit">
            {view.explore.kit.slice(0, 4).map((k) => (
              <li key={k.itemId ?? k.name}>
                <button
                  type="button"
                  className="skit"
                  onClick={() => {
                    if (!k.itemId) return;
                    act.selectItem(k.itemId);
                    act.openPanel('inventory');
                  }}
                >
                  <b>{k.name}</b>
                  <small>{k.detail}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

/** Social Right Flank: Persona, Shiftweave Outfits & Disguise Dossier */
function SocialFlank() {
  const { view, live, act } = usePlay();
  const [outfitIdx, setOutfitIdx] = useState(0);
  const so = view.social;

  // Detect any Shiftweave / multi-outfit garment dynamically from inventory
  const shiftweave = live.items.find((i) => /shiftweave/i.test(i.name));
  const outfits = useMemo(() => {
    if (!shiftweave?.summary) return ['Traveler', 'Noble', 'Guild Clerk', 'Dockhand', 'Evening'];
    const m = shiftweave.summary.match(/:\s*([^.]+)/);
    if (m && m[1]) {
      const parts = m[1]
        .split(/,|;|\band\b/i)
        .map((s) => s.trim())
        .filter((s) => s.length > 2 && s.length < 28);
      if (parts.length >= 2) return parts.slice(0, 5);
    }
    return ['Traveler', 'Noble', 'Guild Clerk', 'Dockhand', 'Evening'];
  }, [shiftweave]);

  return (
    <aside className="tflank tflank--scene" aria-label="Persona and disguise">
      {shiftweave && (
        <div className="sflank__card">
          <span className="sflank__cap">Shiftweave · Active Look</span>
          <div className="soutfits" role="radiogroup" aria-label="Shiftweave outfits">
            {outfits.map((name, i) => (
              <button
                key={name}
                type="button"
                role="radio"
                className="soutfit"
                aria-checked={outfitIdx === i}
                onClick={() => {
                  sfx('click');
                  setOutfitIdx(i);
                  act.note(`Shiftweave: switched outfit to ${name}.`);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {(so.role.title || so.role.place) && (
        <div className="sflank__card">
          <span className="sflank__cap">Standing &amp; Credentials</span>
          <p className="sflank__role">
            <b>{so.role.title}</b>
            {so.role.place && <small>{so.role.place}</small>}
          </p>
        </div>
      )}

      {so.languages.length > 0 && (
        <div className="sflank__card">
          <span className="sflank__cap">Languages</span>
          <div className="slangs">
            {so.languages.map((l) => (
              <span key={l} className="slang">
                {l}
              </span>
            ))}
          </div>
        </div>
      )}

      {so.kit.length > 0 && (
        <div className="sflank__card">
          <span className="sflank__cap">Disguise &amp; Papers</span>
          <ul className="sflank__kit">
            {so.kit.slice(0, 4).map((k) => (
              <li key={k.itemId ?? k.name}>
                <button
                  type="button"
                  className="skit"
                  onClick={() => {
                    if (!k.itemId) return;
                    act.selectItem(k.itemId);
                    act.openPanel('inventory');
                  }}
                >
                  <b>{k.name}</b>
                  <small>{k.detail}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

/** Quick Dice Popover in the Stage Footer (P hotkey opens & focuses it!) */
function QuickDicePopover() {
  const [open, setOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (typing) return;
      if (e.key.toLowerCase() === 'p') {
        setOpen(true);
        window.setTimeout(() => {
          hostRef.current?.querySelector<HTMLElement>('[data-pad-die][tabindex="0"], [data-pad-die]')?.focus();
        }, 20);
      } else if (e.key === 'Escape' && open) {
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (open && hostRef.current && !hostRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  return (
    <div className="qdice" ref={hostRef}>
      <button
        type="button"
        className="qdice__btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-keyshortcuts="P"
        aria-label="Quick loose dice pad"
        onClick={() => {
          sfx('click');
          setOpen((v) => !v);
        }}
      >
        <Icon name="d20" size={14} />
        <span>Dice</span>
        <Key>P</Key>
      </button>
      {open && (
        <div className="qdice__pop" role="dialog" aria-label="Quick dice pad">
          <DicePad />
        </div>
      )}
    </div>
  );
}

export function DuelArena() {
  const c = usePlay();
  const { view, live, act } = c;
  const incoming = useTable((s) => s.ask?.kind === 'incoming' || s.incoming.roll !== '');
  const cards = useMemo(() => buildHand(c, { incoming }), [c, incoming]);
  const dc = useRollDc();
  useTableKeys(cards);
  useStateFeedback((id) => [...view.states.conditions, ...view.states.self].find((d) => d.id === id)?.valence);

  const r = live.lastRoll;
  const played = useTable((s) => s.played);
  const rolling = useTable((s) => s.rolling);
  const liftedId = useTable((s) => s.lifted);
  const liftedCard = useMemo(() => (liftedId ? cards.find((k) => k.id === liftedId) : undefined), [liftedId, cards]);
  const anyMoment = useMoments(c);
  const moment = live.atZero ? null : anyMoment;

  // Track performed vs still roll timing (same contract as TableStage)
  const seen = useRef(r?.seq ?? -1);
  const flewAt = useRef(0);
  const playedN = useRef(played?.n ?? 0);
  if ((played?.n ?? 0) !== playedN.current) {
    playedN.current = played?.n ?? 0;
    flewAt.current = performance.now();
  }
  const decided = useRef<{ seq: number; still: boolean; t0: number }>({ seq: r?.seq ?? -1, still: true, t0: 0 });
  if (r && decided.current.seq !== r.seq) {
    const boosted = r.kind === 'd20' && (r.boosts?.length ?? 0) > 0;
    const flew = !boosted && performance.now() - flewAt.current < 140 && !reducedMotion();
    decided.current = { seq: r.seq, still: r.seq <= seen.current, t0: flew ? FLIGHT_MS - 30 : 0 };
    seen.current = Math.max(seen.current, r.seq);
  }
  const still = !!r && decided.current.still;
  const t0 = still ? 0 : decided.current.t0;
  const settle =
    !r || still || reducedMotion()
      ? 0
      : r.kind === 'd20' && (r.boosts?.length ?? 0) > 0
        ? 320
        : settleOf(r, t0);
  useStageFeedback(settle, r?.seq);

  // Concentration save auto-resolution
  const ok = r?.kind === 'd20' ? passed(c, r, dc) : null;
  const canStillChange = r?.kind === 'd20' ? boostsFor(c, r, ok === false).length > 0 : false;
  const pending = r?.kind === 'd20' && isConcentrationSave(c, r) && live.concentrationDc !== null && !still;
  useEffect(() => {
    if (!pending || ok === null) return;
    if (ok) act.answerConcentration(true);
    else if (!canStillChange) act.answerConcentration(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, ok, canStillChange, r?.total]);

  // Non-blocking 420ms Persona x Spider-Verse Critical Hit Finishing Splash
  const crit = !!r && (r.kind === 'd20' ? r.nat20 && r.spec.kind === 'attack' : r.crit);
  const [critSplash, setCritSplash] = useState<number | null>(null);
  const lastCritSeq = useRef(-1);
  useEffect(() => {
    if (!r || !crit || still || rolling || lastCritSeq.current === r.seq) return;
    lastCritSeq.current = r.seq;
    sfx('crit-boom', 0, 0.95);
    setCritSplash(r.seq);
    const id = window.setTimeout(() => setCritSplash((cur) => (cur === r.seq ? null : cur)), 460);
    return () => window.clearTimeout(id);
  }, [r, crit, still, rolling]);

  // Subscribe to play events for undo/redo barks & target impact stamps
  useEffect(
    () =>
      onPlayEvent((e) => {
        const table = useTable.getState();
        if (e.kind === 'undo') {
          if (e.text === 'End turn') {
            table.clearStage();
            table.setIncoming({ roll: '', damage: '' });
          }
          table.tell('Undone', e.text ? plainLine(e.text) : 'The last step was taken back.');
        } else if (e.kind === 'redo') {
          table.tell('Redone', e.text ? plainLine(e.text) : 'The step is back.');
        } else if (e.kind === 'attack-miss') {
          table.strike('miss', 'MISS');
        } else if (e.kind === 'damage-dealt' && e.sourceId) {
          table.strike(e.tags.crit ? 'crit' : 'damage', `${e.tags.crit ? 'CRIT ' : ''}−${e.amount ?? ''}`);
        } else if (e.kind === 'new-turn') {
          resetCombo();
          sfx('turn-bell', 0, 0.7);
        }
      }),
    [],
  );

  // Clean stage on scene switch
  const tab = live.tab;
  const firstTab = useRef(tab);
  useEffect(() => {
    if (firstTab.current === tab) return;
    firstTab.current = tab;
    const table = useTable.getState();
    table.clearStage();
    table.setIncoming({ roll: '', damage: '' });
    table.openSlip(null);
    useMoment.getState().clear();
    act.dismissRoll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Turn handoff banner
  const phase = live.turn.phase;
  const firstPhase = useRef(phase);
  useEffect(() => {
    if (firstPhase.current === phase) return;
    firstPhase.current = phase;
    if (tab === 'combat') {
      sfx('turn-bell', 0, 0.65);
      useTable.getState().showBanner(phase === 'mine' ? 'YOUR TURN' : 'THEIR TURN', phase);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Track Cloak suppression cause
  const suppressedBy = c.cloakSuppressedBy;
  const cloakByHand = useTable((s) => s.cloakByHand);
  useEffect(() => {
    const table = useTable.getState();
    const was = table.cloakWhy;
    if (live.cloakOn) return table.setCloakWhy(null);
    if (suppressedBy) return table.setCloakWhy({ by: 'condition', name: suppressedBy, ended: false });
    if (was?.by === 'condition') return table.setCloakWhy({ ...was, ended: true });
    if (!was) table.setCloakWhy(cloakByHand ? { by: 'hand' } : { by: 'damage' });
  }, [live.cloakOn, suppressedBy, cloakByHand]);

  // Reset per-target fiction answers on New Target
  const targetKey = `${live.target.ac}|${live.target.hitAt}|${live.target.missAt}|${live.targetStates.length}`;
  useEffect(() => {
    if (live.target.ac === null && live.target.hitAt === null && live.target.missAt === null && live.targetStates.length === 0) {
      useTable.getState().forgetAnswers();
    }
  }, [targetKey, live.target, live.targetStates.length]);

  const hiddenOn = view.states.self.some((d) => d.tag === 'unseen' && live.states.includes(d.id));
  useEffect(() => {
    if (!hiddenOn) useTable.getState().setHide(null);
  }, [hiddenOn]);

  const ask = useTable((s) => s.ask);
  const banner = useTable((s) => s.banner);
  const stamp = moment ? null : stampOf(c, r, dc);
  const loose = !!r && r.kind === 'damage' && r.type === 'dice';
  const territory = moment ? moment.territory : r && !loose ? territoryOfRoll(r, view.attacks) : null;
  const deathRollOn = r?.kind === 'd20' && isDeathSave(c, r);
  const showMedallion = !ask && (!!r || !!moment) && (!live.atZero || deathRollOn);
  const kind = moment ? 'moment' : r ? (r.kind === 'd20' ? r.spec.kind : loose ? 'dice' : r.kind) : 'rest';

  return (
    <main
      className="arena-main stage"
      aria-label="The Arena"
      data-scene={live.tab}
      data-phase={live.turn.phase}
      data-down={live.atZero || undefined}
      data-fate={live.fate?.kind}
    >
      <i className="stage__alarm" aria-hidden="true" />

      {/* Turn Handoff Cut-In Banner */}
      {banner && (
        <div key={banner.n} className="abanner" data-phase={banner.phase} aria-hidden="true">
          <i className="abanner__plate" />
          <b>{banner.text}</b>
        </div>
      )}

      {/* Non-Blocking 420ms Persona x Spider-Verse Crit Finishing Beat */}
      {critSplash !== null && !reducedMotion() && (
        <div key={critSplash} className="crit-beat" aria-hidden="true">
          <i className="crit-beat__rays" />
          <div className="crit-beat__slash">
            <span>CRITICAL HIT!</span>
          </div>
        </div>
      )}

      {/* 3-Flank Duel Stage */}
      <div className="duel-stage">
        <HeroStandee cards={cards} dc={dc} />

        {/* Center Duel Mat */}
        <div className="duel-mat" data-territory={territory ?? undefined} data-rolling={rolling || undefined}>
          {/* Synchronized Result Total Medallion (single source of truth with Event.tsx `rolling`!) */}
          {showMedallion && (
            <div
              className="rmedal"
              data-territory={territory ?? undefined}
              data-crit={crit && !moment ? 'true' : undefined}
              data-rolling={rolling || undefined}
              data-verdict={!rolling && !moment && stamp ? (stamp.good ? 'good' : 'bad') : undefined}
            >
              {moment ? (
                <div className="rmedal__moment">
                  <b>{moment.title}</b>
                  <small>{moment.sub}</small>
                </div>
              ) : r ? (
                <>
                  <span className="rmedal__num" aria-live="polite">
                    {rolling ? '···' : r.total}
                  </span>
                  <span className="rmedal__meta">
                    <small>{KIND[kind] ?? 'Roll'}</small>
                    {!rolling && stamp && (
                      <em className="rmedal__stamp" data-good={stamp.good} data-crit={crit || undefined}>
                        {stamp.text}
                      </em>
                    )}
                  </span>
                </>
              ) : null}
            </div>
          )}

          {/* Core Rules Resolution Stage (Event.tsx) */}
          <Event cards={cards} still={still} t0={t0} dc={dc} />

          {/* Live Card Hover Tactical Preview Strip (visible when hovering a card while inspecting) */}
          {liftedCard && (
            <div className="hover-preview" data-territory={liftedCard.territory ?? undefined} aria-hidden="true">
              <span className="hover-preview__name">{liftedCard.name}</span>
              <span className="hover-preview__lines">
                {liftedCard.lines.slice(0, 2).map((l, i) => (
                  <span key={i} data-tone={l.tone ?? 'plain'}>
                    {l.text}
                  </span>
                ))}
                {!liftedCard.playable && liftedCard.whyLong && <span data-tone="bad">{liftedCard.whyLong}</span>}
              </span>
            </div>
          )}
        </div>

        {/* Scene-Adaptive Right Flank */}
        {live.tab === 'combat' ? (
          <TargetStandee cards={cards} />
        ) : live.tab === 'explore' ? (
          <ExploreFlank />
        ) : (
          <SocialFlank />
        )}
      </div>

      {/* Anchored Stage Footer: Scene Tabs | Compact FOR THE DM Tape | Quick Dice | END TURN */}
      <div className="stage-foot">
        <SceneTabs />
        <TurnLine />
        <div className="stage-foot__act">
          <QuickDicePopover />
          <EndTurn />
        </div>
      </div>

      {/* Unified Fanned Card Hand */}
      <CardHand cards={cards} />

      {/* Edit Mode & Floating Overlays */}
      <HandEdits />
      <ConditionPicker />
      <Slip cards={cards} />
      <TargetRibbon />
    </main>
  );
}
