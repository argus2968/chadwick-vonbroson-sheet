/**
 * DuelArena: Full-viewport (100dvh) Milestone 5 D&D 5e Tabletop Arena.
 * - Left Flank: Living HeroStandee (bespoke Chadwick portrait / universal monogram crest,
 *   1-Click 6-Save Strip, live 5e state tells, posture toggles, Fate & Reserve Boon rack)
 * - Center Duel Mat: Faceted beveled polyhedral dice + centered gravity-well VerdictCrest
 *   (single authoritative roll readout), Head-to-Head VS IncomingClash, non-blocking 420ms
 *   Crit Finishing Splash, live Card Hover Tactical Preview, Grimoire corner filigree
 * - Scene-Adaptive Right Flank:
 *     * Combat  -> Multi-Enemy EncounterRoster (active foe card, + Foe, inline rename,
 *                  cumulative damage tally, drag-to-foe snapping, fiction switches, STRIKE ME [D])
 *     * Explore -> Senses & Travel Horizon
 *     * Social  -> Persona & Shiftweave Disguise Dossier
 * - Anchored Stage Footer: Scene Tabs (1/2/3), TurnChronicle AI-DM Dispatch Bridge,
 *   Quick Dice Popover ([P]), and END TURN ([N]) lever.
 * - Bottom Dock: Collectible-grade fanned CardHand.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSheet } from '../../store/store';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { Mark } from '../seams/marks';
import { sfx, resetCombo } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { onPlayEvent } from '../view/feedback';
import { ConditionPicker } from '../play/combat/Conditions';
import { DicePad } from '../play/combat/DicePad';
import { useStateFeedback } from '../play/combat/feedback';
import { useMoment } from '../play/combat/moment';
import { Pools } from '../play/combat/Resources';
import { plainLine } from '../play/combat/words';
import { AttacksEdit } from '../play/editing/AttacksEdit';
import { useEditing } from '../play/editing/editMode';
import { Event, settleOf } from '../table/Event';
import { useStageFeedback } from '../table/feedback';
import { buildHand } from '../table/hand';
import { useTableKeys } from '../table/keys';
import { FLIGHT_MS } from '../table/play';
import { EndTurn } from '../table/Rail';
import { Slip } from '../table/Slip';
import { useTable } from '../table/store';
import { boostsFor, isConcentrationSave, passed } from '../table/verdict';
import { reducedMotion } from '../fx';
import { territoryOfRoll } from '../theme/territory';
import { CardHand } from './CardHand';
import { EncounterRoster } from './EncounterRoster';
import { HeroStandee } from './HeroStandee';
import { SceneTabs, useDismissable, useMoments, useRollDc } from './primitives';
import { TargetRibbon } from './TargetRibbon';
import { TurnChronicle } from './TurnChronicle';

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

/** Inlaid Chased-Brass Astrolabe / Illuminated Celestial Rose & Corner Arabesques. */
function MatAstrolabe() {
  const corner = 'M3 43 V11 Q3 3 11 3 H43 M9 33 V12 Q9 9 12 9 H33 M16 16 L24 24 M15 23 L23 15';
  return (
    <div className="duel-mat__filigree" aria-hidden="true">
      <svg className="duel-mat__astrolabe" viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice">
        <g className="astrolabe__rings" fill="none" stroke="currentColor">
          <circle cx="400" cy="260" r="112" strokeWidth="1.2" opacity="0.55" />
          <circle cx="400" cy="260" r="122" strokeWidth="0.9" strokeDasharray="3 6" opacity="0.45" />
          <circle cx="400" cy="260" r="186" strokeWidth="1.5" opacity="0.72" />
          <circle cx="400" cy="260" r="196" strokeWidth="0.95" strokeDasharray="1 9" opacity="0.5" />
          <circle cx="400" cy="260" r="264" strokeWidth="0.95" opacity="0.42" />
          <line x1="400" y1="22" x2="400" y2="498" strokeWidth="0.85" opacity="0.38" />
          <line x1="90" y1="260" x2="710" y2="260" strokeWidth="0.85" opacity="0.38" />
          <line x1="205" y1="65" x2="595" y2="455" strokeWidth="0.65" strokeDasharray="4 8" opacity="0.3" />
          <line x1="595" y1="65" x2="205" y2="455" strokeWidth="0.65" strokeDasharray="4 8" opacity="0.3" />
          <polygon points="400,58 408,74 400,82 392,74" fill="currentColor" stroke="none" opacity="0.65" />
          <polygon points="400,462 408,446 400,438 392,446" fill="currentColor" stroke="none" opacity="0.65" />
          <polygon points="198,260 214,252 222,260 214,268" fill="currentColor" stroke="none" opacity="0.65" />
          <polygon points="602,260 586,252 578,260 586,268" fill="currentColor" stroke="none" opacity="0.65" />
          <circle cx="268" cy="128" r="3.5" fill="currentColor" stroke="none" opacity="0.65" />
          <circle cx="532" cy="128" r="3.5" fill="currentColor" stroke="none" opacity="0.65" />
          <circle cx="268" cy="392" r="3.5" fill="currentColor" stroke="none" opacity="0.65" />
          <circle cx="532" cy="392" r="3.5" fill="currentColor" stroke="none" opacity="0.65" />
        </g>
      </svg>
      {(['tl', 'tr', 'bl', 'br'] as const).map((pos) => (
        <svg key={pos} className={`duel-mat__corner duel-mat__corner--${pos}`} viewBox="0 0 48 48">
          <path d={corner} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="11,11 15,8 18,12 14,15" fill="currentColor" />
        </svg>
      ))}
    </div>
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

const DEFAULT_SHIFTWEAVE_OUTFITS = ['Outfit 1', 'Outfit 2', 'Outfit 3', 'Outfit 4', 'Outfit 5'] as const;

/** Social Right Flank: Persona, Multi-Outfit Garment Switcher (ERLW Shiftweave) & Disguise Dossier */
function SocialFlank() {
  const { view, act } = usePlay();
  const items = useSheet((s) => s.character.items);
  const activeOutfits = useTable((s) => s.activeOutfits);
  const setActiveOutfit = useTable((s) => s.setActiveOutfit);
  const so = view.social;

  // Detect any worn/carried Shiftweave garment by its structured 5e special key (zero character hardcoding)
  const garment = useMemo(
    () =>
      items.find(
        (i) => i.qty > 0 && i.effects.some((e) => e.type === 'special' && e.key === 'shiftweave'),
      ) ?? null,
    [items],
  );

  const outfits = useMemo(() => {
    if (!garment) return [];
    const note = garment.note ?? '';
    const m = note.match(/:\s*([^.]+)/);
    if (m?.[1]) {
      const parts = m[1]
        .split(/,|;|\band\b/i)
        .map((s) => s.trim())
        .filter((s) => s.length > 2 && s.length < 28);
      if (parts.length >= 2) return parts.slice(0, 5);
    }
    return [...DEFAULT_SHIFTWEAVE_OUTFITS];
  }, [garment]);

  const outfitIdx = garment ? (activeOutfits[garment.id] ?? 0) : 0;

  return (
    <aside className="tflank tflank--scene" aria-label="Persona and disguise">
      {garment && outfits.length > 0 && (
        <div className="sflank__card">
          <span className="sflank__cap">{garment.name} · Active Look</span>
          <div className="soutfits" role="radiogroup" aria-label={`${garment.name} outfits`}>
            {outfits.map((name, i) => (
              <button
                key={name}
                type="button"
                role="radio"
                className="soutfit"
                aria-checked={outfitIdx === i}
                onClick={() => {
                  sfx('click');
                  setActiveOutfit(garment.id, i);
                  act.note(`${garment.name}: switched outfit to ${name}.`);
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

  useDismissable(hostRef, open, () => setOpen(false));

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
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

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

  // Track performed vs still roll timing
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

  // Non-blocking 460ms Persona x BG3 Critical Hit Finishing Splash + micro camera shake
  const crit = !!r && (r.kind === 'd20' ? r.nat20 && r.spec.kind === 'attack' : r.crit);
  const [critSplash, setCritSplash] = useState<number | null>(null);
  const lastCritSeq = useRef(-1);
  useEffect(() => {
    if (!r || !crit || still || rolling || lastCritSeq.current === r.seq) return;
    lastCritSeq.current = r.seq;
    sfx('crit-boom', 0, 0.95);
    useTable.getState().triggerImpact('crit');
    setCritSplash(r.seq);
    const id = window.setTimeout(() => setCritSplash((cur) => (cur === r.seq ? null : cur)), 460);
    return () => window.clearTimeout(id);
  }, [r, crit, still, rolling]);

  // Subscribe to play events for undo/redo barks, multi-foe damage tally, round tracking & strike bursts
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
          if (typeof e.amount === 'number' && e.amount > 0) {
            table.damageFoe(e.amount);
          }
          table.strike(e.tags.crit ? 'crit' : 'damage', `${e.tags.crit ? 'CRIT ' : ''}−${e.amount ?? ''}`);
          table.triggerImpact(e.tags.crit ? 'crit' : 'hit');
        } else if (e.kind === 'new-turn') {
          resetCombo();
          table.nextRound();
          sfx('turn-bell', 0, 0.7);
        } else if (e.kind === 'rest') {
          table.resetRound();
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

  // Continuously mirror live AC/bounds & targetStates onto the active foe (guarded on foe switches)
  const activeFoeId = useTable((s) => s.activeFoeId);
  const syncedFoeRef = useRef(activeFoeId);
  const targetStatesKey = live.targetStates.join(',');
  useEffect(() => {
    if (syncedFoeRef.current !== activeFoeId) {
      syncedFoeRef.current = activeFoeId;
      return;
    }
    useTable.getState().syncActiveFoe({
      ac: live.target.ac,
      hitAt: live.target.hitAt,
      missAt: live.target.missAt,
      targetStates: [...live.targetStates],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFoeId, live.target.ac, live.target.hitAt, live.target.missAt, targetStatesKey]);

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
  const impactBeat = useTable((s) => s.impactBeat);
  const loose = !!r && r.kind === 'damage' && r.type === 'dice';
  const territory = moment ? moment.territory : r && !loose ? territoryOfRoll(r, view.attacks) : null;
  // Result totals live strictly in the centered VerdictCrest — rmedal only fires for non-roll milestone moments!
  const showMoment = !ask && !!moment && !live.atZero;

  return (
    <main
      className="arena-main"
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

      {/* Non-Blocking 460ms Critical Hit Finishing Beat */}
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
        <div
          className="duel-mat"
          data-territory={territory ?? undefined}
          data-rolling={rolling || undefined}
          data-impact={impactBeat && !reducedMotion() ? impactBeat.kind : undefined}
        >
          <MatAstrolabe />

          {/* Kinetic Impact Shockwave Ring (Crit Gold Burst · Hit Slash · Shield Hex Ward · Arcane Sigil) */}
          {impactBeat && !reducedMotion() && (
            <i key={impactBeat.n} className="duel-mat__shockwave" data-kind={impactBeat.kind} aria-hidden="true" />
          )}

          {/* Non-Roll Milestone Splash (Shield AC boost, Short Rest, Level-Up) */}
          {showMoment && moment && (
            <div className="rmedal" data-territory={moment.territory ?? undefined}>
              <div className="rmedal__moment">
                <b>{moment.title}</b>
                <small>{moment.sub}</small>
              </div>
            </div>
          )}

          {/* Core Rules Resolution Stage (Event.tsx -> faceted dice + VerdictCrest + IncomingClash) */}
          <Event cards={cards} still={still} t0={t0} dc={dc} />

          {/* Zero-Shift Floating Card Hover Tactical Telemetry Pill */}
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
          <EncounterRoster cards={cards} />
        ) : live.tab === 'explore' ? (
          <ExploreFlank />
        ) : (
          <SocialFlank />
        )}
      </div>

      {/* Anchored Stage Footer: Scene Tabs | AI-DM TurnChronicle Bridge | Quick Dice | END TURN */}
      <div className="stage-foot">
        <SceneTabs />
        <TurnChronicle />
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
