/**
 * FreeformBuilder: Mode B — True 15-Second Quick Build + Full-Power Single-Sheet Expert Workbench.
 *
 * Top Ribbon: Pick Name + Species + Class + Level + Subclass -> 1-click "⚡ Auto-Build Hero" fills a
 * 100% rules-legal, optimized hero right into the workbench (plus 6 Iconic Presets that load INTO the
 * editor for tweaking, or quick-play directly).
 *
 * Workbench Below: Complete Pathbuilder-style single-sheet parity with Guided Mode:
 *   - Curated Portrait Mini-Strip + Rules Switches
 *   - Multiclass Lv 1–20 Stack + Subclasses + ALL Scoped Class Choices (Styles/Pact/Invocations/Metamagic/Infusions)
 *   - ALL 4 Ability Score Methods (Standard / 27-Pt Buy / 4d6 Drop Lowest / Manual) + Honest Origin ASIs
 *   - Unified Skill & Expertise Provenance Grid
 *   - Searchable All-48 Feats & Class ASIs (writes into asiPicks + bonusFeatPicks — ZERO silent dropping!)
 *   - Equipment Packs / Exact Gold Roll / Quick Armory + Custom Weapon
 *   - Full Levels 0–9 Searchable Spellbook (116 spells) + Custom Spells
 */
import { useMemo, useState } from 'react';
import {
  BACKGROUND_CATALOG,
  CLASS_CATALOG,
  EXPANDED_SPELLS,
  ICONIC_PRESETS,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  suggestedAbilitiesFor,
  type BookCode,
  type ForgeClassSlice,
} from '../../model/catalog/expanded5e';
import {
  ARTIFICER_INFUSIONS,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  SHOP_CATALOG,
  STARTING_EQUIP_GROUPS,
  checkMulticlassPrereqs,
  classRuleFor,
  countAsiMilestones,
  defaultPackChoicesFor,
  roll4d6Pool,
  rollStartingGoldForClass,
} from '../../model/catalog/builder5e';
import { SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, DamageType, SkillKey } from '../../model/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { ClassCrestSvg } from '../arena/ClassCrests';
import {
  ABILITIES,
  ALIGNMENTS,
  POINT_BUY_COST,
  STANDARD_ARRAY,
  autoOptimizeDraft,
  computeAsiBonuses,
  computeFinalAbilities,
  computeGoldSpent,
  computeOriginBonuses,
  computeSkillState,
  countLevel1BonusFeats,
  getAllActiveFeatPicks,
  getClassChoiceQuotas,
  getSpellcastingSummary,
  isFlexibleOriginActive,
  pointBuySpent,
  pruneDraftForClasses,
  type AbilityMethod,
  type AsiSlotPick,
  type BuilderDraft,
} from './builderTypes';
import { FeatSelectionPanel } from './GuidedStepsB';
import { CURATED_PORTRAITS, defaultPortraitForClass } from './portraitGallery';

export interface FreeformBuilderProps {
  draft: BuilderDraft;
  patch: (fn: (prev: BuilderDraft) => BuilderDraft) => void;
  onRandomize: () => void;
  onLoadPresetToEditor: (presetIdx: number) => void;
  onQuickPlayPreset: (presetIdx: number) => void;
  onOpenImport: () => void;
  onForge: () => void;
  isEditing: boolean;
}

const DAMAGE_TYPES: DamageType[] = [
  'slashing',
  'piercing',
  'bludgeoning',
  'fire',
  'cold',
  'lightning',
  'thunder',
  'force',
  'radiant',
  'necrotic',
  'psychic',
  'acid',
  'poison',
];

function modStr(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function FreeformBuilder({
  draft,
  patch,
  onRandomize,
  onLoadPresetToEditor,
  onQuickPlayPreset,
  onOpenImport,
  onForge,
  isEditing,
}: FreeformBuilderProps) {
  const [addClassName, setAddClassName] = useState('Rogue');
  const [spellQuery, setSpellQuery] = useState('');
  const [spellLv, setSpellLv] = useState<'all' | number>('all');
  const [onlyMySpellLists, setOnlyMySpellLists] = useState(true);
  const [shopQuery, setShopQuery] = useState('');
  const [customFeatInput, setCustomFeatInput] = useState('');
  const [customSpellName, setCustomSpellName] = useState('');
  const [customSpellLv, setCustomSpellLv] = useState(1);

  const bookSet = useMemo(() => new Set<BookCode>(draft.enabledBooks), [draft.enabledBooks]);
  const totalLevel = draft.classes.reduce((s, c) => s + c.level, 0);
  const pb = Math.ceil(Math.max(1, totalLevel) / 4) + 1;
  const primary = draft.classes[0] ?? { className: 'Fighter', subclass: '', level: 1 };
  const primaryRule = classRuleFor(primary.className);
  const primaryStats = primaryRule?.primaryStats ?? ['STR', 'CON'];
  const quotas = useMemo(() => getClassChoiceQuotas(draft.classes), [draft.classes]);
  const originBonuses = useMemo(() => computeOriginBonuses(draft), [draft]);
  const asiBonuses = useMemo(() => computeAsiBonuses(draft), [draft]);
  const finalAbilities = useMemo(() => computeFinalAbilities(draft), [draft]);
  const mcCheck = useMemo(() => checkMulticlassPrereqs(draft.classes, finalAbilities), [draft.classes, finalAbilities]);
  const skState = useMemo(() => computeSkillState(draft), [draft]);
  const cast = useMemo(() => getSpellcastingSummary(draft.classes, finalAbilities), [draft.classes, finalAbilities]);
  const flexOrigin = isFlexibleOriginActive(draft);
  const race = RACE_CATALOG.find((r) => r.id === draft.raceId);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === draft.backgroundId);
  const pbSpent = pointBuySpent(draft.baseAbilities);
  const pbRem = 27 - pbSpent;
  const goldSpent = computeGoldSpent(draft.shopItemIds);
  const asiSlots = countAsiMilestones(draft.classes);
  const lv1BonusCount = countLevel1BonusFeats(draft);
  const takenFeatIds = useMemo(
    () => new Set<string>(getAllActiveFeatPicks(draft).map((p) => p.featId)),
    [draft],
  );

  const primarySubs = useMemo(
    () => (SUBCLASS_CATALOG[primary.className] ?? []).filter((s) => bookSet.has(s.book)),
    [primary.className, bookSet],
  );
  const primarySubUnlocked = !primaryRule || primary.level >= primaryRule.subclassLevel;

  const updateClasses = (nextClasses: ForgeClassSlice[], autoPortrait = false) => {
    patch((d) => {
      const nextPrimary = nextClasses[0]?.className || 'Fighter';
      const prevPrimary = d.classes[0]?.className || 'Fighter';
      const nextPortrait =
        autoPortrait && (!d.portrait || d.portrait === defaultPortraitForClass(prevPrimary))
          ? defaultPortraitForClass(nextPrimary)
          : d.portrait;
      return pruneDraftForClasses({
        ...d,
        classes: nextClasses,
        portrait: nextPortrait,
        ...(nextPrimary !== prevPrimary
          ? {
              packChoices: defaultPackChoicesFor(nextPrimary),
              startingGoldBudget: classRuleFor(nextPrimary)?.startingGoldAvg ?? d.startingGoldBudget,
            }
          : {}),
      });
    });
  };

  const handleQuickAutoBuild = () => {
    sfx('coin');
    patch((d) => autoOptimizeDraft(d));
  };

  const toggleCapped = (
    field: 'fightingStyleIds' | 'invocationIds' | 'metamagicIds' | 'infusionIds',
    id: string,
    cap: number,
  ) => {
    sfx('click');
    patch((d) => {
      const cur = d[field];
      if (cur.includes(id)) return { ...d, [field]: cur.filter((x) => x !== id) };
      if (cur.length >= cap) return { ...d, [field]: cap === 1 ? [id] : [...cur.slice(0, cap - 1), id] };
      return { ...d, [field]: [...cur, id] };
    });
  };

  const setMethod = (m: AbilityMethod) => {
    sfx('click');
    patch((d) => {
      if (m === 'standard') {
        const sug = suggestedAbilitiesFor(primary.className);
        const sorted = [...ABILITIES].sort((a, b) => sug[b] - sug[a]);
        const nextBase = { ...d.baseAbilities };
        sorted.forEach((k, i) => {
          nextBase[k] = STANDARD_ARRAY[i] ?? 10;
        });
        return { ...d, abilityMethod: m, baseAbilities: nextBase };
      }
      if (m === 'pointbuy') {
        const nextBase = {} as Record<AbilityKey, number>;
        for (const k of ABILITIES) nextBase[k] = Math.max(8, Math.min(15, d.baseAbilities[k]));
        while (pointBuySpent(nextBase) > 27) {
          const high = [...ABILITIES].sort((a, b) => nextBase[b] - nextBase[a])[0]!;
          if (nextBase[high] <= 8) break;
          nextBase[high] -= 1;
        }
        return { ...d, abilityMethod: m, baseAbilities: nextBase };
      }
      if (m === 'rolled') {
        const pools = Array.from({ length: 6 }, (_, i) => roll4d6Pool(`ff-roll-${Date.now()}-${i}`));
        const sug = suggestedAbilitiesFor(primary.className);
        const sortedStats = [...ABILITIES].sort((a, b) => sug[b] - sug[a]);
        const sortedPools = [...pools].sort((a, b) => b.total - a.total);
        const nextBase = { ...d.baseAbilities };
        const nextAssign: Partial<Record<AbilityKey, string>> = {};
        sortedStats.forEach((ab, i) => {
          nextAssign[ab] = sortedPools[i]!.id;
          nextBase[ab] = sortedPools[i]!.total;
        });
        return { ...d, abilityMethod: m, rolledPools: pools, rolledAssign: nextAssign, baseAbilities: nextBase };
      }
      return { ...d, abilityMethod: m };
    });
  };

  const toggleSkill = (key: SkillKey) => {
    if (skState.lockedAll.has(key)) return;
    sfx('click');
    patch((d) => {
      if (d.classSkills.includes(key)) {
        return pruneDraftForClasses({
          ...d,
          classSkills: d.classSkills.filter((x) => x !== key),
          expertiseSkills: d.expertiseSkills.filter((x) => x !== key),
        });
      }
      if (d.bonusSkills.includes(key)) {
        return pruneDraftForClasses({
          ...d,
          bonusSkills: d.bonusSkills.filter((x) => x !== key),
          expertiseSkills: d.expertiseSkills.filter((x) => x !== key),
        });
      }
      if (skState.classPool.includes(key) && skState.classPicked.length < skState.classQuota) {
        return { ...d, classSkills: [...d.classSkills, key] };
      }
      if (skState.bonusPicked.length < skState.bonusQuota) {
        return { ...d, bonusSkills: [...d.bonusSkills, key] };
      }
      return d;
    });
  };

  const toggleExpertise = (key: SkillKey) => {
    if (skState.finalRanks[key] === 0) return;
    sfx('click');
    patch((d) => {
      if (d.expertiseSkills.includes(key)) {
        return { ...d, expertiseSkills: d.expertiseSkills.filter((x) => x !== key) };
      }
      if (d.expertiseSkills.length >= skState.expertiseQuota) return d;
      return { ...d, expertiseSkills: [...d.expertiseSkills, key] };
    });
  };

  const visibleSpells = useMemo(() => {
    const q = spellQuery.trim().toLowerCase();
    return EXPANDED_SPELLS.filter((sp) => {
      if (!bookSet.has(sp.book)) return false;
      if (spellLv !== 'all' && sp.level !== spellLv) return false;
      if (onlyMySpellLists && cast.isCaster) {
        const ok = sp.classes.some((cName) => {
          const cap = cast.maxByList[cName];
          return cap !== undefined && sp.level <= cap;
        });
        if (!ok) return false;
      }
      if (!q) return true;
      return sp.name.toLowerCase().includes(q) || sp.brief.toLowerCase().includes(q);
    });
  }, [bookSet, spellLv, onlyMySpellLists, cast, spellQuery]);

  const visibleShop = useMemo(() => {
    const q = shopQuery.trim().toLowerCase();
    return SHOP_CATALOG.filter((it) => !q || it.name.toLowerCase().includes(q) || it.brief.toLowerCase().includes(q)).slice(
      0,
      24,
    );
  }, [shopQuery]);

  const packGroups = STARTING_EQUIP_GROUPS[primary.className] ?? [];

  return (
    <div className="cb-freeform" data-builder-view="freeform">
      {/* TOP: TRUE 15-SECOND QUICK BUILD RIBBON */}
      <section className="cb-quick-ribbon" aria-label="15-Second Quick Build">
        <div className="cb-quick-ribbon__head">
          <div>
            <span className="cb-eyebrow">⚡ 15-SECOND QUICK BUILD &amp; EXPERT WORKBENCH</span>
            <h2>Build a Complete, Rules-Legal 5e Hero in 5 Clicks — or Fine-Tune Every Lever Below</h2>
          </div>
          <div className="cb-btn-row">
            <button type="button" className="cb-btn cb-btn--sm" onClick={onRandomize}>
              <Icon name="d20" size={13} />
              <span>Random Hero</span>
            </button>
            <button type="button" className="cb-btn cb-btn--sm" onClick={onOpenImport}>
              <Icon name="scroll" size={13} />
              <span>Import</span>
            </button>
          </div>
        </div>

        <div className="cb-quick-bar">
          <div className="cb-field">
            <label htmlFor="qb-name">Name</label>
            <input
              id="qb-name"
              type="text"
              placeholder="Hero Name"
              value={draft.name}
              onChange={(e) => patch((d) => ({ ...d, name: e.target.value }))}
            />
          </div>
          <div className="cb-field">
            <label htmlFor="qb-race">Species</label>
            <select
              id="qb-race"
              value={draft.raceId}
              onChange={(e) => {
                sfx('click');
                patch((d) => pruneDraftForClasses({ ...d, raceId: e.target.value }));
              }}
            >
              {RACE_CATALOG.filter((r) => bookSet.has(r.book)).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.book})
                </option>
              ))}
            </select>
          </div>
          <div className="cb-field">
            <label htmlFor="qb-class">Primary Class</label>
            <select
              id="qb-class"
              value={primary.className}
              onChange={(e) => {
                sfx('click');
                const clsName = e.target.value;
                updateClasses(
                  [{ className: clsName, subclass: '', level: primary.level }, ...draft.classes.slice(1).filter((c) => c.className !== clsName)],
                  true,
                );
              }}
            >
              {CLASS_CATALOG.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} (d{c.hitDie})
                </option>
              ))}
            </select>
          </div>
          <div className="cb-field">
            <label htmlFor="qb-level">Level</label>
            <select
              id="qb-level"
              value={primary.level}
              onChange={(e) => {
                sfx('click');
                const lv = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                updateClasses(draft.classes.map((c, i) => (i === 0 ? { ...c, level: lv } : c)));
              }}
            >
              {Array.from({ length: 20 }, (_, i) => i + 1).map((lv) => (
                <option key={lv} value={lv}>
                  Lv {lv}
                </option>
              ))}
            </select>
          </div>
          <div className="cb-field">
            <label htmlFor="qb-sub">Subclass</label>
            <select
              id="qb-sub"
              disabled={!primarySubUnlocked}
              value={primary.subclass ?? ''}
              onChange={(e) => {
                sfx('click');
                updateClasses(draft.classes.map((c, i) => (i === 0 ? { ...c, subclass: e.target.value } : c)));
              }}
            >
              <option value="">
                {primarySubUnlocked ? '— Pick Subclass —' : `Unlocks Lv ${primaryRule?.subclassLevel ?? 3}`}
              </option>
              {primarySubs.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({s.book})
                </option>
              ))}
            </select>
          </div>
          <div className="cb-quick-bar__cta">
            <button
              type="button"
              className="cb-btn cb-btn--primary"
              data-quick-autobuild="true"
              onClick={handleQuickAutoBuild}
            >
              <Icon name="bolt" size={14} />
              <span>Auto-Build Hero</span>
            </button>
          </div>
        </div>

        {/* Starter Presets: Load INTO Workbench to Edit, or 1-Click Play */}
        <div className="cb-presets-strip">
          <span className="cb-subhead">Load a Multi-Book Starter Build into Workbench:</span>
          <div className="cb-presets-row">
            {ICONIC_PRESETS.map((pr, idx) => (
              <div key={pr.id} className="cb-preset-card">
                <button
                  type="button"
                  className="cb-preset-card__load"
                  onClick={() => onLoadPresetToEditor(idx)}
                  title={`Load ${pr.spec.name} into the workbench for editing`}
                >
                  <ClassCrestSvg classId={pr.spec.classes[0]?.className.toLowerCase()} size={30} />
                  <span>
                    <b>{pr.spec.name}</b>
                    <small>
                      {pr.spec.classes.map((c) => `${c.subclass || c.className} ${c.level}`).join(' / ')}
                    </small>
                  </span>
                </button>
                <button
                  type="button"
                  className="cb-preset-card__play"
                  title={`Play ${pr.spec.name} immediately`}
                  onClick={() => onQuickPlayPreset(idx)}
                >
                  Play ▶
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 1: IDENTITY, PORTRAIT STRIP & RULES */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <h3>1. Identity, Portrait &amp; Rules</h3>
          <div className="cb-btn-row">
            <div className="cb-seg">
              <button
                type="button"
                data-active={draft.hpMethod === 'average' || undefined}
                onClick={() => patch((d) => ({ ...d, hpMethod: 'average' }))}
              >
                Avg HP
              </button>
              <button
                type="button"
                data-active={draft.hpMethod === 'max' || undefined}
                onClick={() => patch((d) => ({ ...d, hpMethod: 'max' }))}
              >
                Max HP
              </button>
            </div>
            <label className="cb-inline-check">
              <input
                type="checkbox"
                checked={draft.useTashaOrigin}
                onChange={(e) => patch((d) => ({ ...d, useTashaOrigin: e.target.checked }))}
              />
              <span>Tasha’s +2/+1</span>
            </label>
          </div>
        </div>

        <div className="cb-grid-3">
          <div className="cb-field">
            <label>Background</label>
            <select
              value={draft.backgroundId}
              onChange={(e) => {
                sfx('click');
                patch((d) => pruneDraftForClasses({ ...d, backgroundId: e.target.value }));
              }}
            >
              {BACKGROUND_CATALOG.filter((b) => bookSet.has(b.book)).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.skills.join(', ')})
                </option>
              ))}
            </select>
          </div>
          <div className="cb-field">
            <label>Alignment</label>
            <select
              value={draft.alignment}
              onChange={(e) => patch((d) => ({ ...d, alignment: e.target.value }))}
            >
              {ALIGNMENTS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="cb-field">
            <label>Player Name</label>
            <input
              type="text"
              placeholder="Optional"
              value={draft.player}
              onChange={(e) => patch((d) => ({ ...d, player: e.target.value }))}
            />
          </div>
        </div>

        <div className="cb-portrait-strip cb-mt">
          {CURATED_PORTRAITS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="cb-portrait-mini"
              data-active={draft.portrait === p.dataUrl || undefined}
              title={p.label}
              onClick={() => {
                sfx('click');
                patch((d) => ({ ...d, portrait: p.dataUrl }));
              }}
            >
              <img src={p.dataUrl} alt={p.label} />
            </button>
          ))}
        </div>
      </section>

      {/* SECTION 2: MULTICLASS STACK & SCOPED CLASS CHOICES */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <h3>2. Multiclass Stack (Lv {totalLevel}/20) &amp; Class Choices</h3>
          {totalLevel < 20 && (
            <div className="cb-mc-add">
              <select value={addClassName} onChange={(e) => setAddClassName(e.target.value)}>
                {CLASS_CATALOG.filter((c) => !draft.classes.some((x) => x.className === c.name)).map((c) => (
                  <option key={c.id} value={c.name}>
                    + {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="cb-btn cb-btn--sm"
                onClick={() => {
                  if (draft.classes.some((c) => c.className === addClassName)) return;
                  sfx('coin');
                  updateClasses([...draft.classes, { className: addClassName, subclass: '', level: 1 }]);
                }}
              >
                + Multiclass
              </button>
            </div>
          )}
        </div>

        <div className="cb-mc-list">
          {draft.classes.map((sl, idx) => {
            const rule = classRuleFor(sl.className);
            const subs = (SUBCLASS_CATALOG[sl.className] ?? []).filter((s) => bookSet.has(s.book));
            const unlocked = !rule || sl.level >= rule.subclassLevel;
            return (
              <div key={`${sl.className}-${idx}`} className="cb-mc-row">
                <ClassCrestSvg classId={sl.className.toLowerCase()} size={28} />
                <b>{sl.className}</b>
                <div className="cb-lv-stepper">
                  <button
                    type="button"
                    disabled={sl.level <= 1}
                    onClick={() =>
                      updateClasses(draft.classes.map((c, i) => (i === idx ? { ...c, level: c.level - 1 } : c)))
                    }
                  >
                    −
                  </button>
                  <span>Lv {sl.level}</span>
                  <button
                    type="button"
                    disabled={totalLevel >= 20}
                    onClick={() =>
                      updateClasses(draft.classes.map((c, i) => (i === idx ? { ...c, level: c.level + 1 } : c)))
                    }
                  >
                    +
                  </button>
                </div>
                <select
                  disabled={!unlocked}
                  value={sl.subclass ?? ''}
                  onChange={(e) =>
                    updateClasses(draft.classes.map((c, i) => (i === idx ? { ...c, subclass: e.target.value } : c)))
                  }
                >
                  <option value="">{unlocked ? `— ${rule?.subclassTitle ?? 'Subclass'} —` : `Unlocks Lv ${rule?.subclassLevel ?? 3}`}</option>
                  {subs.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.book})
                    </option>
                  ))}
                </select>
                {draft.classes.length > 1 && (
                  <button
                    type="button"
                    className="cb-btn cb-btn--sm cb-btn--danger"
                    onClick={() => updateClasses(draft.classes.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Scoped Class Choices (Full Parity with Guided Mode) */}
        {quotas.fightingStyleCap > 0 && (
          <div className="cb-choice-group cb-mt">
            <span className="cb-subhead">
              Fighting Style ({draft.fightingStyleIds.length}/{quotas.fightingStyleCap}):
            </span>
            <div className="cb-pill-wrap">
              {FIGHTING_STYLES.filter((f) => quotas.fightingStylePool.includes(f.id) && bookSet.has(f.book)).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="cb-pill-btn"
                  data-active={draft.fightingStyleIds.includes(f.id) || undefined}
                  title={f.brief}
                  onClick={() => toggleCapped('fightingStyleIds', f.id, quotas.fightingStyleCap)}
                >
                  {f.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {quotas.hasPactBoon && (
          <div className="cb-choice-group cb-mt">
            <span className="cb-subhead">Warlock Pact Boon:</span>
            <div className="cb-pill-wrap">
              {PACT_BOONS.filter((b) => bookSet.has(b.book)).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="cb-pill-btn"
                  data-active={draft.pactBoonId === b.id || undefined}
                  title={b.brief}
                  onClick={() => {
                    sfx('click');
                    patch((d) => pruneDraftForClasses({ ...d, pactBoonId: d.pactBoonId === b.id ? null : b.id }));
                  }}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {quotas.invocationCap > 0 && (
          <div className="cb-choice-group cb-mt">
            <span className="cb-subhead">
              Eldritch Invocations ({draft.invocationIds.length}/{quotas.invocationCap}):
            </span>
            <div className="cb-pill-wrap">
              {ELDRITCH_INVOCATIONS.filter((i) => bookSet.has(i.book)).map((inv) => {
                const disabled =
                  Boolean(inv.minLevel && quotas.warlockLevel < inv.minLevel) ||
                  Boolean(inv.reqPact && inv.reqPact !== draft.pactBoonId);
                return (
                  <button
                    key={inv.id}
                    type="button"
                    className="cb-pill-btn"
                    disabled={disabled}
                    data-active={draft.invocationIds.includes(inv.id) || undefined}
                    title={inv.brief}
                    onClick={() => toggleCapped('invocationIds', inv.id, quotas.invocationCap)}
                  >
                    {inv.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {quotas.metamagicCap > 0 && (
          <div className="cb-choice-group cb-mt">
            <span className="cb-subhead">
              Metamagic ({draft.metamagicIds.length}/{quotas.metamagicCap}):
            </span>
            <div className="cb-pill-wrap">
              {METAMAGIC_OPTIONS.filter((m) => bookSet.has(m.book)).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="cb-pill-btn"
                  data-active={draft.metamagicIds.includes(m.id) || undefined}
                  title={m.brief}
                  onClick={() => toggleCapped('metamagicIds', m.id, quotas.metamagicCap)}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {quotas.infusionCap > 0 && (
          <div className="cb-choice-group cb-mt">
            <span className="cb-subhead">
              Artificer Infusions ({draft.infusionIds.length}/{quotas.infusionCap}):
            </span>
            <div className="cb-pill-wrap">
              {ARTIFICER_INFUSIONS.filter((inf) => bookSet.has(inf.book)).map((inf) => {
                const locked = Boolean(inf.minLevel && quotas.artificerLevel < inf.minLevel);
                return (
                  <button
                    key={inf.id}
                    type="button"
                    className="cb-pill-btn"
                    disabled={locked}
                    data-active={draft.infusionIds.includes(inf.id) || undefined}
                    title={inf.brief}
                    onClick={() => toggleCapped('infusionIds', inf.id, quotas.infusionCap)}
                  >
                    {inf.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 3: ALL 4 ABILITY METHODS + ORIGIN + LIVE MC PREREQS */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <h3>3. Ability Scores &amp; Origin Bonuses</h3>
          <div className="cb-seg">
            {(
              [
                ['standard', 'Standard'],
                ['pointbuy', `27-Pt (${pbRem})`],
                ['rolled', 'Roll 4d6'],
                ['manual', 'Manual'],
              ] as [AbilityMethod, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                data-active={draft.abilityMethod === m || undefined}
                onClick={() => setMethod(m)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {draft.classes.length > 1 && !mcCheck.ok && (
          <div className="cb-banner cb-mb" data-tone="warn">
            <b>⚠ Multiclass Prereq:</b>
            <span>{mcCheck.unmet.join(' · ')}</span>
          </div>
        )}

        <div className="cb-ab-grid">
          {ABILITIES.map((ab) => {
            const base = draft.baseAbilities[ab];
            const total = finalAbilities[ab];
            return (
              <div key={ab} className="cb-ab-card" data-primary={primaryStats.includes(ab) || undefined}>
                <div className="cb-ab-card__head">
                  <b>{ab}</b>
                  <span>{modStr(total)}</span>
                </div>
                <div className="cb-ab-card__total">
                  <strong>{total}</strong>
                </div>
                <div className="cb-ab-card__math">
                  {base}
                  {originBonuses[ab] > 0 ? `+${originBonuses[ab]}` : ''}
                  {asiBonuses[ab] > 0 ? `+${asiBonuses[ab]}` : ''}
                </div>
                {draft.abilityMethod === 'pointbuy' ? (
                  <div className="cb-pb-ctl">
                    <button
                      type="button"
                      disabled={base <= 8}
                      onClick={() =>
                        patch((d) => ({ ...d, baseAbilities: { ...d.baseAbilities, [ab]: Math.max(8, base - 1) } }))
                      }
                    >
                      −
                    </button>
                    <span>{base}</span>
                    <button
                      type="button"
                      disabled={base >= 15 || pbRem < (POINT_BUY_COST[base + 1] ?? 99) - (POINT_BUY_COST[base] ?? 0)}
                      onClick={() =>
                        patch((d) => ({ ...d, baseAbilities: { ...d.baseAbilities, [ab]: Math.min(15, base + 1) } }))
                      }
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <input
                    type="number"
                    min={3}
                    max={20}
                    aria-label={`${ab} base score`}
                    value={base}
                    onChange={(e) => {
                      const v = Math.max(3, Math.min(20, Number(e.target.value) || 8));
                      patch((d) => ({ ...d, baseAbilities: { ...d.baseAbilities, [ab]: v } }));
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Origin Bonus Quick Bar */}
        <div className="cb-origin-bar cb-mt">
          {flexOrigin ? (
            <>
              <span className="cb-subhead">Origin (+2 / +1):</span>
              <select
                aria-label="Origin +2 ability"
                value={draft.originPlus2}
                onChange={(e) => {
                  const ab = e.target.value as AbilityKey;
                  patch((d) => ({
                    ...d,
                    originSpread: '2-1',
                    originPlus2: ab,
                    originPlus1A: d.originPlus1A === ab ? ABILITIES.find((k) => k !== ab)! : d.originPlus1A,
                  }));
                }}
              >
                {ABILITIES.map((a) => (
                  <option key={a} value={a}>
                    +2 {a}
                  </option>
                ))}
              </select>
              <select
                aria-label="Origin +1 ability"
                value={draft.originPlus1A}
                onChange={(e) => patch((d) => ({ ...d, originSpread: '2-1', originPlus1A: e.target.value as AbilityKey }))}
              >
                {ABILITIES.filter((a) => a !== draft.originPlus2).map((a) => (
                  <option key={a} value={a}>
                    +1 {a}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <span className="cb-muted">
              Classic 2014 PHB {race?.name} racial ASIs active (toggle <b>Tasha’s +2/+1</b> above for flexible placement).
            </span>
          )}
        </div>
      </section>

      {/* SECTION 4: UNIFIED SKILLS & EXPERTISE MATRIX */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <h3>4. Skills &amp; Expertise</h3>
          <div className="cb-quota-strip">
            <span className="cb-quota-pill" data-done={skState.classPicked.length >= skState.classQuota || undefined}>
              Class: <b>{skState.classPicked.length}/{skState.classQuota}</b>
            </span>
            {skState.bonusQuota > 0 && (
              <span className="cb-quota-pill" data-done={skState.bonusPicked.length >= skState.bonusQuota || undefined}>
                Bonus: <b>{skState.bonusPicked.length}/{skState.bonusQuota}</b>
              </span>
            )}
            {skState.expertiseQuota > 0 && (
              <span className="cb-quota-pill cb-quota-pill--exp" data-done={skState.expertisePicked.length >= skState.expertiseQuota || undefined}>
                2× Exp: <b>{skState.expertisePicked.length}/{skState.expertiseQuota}</b>
              </span>
            )}
          </div>
        </div>
        <div className="cb-skill-matrix">
          {SRD_SKILLS.map((sk) => {
            const rank = skState.finalRanks[sk.key];
            const src = skState.sourceOf[sk.key];
            const locked = skState.lockedAll.has(sk.key);
            const inPool = skState.classPool.includes(sk.key);
            const canPick =
              !locked &&
              (rank > 0 ||
                (inPool && skState.classPicked.length < skState.classQuota) ||
                skState.bonusPicked.length < skState.bonusQuota);
            const mod = Math.floor((finalAbilities[sk.ability as AbilityKey] - 10) / 2) + rank * pb;
            return (
              <div key={sk.key} className="cb-skill-row" data-rank={rank} data-locked={locked || undefined}>
                <button type="button" className="cb-skill-row__main" disabled={!canPick} onClick={() => toggleSkill(sk.key)}>
                  <span className="cb-skill-dot">{rank === 2 ? '★' : rank === 1 ? '●' : '○'}</span>
                  <span className="cb-skill-row__name">
                    <b>{sk.name}</b>
                    <small>{sk.ability}</small>
                  </span>
                  {src !== 'none' && <span className={`cb-src-badge cb-src-badge--${src}`}>{src.toUpperCase()}</span>}
                  <span className="cb-skill-row__mod">{mod >= 0 ? `+${mod}` : mod}</span>
                </button>
                {skState.expertiseQuota > 0 && (
                  <button
                    type="button"
                    className="cb-exp-btn"
                    data-active={rank === 2 || undefined}
                    disabled={rank === 0 || (rank < 2 && skState.expertisePicked.length >= skState.expertiseQuota)}
                    onClick={() => toggleExpertise(sk.key)}
                  >
                    2×
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 5: FEATS & CLASS ASIs (ALL 48 SEARCHABLE — ZERO SILENT TRUNCATION!) */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>5. Feats &amp; ASIs ({getAllActiveFeatPicks(draft).length} feats active)</h3>
            <small className="cb-muted">
              Add any of the 48 official 5e feats — including Variant Human / Custom Lineage Lv 1 feats and Freeform bonus feats (never truncated!).
            </small>
          </div>
          <button
            type="button"
            className="cb-btn cb-btn--sm cb-btn--primary"
            data-add-bonus-feat="true"
            onClick={() => {
              sfx('click');
              patch((d) => ({
                ...d,
                bonusFeatPicks: [...d.bonusFeatPicks, { kind: 'feat', bonuses: {}, featId: '' }],
              }));
            }}
          >
            <Icon name="plus" size={12} />
            <span>Add Feat</span>
          </button>
        </div>

        {/* Bonus / Level 1 / Expert Extra Feats */}
        {(lv1BonusCount > 0 || draft.bonusFeatPicks.length > 0) && (
          <div className="cb-asi-stack cb-mb">
            {Array.from({ length: Math.max(lv1BonusCount, draft.bonusFeatPicks.length) }, (_, idx) => {
              const pick: AsiSlotPick = draft.bonusFeatPicks[idx] ?? { kind: 'feat', bonuses: {}, featId: '' };
              return (
                <div key={`ff-bonus-${idx}`} className="cb-asi-card">
                  <div className="cb-asi-card__head">
                    <b>{idx < lv1BonusCount ? `★ Level 1 Bonus Feat #${idx + 1}` : `Bonus / Workbench Feat #${idx + 1}`}</b>
                    <button
                      type="button"
                      className="cb-btn cb-btn--sm cb-btn--ghost"
                      onClick={() =>
                        patch((d) =>
                          pruneDraftForClasses({
                            ...d,
                            bonusFeatPicks: d.bonusFeatPicks.filter((_, i) => i !== idx),
                          }),
                        )
                      }
                    >
                      Remove
                    </button>
                  </div>
                  <FeatSelectionPanel
                    pick={pick}
                    enabledBooks={draft.enabledBooks}
                    primaryStats={primaryStats}
                    takenFeatIds={takenFeatIds}
                    onChange={(next) =>
                      patch((d) => {
                        const arr: AsiSlotPick[] = Array.from(
                          { length: Math.max(lv1BonusCount, d.bonusFeatPicks.length, idx + 1) },
                          (_, i): AsiSlotPick => d.bonusFeatPicks[i] ?? { kind: 'feat', bonuses: {}, featId: '' },
                        );
                        arr[idx] = next;
                        return pruneDraftForClasses({ ...d, bonusFeatPicks: arr });
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Class ASI / Feat Milestones */}
        {asiSlots > 0 && (
          <div className="cb-asi-stack">
            {Array.from({ length: asiSlots }, (_, idx) => {
              const pick: AsiSlotPick = draft.asiPicks[idx] ?? {
                kind: 'asi',
                bonuses: { [primaryStats[0] ?? 'STR']: 2 },
                featId: '',
              };
              const curAb = (Object.keys(pick.bonuses)[0] as AbilityKey | undefined) ?? primaryStats[0] ?? 'STR';
              return (
                <div key={`ff-asi-${idx}`} className="cb-asi-card">
                  <div className="cb-asi-card__head">
                    <b>Class ASI / Feat Slot #{idx + 1}</b>
                    <div className="cb-seg">
                      <button
                        type="button"
                        data-active={pick.kind === 'asi' || undefined}
                        onClick={() =>
                          patch((d) => {
                            const arr: AsiSlotPick[] = Array.from(
                              { length: asiSlots },
                              (_, i): AsiSlotPick =>
                                d.asiPicks[i] ?? { kind: 'asi', bonuses: { [primaryStats[0] ?? 'STR']: 2 }, featId: '' },
                            );
                            arr[idx] = { kind: 'asi', bonuses: { [primaryStats[0] ?? 'STR']: 2 }, featId: '' };
                            return { ...d, asiPicks: arr };
                          })
                        }
                      >
                        +2 Ability
                      </button>
                      <button
                        type="button"
                        data-active={pick.kind === 'feat' || undefined}
                        onClick={() =>
                          patch((d) => {
                            const arr: AsiSlotPick[] = Array.from(
                              { length: asiSlots },
                              (_, i): AsiSlotPick =>
                                d.asiPicks[i] ?? { kind: 'asi', bonuses: { [primaryStats[0] ?? 'STR']: 2 }, featId: '' },
                            );
                            arr[idx] = { kind: 'feat', bonuses: {}, featId: '' };
                            return { ...d, asiPicks: arr };
                          })
                        }
                      >
                        Feat
                      </button>
                    </div>
                  </div>
                  {pick.kind === 'asi' ? (
                    <select
                      value={curAb}
                      onChange={(e) => {
                        const ab = e.target.value as AbilityKey;
                        patch((d) => {
                          const arr: AsiSlotPick[] = Array.from(
                            { length: asiSlots },
                            (_, i): AsiSlotPick =>
                              d.asiPicks[i] ?? { kind: 'asi', bonuses: { [primaryStats[0] ?? 'STR']: 2 }, featId: '' },
                          );
                          arr[idx] = { kind: 'asi', bonuses: { [ab]: 2 }, featId: '' };
                          return { ...d, asiPicks: arr };
                        });
                      }}
                    >
                      {ABILITIES.map((ab) => (
                        <option key={ab} value={ab}>
                          +2 {ab}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <FeatSelectionPanel
                      pick={pick}
                      enabledBooks={draft.enabledBooks}
                      primaryStats={primaryStats}
                      takenFeatIds={takenFeatIds}
                      onChange={(next) =>
                        patch((d) => {
                          const arr: AsiSlotPick[] = Array.from(
                            { length: asiSlots },
                            (_, i): AsiSlotPick => d.asiPicks[i] ?? { kind: 'asi', bonuses: {}, featId: '' },
                          );
                          arr[idx] = next;
                          return pruneDraftForClasses({ ...d, asiPicks: arr });
                        })
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {draft.allowHomebrew && (
          <div className="cb-custom-adder cb-mt">
            <input
              type="text"
              placeholder="Add custom / homebrew feat..."
              value={customFeatInput}
              onChange={(e) => setCustomFeatInput(e.target.value)}
            />
            <button
              type="button"
              className="cb-btn cb-btn--sm"
              onClick={() => {
                if (!customFeatInput.trim()) return;
                patch((d) => ({ ...d, customFeats: [...d.customFeats, customFeatInput.trim()] }));
                setCustomFeatInput('');
              }}
            >
              + Custom Feat
            </button>
          </div>
        )}
      </section>

      {/* SECTION 6: EQUIPMENT PACKS / EXACT GOLD / ARMORY & CUSTOM WEAPON */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <h3>6. Equipment &amp; Purse</h3>
          <div className="cb-seg">
            <button
              type="button"
              data-active={draft.equipmentMode === 'packs' || undefined}
              onClick={() => patch((d) => ({ ...d, equipmentMode: 'packs' }))}
            >
              Packs ({bg?.startingGoldGp ?? 15} gp)
            </button>
            <button
              type="button"
              data-active={draft.equipmentMode === 'gold' || undefined}
              onClick={() => patch((d) => ({ ...d, equipmentMode: 'gold' }))}
            >
              Gold ({draft.startingGoldBudget - goldSpent} gp left)
            </button>
          </div>
        </div>

        {draft.equipmentMode === 'packs' ? (
          <div className="cb-grid-2">
            {packGroups.map((g) => (
              <div key={g.id} className="cb-field">
                <label>{g.label}</label>
                <select
                  value={draft.packChoices[g.id] ?? g.options[0]?.id ?? ''}
                  onChange={(e) =>
                    patch((d) => ({ ...d, packChoices: { ...d.packChoices, [g.id]: e.target.value } }))
                  }
                >
                  {g.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        ) : (
          <div className="cb-btn-row cb-mb">
            <button
              type="button"
              className="cb-btn cb-btn--sm cb-btn--primary"
              onClick={() => {
                sfx('die-bounce');
                const res = rollStartingGoldForClass(primary.className);
                patch((d) => ({ ...d, startingGoldBudget: res.total, rolledGoldBreakdown: res }));
              }}
            >
              Roll {primaryRule?.startingGoldFormula ?? '4d4 × 10 gp'}
            </button>
            <input
              type="number"
              className="cb-gold-input"
              value={draft.startingGoldBudget}
              onChange={(e) => patch((d) => ({ ...d, startingGoldBudget: Math.max(0, Number(e.target.value) || 0) }))}
            />
            {draft.rolledGoldBreakdown && (
              <small className="cb-muted">
                [{draft.rolledGoldBreakdown.dice.join('+')}] = {draft.rolledGoldBreakdown.total} gp
              </small>
            )}
          </div>
        )}

        <div className="cb-toolbar cb-mt">
          <input
            type="search"
            className="cb-search"
            placeholder="Quick-add any Armory weapon, armor, potion, or magic item..."
            value={shopQuery}
            onChange={(e) => setShopQuery(e.target.value)}
          />
        </div>
        <div className="cb-pill-wrap">
          {visibleShop.map((it) => (
            <button
              key={it.id}
              type="button"
              className="cb-pill-btn"
              onClick={() => {
                sfx('coin');
                patch((d) => ({ ...d, shopItemIds: [...d.shopItemIds, it.id] }));
              }}
            >
              + {it.name} ({it.costGp}gp)
            </button>
          ))}
        </div>

        {draft.shopItemIds.length > 0 && (
          <div className="cb-chip-list cb-mt">
            {draft.shopItemIds.map((id, i) => {
              const it = SHOP_CATALOG.find((x) => x.id === id);
              return (
                <span key={`${id}-${i}`} className="cb-chip">
                  {it?.name ?? id}
                  <button
                    type="button"
                    onClick={() => patch((d) => ({ ...d, shopItemIds: d.shopItemIds.filter((_, idx) => idx !== i) }))}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Custom Signature Weapon inline toggle */}
        {draft.allowHomebrew && (
          <div className="cb-mt">
            <label className="cb-inline-check">
              <input
                type="checkbox"
                checked={draft.customWeaponOn}
                onChange={(e) => patch((d) => ({ ...d, customWeaponOn: e.target.checked }))}
              />
              <span>Add Custom Signature Weapon</span>
            </label>
            {draft.customWeaponOn && (
              <div className="cb-grid-4 cb-mt">
                <input
                  type="text"
                  placeholder="Weapon Name"
                  value={draft.customWeaponName}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponName: e.target.value }))}
                />
                <input
                  type="text"
                  placeholder="1d8"
                  value={draft.customWeaponDmg}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponDmg: e.target.value }))}
                />
                <select
                  value={draft.customWeaponType}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponType: e.target.value as DamageType }))}
                >
                  {DAMAGE_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
                <select
                  value={draft.customWeaponStat}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponStat: e.target.value as AbilityKey | 'finesse' }))}
                >
                  <option value="finesse">Finesse</option>
                  {ABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </section>

      {/* SECTION 7: FULL LEVELS 0–9 SPELLBOOK */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>7. Spellbook ({draft.spellIds.length} chosen · Lv 0–{cast.isCaster ? cast.maxSpellLevel : 9})</h3>
            <small className="cb-muted">
              {cast.isCaster
                ? `Eligible lists: ${cast.allowedListClasses.join(', ')} (max Lv ${cast.maxSpellLevel})`
                : 'Non-caster — switch to All Classes or add custom spells if needed.'}
            </small>
          </div>
          <div className="cb-btn-row">
            {cast.isCaster && (
              <button
                type="button"
                className="cb-btn cb-btn--sm"
                onClick={() => setOnlyMySpellLists((v) => !v)}
              >
                {onlyMySpellLists ? 'Showing: My Class' : 'Showing: All Classes'}
              </button>
            )}
          </div>
        </div>

        <div className="cb-toolbar">
          <input
            type="search"
            className="cb-search"
            placeholder="Search all 116 Lv 0–9 spells..."
            value={spellQuery}
            onChange={(e) => setSpellQuery(e.target.value)}
          />
          <select
            value={String(spellLv)}
            onChange={(e) => setSpellLv(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          >
            <option value="all">All Levels</option>
            {Array.from({ length: 10 }, (_, lv) => (
              <option key={lv} value={lv}>
                {lv === 0 ? 'Cantrips (0)' : `Level ${lv}`}
              </option>
            ))}
          </select>
        </div>

        <div className="cb-pill-wrap">
          {visibleSpells.map((sp) => {
            const on = draft.spellIds.includes(sp.id);
            return (
              <button
                key={sp.id}
                type="button"
                className="cb-pill-btn"
                data-active={on || undefined}
                title={sp.brief}
                onClick={() => {
                  sfx('click');
                  patch((d) => ({
                    ...d,
                    spellIds: on ? d.spellIds.filter((x) => x !== sp.id) : [...d.spellIds, sp.id],
                  }));
                }}
              >
                {on ? '✓ ' : ''}
                {sp.name} <em>({sp.level === 0 ? 'C' : `L${sp.level}`})</em>
              </button>
            );
          })}
        </div>

        {draft.allowHomebrew && (
          <div className="cb-custom-adder cb-mt">
            <input
              type="text"
              placeholder="Custom spell name..."
              value={customSpellName}
              onChange={(e) => setCustomSpellName(e.target.value)}
            />
            <select value={customSpellLv} onChange={(e) => setCustomSpellLv(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, lv) => (
                <option key={lv} value={lv}>
                  {lv === 0 ? 'Cantrip' : `Lv ${lv}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="cb-btn cb-btn--sm"
              onClick={() => {
                if (!customSpellName.trim()) return;
                patch((d) => ({
                  ...d,
                  customSpells: [...d.customSpells, { name: customSpellName.trim(), level: customSpellLv, brief: '' }],
                }));
                setCustomSpellName('');
              }}
            >
              + Spell
            </button>
          </div>
        )}
      </section>

      <div className="cb-review-launch">
        <button type="button" className="cb-btn cb-btn--primary cb-btn--xl" onClick={onForge}>
          <Icon name="sword" size={16} />
          <span>{isEditing ? 'Save Hero Changes & Enter Arena' : 'Forge Hero & Enter Arena'}</span>
        </button>
      </div>
    </div>
  );
}
