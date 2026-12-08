/**
 * LevelUpModal: Universal 5e Guided Level-Up Wizard for ANY Character.
 * Works seamlessly on Chadwick, any newly created hero, any multiclass build,
 * or any imported D&D Beyond / Foundry character.
 *
 * Dispatches the undoable `guidedLevelUp` command directly through `sheetStore()`,
 * syncs the Roster, and lets players press Z anytime to undo!
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ALL_LEVELUP_CLASSES,
  guidedLevelUp,
  inspectLevelUp,
  resolveCharacterClasses,
  type LevelUpChoice,
  type LevelUpHpMode,
} from '../../engine/levelUp';
import {
  ARTIFICER_INFUSIONS,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
} from '../../model/catalog/builder5e';
import { EXPANDED_SPELLS, FEAT_CATALOG } from '../../model/catalog/expanded5e';
import { SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, SkillKey } from '../../model/types';
import { useRoster } from '../../store/roster';
import { sheetStore, useSheet } from '../../store/store';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { sfx } from '../seams/sound';
import { ClassCrestSvg } from './ClassCrests';
import { ModalSculptOverlay } from './SculptedFrames';
import { useGameNav } from './navigation';

const ABILITIES: readonly AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

export function LevelUpModal() {
  const open = useGameNav((s) => s.levelUpOpen);
  const close = useGameNav((s) => s.closeLevelUp);
  const character = useSheet((s) => s.character);
  const syncActive = useRoster((s) => s.syncActive);

  const existingClasses = useMemo(() => resolveCharacterClasses(character), [character]);
  const defaultClass = existingClasses[existingClasses.length - 1]?.name ?? 'Fighter';

  const [className, setClassName] = useState(defaultClass);
  const [subclass, setSubclass] = useState('');
  const [hpMode, setHpMode] = useState<LevelUpHpMode>(
    character.settings.houseRules.maxHpPerLevel ? 'max' : 'average',
  );
  const [hpRoll, setHpRoll] = useState<number>(6);
  const [asiMode, setAsiMode] = useState<'asi' | 'feat'>('asi');
  const [asiStatA, setAsiStatA] = useState<AbilityKey>('DEX');
  const [asiStatB, setAsiStatB] = useState<AbilityKey>('CON');
  const [asiSplit, setAsiSplit] = useState(false);
  const [featId, setFeatId] = useState(FEAT_CATALOG[0]!.id);
  const [fightingStyleId, setFightingStyleId] = useState('defense');
  const [pactBoonId, setPactBoonId] = useState('pact-blade');
  const [invocationIds, setInvocationIds] = useState<string[]>([]);
  const [metamagicIds, setMetamagicIds] = useState<string[]>([]);
  const [infusionIds, setInfusionIds] = useState<string[]>([]);
  const [expertiseSkills, setExpertiseSkills] = useState<SkillKey[]>([]);
  const [newSpellIds, setNewSpellIds] = useState<string[]>([]);
  const [spellQuery, setSpellQuery] = useState('');

  // Reset form defaults cleanly each time modal opens or hero changes
  useEffect(() => {
    if (!open) return;
    const classes = resolveCharacterClasses(character);
    const primary = classes[classes.length - 1]?.name ?? 'Fighter';
    setClassName(primary);
    setSubclass('');
    setHpMode(character.settings.houseRules.maxHpPerLevel ? 'max' : 'average');
    setHpRoll(Math.floor((classes[classes.length - 1]?.hitDie ?? 8) / 2) + 1);
    setAsiMode('asi');
    setAsiSplit(false);
    setInvocationIds([]);
    setMetamagicIds([]);
    setInfusionIds([]);
    setExpertiseSkills([]);
    setNewSpellIds([]);
    setSpellQuery('');
  }, [open, character.identity.name, character.level]);

  // Escape closes cleanly
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  const choice: LevelUpChoice = useMemo(
    () => ({
      className,
      subclass: subclass.trim() || undefined,
      hpMode,
      hpRoll,
      asiChoice:
        asiMode === 'feat'
          ? { kind: 'feat', featId }
          : {
              kind: 'asi',
              bonuses: asiSplit ? { [asiStatA]: 1, [asiStatB]: 1 } : { [asiStatA]: 2 },
            },
      fightingStyleId,
      pactBoonId,
      invocationIds,
      metamagicIds,
      infusionIds,
      expertiseSkills,
      newSpellIds,
    }),
    [
      className,
      subclass,
      hpMode,
      hpRoll,
      asiMode,
      featId,
      asiSplit,
      asiStatA,
      asiStatB,
      fightingStyleId,
      pactBoonId,
      invocationIds,
      metamagicIds,
      infusionIds,
      expertiseSkills,
      newSpellIds,
    ],
  );

  const info = useMemo(() => inspectLevelUp(character, choice), [character, choice]);

  const knownSpellIds = useMemo(() => new Set(character.spells.map((s) => s.id)), [character.spells]);
  const learnableSpells = useMemo(() => {
    const q = spellQuery.trim().toLowerCase();
    return EXPANDED_SPELLS.filter((sp) => {
      if (knownSpellIds.has(sp.id)) return false;
      if (sp.level > info.maxCastableSpellLevel) return false;
      if (!sp.classes.includes(info.className)) return false;
      if (!q) return true;
      return sp.name.toLowerCase().includes(q) || sp.brief.toLowerCase().includes(q);
    });
  }, [knownSpellIds, info.maxCastableSpellLevel, info.className, spellQuery]);

  if (!open) return null;

  const rollHitDie = () => {
    sfx('die-bounce');
    const rolled = 1 + Math.floor(Math.random() * info.hitDie);
    setHpRoll(rolled);
    setHpMode('rolled');
  };

  const toggleStr = (list: string[], setList: (v: string[]) => void, id: string) => {
    sfx('click');
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleConfirm = () => {
    if (!info.canLevelUp) return;
    const finalChoice: LevelUpChoice = {
      ...choice,
      asiChoice: info.hasAsi ? choice.asiChoice : { kind: 'none' },
      fightingStyleId: info.grantsFightingStyle ? fightingStyleId : undefined,
      pactBoonId: info.grantsPactBoon ? pactBoonId : undefined,
      invocationIds: info.grantsInvocations ? invocationIds : undefined,
      metamagicIds: info.grantsMetamagic ? metamagicIds : undefined,
      infusionIds: info.grantsInfusions ? infusionIds : undefined,
      expertiseSkills: info.grantsExpertise ? expertiseSkills : undefined,
    };
    const res = sheetStore().getState().dispatch(guidedLevelUp(finalChoice));
    if (res.ok) {
      sfx('turn-bell', 0, 0.8);
      syncActive();
      close();
    }
  };

  return createPortal(
    <div className="amodal" role="dialog" aria-modal="true" aria-label="Guided 5e Level-Up Wizard">
      <i className="amodal__veil" onPointerDown={close} aria-hidden="true" />
      <div className="amodal__shell lvup-shell">
        <ModalSculptOverlay />

        <header className="amodal__head">
          <div className="amodal__title">
            <span className="amodal__ico" aria-hidden="true">
              <Icon name="spark" size={18} />
            </span>
            <div>
              <span className="amodal__eyebrow">GUIDED 5E LEVEL-UP WIZARD</span>
              <h2>
                {character.identity.name}: Level {info.fromLevel} → Level {info.toLevel}
              </h2>
            </div>
          </div>
          <button type="button" className="amodal__close" onClick={close} aria-label="Close Level-Up Wizard">
            Close <Key>Esc</Key>
          </button>
        </header>

        <div className="amodal__body lvup-body">
          {!info.canLevelUp ? (
            <div className="cb-box">
              <h3>Maximum Level Reached (Level 20)</h3>
              <p>This champion has reached the pinnacle of mortal 5e progression.</p>
            </div>
          ) : (
            <div className="lvup-grid">
              {/* LEFT: INTERACTIVE CHOICES */}
              <div className="lvup-steps">
                {/* 1. CLASS TO ADVANCE OR MULTICLASS */}
                <section className="cb-box">
                  <h3>1. Choose Class to Advance (or Multiclass)</h3>
                  <div className="lvup-classes">
                    {existingClasses.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        className="lvup-cls-btn"
                        data-active={className === cl.name || undefined}
                        onClick={() => {
                          sfx('click');
                          setClassName(cl.name);
                          setSubclass('');
                        }}
                      >
                        <ClassCrestSvg classId={cl.id} size={32} />
                        <span>
                          <b>
                            {cl.name} {cl.level} → {cl.level + 1}
                          </b>
                          <small>{cl.subclass || `Hit Die d${cl.hitDie}`}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                  <label className="cb-field lvup-mc-pick">
                    <span>Or Add a New Multiclass (Lv 1):</span>
                    <select
                      aria-label="Choose class to advance or multiclass"
                      value={className}
                      onChange={(e) => {
                        sfx('click');
                        setClassName(e.target.value);
                        setSubclass('');
                      }}
                    >
                      {ALL_LEVELUP_CLASSES.map((cn) => (
                        <option key={cn} value={cn}>
                          {cn}
                          {existingClasses.some((x) => x.name === cn)
                            ? ` (Advance to Lv ${(existingClasses.find((x) => x.name === cn)?.level ?? 0) + 1})`
                            : ' (New Multiclass Lv 1)'}
                        </option>
                      ))}
                    </select>
                  </label>
                  {info.multiclassWarnings.length > 0 && (
                    <div className="cb-warn" role="note">
                      <b>PHB Multiclass Prerequisite Warning:</b> {info.multiclassWarnings.join(' · ')} (warning only — you can still apply).
                    </div>
                  )}
                </section>

                {/* 2. HIT POINTS */}
                <section className="cb-box">
                  <h3>
                    2. Hit Points (d{info.hitDie} {info.conMod >= 0 ? `+ ${info.conMod}` : `− ${-info.conMod}`} CON
                    {info.bonusHpPerLevel > 0 ? ` + ${info.bonusHpPerLevel} trait` : ''})
                  </h3>
                  <div className="lvup-hp-modes">
                    <button
                      type="button"
                      className="lvup-hp-card"
                      data-active={hpMode === 'average' || undefined}
                      onClick={() => {
                        sfx('click');
                        setHpMode('average');
                      }}
                    >
                      <small>FIXED AVERAGE (PHB)</small>
                      <b>+{info.hpGainAverage} HP</b>
                      <span>d{info.hitDie} avg ({Math.floor(info.hitDie / 2) + 1}) + CON</span>
                    </button>
                    <button
                      type="button"
                      className="lvup-hp-card"
                      data-active={hpMode === 'max' || undefined}
                      onClick={() => {
                        sfx('click');
                        setHpMode('max');
                      }}
                    >
                      <small>MAX DIE (HOUSE RULE)</small>
                      <b>+{info.hpGainMax} HP</b>
                      <span>Full d{info.hitDie} ({info.hitDie}) + CON</span>
                    </button>
                    <div className="lvup-hp-card" data-active={hpMode === 'rolled' || undefined}>
                      <small>ROLL HIT DIE</small>
                      <b>+{info.hpGainRolled} HP</b>
                      <div className="lvup-roll-row">
                        <input
                          type="number"
                          min={1}
                          max={info.hitDie}
                          value={hpRoll}
                          aria-label="Rolled hit die result"
                          onChange={(e) => {
                            setHpRoll(Math.max(1, Math.min(info.hitDie, Number(e.target.value) || 1)));
                            setHpMode('rolled');
                          }}
                        />
                        <button type="button" className="cb-mini cb-mini--go" onClick={rollHitDie}>
                          <Icon name="d20" size={12} /> Roll d{info.hitDie}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 3. SUBCLASS UNLOCK (IF APPLICABLE) */}
                {info.needsSubclass && (
                  <section className="cb-box cb-box--accent">
                    <h3>3. Choose Your {info.subclassTitle}</h3>
                    <div className="cb-choice-grid">
                      {info.subclassOptions.map((sub) => (
                        <button
                          key={sub.name}
                          type="button"
                          className="cb-choice-card"
                          data-active={subclass === sub.name || undefined}
                          onClick={() => {
                            sfx('click');
                            setSubclass(sub.name);
                          }}
                        >
                          <b>
                            {sub.name} <em>{sub.book}</em>
                          </b>
                          <small>{sub.brief}</small>
                        </button>
                      ))}
                    </div>
                    <label className="cb-field">
                      <span>Or Enter Custom / Homebrew {info.subclassTitle}</span>
                      <input
                        type="text"
                        value={subclass}
                        placeholder={`Custom ${info.subclassTitle}…`}
                        onChange={(e) => setSubclass(e.target.value)}
                      />
                    </label>
                  </section>
                )}

                {/* 4. ASI OR FEAT (IF APPLICABLE) */}
                {info.hasAsi && (
                  <section className="cb-box cb-box--accent">
                    <div className="cb-box__head">
                      <h3>Ability Score Improvement or Feat</h3>
                      <div className="cb-seg">
                        <button type="button" aria-pressed={asiMode === 'asi'} onClick={() => setAsiMode('asi')}>
                          +2 Ability Score
                        </button>
                        <button type="button" aria-pressed={asiMode === 'feat'} onClick={() => setAsiMode('feat')}>
                          Take a Feat
                        </button>
                      </div>
                    </div>
                    {asiMode === 'asi' ? (
                      <div className="cb-asi-pickers">
                        <select value={asiStatA} onChange={(e) => setAsiStatA(e.target.value as AbilityKey)}>
                          {ABILITIES.map((a) => (
                            <option key={a} value={a}>
                              {a} ({character.abilities[a]} → {Math.min(20, character.abilities[a] + (asiSplit ? 1 : 2))})
                            </option>
                          ))}
                        </select>
                        <button type="button" className="cb-mini" onClick={() => setAsiSplit((v) => !v)}>
                          {asiSplit ? 'Combine +2' : 'Split +1/+1'}
                        </button>
                        {asiSplit && (
                          <select value={asiStatB} onChange={(e) => setAsiStatB(e.target.value as AbilityKey)}>
                            {ABILITIES.filter((a) => a !== asiStatA).map((a) => (
                              <option key={a} value={a}>
                                {a} ({character.abilities[a]} → {Math.min(20, character.abilities[a] + 1)})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ) : (
                      <select
                        className="cb-select"
                        aria-label="Choose feat"
                        value={featId}
                        onChange={(e) => setFeatId(e.target.value)}
                      >
                        {FEAT_CATALOG.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({f.book}) — {f.brief}
                          </option>
                        ))}
                      </select>
                    )}
                  </section>
                )}

                {/* 5. CONDITIONAL CLASS CHOICES */}
                {info.grantsFightingStyle && (
                  <section className="cb-box">
                    <h3>Choose a Fighting Style</h3>
                    <div className="cb-choice-grid">
                      {FIGHTING_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          className="cb-choice-card"
                          data-active={fightingStyleId === st.id || undefined}
                          onClick={() => setFightingStyleId(st.id)}
                        >
                          <b>{st.name}</b>
                          <small>{st.brief}</small>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {info.grantsPactBoon && (
                  <section className="cb-box">
                    <h3>Choose Pact Boon</h3>
                    <div className="cb-choice-grid">
                      {PACT_BOONS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className="cb-choice-card"
                          data-active={pactBoonId === b.id || undefined}
                          onClick={() => setPactBoonId(b.id)}
                        >
                          <b>{b.name}</b>
                          <small>{b.brief}</small>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {info.grantsInvocations && (
                  <section className="cb-box">
                    <h3>Learn Eldritch Invocations</h3>
                    <div className="cb-chips">
                      {ELDRITCH_INVOCATIONS.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          className="cb-chip"
                          aria-pressed={invocationIds.includes(inv.id)}
                          onClick={() => toggleStr(invocationIds, setInvocationIds, inv.id)}
                        >
                          {inv.name}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {info.grantsMetamagic && (
                  <section className="cb-box">
                    <h3>Choose Metamagic Options</h3>
                    <div className="cb-chips">
                      {METAMAGIC_OPTIONS.map((mm) => (
                        <button
                          key={mm.id}
                          type="button"
                          className="cb-chip"
                          aria-pressed={metamagicIds.includes(mm.id)}
                          onClick={() => toggleStr(metamagicIds, setMetamagicIds, mm.id)}
                        >
                          {mm.name}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {info.grantsInfusions && (
                  <section className="cb-box">
                    <h3>Choose Artificer Infusions</h3>
                    <div className="cb-chips">
                      {ARTIFICER_INFUSIONS.map((inf) => (
                        <button
                          key={inf.id}
                          type="button"
                          className="cb-chip"
                          aria-pressed={infusionIds.includes(inf.id)}
                          onClick={() => toggleStr(infusionIds, setInfusionIds, inf.id)}
                        >
                          {inf.name}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {info.grantsExpertise && (
                  <section className="cb-box">
                    <h3>Upgrade Skills to Expertise (2× Proficiency)</h3>
                    <div className="cb-chips">
                      {SRD_SKILLS.filter((sk) => character.proficiencies.skills[sk.key] === 1).map((sk) => (
                        <button
                          key={sk.key}
                          type="button"
                          className="cb-chip"
                          aria-pressed={expertiseSkills.includes(sk.key)}
                          onClick={() =>
                            setExpertiseSkills((prev) =>
                              prev.includes(sk.key) ? prev.filter((x) => x !== sk.key) : [...prev, sk.key],
                            )
                          }
                        >
                          ★★ {sk.name}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* 6. NEW SPELLS (IF CASTER) */}
                {info.maxCastableSpellLevel > 0 && learnableSpells.length > 0 && (
                  <section className="cb-box">
                    <div className="cb-box__head">
                      <h3>Learn New Spells (Up to Lv {info.maxCastableSpellLevel})</h3>
                      <input
                        type="search"
                        className="cb-mini-search"
                        placeholder="Search spells…"
                        value={spellQuery}
                        onChange={(e) => setSpellQuery(e.target.value)}
                      />
                    </div>
                    <div className="cb-chips">
                      {learnableSpells.slice(0, 28).map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          className="cb-chip"
                          aria-pressed={newSpellIds.includes(sp.id)}
                          onClick={() => toggleStr(newSpellIds, setNewSpellIds, sp.id)}
                        >
                          {sp.name} ({sp.level === 0 ? 'C' : `L${sp.level}`})
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* RIGHT: LIVE DIFF SUMMARY & CONFIRM */}
              <aside className="lvup-summary">
                <span className="cb-eyebrow">LEVEL-UP SUMMARY</span>
                <h3>
                  {info.className} {info.fromClassLevel} → {info.toClassLevel}
                </h3>
                <dl className="lvup-diff">
                  <div>
                    <dt>Total Level</dt>
                    <dd>
                      {info.fromLevel} → <b>{info.toLevel}</b>
                    </dd>
                  </div>
                  <div>
                    <dt>Proficiency Bonus</dt>
                    <dd>
                      +{info.pbFrom} → <b>+{info.pbTo}</b>
                    </dd>
                  </div>
                  <div>
                    <dt>Max Hit Points</dt>
                    <dd>
                      {character.vitals.maxHp} → <b>{character.vitals.maxHp + info.hpGainSelected}</b> (+{info.hpGainSelected})
                    </dd>
                  </div>
                  <div>
                    <dt>Hit Dice</dt>
                    <dd>
                      <b>+1d{info.hitDie}</b>
                    </dd>
                  </div>
                  {Object.keys(info.slotsAfter).length > 0 && (
                    <div>
                      <dt>Spell Slots</dt>
                      <dd>
                        {Object.entries(info.slotsAfter)
                          .map(([lv, cnt]) => `L${lv}:${cnt}`)
                          .join(' · ')}
                      </dd>
                    </div>
                  )}
                  {info.pactAfter && (
                    <div>
                      <dt>Pact Magic</dt>
                      <dd>
                        <b>
                          {info.pactAfter.slots} × Lv {info.pactAfter.level}
                        </b>
                      </dd>
                    </div>
                  )}
                </dl>

                {info.milestoneFeatures.length > 0 && (
                  <div className="lvup-unlocks">
                    <span className="cb-eyebrow">UNLOCKED CLASS FEATURES</span>
                    <ul>
                      {info.milestoneFeatures.map((mf) => (
                        <li key={mf.name}>
                          <b>{mf.name}</b>
                          <small>{mf.brief}</small>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="lvup-undo-note">100% live &amp; undoable anytime with Z.</p>

                <button
                  type="button"
                  className="cb-btn cb-btn--launch lvup-confirm"
                  data-levelup-confirm
                  onClick={handleConfirm}
                >
                  <Icon name="spark" size={15} />
                  <span>APPLY LEVEL {info.toLevel}</span>
                </button>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
