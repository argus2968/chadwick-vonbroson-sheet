/**
 * HeroStandee: Layout 1 BG3 Hero Cockpit on the left flank of the Duel Arena.
 * Keyed strictly off universal 5e state tags (zero character hardcoding):
 * - Portrait Medallion (editable in F2 mode) with Displacement twin plates, Flight lines & Concentration rune halo
 * - ONE Unified Active Effects, Stances & Conditions Tray:
 *     * Live active auras (Cloak of Displacement, Concentration [flashes REPLACES CONC! on conc-spell hover],
 *       Shield +5, Death Ward, Flight) + Clickable Stances (Hidden, Steady Aim, Dodging) +
 *       Active Conditions + Exhaustion + [+ Condition K] right in the exact same tray!
 * - Live Hover Provenance Inspector Strip (explains exact 5e source & math on hover without covering popups)
 * - 1-Click 6-Save Strip + Gemstone Fate & Reserve Pool Rack + Compact Manual Override drawer
 */
import { useEffect, useState } from 'react';
import { sheetStore, useSheet } from '../../store/store';
import { Key, useRoll } from '../primitives/kit';
import { useTip } from '../primitives/Tooltip';
import { PlateSplit, fx } from '../seams/fx';
import { Mark, PoolMark } from '../seams/marks';
import { sfx } from '../seams/sound';
import { signed } from '../view/format';
import { usePlay } from '../view/PlayContext';
import type { FactView } from '../view/controller';
import { shrink, useImages } from '../view/images';
import { useRollBarPress, useSneakCycle } from '../play/combat/RollBar';
import { outlookWords } from '../play/combat/words';
import { useEditing } from '../play/editing/editMode';
import type { TableCard } from '../table/hand';
import { Boons } from '../table/Rail';
import { pressThing, useTable } from '../table/store';
import { ReactivePortrait } from '../gpu/ReactivePortrait';
import { useRoster } from '../../store/roster';
import { ClassCrestSvg } from './ClassCrests';
import { defaultPortraitFor } from './defaultPortraits';
import { consequence, stampsOf, useFocus } from './primitives';
import { StandeeSculptFrame } from './SculptedFrames';

function PostureBtn({ f, after, note }: { f: FactView; after: boolean; note?: string | null }) {
  const { act } = usePlay();
  const tip = useTip();
  const setHoverIgnite = useTable((s) => s.setHoverIgnite);
  const setProv = useTable((s) => s.setProv);
  const then = f.on ? null : after && f.roll ? null : consequence(after ? { ...f, roll: null } : f);
  const grantsOffense = f.valence === 'favour' || /unseen|aim|adv|sneak/i.test(`${f.tag} ${f.name} ${then ?? ''}`);
  const t = tip(`state:${f.id}`);
  return (
    <button
      type="button"
      className="hpost"
      data-valence={f.valence ?? 'none'}
      data-state-id={f.id}
      data-pending={note ? 'true' : undefined}
      aria-pressed={f.on}
      aria-label={`${f.name}: ${f.on ? 'active' : 'off'}.${note ? ` ${note}.` : ''}${then ? ` Gives: ${then}.` : ''}`}
      onPointerEnter={(e) => {
        t?.onPointerEnter(e as never);
        if (grantsOffense && !f.on) setHoverIgnite(true);
        setProv({
          title: f.name,
          detail: f.on ? (note ?? 'Active posture. Click to toggle off.') : (then ? `Gives: ${then}` : 'Click to toggle posture.'),
        });
      }}
      onPointerMove={(e) => t?.onPointerMove(e as never)}
      onPointerLeave={(e) => {
        t?.onPointerLeave(e as never);
        setHoverIgnite(false);
        setProv(null);
      }}
      onClick={(e) => {
        t?.onPointerLeave(e as never);
        setHoverIgnite(false);
        sfx('click');
        fx.play(f.on ? 'disarm' : 'arm', { at: e.currentTarget, valence: f.valence === 'harm' ? 'harm' : 'favour' });
        act.toggleState(f.group, f.id);
      }}
    >
      <span className="hpost__mark" aria-hidden="true">
        <Mark group="situation" id={f.tag} size={15} />
      </span>
      <span className="hpost__txt">
        <b>{f.short}</b>
        <small>{note ?? (f.on ? 'Active' : (then ?? 'Off'))}</small>
      </span>
    </button>
  );
}

/** 1-Click 6-Save Strip with live provenance readout on hover. */
function SaveStrip() {
  const { view, outlook } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const setProv = useTable((s) => s.setProv);

  return (
    <div className="hsaves" role="group" aria-label="1-click saving throws">
      <span className="hflank__cap">Saving Throws</span>
      <div className="hsaves__grid">
        {view.saves.map((s) => {
          const o = outlook(s.roll);
          const mode = o.flat10 ? 'flat' : o.canceled ? 'cancel' : o.mode;
          const t = tip(s.term ?? `roll:${s.roll.id}`);
          const breakdown = s.roll.parts?.map((p) => `${signed(p.value)} ${p.label}`).join(' · ') ?? '';
          return (
            <button
              key={s.key}
              type="button"
              className="hsave"
              data-prof={s.proficient || undefined}
              data-mode={mode !== 'normal' ? mode : undefined}
              data-roll={s.roll.id}
              aria-label={`Roll ${s.name} saving throw, ${signed(s.roll.bonus)}${s.proficient ? ', proficient' : ''}${mode !== 'normal' ? `, ${outlookWords(o)}` : ''}`}
              onPointerEnter={(e) => {
                t?.onPointerEnter(e as never);
                setProv({
                  title: `${s.name} Save (${signed(s.roll.bonus)})`,
                  detail: breakdown || (s.proficient ? 'Proficient saving throw.' : 'Base ability saving throw.'),
                });
              }}
              onPointerMove={(e) => t?.onPointerMove(e as never)}
              onPointerLeave={(e) => {
                t?.onPointerLeave(e as never);
                setProv(null);
              }}
              onClick={(e) => roll(s.roll, e)}
            >
              <span className="hsave__top">
                <i className="hsave__dot" aria-hidden="true" />
                <span className="hsave__key">{s.key}</span>
                {mode !== 'normal' && mode !== 'cancel' && (
                  <span className="hsave__adv" aria-hidden="true">
                    {o.flat10 ? '10' : <PoolMark pool={o.pool} mode={o.mode} size={10} />}
                  </span>
                )}
              </span>
              <b className="hsave__val">{signed(s.roll.bonus)}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function HeroStandee({ cards, dc }: { cards: TableCard[]; dc: number | null }) {
  const c = usePlay();
  const { view, live, act, speed, cloakSuppressedBy } = c;
  const kept = useSheet((s) => s.character.identity.portrait ?? null);
  const portrait = kept && kept.startsWith('data:image/') ? kept : defaultPortraitFor(view.identity.name);
  const editingName = useEditing('name');
  const pressBar = useRollBarPress();
  const cycleSneak = useSneakCycle();
  const focus = useFocus(cards);
  const hide = useTable((s) => s.hide);
  const hoverConc = useTable((s) => s.hoverConc);
  const prov = useTable((s) => s.prov);
  const setProv = useTable((s) => s.setProv);
  const [handOpen, setHandOpen] = useState(false);

  // Migrate any browser-local portrait into character record once
  useEffect(() => {
    const old = useImages.getState().portrait;
    if (!old) return;
    if (!sheetStore().getState().character.identity.portrait) act.command('updateIdentity', { patch: { portrait: old } });
    void useImages.getState().setPortrait(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setPortrait = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    try {
      act.command('updateIdentity', { patch: { portrait: await shrink(file, 640) } });
      useRoster.getState().syncActive();
    } catch {
      /* ignore unreadable image */
    }
  };

  const onTags = new Set([
    ...view.states.self.filter((d) => live.states.includes(d.id)).map((d) => d.tag),
    ...view.states.conditions.filter((d) => live.conditions.includes(d.id)).map((d) => d.tag),
  ]);
  const unseen = onTags.has('unseen') || onTags.has('invisible');
  const cloakOn = live.cloakOn && !live.atZero && !cloakSuppressedBy;
  const flying = /fly|hover/i.test(speed.unit) && !speed.zero && !live.atZero;
  const concSpell = live.concentration
    ? (view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ??
      (view.spells ?? []).find((s) => s.id === live.concentration)?.name ??
      'Concentrating')
    : null;
  const low = live.hp <= view.vitals.hpMax / 4;
  const down = live.atZero;
  const concWarn = !!concSpell && hoverConc;

  const facts = focus?.attack ? c.facts(focus.attack.id) : [];
  const stamps = stampsOf(view.states.self, live.states, facts, 'states');
  const conditions = view.states.conditions.filter((d) => live.conditions.includes(d.id));
  const sa = focus?.attack ? c.sneak(focus.attack) : null;
  const byHand = live.rollMode !== 'normal' || live.sneakMode !== 'auto';
  const afterRoll = live.lastRoll?.kind === 'd20' && live.lastRoll.spec.kind === 'attack';

  const pressHand = (mode: 'adv' | 'dis') => {
    const armed = live.clockworkArmed;
    pressBar(mode);
    if (armed) {
      useTable
        .getState()
        .tell('Clockwork Amulet', 'Disarmed: advantage or disadvantage set by hand takes its place.');
    }
  };

  const guidance = view.explore.guidance;
  const guidanceOn = !!guidance.id && live.concentration === guidance.id;
  const primaryClassId = view.identity.classes[0]?.name.toLowerCase();

  const standeeFace = (
    <div className="hstand__inner">
      <i className="hstand__bg" aria-hidden="true" />
      <i className="hstand__dots" aria-hidden="true" />
      {concSpell && <i className="hstand__rune" aria-hidden="true" />}
      {portrait ? (
        <ReactivePortrait
          src={portrait}
          alt={`Portrait of ${view.identity.name}`}
          cloakOn={cloakOn}
          unseen={unseen}
          concentrating={!!concSpell}
          lowHp={live.hp <= view.vitals.hpMax / 2}
          down={down}
        />
      ) : (
        <div className="hstand__crest" aria-hidden="true">
          <ClassCrestSvg classId={primaryClassId} size={56} />
          <div className="hstand__crest-txt">
            <span className="hstand__mono">{view.identity.monogram}</span>
            <small className="hstand__sub">{view.identity.classes.map((cl) => `${cl.name} ${cl.level}`).join(' · ')}</small>
          </div>
        </div>
      )}
      <label
        className={`hstand__upload${editingName ? '' : ' hstand__upload--hover'}`}
        aria-label={portrait ? 'Change portrait' : 'Upload portrait'}
        title={portrait ? 'Upload a new portrait image' : 'Upload character portrait'}
      >
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void setPortrait(f);
            e.target.value = '';
          }}
        />
        <span>{portrait ? 'Change Portrait' : '+ Portrait'}</span>
      </label>
      {unseen && !down && (
        <span className="hstand__unseen-tag" aria-hidden="true">
          UNSEEN · ADV
        </span>
      )}
      {down && (
        <span className="hstand__banner" data-tone="bad">
          {live.fate?.kind === 'dead' ? 'DEAD' : live.fate?.kind === 'stable' ? 'STABLE · 0 HP' : 'DOWN · 0 HP'}
        </span>
      )}
    </div>
  );

  return (
    <aside
      className="hflank"
      aria-label="Hero cockpit: presence, active effects, saves, and resources"
      data-cloak={cloakOn ? 'on' : 'off'}
      data-hover={flying || undefined}
      data-unseen={unseen || undefined}
      data-conc={!!concSpell || undefined}
      data-low={low || undefined}
      data-down={down || undefined}
    >
      {/* Living Hero Standee Card — Monumental Sculpted Bust Frame */}
      <div className="hstand">
        <StandeeSculptFrame
          name={view.identity.name}
          subtitle={view.identity.classes.map((cl) => `${cl.name} ${cl.level}`).join(' · ')}
          level={view.identity.level}
        >
          <PlateSplit
            active={cloakOn}
            drift={2.2}
            offset={6}
            inks={{ stock: 'var(--paper)', spot2: 'var(--defence)', spot: 'var(--offence)' }}
            ghost={<div className="hstand__ghost" />}
          >
            {standeeFace}
          </PlateSplit>
        </StandeeSculptFrame>

        {flying && (
          <div className="hstand__hover-lines" aria-hidden="true">
            <i />
            <i />
          </div>
        )}
      </div>

      {/* ONE UNIFIED ACTIVE EFFECTS, STANCES & CONDITIONS TRAY */}
      <div className="hflank__block hflank__effects">
        <span className="hflank__cap">Active Effects &amp; Conditions</span>

        {/* Interactive Active Auras + Conditions in one scannable bar */}
        <div className="hconds hauras-unified" role="group" aria-label="Active effects and conditions">
          {view.vitals.cloak && !down && (
            <button
              type="button"
              className="haura-chip"
              data-territory="defence"
              data-on={cloakOn}
              aria-pressed={cloakOn}
              onPointerEnter={() =>
                setProv({
                  title: view.vitals.cloak!.name,
                  detail: cloakOn
                    ? 'Attackers have Disadvantage against you until you take damage.'
                    : cloakSuppressedBy
                      ? `Suppressed by ${cloakSuppressedBy}.`
                      : 'Offline until start of your next turn. Click to toggle.',
                })
              }
              onPointerLeave={() => setProv(null)}
              onClick={() => {
                sfx('click');
                useTable.getState().setCloakByHand(cloakOn);
                act.command('setCloakOn', { on: !live.cloakOn });
              }}
            >
              <b>Cloak</b>
              <small>{cloakOn ? 'Disadv' : 'Off'}</small>
            </button>
          )}

          {concSpell && (
            <button
              type="button"
              className="haura-chip"
              data-territory="arcane"
              data-on="true"
              data-warn={concWarn || undefined}
              onPointerEnter={() =>
                setProv({
                  title: `Concentration · ${concSpell}`,
                  detail: 'Active concentration spell. Click to inspect or drop concentration.',
                })
              }
              onPointerLeave={() => setProv(null)}
              onClick={(e) => pressThing('concentration', 'concentration', e.currentTarget)}
            >
              <Mark group="situation" id="concentration" size={11} />
              <b>{concSpell}</b>
              {concWarn && <small className="haura-chip__warn">REPLACED!</small>}
            </button>
          )}

          {live.shieldUp && (
            <button
              type="button"
              className="haura-chip"
              data-territory="defence"
              data-on="true"
              onPointerEnter={() =>
                setProv({
                  title: `Shield (+${view.vitals.shieldSpellBonus} AC)`,
                  detail: 'Active until start of your next turn; also blocks Magic Missile.',
                })
              }
              onPointerLeave={() => setProv(null)}
              onClick={(e) => pressThing('ac', 'ac', e.currentTarget)}
            >
              <b>Shield +{view.vitals.shieldSpellBonus}</b>
            </button>
          )}

          {live.ward && (
            <button
              type="button"
              className="haura-chip"
              data-territory="heal"
              data-on="true"
              onPointerEnter={() =>
                setProv({
                  title: view.vitals.ward.name,
                  detail: 'First time you would drop to 0 HP, drop to 1 HP instead.',
                })
              }
              onPointerLeave={() => setProv(null)}
              onClick={(e) => pressThing('hp', 'hp', e.currentTarget)}
            >
              <b>{view.vitals.ward.name}</b>
            </button>
          )}

          {conditions.map((d) => (
            <button
              key={d.id}
              type="button"
              className="hcond"
              data-thing="state"
              data-valence="harm"
              onPointerEnter={() =>
                setProv({
                  title: `Condition · ${d.name}`,
                  detail: 'Active condition affecting your character. Click to inspect or clear.',
                })
              }
              onPointerLeave={() => setProv(null)}
              onClick={(e) => pressThing('state', `conditions:${d.id}`, e.currentTarget)}
            >
              <Mark group="condition" id={d.tag} size={13} />
              <b>{d.name}</b>
            </button>
          ))}

          {live.exhaustion > 0 && (
            <button
              type="button"
              className="hcond"
              data-thing="effect"
              data-valence="harm"
              onPointerEnter={() =>
                setProv({
                  title: `Exhaustion Level ${live.exhaustion}`,
                  detail: 'Cumulative 5e exhaustion penalty. Click to adjust level.',
                })
              }
              onPointerLeave={() => setProv(null)}
              onClick={(e) => pressThing('effect', 'exhaustion', e.currentTarget)}
            >
              <Mark group="condition" id="exhaustion" size={13} />
              <b>Exhaustion {live.exhaustion}</b>
            </button>
          )}

          <button
            type="button"
            className="hcond hcond--add"
            data-condition-key
            data-first-condition
            aria-keyshortcuts="K"
            onClick={() => act.setPickerOpen(true)}
          >
            <span>{conditions.length === 0 ? '+ Condition' : '+ More'}</span>
            <Key>K</Key>
          </button>
        </div>

        {/* Clickable Combat Stances OR Scene Buffs */}
        {live.tab === 'combat' ? (
          <div className="hpost-grid">
            {stamps.map((f) => (
              <PostureBtn
                key={f.id}
                f={f}
                after={afterRoll}
                note={f.tag === 'unseen' && f.on && hide ? `Stealth ${hide.total}?` : null}
              />
            ))}
          </div>
        ) : (
          <div className="hscene-buffs">
            {guidance.term && (
              <button
                type="button"
                className="hpost"
                data-territory="arcane"
                aria-pressed={guidanceOn}
                onClick={() => {
                  sfx('click');
                  act.setConcentration(guidanceOn ? null : guidance.id);
                }}
              >
                <span className="hpost__mark">
                  <Mark group="situation" id="concentration" size={15} />
                </span>
                <span className="hpost__txt">
                  <b>{guidance.name}</b>
                  <small>{guidanceOn ? '+1d4 active' : '+1d4 checks [B]'}</small>
                </span>
              </button>
            )}
            {stamps
              .filter((s) => s.tag === 'unseen')
              .map((f) => (
                <PostureBtn key={f.id} f={f} after={false} />
              ))}
          </div>
        )}

        {/* Live Hover Provenance Readout */}
        <div className="hprov" data-live={!!prov || undefined} aria-live="polite">
          {prov ? (
            <>
              <b>{prov.title}:</b> <span>{prov.detail}</span>
            </>
          ) : (
            <span className="hprov__idle">Hover any aura, save, or stance to inspect its 5e source &amp; math.</span>
          )}
        </div>
      </div>

      {/* 1-Click 6-Save Strip */}
      <SaveStrip />

      {/* Physical Boon / Gemstone Resource Rack (Slots, Ring, Lucky, Favored, Inspiration) */}
      <div className="hflank__boons">
        <span className="hflank__cap">Spell Gems &amp; Fate Reserve</span>
        <Boons cards={cards} dc={dc} />
      </div>

      {/* Compact Manual Override Toggle */}
      <div className="hflank__hand">
        <button
          type="button"
          className="hhand__toggle"
          data-on={byHand || undefined}
          aria-expanded={handOpen || byHand}
          onClick={() => setHandOpen((v) => !v)}
        >
          <span>Manual Override</span>
          <b>{byHand ? 'Active' : handOpen ? '−' : '+'}</b>
        </button>
        {(handOpen || byHand) && (
          <div className="hhand__bar" role="group" aria-label="Manual roll overrides">
            <button
              type="button"
              className="hhand__btn"
              aria-pressed={live.rollMode === 'adv'}
              onClick={() => pressHand('adv')}
            >
              Adv <Key>A</Key>
            </button>
            <button
              type="button"
              className="hhand__btn"
              data-valence="harm"
              aria-pressed={live.rollMode === 'dis'}
              onClick={() => pressHand('dis')}
            >
              Dis <Key>X</Key>
            </button>
            {live.tab === 'combat' && sa && (
              <button
                type="button"
                className="hhand__btn"
                data-applies={live.sneakMode === 'hold' ? false : live.sneakMode === 'apply' ? true : sa.applies}
                aria-pressed={live.sneakMode !== 'auto'}
                onClick={cycleSneak}
              >
                Sneak: {live.sneakMode} <Key>B</Key>
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
