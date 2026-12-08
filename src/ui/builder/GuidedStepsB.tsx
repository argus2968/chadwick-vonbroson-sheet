/**
 * GuidedStepsB: Re-ordered Guided Builder Steps 5–8.
 *   Step 5: Abilities, Origin ASIs & Feats (Standard Array, 27-Pt Buy, Interactive Roll-Individual/Click-Assign 4d6kh3,
 *           Manual, Honest Classic vs Tasha's Origin, Level 1 Bonus Feats, Class ASI/Feats with Searchable Picker,
 *           Half-Feat +1 Ability Selector, Inline Sub-Choice Pickers, & Live Multiclass Prereqs)
 *   Step 6: Equipment & Gold (Class Packs A/B vs Exact-Formula Starting Gold Roller + 55-Item Armory + Custom Weapon)
 *   Step 7: Spells (Full Levels 0–9 116-Spellbook, PHB p.164 Per-Class Limits, EK/AT/Divine Soul/Mystic Arcanum,
 *           Auto-Granted Racial/Feat/Subclass Spells with Provenance, & Custom Spells)
 *   Step 8: Review & Launch (100% Driven by Exact derivedOf(forgeCharacter(spec)), Auditable Math Breakdown,
 *           Clickable Validation Pills, Single Primary Forge / Save Changes CTA)
 */
import { useMemo, useState } from 'react';
import type { derivedOf } from '../../export/derived';
import {
  BACKGROUND_CATALOG,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  RACE_CATALOG,
  suggestedAbilitiesFor,
  type BookCode,
  type FeatEntry,
} from '../../model/catalog/expanded5e';
import {
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  SHOP_CATALOG,
  STARTING_EQUIP_GROUPS,
  checkMulticlassPrereqs,
  classRuleFor,
  countAsiMilestones,
  roll4d6Pool,
  rollStartingGoldForClass,
  type ShopCategory,
} from '../../model/catalog/builder5e';
import { SUBCLASS_BONUS_SPELLS } from '../../model/catalog/classRoadmap5e';
import { SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, Character, DamageType } from '../../model/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import {
  ABILITIES,
  POINT_BUY_COST,
  STANDARD_ARRAY,
  autoOptimizeDraft,
  computeAsiBonuses,
  computeFinalAbilities,
  computeGoldSpent,
  computeOriginBonuses,
  countLevel1BonusFeats,
  getAllActiveFeatPicks,
  getSpellcastingSummary,
  isFlexibleOriginActive,
  pointBuySpent,
  pruneDraftForClasses,
  type AbilityMethod,
  type AsiSlotPick,
  type BuildIssue,
  type BuilderDraft,
} from './builderTypes';
import type { StepProps } from './GuidedStepsA';

type Derived = ReturnType<typeof derivedOf>;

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

/** Sub-choice options for feats like Fey Touched, Shadow Touched, Magic Initiate, Fighting Initiate, Eldritch Adept, Metamagic Adept, Skill Expert. */
export function subChoiceOptionsFor(feat: FeatEntry): { id: string; label: string }[] {
  switch (feat.subChoiceKind) {
    case 'fey-spell':
      return EXPANDED_SPELLS.filter((s) => s.level === 1 && (s.school === 'divination' || s.school === 'enchantment')).map(
        (s) => ({ id: s.id, label: `${s.name} (${s.book})` }),
      );
    case 'shadow-spell':
      return EXPANDED_SPELLS.filter((s) => s.level === 1 && (s.school === 'illusion' || s.school === 'necromancy')).map(
        (s) => ({ id: s.id, label: `${s.name} (${s.book})` }),
      );
    case 'magic-initiate-spell':
      return EXPANDED_SPELLS.filter((s) => s.level === 1).map((s) => ({ id: s.id, label: `${s.name} (${s.book})` }));
    case 'fighting-style':
      return FIGHTING_STYLES.map((f) => ({ id: f.id, label: `${f.name} (${f.book})` }));
    case 'invocation':
      return ELDRITCH_INVOCATIONS.filter((i) => !i.minLevel && !i.reqPact).map((i) => ({
        id: i.id,
        label: `${i.name} (${i.book})`,
      }));
    case 'metamagic':
      return METAMAGIC_OPTIONS.map((m) => ({ id: m.id, label: `${m.name} (${m.book})` }));
    case 'skill-expert':
      return SRD_SKILLS.map((s) => ({ id: s.key, label: `${s.name} (${s.ability})` }));
    default:
      return [];
  }
}

/** Reusable Searchable Feat Picker + Half-Feat +1 Ability + Sub-Choice Card (shared by Guided & Expert modes). */
export function FeatSelectionPanel({
  pick,
  enabledBooks,
  primaryStats,
  takenFeatIds,
  onChange,
}: {
  pick: AsiSlotPick;
  enabledBooks: readonly BookCode[];
  primaryStats: readonly AbilityKey[];
  takenFeatIds: Set<string>;
  onChange: (next: AsiSlotPick) => void;
}) {
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(!pick.featId);
  const bookSet = useMemo(() => new Set<BookCode>(enabledBooks), [enabledBooks]);
  const selectedFeat = FEAT_CATALOG.find((f) => f.id === pick.featId);

  const visibleFeats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FEAT_CATALOG.filter((f) => {
      if (!bookSet.has(f.book)) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.brief.toLowerCase().includes(q) || f.book.toLowerCase().includes(q);
    });
  }, [bookSet, query]);

  const chooseFeat = (f: FeatEntry) => {
    sfx('click');
    const defaultHalf = f.asiChoices?.find((a) => primaryStats.includes(a)) ?? f.asiChoices?.[0];
    const subOpts = subChoiceOptionsFor(f);
    onChange({
      kind: 'feat',
      bonuses: {},
      featId: f.id,
      ...(defaultHalf ? { halfFeatAbility: defaultHalf } : {}),
      ...(subOpts[0] ? { subChoiceId: subOpts[0].id } : {}),
    });
    setPickerOpen(false);
  };

  const subOptions = selectedFeat ? subChoiceOptionsFor(selectedFeat) : [];

  return (
    <div className="cb-feat-slot">
      {selectedFeat ? (
        <div className="cb-feat-chosen">
          <div className="cb-feat-chosen__head">
            <div>
              <div className="cb-title-badges">
                <b>{selectedFeat.name}</b>
                <span className="cb-book-badge">{selectedFeat.book}</span>
                {selectedFeat.asiChoices && (
                  <span className="cb-tag cb-tag--accent">
                    +1 {pick.halfFeatAbility ?? selectedFeat.asiChoices[0]}
                  </span>
                )}
              </div>
              <small className="cb-muted">{selectedFeat.brief}</small>
            </div>
            <button
              type="button"
              className="cb-btn cb-btn--sm cb-btn--ghost"
              onClick={() => {
                sfx('click');
                setPickerOpen((v) => !v);
              }}
            >
              {pickerOpen ? 'Close' : 'Change Feat'}
            </button>
          </div>

          {/* Inline Half-Feat +1 Ability Picker */}
          {selectedFeat.asiChoices && selectedFeat.asiChoices.length > 1 && (
            <div className="cb-feat-subrow">
              <span className="cb-subhead">Choose +1 Ability Increase:</span>
              <div className="cb-pill-wrap">
                {selectedFeat.asiChoices.map((ab) => (
                  <button
                    key={ab}
                    type="button"
                    className="cb-pill-btn"
                    data-active={pick.halfFeatAbility === ab || undefined}
                    onClick={() => {
                      sfx('click');
                      onChange({ ...pick, halfFeatAbility: ab });
                    }}
                  >
                    +1 {ab}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Inline Feat Sub-Choice Selector (Spells, Fighting Style, Invocation, Metamagic, Expertise Skill) */}
          {subOptions.length > 0 && (
            <div className="cb-feat-subrow">
              <label className="cb-subhead">
                {selectedFeat.subChoiceKind === 'fighting-style'
                  ? 'Fighting Style:'
                  : selectedFeat.subChoiceKind === 'invocation'
                    ? 'Eldritch Invocation:'
                    : selectedFeat.subChoiceKind === 'metamagic'
                      ? 'Primary Metamagic:'
                      : selectedFeat.subChoiceKind === 'skill-expert'
                        ? 'Expertise Skill:'
                        : 'Bonus 1st-Level Spell:'}
              </label>
              <select
                value={pick.subChoiceId ?? ''}
                onChange={(e) => {
                  sfx('click');
                  onChange({ ...pick, subChoiceId: e.target.value });
                }}
              >
                <option value="">— Choose option —</option>
                {subOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      ) : null}

      {pickerOpen && (
        <div className="cb-feat-drawer">
          <input
            type="search"
            className="cb-search"
            placeholder={`Search ${visibleFeats.length} official 5e feats (e.g. War Caster, Fey Touched, Alert, GWM, Resilient)...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="cb-feat-grid">
            {visibleFeats.map((f) => {
              const isCurrent = pick.featId === f.id;
              const duplicate = !isCurrent && takenFeatIds.has(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  className="cb-choice-card"
                  data-active={isCurrent || undefined}
                  disabled={duplicate}
                  onClick={() => chooseFeat(f)}
                >
                  <span className="cb-choice-card__top">
                    <b>{f.name}</b>
                    <span className="cb-book-badge">
                      {duplicate ? 'Taken' : f.asiChoices ? `+1 · ${f.book}` : f.book}
                    </span>
                  </span>
                  <small>{f.brief}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// STEP 5: ABILITY SCORES, HONEST ORIGIN ASIs & FEATS / ASIs
// =============================================================================
export function StepAbilitiesFeats({ draft, patch }: StepProps) {
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const [customFeatText, setCustomFeatText] = useState('');

  const primaryClass = draft.classes[0]?.className || 'Fighter';
  const primaryRule = classRuleFor(primaryClass);
  const primaryStats = primaryRule?.primaryStats ?? ['STR', 'CON'];
  const race = RACE_CATALOG.find((r) => r.id === draft.raceId);
  const flexOrigin = isFlexibleOriginActive(draft);
  const originBonuses = useMemo(() => computeOriginBonuses(draft), [draft]);
  const asiBonuses = useMemo(() => computeAsiBonuses(draft), [draft]);
  const finalAbilities = useMemo(() => computeFinalAbilities(draft), [draft]);
  const mcCheck = useMemo(() => checkMulticlassPrereqs(draft.classes, finalAbilities), [draft.classes, finalAbilities]);
  const spent = pointBuySpent(draft.baseAbilities);
  const remaining = 27 - spent;

  // Build ordered list of ASI/Feat milestone labels ("Fighter Lv 4", "Rogue Lv 4", etc.)
  const asiMilestoneLabels = useMemo(() => {
    const out: string[] = [];
    for (const c of draft.classes) {
      const rule = classRuleFor(c.className);
      const levels = rule?.asiLevels ?? [4, 8, 12, 16, 19];
      for (const lv of levels) {
        if (c.level >= lv) out.push(`${c.className} Lv ${lv}`);
      }
    }
    return out;
  }, [draft.classes]);

  const lv1BonusCount = countLevel1BonusFeats(draft);
  const takenFeatIds = useMemo(
    () => new Set<string>(getAllActiveFeatPicks(draft).map((p) => p.featId)),
    [draft],
  );

  const setMethod = (method: AbilityMethod) => {
    sfx('click');
    patch((d) => {
      if (method === 'standard') {
        const sug = suggestedAbilitiesFor(primaryClass);
        const sorted = [...ABILITIES].sort((a, b) => sug[b] - sug[a]);
        const nextBase = { ...d.baseAbilities };
        sorted.forEach((k, i) => {
          nextBase[k] = STANDARD_ARRAY[i] ?? 10;
        });
        return { ...d, abilityMethod: method, baseAbilities: nextBase };
      }
      if (method === 'pointbuy') {
        const nextBase = {} as Record<AbilityKey, number>;
        for (const k of ABILITIES) nextBase[k] = Math.max(8, Math.min(15, d.baseAbilities[k]));
        let cur = pointBuySpent(nextBase);
        while (cur > 27) {
          const high = [...ABILITIES].sort((a, b) => nextBase[b] - nextBase[a])[0]!;
          if (nextBase[high] <= 8) break;
          nextBase[high] -= 1;
          cur = pointBuySpent(nextBase);
        }
        return { ...d, abilityMethod: method, baseAbilities: nextBase };
      }
      if (method === 'rolled') {
        const pools =
          d.rolledPools.length === 6 ? d.rolledPools : Array.from({ length: 6 }, (_, i) => roll4d6Pool(`roll-${i + 1}`));
        return { ...d, abilityMethod: method, rolledPools: pools };
      }
      return { ...d, abilityMethod: method };
    });
  };

  const optimizeScoresForClass = () => {
    sfx('coin');
    patch((d) => {
      const sug = suggestedAbilitiesFor(primaryClass);
      const sorted = [...ABILITIES].sort((a, b) => sug[b] - sug[a]);
      if (d.abilityMethod === 'rolled') {
        const sortedPools = [...d.rolledPools].sort((a, b) => b.total - a.total);
        const nextBase = { ...d.baseAbilities };
        const nextAssign: Partial<Record<AbilityKey, string>> = {};
        sorted.forEach((ab, i) => {
          const p = sortedPools[i];
          if (p) {
            nextAssign[ab] = p.id;
            nextBase[ab] = p.total;
          }
        });
        return {
          ...d,
          baseAbilities: nextBase,
          rolledAssign: nextAssign,
          originPlus2: sorted[0]!,
          originPlus1A: sorted[1]!,
        };
      }
      const nextBase = {} as Record<AbilityKey, number>;
      sorted.forEach((ab, i) => {
        nextBase[ab] = STANDARD_ARRAY[i] ?? 10;
      });
      return {
        ...d,
        baseAbilities: nextBase,
        originSpread: '2-1',
        originPlus2: sorted[0]!,
        originPlus1A: sorted[1]!,
      };
    });
  };

  const assignStandard = (ab: AbilityKey, val: number) => {
    sfx('click');
    patch((d) => {
      const next = { ...d.baseAbilities };
      const holder = ABILITIES.find((k) => k !== ab && next[k] === val);
      if (holder) next[holder] = next[ab];
      next[ab] = val;
      return { ...d, baseAbilities: next };
    });
  };

  const stepPointBuy = (ab: AbilityKey, delta: number) => {
    const cur = draft.baseAbilities[ab];
    const target = cur + delta;
    if (target < 8 || target > 15) return;
    const next = { ...draft.baseAbilities, [ab]: target };
    if (pointBuySpent(next) > 27) return;
    sfx('click');
    patch((d) => ({ ...d, baseAbilities: next }));
  };

  const rollAll4d6 = () => {
    sfx('die-bounce');
    setSelectedPoolId(null);
    const pools = Array.from({ length: 6 }, (_, i) => roll4d6Pool(`roll-${Date.now()}-${i}`));
    patch((d) => ({ ...d, rolledPools: pools, rolledAssign: {} }));
  };

  const rerollSinglePool = (idx: number) => {
    sfx('die-bounce');
    patch((d) => {
      const old = d.rolledPools[idx];
      if (!old) return d;
      const fresh = roll4d6Pool(old.id);
      const nextPools = d.rolledPools.map((p, i) => (i === idx ? fresh : p));
      const nextBase = { ...d.baseAbilities };
      for (const ab of ABILITIES) {
        if (d.rolledAssign[ab] === old.id) nextBase[ab] = fresh.total;
      }
      return { ...d, rolledPools: nextPools, baseAbilities: nextBase };
    });
  };

  const assignRolledPool = (ab: AbilityKey, poolId: string) => {
    sfx('click');
    patch((d) => {
      const nextAssign = { ...d.rolledAssign };
      const nextBase = { ...d.baseAbilities };
      if (!poolId) {
        delete nextAssign[ab];
        return { ...d, rolledAssign: nextAssign };
      }
      for (const k of ABILITIES) {
        if (nextAssign[k] === poolId) delete nextAssign[k];
      }
      nextAssign[ab] = poolId;
      const pool = d.rolledPools.find((p) => p.id === poolId);
      if (pool) nextBase[ab] = pool.total;
      return { ...d, rolledAssign: nextAssign, baseAbilities: nextBase };
    });
    setSelectedPoolId(null);
  };

  const toggleClassicOriginPick = (ab: AbilityKey, maxCount: number) => {
    sfx('click');
    patch((d) => {
      const cur = d.classicOriginPicks;
      if (cur.includes(ab)) return { ...d, classicOriginPicks: cur.filter((x) => x !== ab) };
      if (cur.length >= maxCount) return { ...d, classicOriginPicks: [...cur.slice(1), ab] };
      return { ...d, classicOriginPicks: [...cur, ab] };
    });
  };

  const updateAsiSlot = (slotIdx: number, nextPick: AsiSlotPick) => {
    patch((d) => {
      const slots = countAsiMilestones(d.classes);
      const next: AsiSlotPick[] = Array.from({ length: Math.max(slots, slotIdx + 1) }, (_, i) =>
        d.asiPicks[i] ?? { kind: 'asi', bonuses: { [primaryStats[0] ?? 'STR']: 2 }, featId: '' },
      );
      next[slotIdx] = nextPick;
      return pruneDraftForClasses({ ...d, asiPicks: next });
    });
  };

  const updateBonusFeatSlot = (idx: number, nextPick: AsiSlotPick) => {
    patch((d) => {
      const needed = Math.max(lv1BonusCount, d.bonusFeatPicks.length, idx + 1);
      const next: AsiSlotPick[] = Array.from({ length: needed }, (_, i) =>
        d.bonusFeatPicks[i] ?? { kind: 'feat', bonuses: {}, featId: '' },
      );
      next[idx] = nextPick;
      return pruneDraftForClasses({ ...d, bonusFeatPicks: next });
    });
  };

  const addCustomFeat = () => {
    const clean = customFeatText.trim();
    if (!clean) return;
    sfx('click');
    patch((d) => ({ ...d, customFeats: [...d.customFeats, clean] }));
    setCustomFeatText('');
  };

  const rolledSum = draft.rolledPools.reduce((s, p) => s + p.total, 0);

  return (
    <div className="cb-step" data-step="abilities">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 5 OF 8 · ABILITY SCORES, ORIGIN &amp; FEATS</span>
        <h2>Generate Stats, Place Origin Bonuses &amp; Choose Feats</h2>
        <p>
          Primary stats for <b>{primaryClass}</b>: <b>{primaryStats.join(' & ')}</b>. Standard Array, 27-Point Buy,
          Interactive 4d6 Drop Lowest, Origin Increases, Level 1 Bonus Feats, and Class ASIs/Feats all calculate live together.
        </p>
      </header>

      {/* Multiclass Prerequisite Live Status Banner */}
      {draft.classes.length > 1 && (
        <div className="cb-banner" data-tone={mcCheck.ok ? 'ok' : 'warn'}>
          <b>{mcCheck.ok ? '✓ PHB p.165 Multiclass Prerequisites Met' : '⚠ PHB p.165 Multiclass Prerequisite Warning:'}</b>
          <span>
            {mcCheck.ok
              ? `All ${draft.classes.length} classes meet their 13+ ability score thresholds.`
              : `${mcCheck.unmet.join(' · ')} (Allowed for homebrew/DM tables, or adjust stats below.)`}
          </span>
        </div>
      )}

      {/* Ability Generation Method Bar */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div className="cb-seg cb-seg--lg" role="tablist" aria-label="Ability generation method">
            {(
              [
                ['standard', 'Standard Array'],
                ['pointbuy', '27-Pt Buy'],
                ['rolled', '4d6 Drop Lowest'],
                ['manual', 'Manual'],
              ] as [AbilityMethod, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                data-ability-method={m}
                data-active={draft.abilityMethod === m || undefined}
                aria-selected={draft.abilityMethod === m}
                onClick={() => setMethod(m)}
              >
                {label}
              </button>
            ))}
          </div>

          <button type="button" className="cb-btn cb-btn--sm cb-btn--accent" onClick={optimizeScoresForClass}>
            <Icon name="spark" size={12} />
            <span>Optimize for {primaryClass}</span>
          </button>
        </div>

        {/* 27-Point Buy Live Budget Meter */}
        {draft.abilityMethod === 'pointbuy' && (
          <div className="cb-pb-meter" data-over={remaining < 0 || undefined}>
            <div>
              <span>27-Point Buy Budget</span>
              <b>
                {remaining} / 27 pts remaining ({spent} spent)
              </b>
            </div>
            <div className="cb-pb-meter__bar">
              <i style={{ width: `${Math.min(100, Math.round((spent / 27) * 100))}%` }} />
            </div>
            <small className="cb-muted">Costs: 8→0 · 9→1 · 10→2 · 11→3 · 12→4 · 13→5 · 14→7 · 15→9</small>
          </div>
        )}

        {/* Interactive 4d6 Drop Lowest Dice Pool */}
        {draft.abilityMethod === 'rolled' && (
          <div className="cb-roll-tray">
            <div className="cb-roll-tray__head">
              <div>
                <b>Rolled 4d6 Drop Lowest Pool</b>
                <small className="cb-muted">
                  Total: <b>{rolledSum}</b> (avg {(rolledSum / 6).toFixed(1)}) · Click a pool below, then click an Ability card to assign!
                </small>
              </div>
              <button type="button" className="cb-btn cb-btn--sm cb-btn--primary" onClick={rollAll4d6}>
                <Icon name="d20" size={13} />
                <span>Roll All 6</span>
              </button>
            </div>
            <div className="cb-roll-pools">
              {draft.rolledPools.map((p, idx) => {
                const usedBy = ABILITIES.find((k) => draft.rolledAssign[k] === p.id);
                const selected = selectedPoolId === p.id;
                const kept = p.dice.filter((_, di) => di !== p.droppedIndex);
                const dropped = p.dice[p.droppedIndex];
                return (
                  <div
                    key={p.id}
                    className="cb-roll-pool"
                    data-used={Boolean(usedBy) || undefined}
                    data-selected={selected || undefined}
                  >
                    <button
                      type="button"
                      className="cb-roll-pool__pick"
                      onClick={() => {
                        sfx('click');
                        setSelectedPoolId(selected ? null : p.id);
                      }}
                    >
                      <span className="cb-roll-pool__tot">{p.total}</span>
                      <span className="cb-roll-pool__dice">
                        {kept.join('+')}
                        <s>{dropped}</s>
                      </span>
                      <small>{usedBy ? `→ ${usedBy}` : selected ? 'Click stat' : 'Click to assign'}</small>
                    </button>
                    <button
                      type="button"
                      className="cb-roll-pool__re"
                      title="Reroll this die pool"
                      onClick={() => rerollSinglePool(idx)}
                    >
                      ↻
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 6 Ability Score Cards */}
        <div className="cb-ab-grid">
          {ABILITIES.map((ab) => {
            const base = draft.baseAbilities[ab];
            const ori = originBonuses[ab];
            const asi = asiBonuses[ab];
            const total = finalAbilities[ab];
            const isPrimary = primaryStats.includes(ab);
            const dropTarget = draft.abilityMethod === 'rolled' && selectedPoolId !== null;

            return (
              <div
                key={ab}
                className="cb-ab-card"
                data-ability={ab}
                data-primary={isPrimary || undefined}
                data-drop-target={dropTarget || undefined}
                onClick={() => {
                  if (dropTarget && selectedPoolId) assignRolledPool(ab, selectedPoolId);
                }}
              >
                <div className="cb-ab-card__head">
                  <b>{ab}</b>
                  {isPrimary && <span className="cb-tag cb-tag--accent">KEY</span>}
                </div>
                <div className="cb-ab-card__total">
                  <strong>{total}</strong>
                  <span>{modStr(total)}</span>
                </div>
                <div className="cb-ab-card__math">
                  Base {base}
                  {ori > 0 ? ` +${ori} Ori` : ''}
                  {asi > 0 ? ` +${asi} ASI` : ''}
                </div>

                {draft.abilityMethod === 'standard' && (
                  <select
                    aria-label={`${ab} standard array value`}
                    value={base}
                    onChange={(e) => assignStandard(ab, Number(e.target.value))}
                  >
                    {STANDARD_ARRAY.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                )}

                {draft.abilityMethod === 'pointbuy' && (
                  <div className="cb-pb-ctl">
                    <button
                      type="button"
                      aria-label={`Decrease ${ab}`}
                      disabled={base <= 8}
                      onClick={() => stepPointBuy(ab, -1)}
                    >
                      −
                    </button>
                    <span>
                      {base} <em>({POINT_BUY_COST[base] ?? 0}pt)</em>
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase ${ab}`}
                      disabled={base >= 15 || remaining < (POINT_BUY_COST[base + 1] ?? 99) - (POINT_BUY_COST[base] ?? 0)}
                      onClick={() => stepPointBuy(ab, 1)}
                    >
                      +
                    </button>
                  </div>
                )}

                {draft.abilityMethod === 'rolled' && (
                  <select
                    aria-label={`Assign rolled score to ${ab}`}
                    value={draft.rolledAssign[ab] ?? ''}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => assignRolledPool(ab, e.target.value)}
                  >
                    <option value="">— Assign Roll —</option>
                    {draft.rolledPools.map((p, idx) => {
                      const kept = p.dice.filter((_, di) => di !== p.droppedIndex);
                      return (
                        <option key={p.id} value={p.id}>
                          Roll #{idx + 1}: {p.total} ({kept.join('+')})
                        </option>
                      );
                    })}
                  </select>
                )}

                {draft.abilityMethod === 'manual' && (
                  <input
                    type="number"
                    min={3}
                    max={20}
                    aria-label={`${ab} manual base score`}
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
      </section>

      {/* Honest Origin Ability Score Increase Panel */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>
              {flexOrigin
                ? 'Origin Ability Score Increases (Tasha’s / MPMM Flexible)'
                : `Classic 2014 PHB Racial Ability Increases (${race?.name ?? 'Species'})`}
            </h3>
            <small className="cb-muted">
              {flexOrigin
                ? 'Choose +2 to one ability and +1 to another, OR +1 to three different abilities.'
                : 'Tasha’s Custom Origin is OFF in Step 1, so your species’ classic printed bonuses apply.'}
            </small>
          </div>
          {flexOrigin && (
            <div className="cb-seg">
              <button
                type="button"
                data-active={draft.originSpread === '2-1' || undefined}
                onClick={() => {
                  sfx('click');
                  patch((d) => ({ ...d, originSpread: '2-1' }));
                }}
              >
                +2 / +1
              </button>
              <button
                type="button"
                data-active={draft.originSpread === '1-1-1' || undefined}
                onClick={() => {
                  sfx('click');
                  patch((d) => ({ ...d, originSpread: '1-1-1' }));
                }}
              >
                +1 / +1 / +1
              </button>
            </div>
          )}
        </div>

        {flexOrigin ? (
          draft.originSpread === '2-1' ? (
            <div className="cb-grid-2">
              <div className="cb-field">
                <label>+2 Ability Bonus</label>
                <div className="cb-pill-wrap">
                  {ABILITIES.map((ab) => (
                    <button
                      key={ab}
                      type="button"
                      className="cb-pill-btn"
                      data-active={draft.originPlus2 === ab || undefined}
                      onClick={() => {
                        sfx('click');
                        patch((d) => ({
                          ...d,
                          originPlus2: ab,
                          originPlus1A: d.originPlus1A === ab ? ABILITIES.find((k) => k !== ab)! : d.originPlus1A,
                        }));
                      }}
                    >
                      +2 {ab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="cb-field">
                <label>+1 Ability Bonus</label>
                <div className="cb-pill-wrap">
                  {ABILITIES.map((ab) => (
                    <button
                      key={ab}
                      type="button"
                      className="cb-pill-btn"
                      disabled={ab === draft.originPlus2}
                      data-active={draft.originPlus1A === ab || undefined}
                      onClick={() => {
                        sfx('click');
                        patch((d) => ({ ...d, originPlus1A: ab }));
                      }}
                    >
                      +1 {ab}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="cb-grid-3">
              {(['originPlus1A', 'originPlus1B', 'originPlus1C'] as const).map((field, idx) => (
                <div key={field} className="cb-field">
                  <label>+1 Slot #{idx + 1}</label>
                  <select
                    value={draft[field]}
                    onChange={(e) => {
                      sfx('click');
                      patch((d) => ({ ...d, [field]: e.target.value as AbilityKey }));
                    }}
                  >
                    {ABILITIES.map((ab) => (
                      <option key={ab} value={ab}>
                        +1 {ab}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="cb-classic-origin">
            <div className="cb-tag-row">
              {race?.classicAsi?.all && <span className="cb-tag cb-tag--accent">+{race.classicAsi.all} to All 6 Abilities</span>}
              {race?.classicAsi?.fixed &&
                Object.entries(race.classicAsi.fixed).map(([k, v]) => (
                  <span key={k} className="cb-tag cb-tag--accent">
                    +{v} {k} (Fixed)
                  </span>
                ))}
            </div>
            {race?.classicAsi?.choose && (
              <div className="cb-field cb-mt">
                <label>
                  Pick {race.classicAsi.choose.count} Ability Score(s) (+{race.classicAsi.choose.amount} each):
                </label>
                <div className="cb-pill-wrap">
                  {ABILITIES.filter((ab) => !(race.classicAsi!.choose!.exclude ?? []).includes(ab)).map((ab) => {
                    const active = draft.classicOriginPicks.includes(ab);
                    return (
                      <button
                        key={ab}
                        type="button"
                        className="cb-pill-btn"
                        data-active={active || undefined}
                        onClick={() => toggleClassicOriginPick(ab, race.classicAsi!.choose!.count)}
                      >
                        +{race.classicAsi!.choose!.amount} {ab}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Level 1 Bonus Feats (Variant Human / Custom Lineage / Origin-Feat Backgrounds) */}
      {(lv1BonusCount > 0 || draft.bonusFeatPicks.length > 0) && (
        <section className="cb-card cb-card--accent">
          <div className="cb-card__head-row">
            <div>
              <h3>Level 1 Bonus / Origin Feats ({Math.max(lv1BonusCount, draft.bonusFeatPicks.length)})</h3>
              <small className="cb-muted">
                Granted automatically by Variant Human, Custom Lineage, or Strixhaven / Dragonlance / Bigby’s / Planescape backgrounds.
              </small>
            </div>
          </div>
          <div className="cb-asi-stack">
            {Array.from({ length: Math.max(lv1BonusCount, draft.bonusFeatPicks.length) }, (_, idx) => {
              const pick: AsiSlotPick = draft.bonusFeatPicks[idx] ?? { kind: 'feat', bonuses: {}, featId: '' };
              return (
                <div key={`bonus-feat-${idx}`} className="cb-asi-card">
                  <div className="cb-asi-card__head">
                    <b>★ Bonus Feat #{idx + 1}</b>
                    {idx >= lv1BonusCount && (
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
                    )}
                  </div>
                  <FeatSelectionPanel
                    pick={pick}
                    enabledBooks={draft.enabledBooks}
                    primaryStats={primaryStats}
                    takenFeatIds={takenFeatIds}
                    onChange={(next) => updateBonusFeatSlot(idx, next)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Class ASI / Feat Milestones */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>Class Ability Score Improvements &amp; Feats ({asiMilestoneLabels.length} unlocked)</h3>
            <small className="cb-muted">
              Each class ASI milestone grants +2 to one stat, +1/+1 to two stats, OR any official 5e Feat (including half-feat +1s!).
            </small>
          </div>
        </div>

        {asiMilestoneLabels.length === 0 ? (
          <p className="cb-note-inline">
            Your first Class ASI / Feat unlocks at Class Level 4 (raise your class level in Step 2, or choose Variant Human / Custom Lineage in Step 3 for a Level 1 Feat).
          </p>
        ) : (
          <div className="cb-asi-stack">
            {asiMilestoneLabels.map((label, slotIdx) => {
              const pick: AsiSlotPick = draft.asiPicks[slotIdx] ?? {
                kind: 'asi',
                bonuses: { [primaryStats[0] ?? 'STR']: 2 },
                featId: '',
              };
              const asiEntries = Object.entries(pick.bonuses).filter(([, v]) => (v ?? 0) > 0) as [AbilityKey, number][];
              const isPlus2 = asiEntries.length === 1 && asiEntries[0]![1] === 2;
              const abA: AbilityKey = asiEntries[0]?.[0] ?? primaryStats[0] ?? 'STR';
              const abB: AbilityKey = asiEntries[1]?.[0] ?? primaryStats[1] ?? 'CON';

              return (
                <div key={`asi-${slotIdx}`} className="cb-asi-card">
                  <div className="cb-asi-card__head">
                    <b>
                      Milestone #{slotIdx + 1} · {label}
                    </b>
                    <div className="cb-seg">
                      <button
                        type="button"
                        data-active={pick.kind === 'asi' || undefined}
                        onClick={() => {
                          sfx('click');
                          updateAsiSlot(slotIdx, {
                            kind: 'asi',
                            bonuses: { [primaryStats[0] ?? 'STR']: 2 },
                            featId: '',
                          });
                        }}
                      >
                        Ability +2 / +1+1
                      </button>
                      <button
                        type="button"
                        data-active={pick.kind === 'feat' || undefined}
                        onClick={() => {
                          sfx('click');
                          updateAsiSlot(slotIdx, { kind: 'feat', bonuses: {}, featId: pick.featId || '' });
                        }}
                      >
                        Choose Feat
                      </button>
                    </div>
                  </div>

                  {pick.kind === 'asi' ? (
                    <div className="cb-asi-pick-row">
                      <select
                        aria-label={`ASI #${slotIdx + 1} mode`}
                        value={isPlus2 ? '2' : '1-1'}
                        onChange={(e) => {
                          sfx('click');
                          if (e.target.value === '2') {
                            updateAsiSlot(slotIdx, { kind: 'asi', bonuses: { [abA]: 2 }, featId: '' });
                          } else {
                            const second = abB === abA ? ABILITIES.find((k) => k !== abA)! : abB;
                            updateAsiSlot(slotIdx, { kind: 'asi', bonuses: { [abA]: 1, [second]: 1 }, featId: '' });
                          }
                        }}
                      >
                        <option value="2">+2 to One Ability</option>
                        <option value="1-1">+1 to Two Abilities</option>
                      </select>

                      <select
                        aria-label={`ASI #${slotIdx + 1} primary stat`}
                        value={abA}
                        onChange={(e) => {
                          const nextA = e.target.value as AbilityKey;
                          if (isPlus2) {
                            updateAsiSlot(slotIdx, { kind: 'asi', bonuses: { [nextA]: 2 }, featId: '' });
                          } else {
                            const nextB = abB === nextA ? ABILITIES.find((k) => k !== nextA)! : abB;
                            updateAsiSlot(slotIdx, { kind: 'asi', bonuses: { [nextA]: 1, [nextB]: 1 }, featId: '' });
                          }
                        }}
                      >
                        {ABILITIES.map((ab) => (
                          <option key={ab} value={ab}>
                            {isPlus2 ? `+2 ${ab}` : `+1 ${ab}`}
                          </option>
                        ))}
                      </select>

                      {!isPlus2 && (
                        <select
                          aria-label={`ASI #${slotIdx + 1} secondary stat`}
                          value={abB}
                          onChange={(e) => {
                            const nextB = e.target.value as AbilityKey;
                            updateAsiSlot(slotIdx, { kind: 'asi', bonuses: { [abA]: 1, [nextB]: 1 }, featId: '' });
                          }}
                        >
                          {ABILITIES.filter((ab) => ab !== abA).map((ab) => (
                            <option key={ab} value={ab}>
                              +1 {ab}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ) : (
                    <FeatSelectionPanel
                      pick={pick}
                      enabledBooks={draft.enabledBooks}
                      primaryStats={primaryStats}
                      takenFeatIds={takenFeatIds}
                      onChange={(next) => updateAsiSlot(slotIdx, next)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Homebrew Custom Feats */}
        {draft.allowHomebrew && (
          <div className="cb-custom-adder cb-mt">
            <input
              type="text"
              placeholder="Add custom / DM-granted bonus feat..."
              value={customFeatText}
              onChange={(e) => setCustomFeatText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addCustomFeat()}
            />
            <button type="button" className="cb-btn cb-btn--sm" onClick={addCustomFeat}>
              + Add Custom Feat
            </button>
          </div>
        )}
        {draft.customFeats.length > 0 && (
          <div className="cb-chip-list cb-mt">
            {draft.customFeats.map((cf, i) => (
              <span key={`${cf}-${i}`} className="cb-chip">
                {cf}
                <button
                  type="button"
                  aria-label={`Remove ${cf}`}
                  onClick={() => patch((d) => ({ ...d, customFeats: d.customFeats.filter((_, idx) => idx !== i) }))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// =============================================================================
// STEP 6: EQUIPMENT PACKS, EXACT-FORMULA STARTING GOLD & ARMORY SHOP
// =============================================================================
const SHOP_CATS: { id: 'all' | ShopCategory; label: string }[] = [
  { id: 'all', label: 'All Gear' },
  { id: 'weapon', label: 'Weapons' },
  { id: 'armor', label: 'Armor & Shields' },
  { id: 'pack', label: 'Packs & Focuses' },
  { id: 'potion', label: 'Potions' },
  { id: 'magic', label: 'Magic Items' },
];

export function StepEquipment({ draft, patch }: StepProps) {
  const [cat, setCat] = useState<'all' | ShopCategory>('all');
  const [query, setQuery] = useState('');

  const primaryClass = draft.classes[0]?.className || 'Fighter';
  const primaryRule = classRuleFor(primaryClass);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === draft.backgroundId);
  const packGroups = STARTING_EQUIP_GROUPS[primaryClass] ?? [];
  const goldSpent = computeGoldSpent(draft.shopItemIds);
  const goldRemaining = draft.startingGoldBudget - goldSpent;

  const visibleShop = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHOP_CATALOG.filter((it) => {
      if (cat !== 'all' && it.category !== cat) return false;
      if (!q) return true;
      return it.name.toLowerCase().includes(q) || it.brief.toLowerCase().includes(q);
    });
  }, [cat, query]);

  const rollStartingGold = () => {
    sfx('die-bounce');
    const result = rollStartingGoldForClass(primaryClass);
    patch((d) => ({
      ...d,
      startingGoldBudget: result.total,
      rolledGoldBreakdown: result,
    }));
  };

  const addShopItem = (id: string) => {
    sfx('coin');
    patch((d) => ({ ...d, shopItemIds: [...d.shopItemIds, id] }));
  };

  const removeShopIndex = (idx: number) => {
    sfx('click');
    patch((d) => ({ ...d, shopItemIds: d.shopItemIds.filter((_, i) => i !== idx) }));
  };

  return (
    <div className="cb-step" data-step="equipment">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 6 OF 8 · STARTING EQUIPMENT &amp; ARMORY</span>
        <h2>Outfit Your Hero for Adventure</h2>
        <p>
          Take official {primaryClass} starting equipment packages (plus {bg?.startingGoldGp ?? 15} gp from your{' '}
          {bg?.name ?? 'background'}), OR roll exact PHB p.143 starting gold ({primaryRule?.startingGoldFormula ?? '4d4 × 10 gp'})
          and shop directly from the 55-item Armory.
        </p>
      </header>

      <div className="cb-seg cb-seg--lg cb-mb">
        <button
          type="button"
          data-active={draft.equipmentMode === 'packs' || undefined}
          onClick={() => {
            sfx('click');
            patch((d) => ({ ...d, equipmentMode: 'packs' }));
          }}
        >
          Class Starting Equipment Packs
        </button>
        <button
          type="button"
          data-active={draft.equipmentMode === 'gold' || undefined}
          onClick={() => {
            sfx('click');
            patch((d) => ({ ...d, equipmentMode: 'gold' }));
          }}
        >
          Starting Gold &amp; Armory Shop
        </button>
      </div>

      {/* Mode A: Official Class Starting Packs */}
      {draft.equipmentMode === 'packs' && (
        <section className="cb-card">
          <div className="cb-card__head-row">
            <div>
              <h3>{primaryClass} Starting Equipment</h3>
              <small className="cb-muted">
                Includes {bg?.startingGoldGp ?? 15} gp starting coin purse from {bg?.name ?? 'Background'}.
              </small>
            </div>
          </div>
          <div className="cb-pack-groups">
            {packGroups.map((g) => (
              <div key={g.id} className="cb-pack-group">
                <h4>{g.label}</h4>
                <div className="cb-choice-grid">
                  {g.options.map((opt) => {
                    const active = draft.packChoices[g.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className="cb-choice-card"
                        data-active={active || undefined}
                        onClick={() => {
                          sfx('click');
                          patch((d) => ({ ...d, packChoices: { ...d.packChoices, [g.id]: opt.id } }));
                        }}
                      >
                        <b>{opt.label}</b>
                        <small>{opt.itemIds.length} item(s) equipped/packed</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mode B: Exact-Formula Starting Gold Purse */}
      {draft.equipmentMode === 'gold' && (
        <section className="cb-card cb-card--accent">
          <div className="cb-card__head-row">
            <div>
              <h3>Starting Gold Budget ({primaryRule?.startingGoldFormula ?? '4d4 × 10 gp'})</h3>
              {draft.rolledGoldBreakdown ? (
                <small className="cb-muted">
                  Rolled {draft.rolledGoldBreakdown.formula}: <b>[{draft.rolledGoldBreakdown.dice.join(' + ')}]</b> ={' '}
                  <b>{draft.rolledGoldBreakdown.total} gp</b>
                </small>
              ) : (
                <small className="cb-muted">
                  Average {primaryRule?.startingGoldAvg ?? 100} gp — roll exact class dice or enter custom campaign gold.
                </small>
              )}
            </div>
            <div className="cb-btn-row">
              <button type="button" className="cb-btn cb-btn--sm cb-btn--primary" onClick={rollStartingGold}>
                <Icon name="d20" size={13} />
                <span>Roll {primaryRule?.startingGoldFormula ?? '4d4 × 10 gp'}</span>
              </button>
              <input
                type="number"
                className="cb-gold-input"
                aria-label="Starting gold gp"
                min={0}
                max={100000}
                value={draft.startingGoldBudget}
                onChange={(e) =>
                  patch((d) => ({
                    ...d,
                    startingGoldBudget: Math.max(0, Number(e.target.value) || 0),
                    rolledGoldBreakdown: null,
                  }))
                }
              />
            </div>
          </div>
          <div className="cb-gold-strip" data-over={goldRemaining < 0 || undefined}>
            <span>
              Budget: <b>{draft.startingGoldBudget} gp</b>
            </span>
            <span>
              Spent: <b>{goldSpent} gp</b>
            </span>
            <span>
              Remaining Purse: <b>{goldRemaining} gp</b>
            </span>
          </div>
        </section>
      )}

      {/* Full 55-Item Armory & Magic Shop (No cramped inner scrollbox!) */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>Armory &amp; Magic Shop ({draft.equipmentMode === 'packs' ? 'Optional Bonus Gear' : 'Buy Equipment'})</h3>
            <small className="cb-muted">Click any item to add it to your hero’s inventory and attack bar.</small>
          </div>
          <input
            type="search"
            className="cb-mini-search"
            placeholder="Search weapons, armor, potions, magic items..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="cb-filter-pills cb-mb">
          {SHOP_CATS.map((c) => (
            <button
              key={c.id}
              type="button"
              className="cb-pill-btn"
              data-active={cat === c.id || undefined}
              onClick={() => {
                sfx('click');
                setCat(c.id);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {draft.shopItemIds.length > 0 && (
          <div className="cb-bag-strip">
            <span className="cb-subhead">Added Gear ({draft.shopItemIds.length}):</span>
            <div className="cb-chip-list">
              {draft.shopItemIds.map((id, idx) => {
                const it = SHOP_CATALOG.find((x) => x.id === id);
                return (
                  <span key={`${id}-${idx}`} className="cb-chip">
                    {it?.name ?? id} ({it?.costGp ?? 0} gp)
                    <button type="button" aria-label={`Remove ${it?.name ?? id}`} onClick={() => removeShopIndex(idx)}>
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="cb-shop-grid">
          {visibleShop.map((item) => (
            <button
              key={item.id}
              type="button"
              className="cb-shop-card"
              onClick={() => addShopItem(item.id)}
            >
              <span className="cb-shop-card__top">
                <b>{item.name}</b>
                <span className="cb-gold-tag">{item.costGp} gp</span>
              </span>
              <small>{item.brief}</small>
            </button>
          ))}
        </div>
      </section>

      {/* Custom Signature Weapon */}
      {draft.allowHomebrew && (
        <section className="cb-card">
          <label className="cb-switch-row">
            <div>
              <b>Forge a Custom / Signature Weapon</b>
              <small>Add an heirloom blade, cursed relic, or custom DM weapon directly to your attack bar.</small>
            </div>
            <input
              type="checkbox"
              checked={draft.customWeaponOn}
              onChange={(e) => {
                sfx('click');
                patch((d) => ({ ...d, customWeaponOn: e.target.checked }));
              }}
            />
          </label>
          {draft.customWeaponOn && (
            <div className="cb-grid-4 cb-mt">
              <div className="cb-field">
                <label>Weapon Name</label>
                <input
                  type="text"
                  placeholder="e.g. Sunblade of Dawn"
                  value={draft.customWeaponName}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponName: e.target.value }))}
                />
              </div>
              <div className="cb-field">
                <label>Damage Dice</label>
                <input
                  type="text"
                  placeholder="1d8"
                  value={draft.customWeaponDmg}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponDmg: e.target.value }))}
                />
              </div>
              <div className="cb-field">
                <label>Damage Type</label>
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
              </div>
              <div className="cb-field">
                <label>Attack Stat</label>
                <select
                  value={draft.customWeaponStat}
                  onChange={(e) => patch((d) => ({ ...d, customWeaponStat: e.target.value as AbilityKey | 'finesse' }))}
                >
                  <option value="finesse">Finesse (STR/DEX)</option>
                  {ABILITIES.map((ab) => (
                    <option key={ab} value={ab}>
                      {ab}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// =============================================================================
// STEP 7: FULL LEVELS 0–9 SPELLBOOK & AUTO-GRANTED SPELLS
// =============================================================================
export function StepSpells({ draft, patch }: StepProps) {
  const [query, setQuery] = useState('');
  const [lvFilter, setLvFilter] = useState<'all' | number>('all');
  const [onlyMyClasses, setOnlyMyClasses] = useState(true);
  const [customName, setCustomName] = useState('');
  const [customLv, setCustomLv] = useState(1);
  const [customBrief, setCustomBrief] = useState('');

  const bookSet = useMemo(() => new Set<BookCode>(draft.enabledBooks), [draft.enabledBooks]);
  const finalAbilities = useMemo(() => computeFinalAbilities(draft), [draft]);
  const totalLevel = draft.classes.reduce((s, c) => s + c.level, 0);
  const cast = useMemo(() => getSpellcastingSummary(draft.classes, finalAbilities), [draft.classes, finalAbilities]);

  // Compute all auto-granted spells (Racial innate, Feat-granted, Subclass bonus) so player sees them clearly!
  const autoGranted = useMemo(() => {
    const out: { id: string; name: string; level: number; source: string }[] = [];
    const seen = new Set<string>();
    const push = (id: string, source: string) => {
      if (seen.has(id)) return;
      const sp = EXPANDED_SPELLS.find((x) => x.id === id);
      if (!sp) return;
      seen.add(id);
      out.push({ id: sp.id, name: sp.name, level: sp.level, source });
    };
    const race = RACE_CATALOG.find((r) => r.id === draft.raceId);
    for (const ins of race?.innateSpells ?? []) {
      if (totalLevel >= ins.minLevel) push(ins.id, `${race!.name} (${race!.book})`);
    }
    for (const fp of getAllActiveFeatPicks(draft)) {
      const f = FEAT_CATALOG.find((x) => x.id === fp.featId);
      if (!f) continue;
      for (const sid of f.grantsSpells ?? []) push(sid, f.name);
      if (fp.subChoiceId && (f.subChoiceKind === 'fey-spell' || f.subChoiceKind === 'shadow-spell' || f.subChoiceKind === 'magic-initiate-spell')) {
        push(fp.subChoiceId, f.name);
      }
    }
    for (const c of draft.classes) {
      if (!c.subclass) continue;
      const entry = Object.entries(SUBCLASS_BONUS_SPELLS).find(([k]) => k.toLowerCase() === c.subclass!.toLowerCase());
      if (entry) {
        for (const bs of entry[1]) {
          if (c.level >= bs.minLevel) push(bs.spellId, c.subclass);
        }
      }
    }
    return out;
  }, [draft, totalLevel]);

  const autoSet = useMemo(() => new Set(autoGranted.map((a) => a.id)), [autoGranted]);

  const visibleSpells = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXPANDED_SPELLS.filter((sp) => {
      if (!bookSet.has(sp.book)) return false;
      if (lvFilter !== 'all' && sp.level !== lvFilter) return false;
      if (onlyMyClasses && cast.isCaster) {
        const eligible = sp.classes.some((cName) => {
          const cap = cast.maxByList[cName];
          return cap !== undefined && sp.level <= cap;
        });
        if (!eligible) return false;
      }
      if (!q) return true;
      return sp.name.toLowerCase().includes(q) || sp.brief.toLowerCase().includes(q) || sp.school.toLowerCase().includes(q);
    });
  }, [bookSet, lvFilter, onlyMyClasses, cast, query]);

  const cantripsPicked = draft.spellIds.filter((id) => EXPANDED_SPELLS.find((s) => s.id === id)?.level === 0).length;
  const leveledPicked = draft.spellIds.filter((id) => (EXPANDED_SPELLS.find((s) => s.id === id)?.level ?? 0) > 0).length;

  const toggleSpell = (id: string) => {
    sfx('click');
    patch((d) => ({
      ...d,
      spellIds: d.spellIds.includes(id) ? d.spellIds.filter((x) => x !== id) : [...d.spellIds, id],
    }));
  };

  const addCustomSpell = () => {
    const clean = customName.trim();
    if (!clean) return;
    sfx('coin');
    patch((d) => ({
      ...d,
      customSpells: [...d.customSpells, { name: clean, level: customLv, brief: customBrief.trim() }],
    }));
    setCustomName('');
    setCustomBrief('');
  };

  const maxLevelTabs = onlyMyClasses && cast.isCaster ? cast.maxSpellLevel : 9;

  return (
    <div className="cb-step" data-step="spells">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 7 OF 8 · SPELLBOOK (LEVELS 0–9)</span>
        <h2>Select Cantrips, Leveled Spells &amp; Arcanum</h2>
        <p>
          Full 116-spell multi-book 5e compendium spanning Cantrips through 9th-Level Wish, Meteor Swarm &amp; Foresight —
          strictly scoped per class per PHB p. 164 (including Eldritch Knight, Arcane Trickster, Divine Soul &amp; Mystic Arcanum).
        </p>
      </header>

      {/* Casting Summary Strip */}
      <div className="cb-selected-strip">
        <div>
          <span className="cb-eyebrow">
            {cast.isCaster ? `SPELL LISTS: ${cast.allowedListClasses.join(' · ')}` : 'MARTIAL / NON-CASTER'}
          </span>
          <h4>
            {cast.isCaster
              ? `Max Learnable Spell Level: ${cast.maxSpellLevel === 0 ? 'Cantrips Only' : `Level ${cast.maxSpellLevel}`}`
              : 'No Class Spellcasting (Racial / Feat / Custom Spells Still Supported)'}
          </h4>
          {cast.arcanumLevels.length > 0 && (
            <p>
              <b>Warlock Mystic Arcanum Unlocked:</b> Pick 1 spell of each unlocked tier (
              {cast.arcanumLevels.map((lv) => `${lv}th`).join(', ')} Level — 1/Long Rest each!).
            </p>
          )}
        </div>
        <div className="cb-quota-strip">
          {cast.cantripTarget > 0 && (
            <span className="cb-quota-pill" data-done={cantripsPicked >= cast.cantripTarget || undefined}>
              Cantrips: <b>{cantripsPicked}/{cast.cantripTarget}</b>
            </span>
          )}
          {cast.preparedTarget > 0 && (
            <span className="cb-quota-pill" data-done={leveledPicked >= cast.preparedTarget || undefined}>
              {cast.preparedLabel}: <b>{leveledPicked}/{cast.preparedTarget}</b>
            </span>
          )}
          {cast.isCaster && (
            <button
              type="button"
              className="cb-btn cb-btn--sm"
              onClick={() => {
                sfx('coin');
                patch((d) => {
                  const opt = autoOptimizeDraft(d);
                  return { ...d, spellIds: opt.spellIds };
                });
              }}
            >
              ⚡ Auto-Pick Recommended
            </button>
          )}
        </div>
      </div>

      {/* Auto-Granted Spells (Race / Feats / Subclass Domains & Oaths) */}
      {autoGranted.length > 0 && (
        <section className="cb-card cb-card--accent">
          <h3>Automatically Granted Spells ({autoGranted.length})</h3>
          <small className="cb-muted">
            Always included on your sheet from your Species, Feats, or Subclass — these do not count against your class picks.
          </small>
          <div className="cb-chip-list cb-mt">
            {autoGranted.map((a) => (
              <span key={a.id} className="cb-chip cb-chip--auto">
                <b>{a.name}</b>
                <em>
                  {a.level === 0 ? 'Cantrip' : `Lv ${a.level}`} · {a.source}
                </em>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Search + Level 0–9 Tabs + Class Scope Toggle */}
      <section className="cb-card">
        <div className="cb-toolbar">
          <input
            type="search"
            className="cb-search"
            placeholder="Search 116 spells by name, school, or effect..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {cast.isCaster && (
            <div className="cb-seg">
              <button
                type="button"
                data-active={onlyMyClasses || undefined}
                onClick={() => {
                  sfx('click');
                  setOnlyMyClasses(true);
                  if (typeof lvFilter === 'number' && lvFilter > cast.maxSpellLevel) setLvFilter('all');
                }}
              >
                My Class List
              </button>
              <button
                type="button"
                data-active={!onlyMyClasses || undefined}
                onClick={() => {
                  sfx('click');
                  setOnlyMyClasses(false);
                }}
              >
                All Classes
              </button>
            </div>
          )}
        </div>

        <div className="cb-filter-pills cb-mb" role="tablist" aria-label="Filter spells by level">
          <button
            type="button"
            className="cb-pill-btn"
            data-active={lvFilter === 'all' || undefined}
            onClick={() => setLvFilter('all')}
          >
            All ({visibleSpells.length})
          </button>
          {Array.from({ length: maxLevelTabs + 1 }, (_, lv) => (
            <button
              key={lv}
              type="button"
              className="cb-pill-btn"
              data-active={lvFilter === lv || undefined}
              onClick={() => setLvFilter(lv)}
            >
              {lv === 0 ? 'Cantrip' : `Lv ${lv}`}
              {cast.arcanumLevels.includes(lv) ? ' ★' : ''}
            </button>
          ))}
        </div>

        <div className="cb-spell-grid">
          {visibleSpells.map((sp) => {
            const on = draft.spellIds.includes(sp.id);
            const isAuto = autoSet.has(sp.id);
            return (
              <button
                key={sp.id}
                type="button"
                className="cb-spell-card"
                data-spell-id={sp.id}
                data-active={on || isAuto || undefined}
                onClick={() => !isAuto && toggleSpell(sp.id)}
              >
                <div className="cb-spell-card__top">
                  <b>{sp.name}</b>
                  <span className="cb-book-badge">
                    {isAuto ? 'AUTO' : sp.level === 0 ? 'C' : `L${sp.level}`} · {sp.book}
                  </span>
                </div>
                <div className="cb-spell-card__meta">
                  <span>{sp.school}</span>
                  <span>{sp.castingTime}</span>
                  {sp.concentration && <span className="cb-conc">Conc.</span>}
                </div>
                <small>{sp.brief}</small>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom / Homebrew Spells */}
      {draft.allowHomebrew && (
        <section className="cb-card">
          <h3>Custom / Homebrew Spells</h3>
          <div className="cb-grid-3">
            <div className="cb-field">
              <label>Spell Name</label>
              <input
                type="text"
                placeholder="e.g. Astral Rewind"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </div>
            <div className="cb-field">
              <label>Level (0–9)</label>
              <select value={customLv} onChange={(e) => setCustomLv(Number(e.target.value))}>
                {Array.from({ length: 10 }, (_, lv) => (
                  <option key={lv} value={lv}>
                    {lv === 0 ? 'Cantrip (0)' : `Level ${lv}`}
                  </option>
                ))}
              </select>
            </div>
            <div className="cb-field">
              <label>Short Summary</label>
              <input
                type="text"
                placeholder="Effect, save, or damage..."
                value={customBrief}
                onChange={(e) => setCustomBrief(e.target.value)}
              />
            </div>
          </div>
          <button type="button" className="cb-btn cb-btn--sm cb-mt" onClick={addCustomSpell}>
            + Add Custom Spell
          </button>
          {draft.customSpells.length > 0 && (
            <div className="cb-chip-list cb-mt">
              {draft.customSpells.map((cs, i) => (
                <span key={`${cs.name}-${i}`} className="cb-chip">
                  {cs.name} ({cs.level === 0 ? 'Cantrip' : `Lv ${cs.level}`})
                  <button
                    type="button"
                    aria-label={`Remove ${cs.name}`}
                    onClick={() => patch((d) => ({ ...d, customSpells: d.customSpells.filter((_, idx) => idx !== i) }))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// =============================================================================
// STEP 8: REVIEW & LAUNCH (100% DRIVEN BY EXACT derivedOf(forgeCharacter(spec)))
// =============================================================================
export interface StepReviewProps {
  draft: BuilderDraft;
  previewHero: Character;
  previewDerived: Derived;
  issues: BuildIssue[];
  isEditing: boolean;
  onJumpStep: (stepIdx: number) => void;
  onForge: () => void;
  onSaveAndAnother: () => void;
}

export function StepReview({
  previewHero,
  previewDerived,
  issues,
  isEditing,
  onJumpStep,
  onForge,
  onSaveAndAnother,
}: StepReviewProps) {
  const missingIssues = issues.filter((i) => i.severity === 'missing');
  const warnIssues = issues.filter((i) => i.severity === 'warning');
  const acFormula = previewDerived.ac.total.parts.map((p) => `${p.label} ${p.value >= 0 ? p.value : p.value}`).join(' + ');
  const hitDiceSummary = (['d12', 'd10', 'd8', 'd6'] as const)
    .filter((k) => (previewHero.vitals.hitDice[k]?.max ?? 0) > 0)
    .map((k) => `${previewHero.vitals.hitDice[k]!.max}${k}`)
    .join(' + ');

  return (
    <div className="cb-step" data-step="review">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 8 OF 8 · FINAL AUDIT &amp; LAUNCH</span>
        <h2>{isEditing ? `Save Changes to ${previewHero.identity.name}` : `Ready to Forge ${previewHero.identity.name}`}</h2>
        <p>
          Every number below is computed directly by the live Arena 5e rules engine — what you see here is 100% identical to
          what enters the tabletop.
        </p>
      </header>

      {/* Honest Validation Status Banner */}
      {issues.length > 0 ? (
        <section className="cb-card cb-card--warn">
          <h3>
            {missingIssues.length > 0
              ? `${missingIssues.length} Incomplete Choice(s) · ${warnIssues.length} Note(s)`
              : `${warnIssues.length} Optional Build Note(s)`}
          </h3>
          <p className="cb-muted">Click any item to jump directly to its step, or launch anyway if intentional.</p>
          <div className="cb-issue-list cb-mt">
            {issues.map((iss, idx) => (
              <button
                key={`${iss.step}-${idx}`}
                type="button"
                className="cb-issue-pill"
                data-severity={iss.severity}
                onClick={() => onJumpStep(iss.step)}
              >
                <span>{iss.severity === 'missing' ? '!' : 'i'}</span>
                <b>{iss.label}</b>
                <em>Go →</em>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="cb-banner" data-tone="ok">
          <b>✓ Rules-Verified 5e Character Complete</b>
          <span>All class choices, proficiencies, abilities, ASIs/Feats, and gear are valid and ready for play.</span>
        </div>
      )}

      {/* Auditable Live Engine Stat Showcase */}
      <section className="cb-card cb-review-hero">
        <div className="cb-review-hero__top">
          <div>
            <h3>{previewHero.identity.name}</h3>
            <p className="cb-review-sub">
              Level {previewHero.level} {previewHero.identity.classLabel} · {previewHero.identity.race} ·{' '}
              {previewHero.identity.background} · {previewHero.identity.alignment}
            </p>
          </div>
          <span className="cb-tag cb-tag--accent">Hit Dice: {hitDiceSummary || '1d8'}</span>
        </div>

        <div className="cb-review-kpis">
          <div className="cb-kpi">
            <small>MAX HP</small>
            <b>{previewDerived.hp.max}</b>
            <em>{previewHero.settings.houseRules.maxHpPerLevel ? 'Max Hit Die' : 'PHB Fixed Avg'}</em>
          </div>
          <div className="cb-kpi">
            <small>ARMOR CLASS</small>
            <b>{previewDerived.ac.total.total}</b>
            <em title={acFormula}>{acFormula || '10 + DEX'}</em>
          </div>
          <div className="cb-kpi">
            <small>INITIATIVE</small>
            <b>
              {previewDerived.initiative.bonus.total >= 0
                ? `+${previewDerived.initiative.bonus.total}`
                : previewDerived.initiative.bonus.total}
            </b>
            <em>PB +{previewDerived.proficiencyBonus}</em>
          </div>
          <div className="cb-kpi">
            <small>SPEED</small>
            <b>{previewDerived.movement.walk} ft</b>
            <em>
              Pass. Perc {previewDerived.passives.perception.total} · Inv {previewDerived.passives.investigation.total}
            </em>
          </div>
          {previewHero.spells.length > 0 && (
            <div className="cb-kpi">
              <small>SPELL DC / ATK</small>
              <b>
                {previewDerived.spellcasting.saveDc.total} / +{previewDerived.spellcasting.attackBonus.total}
              </b>
              <em>{previewHero.identity.spellcastingLabel}</em>
            </div>
          )}
        </div>

        <div className="cb-review-abs">
          {ABILITIES.map((ab) => (
            <div key={ab} className="cb-review-ab">
              <small>{ab}</small>
              <b>{previewHero.abilities[ab]}</b>
              <span>{modStr(previewHero.abilities[ab])}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Breakdown Columns: Features, Proficiencies, Gear & Spells */}
      <div className="cb-grid-3">
        <section className="cb-card">
          <h3>Features ({previewHero.features.length})</h3>
          <ul className="cb-review-list">
            {previewHero.features.slice(0, 14).map((f) => (
              <li key={f.id}>
                <b>{f.name}</b>
                <small>{f.source.label}</small>
              </li>
            ))}
            {previewHero.features.length > 14 && (
              <li className="cb-muted">+{previewHero.features.length - 14} more features on sheet</li>
            )}
          </ul>
        </section>

        <section className="cb-card">
          <h3>Gear &amp; Attacks ({previewHero.items.length})</h3>
          <ul className="cb-review-list">
            {previewHero.attacks.map((a) => (
              <li key={a.id}>
                <b>⚔ {a.name}</b>
                <small>{a.kind}</small>
              </li>
            ))}
            {previewHero.items.slice(0, 10).map((it) => (
              <li key={it.id}>
                <b>
                  {it.name}
                  {it.qty > 1 ? ` ×${it.qty}` : ''}
                </b>
                <small>{it.kind}</small>
              </li>
            ))}
          </ul>
        </section>

        <section className="cb-card">
          <h3>Proficiencies &amp; Spells</h3>
          <p className="cb-muted">
            <b>Saves:</b> {previewHero.proficiencies.saves.join(', ')}
          </p>
          <p className="cb-muted">
            <b>Armor:</b> {previewHero.proficiencies.armor.join(', ') || 'None'}
          </p>
          <p className="cb-muted">
            <b>Weapons:</b> {previewHero.proficiencies.weapons.join(', ') || 'None'}
          </p>
          <p className="cb-muted">
            <b>Languages:</b> {previewHero.proficiencies.languages.join(', ')}
          </p>
          {previewHero.spells.length > 0 && (
            <div className="cb-chip-list cb-mt">
              {previewHero.spells.slice(0, 12).map((sp) => (
                <span key={sp.id} className="cb-chip">
                  {sp.name} ({sp.level === 0 ? 'C' : `L${sp.level}`})
                </span>
              ))}
              {previewHero.spells.length > 12 && <span className="cb-chip">+{previewHero.spells.length - 12} more</span>}
            </div>
          )}
        </section>
      </div>

      {/* Single Primary Launch / Save CTA Row */}
      <div className="cb-review-launch">
        <button
          type="button"
          className="cb-btn cb-btn--primary cb-btn--xl"
          data-forge-primary="true"
          onClick={onForge}
        >
          <Icon name="sword" size={16} />
          <span>{isEditing ? 'Save Hero Changes & Enter Arena' : 'Forge Hero & Enter Arena'}</span>
        </button>
        {!isEditing && (
          <button type="button" className="cb-btn cb-btn--xl" onClick={onSaveAndAnother}>
            <Icon name="plus" size={15} />
            <span>Save &amp; Create Another</span>
          </button>
        )}
      </div>
    </div>
  );
}
