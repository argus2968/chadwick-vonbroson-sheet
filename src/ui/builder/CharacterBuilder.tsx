/**
 * CharacterBuilder: Unified Dual-Mode 5e Character Creation Studio.
 *
 * Mode A — Guided 8-Step Builder (D&D Beyond + BG3 style, re-ordered to eliminate chicken-and-egg traps):
 *   1. Rules → 2. Class → 3. Species → 4. Story & Skills → 5. Abilities & Feats → 6. Gear → 7. Spells → 8. Review
 *
 * Mode B — Quick Build + Full-Power Expert Workbench (15-second Auto-Build + Pathbuilder single-sheet parity)
 *
 * Single Source of Truth: Live Dossier Rail, Mobile Sticky Bar, and Step 8 Review ALL render directly from
 * `derivedOf(forgeCharacter(draftToForgeSpec(draft)))` — zero stat drift between Builder and Tabletop!
 */
import { useEffect, useMemo, useState } from 'react';
import { derivedOf } from '../../export/derived';
import { ICONIC_PRESETS, forgeCharacter } from '../../model/catalog/expanded5e';
import type { Theme } from '../../model/types';
import { useRoster } from '../../store/roster';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { ClassCrestSvg } from '../arena/ClassCrests';
import { resetArenaTable } from '../arena/HeroesVaultModal';
import { useModals } from '../arena/modals';
import { useGameNav } from '../arena/navigation';
import { CornerSculpture, PlaqueCrestAccent } from '../arena/SculptedFrames';
import {
  ABILITIES,
  buildRandomHeroDraft,
  characterToBuilderDraft,
  clearSavedDraft,
  createInitialDraft,
  draftToForgeSpec,
  loadSavedDraft,
  presetToBuilderDraft,
  saveDraft,
  validateBuilderDraft,
  type BuilderDraft,
} from './builderTypes';
import { StepBackgroundSkills, StepClass, StepHomeRules, StepSpecies } from './GuidedStepsA';
import { StepAbilitiesFeats, StepEquipment, StepReview, StepSpells } from './GuidedStepsB';
import { FreeformBuilder } from './FreeformBuilder';

const GUIDED_STEPS = [
  { id: 'home', num: 1, short: 'Rules', title: 'Home & Rules' },
  { id: 'class', num: 2, short: 'Class', title: 'Class & Choices' },
  { id: 'species', num: 3, short: 'Species', title: 'Species / Race' },
  { id: 'background', num: 4, short: 'Skills & Story', title: 'Story & Skills' },
  { id: 'abilities', num: 5, short: 'Abilities', title: 'Abilities & Feats' },
  { id: 'equipment', num: 6, short: 'Gear', title: 'Equipment & Gold' },
  { id: 'spells', num: 7, short: 'Spells', title: 'Spells' },
  { id: 'review', num: 8, short: 'Review', title: 'Review & Finish' },
] as const;

const STUDIO_THEMES: { id: Theme; label: string }[] = [
  { id: 'grimoire', label: 'Grimoire' },
  { id: 'dark', label: 'Dark' },
  { id: 'paper', label: 'Paper' },
  { id: 'vellum', label: 'Vellum' },
];

function modStr(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function CharacterBuilder() {
  const { live, act } = usePlay();
  const mode = useGameNav((s) => s.builderMode);
  const setMode = useGameNav((s) => s.setBuilderMode);
  const editingHeroId = useGameNav((s) => s.editingHeroId);
  const clearEditingHero = useGameNav((s) => s.clearEditingHero);
  const goStart = useGameNav((s) => s.goStart);
  const goArena = useGameNav((s) => s.goArena);
  const openHeroes = useModals((s) => s.openHeroes);
  const entries = useRoster((s) => s.entries);
  const hydrateRoster = useRoster((s) => s.hydrate);
  const addCharacterAndSwitch = useRoster((s) => s.addCharacterAndSwitch);
  const updateCharacterById = useRoster((s) => s.updateCharacterById);

  const [stepIdx, setStepIdx] = useState(0);
  const [mathOpen, setMathOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [draft, setDraft] = useState<BuilderDraft>(() => loadSavedDraft() ?? createInitialDraft());

  // Hydrate existing hero when launched via "Edit / Respec in Studio"
  useEffect(() => {
    if (!editingHeroId) return;
    if (entries.length === 0) hydrateRoster();
    const list = useRoster.getState().entries;
    const target = list.find((e) => e.id === editingHeroId);
    if (target) {
      setDraft(characterToBuilderDraft(target.character, editingHeroId));
      setStepIdx(0);
    }
  }, [editingHeroId, entries.length, hydrateRoster]);

  // Autosave non-editing drafts cleanly to localStorage
  useEffect(() => {
    if (!draft.editingHeroId) saveDraft(draft);
  }, [draft]);

  // Scroll to top when switching steps or mode
  useEffect(() => {
    window.scrollTo({ top: 0 });
    const clip = document.querySelector('.app__clip');
    if (clip) clip.scrollTop = 0;
  }, [stepIdx, mode]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  const patch = (fn: (prev: BuilderDraft) => BuilderDraft) => setDraft((prev) => fn(prev));

  // SINGLE SOURCE OF TRUTH: Every stat in the Live Rail, Mobile Bar & Review comes straight from derivedOf(forgeCharacter)!
  const spec = useMemo(() => draftToForgeSpec(draft), [draft]);
  const previewHero = useMemo(() => forgeCharacter(spec), [spec]);
  const previewDerived = useMemo(() => derivedOf(previewHero), [previewHero]);
  const issues = useMemo(() => validateBuilderDraft(draft), [draft]);
  const missingIssues = useMemo(() => issues.filter((i) => i.severity === 'missing'), [issues]);

  const missingByStep = useMemo(() => {
    const map = new Map<number, number>();
    for (const iss of missingIssues) {
      map.set(iss.step, (map.get(iss.step) ?? 0) + 1);
    }
    return map;
  }, [missingIssues]);

  const isEditing = Boolean(draft.editingHeroId);

  const handleForgeAndEnter = () => {
    sfx('turn-bell', 0, 0.72);
    const built = forgeCharacter(spec);
    if (draft.editingHeroId) {
      updateCharacterById(
        draft.editingHeroId,
        built,
        `Respec'd ${built.identity.name} (Lv ${built.level} ${built.identity.classLabel}).`,
      );
      clearEditingHero();
    } else {
      addCharacterAndSwitch(built, {
        logNote: `Created ${built.identity.name} (Lv ${built.level} ${built.identity.classLabel}).`,
      });
      clearSavedDraft();
    }
    resetArenaTable(act.dismissRoll);
    goArena();
  };

  const handleSaveAndCreateAnother = () => {
    sfx('coin');
    const built = forgeCharacter(spec);
    addCharacterAndSwitch(built, {
      logNote: `Created ${built.identity.name} (Lv ${built.level} ${built.identity.classLabel}).`,
    });
    resetArenaTable(act.dismissRoll);
    clearSavedDraft();
    setDraft(createInitialDraft());
    setStepIdx(0);
    showToast(`Saved ${built.identity.name} to your Hero Roster! Ready to forge another.`);
  };

  const handleResetDraft = () => {
    sfx('click');
    clearEditingHero();
    clearSavedDraft();
    setDraft(createInitialDraft());
    setStepIdx(0);
    showToast('Draft reset to a clean Level 1 template.');
  };

  const handleRandomize = () => {
    sfx('die-bounce');
    clearEditingHero();
    const rnd = buildRandomHeroDraft();
    setDraft(rnd);
    showToast(`Rolled random hero: ${rnd.name} (Lv ${rnd.classes[0]?.level} ${rnd.classes[0]?.className})`);
  };

  const handleLoadPresetToEditor = (idx: number) => {
    const preset = ICONIC_PRESETS[idx];
    if (!preset) return;
    sfx('page-turn', 0, 0.7);
    clearEditingHero();
    setDraft(presetToBuilderDraft(preset));
    showToast(`Loaded ${preset.spec.name} into the workbench — edit any detail freely!`);
  };

  const handleQuickPlayPreset = (idx: number) => {
    const preset = ICONIC_PRESETS[idx];
    if (!preset) return;
    sfx('coin');
    const built = forgeCharacter(preset.spec);
    addCharacterAndSwitch(built, { logNote: `Added preset ${built.identity.name} to Hero Vault.` });
    resetArenaTable(act.dismissRoll);
    goArena();
  };

  const jumpToStep = (idx: number) => {
    sfx('page-turn', 0, 0.65);
    setMode('guided');
    setStepIdx(idx);
  };

  const theme = live.theme;
  const acFormula = previewDerived.ac.total.parts
    .map((p) => `${p.label} ${p.value >= 0 ? p.value : p.value}`)
    .join(' + ');
  const primaryClassId = previewHero.classes?.[0]?.id ?? 'fighter';

  return (
    <div className="cb-studio" data-theme-frame={theme} aria-label="Character Creation Studio">
      {/* UNIFIED STICKY HEADER + STEPPER (Stepper NEVER clips beneath Top Bar!) */}
      <div className="cb-sticky-head">
        <header className="cb-top">
          <div className="cb-top__left">
            <button
              type="button"
              className="cb-nav-btn"
              onClick={() => {
                sfx('click');
                goStart();
              }}
            >
              ← Title
            </button>
            <button
              type="button"
              className="cb-nav-btn"
              onClick={() => {
                sfx('click');
                goArena();
              }}
            >
              Arena
            </button>
            <div className="cb-top__title">
              <PlaqueCrestAccent theme={theme} />
              <div>
                <span className="cb-eyebrow">{isEditing ? 'EDIT / RESPEC MODE' : '5E CHARACTER STUDIO'}</span>
                <h1>{isEditing ? `Editing ${previewHero.identity.name}` : 'Character Creator'}</h1>
              </div>
            </div>
          </div>

          {/* DUAL-MODE TOGGLE: Guided 8-Step vs Quick Build + Expert Workbench */}
          <div className="cb-mode-toggle" role="tablist" aria-label="Character creation mode">
            <button
              type="button"
              role="tab"
              className="cb-mode-btn"
              data-builder-mode="guided"
              aria-selected={mode === 'guided'}
              onClick={() => {
                sfx('click');
                setMode('guided');
              }}
            >
              <Icon name="spark" size={14} />
              <span>
                <b>Guided Builder</b>
                <small>8-Step Walkthrough</small>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              className="cb-mode-btn"
              data-builder-mode="freeform"
              aria-selected={mode === 'freeform'}
              onClick={() => {
                sfx('click');
                setMode('freeform');
              }}
            >
              <Icon name="bolt" size={14} />
              <span>
                <b>Quick &amp; Expert</b>
                <small>15s Build + Workbench</small>
              </span>
            </button>
          </div>

          <div className="cb-top__right">
            {/* Live 4-Theme Skin Switcher */}
            <div className="cb-theme-pills" role="group" aria-label="Studio theme">
              {STUDIO_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="cb-theme-pill"
                  data-theme-opt={t.id}
                  data-active={theme === t.id || undefined}
                  onClick={() => {
                    sfx('click');
                    act.setTheme(t.id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" className="cb-nav-btn" onClick={handleRandomize} title="Roll a random complete 5e hero">
              <Icon name="d20" size={13} />
              <span>Random</span>
            </button>
            <button type="button" className="cb-nav-btn" onClick={handleResetDraft} title="Start a clean Level 1 draft">
              <span>Reset</span>
            </button>
            <button
              type="button"
              className="cb-nav-btn"
              onClick={() => {
                sfx('click');
                openHeroes('import');
              }}
            >
              <Icon name="scroll" size={13} />
              <span>Import</span>
            </button>
          </div>
        </header>

        {/* Guided Stepper Rail (Lives INSIDE cb-sticky-head so it stacks cleanly below cb-top!) */}
        {mode === 'guided' && (
          <nav className="cb-stepper" aria-label="Guided builder steps">
            {GUIDED_STEPS.map((st, idx) => {
              const active = idx === stepIdx;
              const stepMissing = missingByStep.get(idx) ?? 0;
              const done = idx < stepIdx && stepMissing === 0;
              return (
                <button
                  key={st.id}
                  type="button"
                  className="cb-stepper__btn"
                  data-step-id={st.id}
                  data-active={active || undefined}
                  data-done={done || undefined}
                  data-has-missing={stepMissing > 0 || undefined}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => {
                    sfx('page-turn', 0, 0.65);
                    setStepIdx(idx);
                  }}
                >
                  <span className="cb-stepper__num">{done ? '✓' : st.num}</span>
                  <span className="cb-stepper__txt">{st.short}</span>
                  {stepMissing > 0 && <span className="cb-stepper__dot" aria-label={`${stepMissing} required`} />}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Edit / Respec Mode Context Banner */}
      {isEditing && (
        <div className="cb-edit-banner" role="status">
          <span>
            <b>Editing Roster Hero:</b> Saving changes updates <b>{previewHero.identity.name}</b> in-place without
            duplicating your Hero Vault slot.
          </span>
          <button
            type="button"
            className="cb-btn cb-btn--sm cb-btn--ghost"
            onClick={handleResetDraft}
          >
            Switch to New Hero
          </button>
        </div>
      )}

      {toast && (
        <div className="cb-toast" role="status">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {/* Main Two-Column Studio Body: Builder Workspace + Persistent Live Dossier Rail */}
      <div className="cb-body">
        <main className="cb-workspace">
          {mode === 'guided' ? (
            <>
              {stepIdx === 0 && <StepHomeRules draft={draft} patch={patch} />}
              {stepIdx === 1 && <StepClass draft={draft} patch={patch} />}
              {stepIdx === 2 && <StepSpecies draft={draft} patch={patch} />}
              {stepIdx === 3 && <StepBackgroundSkills draft={draft} patch={patch} />}
              {stepIdx === 4 && <StepAbilitiesFeats draft={draft} patch={patch} />}
              {stepIdx === 5 && <StepEquipment draft={draft} patch={patch} />}
              {stepIdx === 6 && <StepSpells draft={draft} patch={patch} />}
              {stepIdx === 7 && (
                <StepReview
                  draft={draft}
                  previewHero={previewHero}
                  previewDerived={previewDerived}
                  issues={issues}
                  isEditing={isEditing}
                  onJumpStep={jumpToStep}
                  onForge={handleForgeAndEnter}
                  onSaveAndAnother={handleSaveAndCreateAnother}
                />
              )}

              {/* Guided Prev / Next Navigation Footer (Omits duplicate Forge CTA on Step 8!) */}
              <footer className="cb-guided-foot">
                <button
                  type="button"
                  className="cb-btn"
                  disabled={stepIdx === 0}
                  onClick={() => {
                    sfx('page-turn', 0, 0.65);
                    setStepIdx((i) => Math.max(0, i - 1));
                  }}
                >
                  ← Back{stepIdx > 0 ? `: ${GUIDED_STEPS[stepIdx - 1]!.short}` : ''}
                </button>
                <span className="cb-guided-foot__pos">
                  Step {stepIdx + 1} of {GUIDED_STEPS.length} · <b>{GUIDED_STEPS[stepIdx]!.title}</b>
                </span>
                {stepIdx < GUIDED_STEPS.length - 1 ? (
                  <button
                    type="button"
                    className="cb-btn cb-btn--primary"
                    data-step-next="true"
                    onClick={() => {
                      sfx('page-turn', 0, 0.72);
                      setStepIdx((i) => Math.min(GUIDED_STEPS.length - 1, i + 1));
                    }}
                  >
                    Next: {GUIDED_STEPS[stepIdx + 1]!.short} →
                  </button>
                ) : (
                  <span className="cb-muted">Use the Review launch button above</span>
                )}
              </footer>
            </>
          ) : (
            <FreeformBuilder
              draft={draft}
              patch={patch}
              onRandomize={handleRandomize}
              onLoadPresetToEditor={handleLoadPresetToEditor}
              onQuickPlayPreset={handleQuickPlayPreset}
              onOpenImport={() => openHeroes('import')}
              onForge={handleForgeAndEnter}
              isEditing={isEditing}
            />
          )}
        </main>

        {/* Persistent Right-Hand Live Dossier Rail (100% Exact Live Engine Stats!) */}
        <aside className="cb-rail" aria-label="Live character summary">
          <div className="cb-rail__card">
            <CornerSculpture theme={theme} pos="tl" />
            <CornerSculpture theme={theme} pos="tr" />

            <div className="cb-rail__hero">
              <div className="cb-rail__portrait">
                {previewHero.identity.portrait ? (
                  <img src={previewHero.identity.portrait} alt={previewHero.identity.name} />
                ) : (
                  <ClassCrestSvg classId={primaryClassId} size={64} />
                )}
                <span className="cb-rail__lv">LV {previewHero.level}</span>
              </div>
              <div className="cb-rail__id">
                <span className="cb-eyebrow">LIVE DOSSIER</span>
                <h3>{previewHero.identity.name}</h3>
                <p className="cb-rail__cls">{previewHero.identity.classLabel}</p>
                <small>
                  {previewHero.identity.race} · {previewHero.identity.background}
                </small>
              </div>
            </div>

            <div className="cb-rail__kpis">
              <div data-rail-kpi="hp">
                <small>MAX HP</small>
                <b>{previewDerived.hp.max}</b>
              </div>
              <div data-rail-kpi="ac">
                <small>AC</small>
                <b>{previewDerived.ac.total.total}</b>
              </div>
              <div data-rail-kpi="init">
                <small>INIT</small>
                <b>
                  {previewDerived.initiative.bonus.total >= 0
                    ? `+${previewDerived.initiative.bonus.total}`
                    : previewDerived.initiative.bonus.total}
                </b>
              </div>
              <div data-rail-kpi="spd">
                <small>SPD</small>
                <b>{previewDerived.movement.walk}</b>
              </div>
              <div data-rail-kpi="pb">
                <small>PB</small>
                <b>+{previewDerived.proficiencyBonus}</b>
              </div>
            </div>

            {/* Expandable Auditable AC / HP / Passives Breakdown */}
            <button
              type="button"
              className="cb-math-toggle"
              aria-expanded={mathOpen}
              onClick={() => {
                sfx('click');
                setMathOpen((v) => !v);
              }}
            >
              <span>AC &amp; Passives Math</span>
              <Icon name="chevron-down" size={11} />
            </button>
            {mathOpen && (
              <div className="cb-math-drawer">
                <div>
                  <small>AC Formula</small>
                  <b>
                    {previewDerived.ac.total.total} = {acFormula || '10 + DEX'}
                  </b>
                </div>
                <div>
                  <small>Passives</small>
                  <b>
                    Perc {previewDerived.passives.perception.total} · Inv {previewDerived.passives.investigation.total} ·
                    Ins {previewDerived.passives.insight.total}
                  </b>
                </div>
                {previewHero.spells.length > 0 && (
                  <div>
                    <small>Spellcasting</small>
                    <b>
                      DC {previewDerived.spellcasting.saveDc.total} · Atk +{previewDerived.spellcasting.attackBonus.total}
                    </b>
                  </div>
                )}
              </div>
            )}

            <div className="cb-rail__abs">
              {ABILITIES.map((ab) => (
                <div key={ab}>
                  <small>{ab}</small>
                  <b>{previewHero.abilities[ab]}</b>
                  <em>{modStr(previewHero.abilities[ab])}</em>
                </div>
              ))}
            </div>

            {/* Honest Validation Checklist */}
            <div className="cb-rail__checks">
              <div className="cb-rail__checks-head">
                <span className="cb-eyebrow">BUILD AUDIT</span>
                <span className="cb-audit-badge" data-clean={missingIssues.length === 0 || undefined}>
                  {missingIssues.length === 0 ? '✓ Ready' : `${missingIssues.length} Left`}
                </span>
              </div>
              {issues.length === 0 ? (
                <p className="cb-rail__ok">All 5e choices valid &amp; synced with live engine.</p>
              ) : (
                <div className="cb-rail__issue-list">
                  {issues.slice(0, 6).map((iss, idx) => (
                    <button
                      key={`${iss.step}-${idx}`}
                      type="button"
                      className="cb-rail__issue"
                      data-severity={iss.severity}
                      onClick={() => jumpToStep(iss.step)}
                    >
                      <span>{iss.severity === 'missing' ? '!' : 'i'}</span>
                      <b>{iss.label}</b>
                    </button>
                  ))}
                  {issues.length > 6 && (
                    <small className="cb-muted">+{issues.length - 6} more on Review step</small>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="cb-btn cb-btn--primary cb-btn--full"
              data-forge-rail="true"
              onClick={handleForgeAndEnter}
            >
              <Icon name="sword" size={14} />
              <span>{isEditing ? 'Save Changes' : 'Forge & Enter Arena'}</span>
            </button>
          </div>
        </aside>
      </div>

      {/* MOBILE STICKY BOTTOM SUMMARY BAR (<= 1020px — Live AC/HP + Primary Action Always Reachable!) */}
      <div className="cb-mobile-bar" role="region" aria-label="Mobile live character summary">
        <div className="cb-mobile-bar__stats">
          <b>{previewHero.identity.name}</b>
          <span>
            Lv {previewHero.level} · HP <b>{previewDerived.hp.max}</b> · AC <b>{previewDerived.ac.total.total}</b>
          </span>
        </div>
        <div className="cb-mobile-bar__acts">
          {mode === 'guided' && stepIdx < GUIDED_STEPS.length - 1 ? (
            <button
              type="button"
              className="cb-btn cb-btn--sm cb-btn--primary"
              onClick={() => {
                sfx('page-turn', 0, 0.7);
                setStepIdx((i) => Math.min(GUIDED_STEPS.length - 1, i + 1));
              }}
            >
              Next →
            </button>
          ) : (
            <button type="button" className="cb-btn cb-btn--sm cb-btn--primary" onClick={handleForgeAndEnter}>
              {isEditing ? 'Save' : 'Forge'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
