/**
 * CharacterBuilder: Full-Viewport Dual-Mode Character Creation Studio.
 *
 * Offers BOTH full character creation experiences with instant mode switching:
 *   - Guided Builder (D&D Beyond Style): 8 interactive steps (Home/Rules → Species → Class/Subclass/Multiclass/Choices/ASI
 *     → Ability Scores [Standard/Point Buy/4d6kh3/Manual] → Background & Bio → Equipment Packs/Gold Shop → Spells → Review)
 *   - Quick / Freeform Builder ("the other one"): Single-sheet expert workbench, 1-click randomizer, starter presets & importer
 *
 * Includes a persistent right-hand Live Character Summary Rail showing Portrait, Name, Lv/Class, HP, AC, Init,
 * Speed, PB, 6 Ability badges, Completeness Checklist, and 1-click "Forge & Enter Arena" launch!
 */
import { useEffect, useMemo, useState } from 'react';
import { ICONIC_PRESETS, RACE_CATALOG, forgeCharacter, previewForgeMetrics } from '../../model/catalog/expanded5e';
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
  computeFinalAbilities,
  createInitialDraft,
  draftToForgeSpec,
  type BuilderDraft,
} from './builderTypes';
import { StepAbilities, StepClass, StepHomeRules, StepSpecies } from './GuidedStepsA';
import { StepBackgroundBio, StepEquipment, StepReview, StepSpells } from './GuidedStepsB';
import { FreeformBuilder } from './FreeformBuilder';

const GUIDED_STEPS = [
  { id: 'home', num: 1, short: 'Rules', title: 'Home & Rules' },
  { id: 'species', num: 2, short: 'Species', title: 'Species / Race' },
  { id: 'class', num: 3, short: 'Class', title: 'Class & Levels' },
  { id: 'abilities', num: 4, short: 'Abilities', title: 'Ability Scores' },
  { id: 'background', num: 5, short: 'Story', title: 'Background & Bio' },
  { id: 'equipment', num: 6, short: 'Gear', title: 'Equipment & Gold' },
  { id: 'spells', num: 7, short: 'Spells', title: 'Spells' },
  { id: 'review', num: 8, short: 'Review', title: 'Review & Finish' },
] as const;

function modStr(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function CharacterBuilder() {
  const { live, act } = usePlay();
  const mode = useGameNav((s) => s.builderMode);
  const setMode = useGameNav((s) => s.setBuilderMode);
  const goStart = useGameNav((s) => s.goStart);
  const goArena = useGameNav((s) => s.goArena);
  const openHeroes = useModals((s) => s.openHeroes);
  const addCharacterAndSwitch = useRoster((s) => s.addCharacterAndSwitch);

  const [stepIdx, setStepIdx] = useState(0);
  const [draft, setDraft] = useState<BuilderDraft>(() => createInitialDraft());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    const clip = document.querySelector('.app__clip');
    if (clip) clip.scrollTop = 0;
  }, [stepIdx, mode]);

  const patch = (fn: (prev: BuilderDraft) => BuilderDraft) => setDraft((prev) => fn(prev));

  const spec = useMemo(() => draftToForgeSpec(draft), [draft]);
  const metrics = useMemo(() => previewForgeMetrics(spec), [spec]);
  const finalAbilities = useMemo(() => computeFinalAbilities(draft), [draft]);
  const selectedRace = RACE_CATALOG.find((r) => r.id === draft.raceId);
  const walkSpeed = draft.walkSpeedOverride.trim() ? Number(draft.walkSpeedOverride) : (selectedRace?.walkSpeed ?? 30);

  const handleForgeAndEnter = () => {
    sfx('turn-bell', 0, 0.72);
    const built = forgeCharacter(spec);
    addCharacterAndSwitch(built, { logNote: `Created ${built.identity.name} (Lv ${built.level} ${built.identity.classLabel}).` });
    resetArenaTable(act.dismissRoll);
    goArena();
  };

  const handleSaveAndCreateAnother = () => {
    sfx('coin');
    const built = forgeCharacter(spec);
    addCharacterAndSwitch(built, { logNote: `Created ${built.identity.name} (Lv ${built.level} ${built.identity.classLabel}).` });
    resetArenaTable(act.dismissRoll);
    setDraft(createInitialDraft());
    setStepIdx(0);
    setToast(`Saved ${built.identity.name} to your Hero Roster! Ready to forge another.`);
    window.setTimeout(() => setToast(null), 4000);
  };

  const handleRandomize = () => {
    sfx('die-bounce');
    const rnd = buildRandomHeroDraft();
    setDraft(rnd);
    setToast(`Rolled random hero: ${rnd.name} (Lv ${rnd.classes[0]?.level} ${rnd.classes[0]?.className})`);
    window.setTimeout(() => setToast(null), 3200);
  };

  const handleLoadPreset = (idx: number) => {
    const preset = ICONIC_PRESETS[idx];
    if (!preset) return;
    sfx('coin');
    const built = forgeCharacter(preset.spec);
    addCharacterAndSwitch(built, { logNote: `Added preset ${built.identity.name} to Hero Vault.` });
    resetArenaTable(act.dismissRoll);
    goArena();
  };

  const checklist = [
    { label: 'Name', ok: draft.name.trim().length > 0, step: 0 },
    { label: 'Species', ok: draft.raceId !== 'custom' || draft.customRace.trim().length > 0, step: 1 },
    { label: 'Class', ok: draft.classes.length > 0, step: 2 },
    { label: 'Abilities', ok: true, step: 3 },
    { label: 'Background', ok: draft.backgroundId !== 'custom' || draft.customBackground.trim().length > 0, step: 4 },
    { label: 'Gear', ok: draft.equipmentMode === 'packs' || draft.shopItemIds.length > 0, step: 5 },
  ];

  const theme = live.theme;

  return (
    <div className="cb-studio" data-theme-frame={theme} aria-label="Character Creation Studio">
      {/* Top Studio Header Bar */}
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
            ← Title Menu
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
              <span className="cb-eyebrow">5E CHARACTER STUDIO</span>
              <h1>Character Creator</h1>
            </div>
          </div>
        </div>

        {/* DUAL-MODE TOGGLE: Guided D&D Beyond Style vs Quick / Freeform Expert */}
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
              <small>D&amp;D Beyond 8-Step</small>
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
              <b>Quick / Freeform</b>
              <small>Single-Sheet Expert</small>
            </span>
          </button>
        </div>

        <div className="cb-top__right">
          <button type="button" className="cb-nav-btn" onClick={handleRandomize}>
            <Icon name="d20" size={13} />
            <span>Randomize</span>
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

      {/* Guided Stepper Rail (only shown in Guided Mode) */}
      {mode === 'guided' && (
        <nav className="cb-stepper" aria-label="Guided builder steps">
          {GUIDED_STEPS.map((st, idx) => {
            const active = idx === stepIdx;
            const done = idx < stepIdx;
            return (
              <button
                key={st.id}
                type="button"
                className="cb-stepper__btn"
                data-step-id={st.id}
                data-active={active || undefined}
                data-done={done || undefined}
                aria-current={active ? 'step' : undefined}
                onClick={() => {
                  sfx('page-turn', 0, 0.65);
                  setStepIdx(idx);
                }}
              >
                <span className="cb-stepper__num">{done ? '✓' : st.num}</span>
                <span className="cb-stepper__txt">{st.short}</span>
              </button>
            );
          })}
        </nav>
      )}

      {toast && (
        <div className="cb-toast" role="status">
          {toast}
        </div>
      )}

      {/* Main Split Workspace: Active Step / Freeform Sheet + Persistent Live Preview Rail */}
      <div className="cb-workspace">
        <div className="cb-main">
          {mode === 'guided' ? (
            <>
              {stepIdx === 0 && <StepHomeRules draft={draft} patch={patch} />}
              {stepIdx === 1 && <StepSpecies draft={draft} patch={patch} />}
              {stepIdx === 2 && <StepClass draft={draft} patch={patch} />}
              {stepIdx === 3 && <StepAbilities draft={draft} patch={patch} />}
              {stepIdx === 4 && <StepBackgroundBio draft={draft} patch={patch} />}
              {stepIdx === 5 && <StepEquipment draft={draft} patch={patch} />}
              {stepIdx === 6 && <StepSpells draft={draft} patch={patch} />}
              {stepIdx === 7 && (
                <StepReview
                  draft={draft}
                  onLaunch={handleForgeAndEnter}
                  onSaveAndCreateAnother={handleSaveAndCreateAnother}
                />
              )}

              <footer className="cb-step-foot">
                <button
                  type="button"
                  className="cb-btn"
                  disabled={stepIdx === 0}
                  onClick={() => {
                    sfx('click');
                    setStepIdx((i) => Math.max(0, i - 1));
                  }}
                >
                  ← Previous
                </button>
                <span className="cb-step-pos">
                  Step {stepIdx + 1} / {GUIDED_STEPS.length} · {GUIDED_STEPS[stepIdx]!.title}
                </span>
                {stepIdx < GUIDED_STEPS.length - 1 ? (
                  <button
                    type="button"
                    className="cb-btn cb-btn--primary"
                    data-builder-next
                    onClick={() => {
                      sfx('page-turn', 0, 0.7);
                      setStepIdx((i) => Math.min(GUIDED_STEPS.length - 1, i + 1));
                    }}
                  >
                    Next: {GUIDED_STEPS[stepIdx + 1]!.short} →
                  </button>
                ) : (
                  <button type="button" className="cb-btn cb-btn--launch" onClick={handleForgeAndEnter}>
                    Forge &amp; Play →
                  </button>
                )}
              </footer>
            </>
          ) : (
            <FreeformBuilder
              draft={draft}
              patch={patch}
              onLaunch={handleForgeAndEnter}
              onLoadPreset={handleLoadPreset}
              onOpenImport={() => openHeroes('import')}
            />
          )}
        </div>

        {/* Sticky Right-Hand Live Character Summary Card */}
        <aside className="cb-rail" aria-label="Live character preview">
          <div className="cb-rail__card">
            <CornerSculpture theme={theme} pos="tl" size={32} />
            <CornerSculpture theme={theme} pos="tr" size={32} />

            <div className="cb-rail__head">
              <div className="cb-rail__ava">
                {draft.portrait ? (
                  <img src={draft.portrait} alt={draft.name || 'Preview'} />
                ) : (
                  <ClassCrestSvg classId={(draft.classes[0]?.className || 'fighter').toLowerCase()} size={58} />
                )}
              </div>
              <div className="cb-rail__id">
                <span className="cb-eyebrow">LIVE DOSSIER</span>
                <h3>{draft.name.trim() || 'Unnamed Hero'}</h3>
                <p>
                  Lv {metrics.totalLevel} {metrics.classLabel}
                </p>
                <small>
                  {draft.raceId === 'custom' ? draft.customRace || 'Custom' : selectedRace?.name ?? 'Human'} ·{' '}
                  {draft.alignment}
                </small>
              </div>
            </div>

            <div className="cb-rail__kpis">
              <div>
                <small>HP</small>
                <b>{metrics.maxHp}</b>
              </div>
              <div>
                <small>AC</small>
                <b>{metrics.estAc}</b>
              </div>
              <div>
                <small>INIT</small>
                <b>{metrics.initBonus >= 0 ? `+${metrics.initBonus}` : metrics.initBonus}</b>
              </div>
              <div>
                <small>PB</small>
                <b>+{metrics.pb}</b>
              </div>
              <div>
                <small>SPD</small>
                <b>{walkSpeed}</b>
              </div>
            </div>

            <div className="cb-rail__abs">
              {ABILITIES.map((ab) => (
                <div key={ab} className="cb-rail__ab">
                  <small>{ab}</small>
                  <b>{finalAbilities[ab]}</b>
                  <span>{modStr(finalAbilities[ab])}</span>
                </div>
              ))}
            </div>

            <div className="cb-rail__check">
              <span className="cb-eyebrow">BUILD CHECKLIST</span>
              <div className="cb-rail__pills">
                {checklist.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="cb-rail__pill"
                    data-ok={item.ok || undefined}
                    onClick={() => {
                      if (mode === 'guided') setStepIdx(item.step);
                    }}
                  >
                    {item.ok ? '✓' : '○'} {item.label}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="cb-btn cb-btn--launch cb-rail__go" onClick={handleForgeAndEnter}>
              <Icon name="sword" size={14} />
              <span>FORGE &amp; ENTER ARENA</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
