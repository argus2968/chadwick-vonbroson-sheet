/**
 * GuidedStepsA: Re-ordered Guided Builder Steps 1–4 (Zero Chicken-and-Egg Flow).
 *   Step 1: Home & Table Rules (Identity, Curated Portrait Gallery + Upload, Honest Rules, Active Sourcebooks)
 *   Step 2: Class, Subclass & Scoped Choices (Role Filter, Balanced 13-Class Deck, Searchable Subclass Cards,
 *           Interactive Lv 1–20 Class Feature Roadmap, Fighting Styles / Pact Boon / Invocations / Metamagic / Infusions)
 *   Step 3: Species / Race (52+ Species with Classic vs Flexible ASI, Senses, Natural Armor, Innate Spells, Bonus Feat badges)
 *   Step 4: Story, Background & Unified Skill / Expertise Provenance Matrix (Race / BG / Class / Overlap / Bonus / 2×)
 */
import { useMemo, useState } from 'react';
import {
  BACKGROUND_CATALOG,
  CLASS_CATALOG,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  type BookCode,
  type ForgeClassSlice,
} from '../../model/catalog/expanded5e';
import {
  ARTIFICER_INFUSIONS,
  CLASS_BUILD_RULES,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  RANDOM_BONDS,
  RANDOM_FLAWS,
  RANDOM_IDEALS,
  RANDOM_TRAITS,
  classRuleFor,
  defaultPackChoicesFor,
  pickRandom,
} from '../../model/catalog/builder5e';
type ClassRole = 'martial' | 'arcane' | 'divine' | 'skill';
import { CLASS_ROADMAP_FEATURES } from '../../model/catalog/classRoadmap5e';
import { SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, SkillKey } from '../../model/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { shrink } from '../view/images';
import { ClassCrestSvg } from '../arena/ClassCrests';
import {
  ALIGNMENTS,
  ALL_BOOKS,
  EXTRA_LANGUAGES,
  computeFinalAbilities,
  computeSkillState,
  getClassChoiceQuotas,
  isFlexibleOriginActive,
  pruneDraftForClasses,
  type BuilderDraft,
} from './builderTypes';
import { CURATED_PORTRAITS, defaultPortraitForClass } from './portraitGallery';

export interface StepProps {
  draft: BuilderDraft;
  patch: (fn: (prev: BuilderDraft) => BuilderDraft) => void;
}

function modStr(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

function formatClassicAsi(race: (typeof RACE_CATALOG)[number]): string {
  if (race.flexibleByDefault || !race.classicAsi) return '+2/+1 or +1/+1/+1';
  const parts: string[] = [];
  if (race.classicAsi.all) parts.push(`+${race.classicAsi.all} All`);
  if (race.classicAsi.fixed) {
    for (const [k, v] of Object.entries(race.classicAsi.fixed)) {
      parts.push(`+${v} ${k}`);
    }
  }
  if (race.classicAsi.choose) {
    parts.push(`+${race.classicAsi.choose.amount} ×${race.classicAsi.choose.count} choice`);
  }
  return parts.join(', ');
}

// =============================================================================
// STEP 1: HOME, IDENTITY, CURATED PORTRAITS & TABLE RULES
// =============================================================================
export function StepHomeRules({ draft, patch }: StepProps) {
  const [showGallery, setShowGallery] = useState(true);
  const primaryClass = draft.classes[0]?.className || 'Fighter';

  const handlePortrait = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await shrink(file, 640);
      patch((d) => ({ ...d, portrait: dataUrl }));
      sfx('click');
    } catch {
      /* ignore invalid file */
    }
  };

  const toggleBook = (book: BookCode) => {
    sfx('click');
    patch((d) => {
      const has = d.enabledBooks.includes(book);
      if (has && d.enabledBooks.length <= 1) return d;
      return {
        ...d,
        enabledBooks: has ? d.enabledBooks.filter((b) => b !== book) : [...d.enabledBooks, book],
      };
    });
  };

  return (
    <div className="cb-step" data-step="home">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 1 OF 8 · HOME &amp; TABLE RULES</span>
        <h2>Name Your Adventurer &amp; Configure 5e Rules</h2>
        <p>
          Pure D&amp;D 5e (2014 PHB + official 2014–2023 revisions). Every rule switch and sourcebook toggle directly
          governs the catalogs, ability bonuses, and math across your entire build.
        </p>
      </header>

      <div className="cb-grid-2">
        {/* Identity + Portrait Card */}
        <section className="cb-card">
          <h3>Identity &amp; Portrait</h3>
          <div className="cb-portrait-row">
            <div className="cb-portrait-box">
              {draft.portrait ? (
                <img src={draft.portrait} alt="Hero portrait" />
              ) : (
                <ClassCrestSvg classId={primaryClass.toLowerCase()} size={64} />
              )}
            </div>
            <div className="cb-portrait-meta">
              <div className="cb-field">
                <label htmlFor="cb-hero-name">Character Name *</label>
                <input
                  id="cb-hero-name"
                  type="text"
                  placeholder="e.g. Seraphina Vance, Kaelen Ironwood..."
                  value={draft.name}
                  onChange={(e) => patch((d) => ({ ...d, name: e.target.value }))}
                />
              </div>
              <div className="cb-field">
                <label htmlFor="cb-player-name">Player Name (Optional)</label>
                <input
                  id="cb-player-name"
                  type="text"
                  placeholder="Your name or handle"
                  value={draft.player}
                  onChange={(e) => patch((d) => ({ ...d, player: e.target.value }))}
                />
              </div>
              <div className="cb-btn-row">
                <label className="cb-btn cb-btn--sm">
                  <Icon name="image" size={12} />
                  <span>Upload Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      void handlePortrait(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="cb-btn cb-btn--sm"
                  onClick={() => {
                    sfx('click');
                    setShowGallery((v) => !v);
                  }}
                >
                  {showGallery ? 'Hide Gallery' : 'Illustrated Gallery (13)'}
                </button>
                {draft.portrait && (
                  <button
                    type="button"
                    className="cb-btn cb-btn--sm cb-btn--ghost"
                    onClick={() => {
                      sfx('click');
                      patch((d) => ({ ...d, portrait: null }));
                    }}
                  >
                    Use Crest
                  </button>
                )}
              </div>
            </div>
          </div>

          {showGallery && (
            <div className="cb-portrait-gallery" role="listbox" aria-label="Curated fantasy portraits">
              {CURATED_PORTRAITS.map((p) => {
                const active = draft.portrait === p.dataUrl;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className="cb-portrait-pick"
                    data-active={active || undefined}
                    title={`${p.label} (${p.archetype})`}
                    onClick={() => {
                      sfx('click');
                      patch((d) => ({ ...d, portrait: p.dataUrl }));
                    }}
                  >
                    <img src={p.dataUrl} alt={p.label} />
                    <span>{p.archetype}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Core 5e Table Preferences */}
        <section className="cb-card">
          <h3>5e Table Rules</h3>
          <div className="cb-pref-list">
            <div className="cb-pref-row">
              <div>
                <b>Advancement Type</b>
                <small>Milestone story levels or standard 5e XP table (0–355,000 XP).</small>
              </div>
              <div className="cb-seg">
                <button
                  type="button"
                  data-active={draft.advancement === 'milestone' || undefined}
                  onClick={() => {
                    sfx('click');
                    patch((d) => ({ ...d, advancement: 'milestone' }));
                  }}
                >
                  Milestone
                </button>
                <button
                  type="button"
                  data-active={draft.advancement === 'xp' || undefined}
                  onClick={() => {
                    sfx('click');
                    patch((d) => ({ ...d, advancement: 'xp' }));
                  }}
                >
                  XP
                </button>
              </div>
            </div>

            <div className="cb-pref-row">
              <div>
                <b>Hit Point Progression</b>
                <small>Fixed PHB average (⌊HD/2⌋ + 1 + CON) or Max Hit Die house rule.</small>
              </div>
              <div className="cb-seg">
                <button
                  type="button"
                  data-active={draft.hpMethod === 'average' || undefined}
                  onClick={() => {
                    sfx('click');
                    patch((d) => ({ ...d, hpMethod: 'average' }));
                  }}
                >
                  Fixed Avg
                </button>
                <button
                  type="button"
                  data-active={draft.hpMethod === 'max' || undefined}
                  onClick={() => {
                    sfx('click');
                    patch((d) => ({ ...d, hpMethod: 'max' }));
                  }}
                >
                  Max Die
                </button>
              </div>
            </div>

            <label className="cb-switch-row">
              <div>
                <b>Tasha’s Custom Origin (+2/+1 or +1/+1/+1)</b>
                <small>
                  ON: freely place +2/+1 or +1/+1/+1 on any species (TCoE / MPMM). OFF: classic 2014 PHB printed racial
                  ASIs apply (e.g. Elf +2 DEX, Dwarf +2 CON, Human +1 all).
                </small>
              </div>
              <input
                type="checkbox"
                checked={draft.useTashaOrigin}
                onChange={(e) => {
                  sfx('click');
                  patch((d) => ({ ...d, useTashaOrigin: e.target.checked }));
                }}
              />
            </label>

            <label className="cb-switch-row">
              <div>
                <b>Allow Custom &amp; Homebrew Entries</b>
                <small>Enable custom species, backgrounds, subclasses, signature weapons, feats, and spells.</small>
              </div>
              <input
                type="checkbox"
                checked={draft.allowHomebrew}
                onChange={(e) => {
                  sfx('click');
                  patch((d) => ({ ...d, allowHomebrew: e.target.checked }));
                }}
              />
            </label>
          </div>
        </section>
      </div>

      {/* Active 2014–2023 Sourcebooks Filter */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>Active 5e Sourcebooks ({draft.enabledBooks.length}/{ALL_BOOKS.length})</h3>
            <small className="cb-muted">
              Actively filters Species, Subclasses, Backgrounds, Feats, and Spells across all steps.
            </small>
          </div>
          <div className="cb-btn-row">
            <button
              type="button"
              className="cb-btn cb-btn--sm"
              onClick={() => {
                sfx('click');
                patch((d) => ({ ...d, enabledBooks: [...ALL_BOOKS] }));
              }}
            >
              Enable All
            </button>
            <button
              type="button"
              className="cb-btn cb-btn--sm cb-btn--ghost"
              onClick={() => {
                sfx('click');
                patch((d) => ({ ...d, enabledBooks: ['PHB', 'XGtE', 'TCoE', 'MPMM'] }));
              }}
            >
              Core + Revisions Only
            </button>
          </div>
        </div>
        <div className="cb-book-grid">
          {ALL_BOOKS.map((book) => {
            const on = draft.enabledBooks.includes(book);
            return (
              <button
                key={book}
                type="button"
                className="cb-book-pill"
                data-active={on || undefined}
                aria-pressed={on}
                onClick={() => toggleBook(book)}
              >
                <span>{on ? '✓' : '○'}</span>
                <b>{book}</b>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// STEP 2: CLASS, MULTICLASS, SEARCHABLE SUBCLASSES, LV 1–20 ROADMAP & CHOICES
// =============================================================================
const ROLE_FILTERS: { id: 'all' | ClassRole; label: string }[] = [
  { id: 'all', label: 'All (13)' },
  { id: 'martial', label: 'Martial' },
  { id: 'arcane', label: 'Arcane' },
  { id: 'divine', label: 'Divine & Primal' },
  { id: 'skill', label: 'Skill & Trickster' },
];

export function StepClass({ draft, patch }: StepProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | ClassRole>('all');
  const [addClassName, setAddClassName] = useState('Fighter');
  const [subclassQueryByIdx, setSubclassQueryByIdx] = useState<Record<number, string>>({});
  const [openRoadmapIdx, setOpenRoadmapIdx] = useState<number | null>(0);

  const bookSet = useMemo(() => new Set<BookCode>(draft.enabledBooks), [draft.enabledBooks]);
  const totalLevel = draft.classes.reduce((s, c) => s + c.level, 0);
  const quotas = useMemo(() => getClassChoiceQuotas(draft.classes), [draft.classes]);

  const filteredClasses = useMemo(() => {
    return CLASS_CATALOG.filter((cls) => {
      if (roleFilter === 'all') return true;
      const rule = CLASS_BUILD_RULES[cls.name];
      return rule?.role === roleFilter;
    });
  }, [roleFilter]);

  const updateClasses = (nextClasses: ForgeClassSlice[], autoPortrait = false) => {
    patch((d) => {
      const primaryName = nextClasses[0]?.className || 'Fighter';
      const prevPrimary = d.classes[0]?.className || 'Fighter';
      const rule = classRuleFor(primaryName);
      // Only auto-swap curated portrait if it was the default for previous primary class
      const nextPortrait =
        autoPortrait && (!d.portrait || d.portrait === defaultPortraitForClass(prevPrimary))
          ? defaultPortraitForClass(primaryName)
          : d.portrait;

      const updated: BuilderDraft = {
        ...d,
        classes: nextClasses,
        portrait: nextPortrait,
        ...(primaryName !== prevPrimary
          ? {
              packChoices: defaultPackChoicesFor(primaryName),
              startingGoldBudget: rule?.startingGoldAvg ?? d.startingGoldBudget,
            }
          : {}),
      };
      return pruneDraftForClasses(updated);
    });
  };

  const selectPrimaryClass = (className: string) => {
    sfx('click');
    const existing = draft.classes[0];
    const next: ForgeClassSlice[] = [
      { className, subclass: existing?.className === className ? existing.subclass : '', level: existing?.level ?? 1 },
      ...draft.classes.slice(1).filter((c) => c.className !== className),
    ];
    updateClasses(next, true);
  };

  const setSliceLevel = (idx: number, delta: number) => {
    const sl = draft.classes[idx];
    if (!sl) return;
    if (delta > 0 && totalLevel >= 20) return;
    const nextLv = Math.max(1, Math.min(20, sl.level + delta));
    if (nextLv === sl.level) return;
    sfx('click');
    const next = draft.classes.map((c, i) => (i === idx ? { ...c, level: nextLv } : c));
    updateClasses(next);
  };

  const setSliceSubclass = (idx: number, subclass: string) => {
    sfx('click');
    const next = draft.classes.map((c, i) => (i === idx ? { ...c, subclass } : c));
    updateClasses(next);
  };

  const addMulticlass = () => {
    if (totalLevel >= 20) return;
    if (draft.classes.some((c) => c.className === addClassName)) return;
    sfx('coin');
    updateClasses([...draft.classes, { className: addClassName, subclass: '', level: 1 }]);
  };

  const removeClass = (idx: number) => {
    if (draft.classes.length <= 1) return;
    sfx('click');
    updateClasses(draft.classes.filter((_, i) => i !== idx));
  };

  const toggleCappedId = (
    field: 'fightingStyleIds' | 'invocationIds' | 'metamagicIds' | 'infusionIds',
    id: string,
    cap: number,
  ) => {
    sfx('click');
    patch((d) => {
      const cur = d[field];
      if (cur.includes(id)) return { ...d, [field]: cur.filter((x) => x !== id) };
      if (cur.length >= cap) {
        return { ...d, [field]: cap === 1 ? [id] : [...cur.slice(0, cap - 1), id] };
      }
      return { ...d, [field]: [...cur, id] };
    });
  };

  const primaryClassName = draft.classes[0]?.className || 'Fighter';

  return (
    <div className="cb-step" data-step="class">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 2 OF 8 · CLASS, SUBCLASS &amp; PROGRESSION</span>
        <h2>Choose Your Class, Multiclass &amp; Archetype</h2>
        <p>
          Pick your primary class first so skills, ability recommendations, starting packs, and spell lists all tailor
          automatically. Inspect every class’s full Level 1–20 PHB + TCoE feature roadmap right here.
        </p>
      </header>

      {/* Primary Class Deck with Role Filters */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <h3>Primary Class</h3>
          <div className="cb-filter-pills" role="tablist" aria-label="Filter classes by role">
            {ROLE_FILTERS.map((rf) => (
              <button
                key={rf.id}
                type="button"
                role="tab"
                aria-selected={roleFilter === rf.id}
                className="cb-pill-btn"
                data-active={roleFilter === rf.id || undefined}
                onClick={() => {
                  sfx('click');
                  setRoleFilter(rf.id);
                }}
              >
                {rf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="cb-class-deck">
          {filteredClasses.map((cls) => {
            const rule = CLASS_BUILD_RULES[cls.name];
            const active = primaryClassName === cls.name;
            return (
              <button
                key={cls.id}
                type="button"
                className="cb-class-card"
                data-class-id={cls.id}
                data-active={active || undefined}
                onClick={() => selectPrimaryClass(cls.name)}
              >
                <span className="cb-class-card__crest">
                  <ClassCrestSvg classId={cls.id} size={38} />
                </span>
                <span className="cb-class-card__info">
                  <b>{cls.name}</b>
                  <small>
                    d{cls.hitDie} · {rule?.primaryStats.join('/') ?? cls.saves.join('/')}
                    {cls.spellcasting ? ` · ${cls.spellcasting}` : ''}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Class Stack: Levels, Searchable Subclass Cards & Interactive Lv 1–20 Roadmap */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>Active Class Stack (Total Level {totalLevel}/20)</h3>
            <small className="cb-muted">
              Primary class determines starting Saving Throws &amp; full Armor/Weapon proficiencies; multiclasses add PHB p.164 proficiencies.
            </small>
          </div>
          {totalLevel < 20 && (
            <div className="cb-mc-add">
              <select
                aria-label="Add multiclass"
                value={addClassName}
                onChange={(e) => setAddClassName(e.target.value)}
              >
                {CLASS_CATALOG.filter((c) => !draft.classes.some((x) => x.className === c.name)).map((c) => (
                  <option key={c.id} value={c.name}>
                    + {c.name}
                  </option>
                ))}
              </select>
              <button type="button" className="cb-btn cb-btn--sm" onClick={addMulticlass}>
                <Icon name="plus" size={12} />
                <span>Add Multiclass</span>
              </button>
            </div>
          )}
        </div>

        <div className="cb-class-stack">
          {draft.classes.map((sl, idx) => {
            const rule = classRuleFor(sl.className);
            const allSubs = (SUBCLASS_CATALOG[sl.className] ?? []).filter((s) => bookSet.has(s.book));
            const subQuery = (subclassQueryByIdx[idx] ?? '').trim().toLowerCase();
            const visibleSubs = allSubs.filter(
              (s) => !subQuery || s.name.toLowerCase().includes(subQuery) || s.brief.toLowerCase().includes(subQuery),
            );
            const subUnlocked = !rule || sl.level >= rule.subclassLevel;
            const roadmap = CLASS_ROADMAP_FEATURES[sl.className.toLowerCase()] ?? [];
            const roadmapOpen = openRoadmapIdx === idx;
            const unlockedCount = roadmap.filter((m) => m.level <= sl.level).length;

            return (
              <div key={`${sl.className}-${idx}`} className="cb-class-panel">
                <div className="cb-class-panel__top">
                  <div className="cb-class-panel__id">
                    <ClassCrestSvg classId={sl.className.toLowerCase()} size={36} />
                    <div>
                      <div className="cb-title-badges">
                        <b>{sl.className}</b>
                        {idx === 0 && <span className="cb-tag cb-tag--accent">PRIMARY</span>}
                        {sl.subclass && <span className="cb-tag">{sl.subclass}</span>}
                      </div>
                      <small className="cb-muted">
                        {rule
                          ? `HD d${CLASS_CATALOG.find((x) => x.name === sl.className)?.hitDie ?? 8} · ${rule.subclassTitle} at Lv ${rule.subclassLevel} · ${
                              idx === 0 ? rule.armorProfs.join(', ') || 'No armor' : `MC: ${rule.multiclassArmorProfs.join(', ') || 'No armor'}`
                            }`
                          : 'Custom class'}
                      </small>
                    </div>
                  </div>

                  <div className="cb-class-panel__controls">
                    <div className="cb-lv-stepper">
                      <button
                        type="button"
                        aria-label={`Decrease ${sl.className} level`}
                        disabled={sl.level <= 1}
                        onClick={() => setSliceLevel(idx, -1)}
                      >
                        −
                      </button>
                      <span>Lv {sl.level}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${sl.className} level`}
                        disabled={totalLevel >= 20}
                        onClick={() => setSliceLevel(idx, 1)}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="cb-btn cb-btn--sm cb-btn--ghost"
                      aria-expanded={roadmapOpen}
                      onClick={() => {
                        sfx('click');
                        setOpenRoadmapIdx(roadmapOpen ? null : idx);
                      }}
                    >
                      <span>
                        Features ({unlockedCount}/{roadmap.length})
                      </span>
                      <Icon name="chevron-down" size={11} />
                    </button>
                    {draft.classes.length > 1 && (
                      <button
                        type="button"
                        className="cb-btn cb-btn--sm cb-btn--danger"
                        onClick={() => removeClass(idx)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* Searchable Subclass Cards Picker */}
                {subUnlocked ? (
                  <div className="cb-subclass-zone">
                    <div className="cb-subclass-zone__head">
                      <span className="cb-subhead">
                        {rule?.subclassTitle ?? 'Subclass'} ({allSubs.length} available)
                        {!sl.subclass && <em className="cb-warn-inline"> · Required at Lv {rule?.subclassLevel ?? 3}</em>}
                      </span>
                      <input
                        type="search"
                        className="cb-mini-search"
                        placeholder={`Filter ${sl.className} subclasses...`}
                        value={subclassQueryByIdx[idx] ?? ''}
                        onChange={(e) => setSubclassQueryByIdx((prev) => ({ ...prev, [idx]: e.target.value }))}
                      />
                    </div>
                    <div className="cb-subclass-grid">
                      {visibleSubs.map((sub) => {
                        const chosen = sl.subclass === sub.name;
                        return (
                          <button
                            key={sub.name}
                            type="button"
                            className="cb-choice-card"
                            data-active={chosen || undefined}
                            onClick={() => setSliceSubclass(idx, chosen ? '' : sub.name)}
                          >
                            <span className="cb-choice-card__top">
                              <b>{sub.name}</b>
                              <span className="cb-book-badge">{sub.book}</span>
                            </span>
                            <small>{sub.brief}</small>
                          </button>
                        );
                      })}
                    </div>
                    {draft.allowHomebrew && (
                      <div className="cb-inline-custom">
                        <input
                          type="text"
                          placeholder="Or type a custom / homebrew subclass name..."
                          value={allSubs.some((s) => s.name === sl.subclass) ? '' : sl.subclass ?? ''}
                          onChange={(e) => setSliceSubclass(idx, e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="cb-note-inline">
                    {rule?.subclassTitle} unlocks at {sl.className} Level {rule?.subclassLevel} — raise level to preview and select from {allSubs.length} archetypes.
                  </p>
                )}

                {/* Interactive Lv 1–20 Class Feature Roadmap Accordion */}
                {roadmapOpen && roadmap.length > 0 && (
                  <div className="cb-roadmap" aria-label={`${sl.className} level 1 to 20 feature roadmap`}>
                    <div className="cb-roadmap__head">
                      <span>{sl.className} Canonical 5e Feature Progression (PHB + TCoE)</span>
                      <small>Highlighted rows are active at Lv {sl.level}</small>
                    </div>
                    <div className="cb-roadmap__list">
                      {roadmap.map((m) => {
                        const unlocked = m.level <= sl.level;
                        return (
                          <div
                            key={`${m.level}-${m.name}`}
                            className="cb-roadmap__row"
                            data-unlocked={unlocked || undefined}
                          >
                            <span className="cb-roadmap__lv">Lv {m.level}</span>
                            <div className="cb-roadmap__body">
                              <div className="cb-title-badges">
                                <b>{m.name}</b>
                                {m.book && <span className="cb-book-badge">{m.book}</span>}
                                {m.optional && <span className="cb-tag">Optional TCoE</span>}
                              </div>
                              <small>{m.brief}</small>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Scoped Class Feature Choices (Strict PHB + TCoE Quotas & Prereqs) */}
      {(quotas.fightingStyleCap > 0 ||
        quotas.hasPactBoon ||
        quotas.invocationCap > 0 ||
        quotas.metamagicCap > 0 ||
        quotas.infusionCap > 0) && (
        <section className="cb-card">
          <h3>Class Feature Choices</h3>

          {quotas.fightingStyleCap > 0 && (
            <div className="cb-choice-group">
              <div className="cb-choice-group__head">
                <h4>
                  Fighting Style ({draft.fightingStyleIds.length}/{quotas.fightingStyleCap})
                </h4>
                <small className="cb-muted">Scoped strictly to your qualifying class style pool.</small>
              </div>
              <div className="cb-choice-grid">
                {FIGHTING_STYLES.filter((fs) => quotas.fightingStylePool.includes(fs.id) && bookSet.has(fs.book)).map(
                  (fs) => {
                    const on = draft.fightingStyleIds.includes(fs.id);
                    return (
                      <button
                        key={fs.id}
                        type="button"
                        className="cb-choice-card"
                        data-active={on || undefined}
                        onClick={() => toggleCappedId('fightingStyleIds', fs.id, quotas.fightingStyleCap)}
                      >
                        <span className="cb-choice-card__top">
                          <b>{fs.name}</b>
                          <span className="cb-book-badge">{fs.book}</span>
                        </span>
                        <small>{fs.brief}</small>
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          )}

          {quotas.hasPactBoon && (
            <div className="cb-choice-group">
              <div className="cb-choice-group__head">
                <h4>Warlock Pact Boon ({draft.pactBoonId ? '1/1' : '0/1'})</h4>
                <small className="cb-muted">Unlocks pact-specific Eldritch Invocations below.</small>
              </div>
              <div className="cb-choice-grid">
                {PACT_BOONS.filter((pb) => bookSet.has(pb.book)).map((boon) => {
                  const on = draft.pactBoonId === boon.id;
                  return (
                    <button
                      key={boon.id}
                      type="button"
                      className="cb-choice-card"
                      data-active={on || undefined}
                      onClick={() => {
                        sfx('click');
                        patch((d) => pruneDraftForClasses({ ...d, pactBoonId: on ? null : boon.id }));
                      }}
                    >
                      <span className="cb-choice-card__top">
                        <b>{boon.name}</b>
                        <span className="cb-book-badge">{boon.book}</span>
                      </span>
                      <small>{boon.brief}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {quotas.invocationCap > 0 && (
            <div className="cb-choice-group">
              <div className="cb-choice-group__head">
                <h4>
                  Eldritch Invocations ({draft.invocationIds.length}/{quotas.invocationCap})
                </h4>
                <small className="cb-muted">Warlock Lv {quotas.warlockLevel} prerequisites enforced automatically.</small>
              </div>
              <div className="cb-choice-grid">
                {ELDRITCH_INVOCATIONS.filter((inv) => bookSet.has(inv.book)).map((inv) => {
                  const on = draft.invocationIds.includes(inv.id);
                  const lockedByLv = Boolean(inv.minLevel && quotas.warlockLevel < inv.minLevel);
                  const lockedByPact = Boolean(inv.reqPact && inv.reqPact !== draft.pactBoonId);
                  const disabled = lockedByLv || lockedByPact;
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      className="cb-choice-card"
                      data-active={on || undefined}
                      disabled={disabled}
                      onClick={() => toggleCappedId('invocationIds', inv.id, quotas.invocationCap)}
                    >
                      <span className="cb-choice-card__top">
                        <b>{inv.name}</b>
                        <span className="cb-book-badge">
                          {lockedByLv ? `Lv ${inv.minLevel}` : lockedByPact ? 'Pact Req' : inv.book}
                        </span>
                      </span>
                      <small>{inv.brief}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {quotas.metamagicCap > 0 && (
            <div className="cb-choice-group">
              <div className="cb-choice-group__head">
                <h4>
                  Sorcerer Metamagic ({draft.metamagicIds.length}/{quotas.metamagicCap})
                </h4>
                <small className="cb-muted">2 at Lv 3, 3 at Lv 10, 4 at Lv 17.</small>
              </div>
              <div className="cb-choice-grid">
                {METAMAGIC_OPTIONS.filter((m) => bookSet.has(m.book)).map((m) => {
                  const on = draft.metamagicIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className="cb-choice-card"
                      data-active={on || undefined}
                      onClick={() => toggleCappedId('metamagicIds', m.id, quotas.metamagicCap)}
                    >
                      <span className="cb-choice-card__top">
                        <b>{m.name}</b>
                        <span className="cb-book-badge">{m.book}</span>
                      </span>
                      <small>{m.brief}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {quotas.infusionCap > 0 && (
            <div className="cb-choice-group">
              <div className="cb-choice-group__head">
                <h4>
                  Artificer Infusions Known ({draft.infusionIds.length}/{quotas.infusionCap})
                </h4>
                <small className="cb-muted">Artificer Lv {quotas.artificerLevel} level prerequisites enforced.</small>
              </div>
              <div className="cb-choice-grid">
                {ARTIFICER_INFUSIONS.filter((inf) => bookSet.has(inf.book)).map((inf) => {
                  const on = draft.infusionIds.includes(inf.id);
                  const locked = Boolean(inf.minLevel && quotas.artificerLevel < inf.minLevel);
                  return (
                    <button
                      key={inf.id}
                      type="button"
                      className="cb-choice-card"
                      data-active={on || undefined}
                      disabled={locked}
                      onClick={() => toggleCappedId('infusionIds', inf.id, quotas.infusionCap)}
                    >
                      <span className="cb-choice-card__top">
                        <b>{inf.name}</b>
                        <span className="cb-book-badge">{locked ? `Lv ${inf.minLevel}` : inf.book}</span>
                      </span>
                      <small>{inf.brief}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// =============================================================================
// STEP 3: SPECIES / RACE & LANGUAGES
// =============================================================================
export function StepSpecies({ draft, patch }: StepProps) {
  const [query, setQuery] = useState('');
  const [bookFilter, setBookFilter] = useState<string>('ALL');

  const bookSet = useMemo(() => new Set<BookCode>(draft.enabledBooks), [draft.enabledBooks]);
  const visibleRaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    return RACE_CATALOG.filter((r) => {
      if (!bookSet.has(r.book)) return false;
      if (bookFilter !== 'ALL' && r.book !== bookFilter) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.traits.some((t) => t.toLowerCase().includes(q));
    });
  }, [bookSet, bookFilter, query]);

  const selected = RACE_CATALOG.find((r) => r.id === draft.raceId);
  const flexActive = isFlexibleOriginActive(draft);

  const toggleLanguage = (lang: string) => {
    sfx('click');
    patch((d) => ({
      ...d,
      extraLanguages: d.extraLanguages.includes(lang)
        ? d.extraLanguages.filter((l) => l !== lang)
        : [...d.extraLanguages, lang],
    }));
  };

  return (
    <div className="cb-step" data-step="species">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 3 OF 8 · SPECIES &amp; HERITAGE</span>
        <h2>Choose Your Species / Race</h2>
        <p>
          52 official 2014–2023 species across PHB, MPMM, ERLW, FTD, VRGtR, AAG, SCAG, MOoT, and GGR — with real
          natural armor, racial skills, innate spells, resistances, and Level 1 bonus feats wired directly to your sheet.
        </p>
      </header>

      <div className="cb-toolbar">
        <input
          type="search"
          className="cb-search"
          placeholder="Search 52+ species by name or trait (e.g. Elf, Tortle, Darkvision, Flight, Feat)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label="Filter species by sourcebook" value={bookFilter} onChange={(e) => setBookFilter(e.target.value)}>
          <option value="ALL">All Enabled Books</option>
          {draft.enabledBooks.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        {draft.allowHomebrew && (
          <button
            type="button"
            className="cb-btn cb-btn--sm"
            data-active={draft.raceId === 'custom' || undefined}
            onClick={() => {
              sfx('click');
              patch((d) => ({ ...d, raceId: 'custom' }));
            }}
          >
            + Custom Species
          </button>
        )}
      </div>

      {draft.raceId === 'custom' && (
        <section className="cb-card cb-card--accent">
          <h3>Custom / Homebrew Species</h3>
          <div className="cb-grid-3">
            <div className="cb-field">
              <label htmlFor="cb-custom-race">Species Name</label>
              <input
                id="cb-custom-race"
                type="text"
                placeholder="e.g. Starforged Automaton, Kitsune..."
                value={draft.customRace}
                onChange={(e) => patch((d) => ({ ...d, customRace: e.target.value }))}
              />
            </div>
            <div className="cb-field">
              <label htmlFor="cb-custom-spd">Walk Speed (ft)</label>
              <input
                id="cb-custom-spd"
                type="number"
                min={5}
                max={120}
                placeholder="30"
                value={draft.walkSpeedOverride}
                onChange={(e) => patch((d) => ({ ...d, walkSpeedOverride: e.target.value }))}
              />
            </div>
            <div className="cb-field">
              <label htmlFor="cb-custom-dv">Darkvision (ft)</label>
              <input
                id="cb-custom-dv"
                type="number"
                min={0}
                max={300}
                placeholder="60"
                value={draft.darkvisionOverride}
                onChange={(e) => patch((d) => ({ ...d, darkvisionOverride: e.target.value }))}
              />
            </div>
          </div>
        </section>
      )}

      {/* Selected Species Summary Strip */}
      {selected && (
        <div className="cb-selected-strip">
          <div>
            <span className="cb-eyebrow">SELECTED SPECIES · {selected.book}</span>
            <h4>{selected.name}</h4>
            <p>{selected.traits.join(' ')}</p>
          </div>
          <div className="cb-tag-row">
            <span className="cb-tag cb-tag--accent">
              {flexActive ? 'Origin: +2/+1 or +1/+1/+1' : `Classic ASI: ${formatClassicAsi(selected)}`}
            </span>
            <span className="cb-tag">Walk {selected.walkSpeed} ft</span>
            {selected.flySpeed && <span className="cb-tag">Fly {selected.flySpeed} ft</span>}
            {selected.swimSpeed && <span className="cb-tag">Swim {selected.swimSpeed} ft</span>}
            {selected.climbSpeed && <span className="cb-tag">Climb {selected.climbSpeed} ft</span>}
            {selected.darkvision && <span className="cb-tag">Darkvision {selected.darkvision} ft</span>}
            {selected.naturalAc && (
              <span className="cb-tag cb-tag--ok">
                Natural AC {selected.naturalAc.base}
                {selected.naturalAc.dexCap === null ? '+DEX' : ''}
                {selected.naturalAc.ability ? `+${selected.naturalAc.ability}` : ''}
              </span>
            )}
            {selected.grantsBonusFeat && <span className="cb-tag cb-tag--ok">★ Lv 1 Bonus Feat</span>}
            {selected.grantsSkills && <span className="cb-tag">Skills: {selected.grantsSkills.join(', ')}</span>}
            {selected.bonusSkillCount && <span className="cb-tag">+{selected.bonusSkillCount} Bonus Skill(s)</span>}
            {selected.resistances && <span className="cb-tag">Resists: {selected.resistances.join(', ')}</span>}
          </div>
        </div>
      )}

      {/* Clean Flowing Species Grid (no cramped inner scroll trap!) */}
      <div className="cb-catalog-grid">
        {visibleRaces.map((r) => {
          const active = draft.raceId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              className="cb-catalog-card"
              data-race-id={r.id}
              data-active={active || undefined}
              onClick={() => {
                sfx('click');
                patch((d) => pruneDraftForClasses({ ...d, raceId: r.id }));
              }}
            >
              <div className="cb-catalog-card__top">
                <b>{r.name}</b>
                <span className="cb-book-badge">{r.book}</span>
              </div>
              <div className="cb-catalog-card__chips">
                <span>{r.walkSpeed} ft</span>
                {r.darkvision && <span>DV {r.darkvision}</span>}
                {r.flySpeed && <span>Fly {r.flySpeed}</span>}
                {r.naturalAc && <span>AC {r.naturalAc.base}{r.naturalAc.dexCap === null ? '+DEX' : ''}</span>}
                {r.grantsBonusFeat && <span className="cb-chip-hi">Lv 1 Feat</span>}
                {!draft.useTashaOrigin && <span>{formatClassicAsi(r)}</span>}
              </div>
              <small>{r.traits[0]}</small>
            </button>
          );
        })}
      </div>

      {/* Extra Languages */}
      <section className="cb-card">
        <h3>Additional Languages</h3>
        <p className="cb-muted">
          Base species languages: <b>{selected ? selected.languages.join(', ') : 'Common'}</b>. Click to add background or
          bonus languages:
        </p>
        <div className="cb-pill-wrap">
          {EXTRA_LANGUAGES.map((lang) => {
            const on = draft.extraLanguages.includes(lang);
            return (
              <button
                key={lang}
                type="button"
                className="cb-pill-btn"
                data-active={on || undefined}
                onClick={() => toggleLanguage(lang)}
              >
                {on ? '✓ ' : '+ '}
                {lang}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// STEP 4: STORY, BACKGROUND & UNIFIED SKILL / EXPERTISE PROVENANCE MATRIX
// =============================================================================
export function StepBackgroundSkills({ draft, patch }: StepProps) {
  const [bgQuery, setBgQuery] = useState('');
  const bookSet = useMemo(() => new Set<BookCode>(draft.enabledBooks), [draft.enabledBooks]);
  const finalAbilities = useMemo(() => computeFinalAbilities(draft), [draft]);
  const totalLevel = draft.classes.reduce((s, c) => s + c.level, 0);
  const pb = Math.ceil(Math.max(1, totalLevel) / 4) + 1;
  const skState = useMemo(() => computeSkillState(draft), [draft]);

  const visibleBgs = useMemo(() => {
    const q = bgQuery.trim().toLowerCase();
    return BACKGROUND_CATALOG.filter((b) => {
      if (!bookSet.has(b.book)) return false;
      if (!q) return true;
      return b.name.toLowerCase().includes(q) || b.brief.toLowerCase().includes(q);
    });
  }, [bookSet, bgQuery]);

  const toggleSkill = (key: SkillKey) => {
    if (skState.lockedAll.has(key)) return;
    sfx('click');
    patch((d) => {
      const inClass = d.classSkills.includes(key);
      const inBonus = d.bonusSkills.includes(key);
      if (inClass) {
        return pruneDraftForClasses({
          ...d,
          classSkills: d.classSkills.filter((x) => x !== key),
          expertiseSkills: d.expertiseSkills.filter((x) => x !== key),
        });
      }
      if (inBonus) {
        return pruneDraftForClasses({
          ...d,
          bonusSkills: d.bonusSkills.filter((x) => x !== key),
          expertiseSkills: d.expertiseSkills.filter((x) => x !== key),
        });
      }
      // Prefer class skill slot if legal & available, else bonus/overlap slot
      const inClassPool = skState.classPool.includes(key);
      if (inClassPool && skState.classPicked.length < skState.classQuota) {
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
      const has = d.expertiseSkills.includes(key);
      if (has) return { ...d, expertiseSkills: d.expertiseSkills.filter((x) => x !== key) };
      if (d.expertiseSkills.length >= skState.expertiseQuota) return d;
      return { ...d, expertiseSkills: [...d.expertiseSkills, key] };
    });
  };

  const rollRoleplay = () => {
    sfx('die-bounce');
    patch((d) => ({
      ...d,
      roleplay: {
        personality: pickRandom(RANDOM_TRAITS),
        ideals: pickRandom(RANDOM_IDEALS),
        bonds: pickRandom(RANDOM_BONDS),
        flaws: pickRandom(RANDOM_FLAWS),
      },
    }));
  };

  const selectedBg = BACKGROUND_CATALOG.find((b) => b.id === draft.backgroundId);

  return (
    <div className="cb-step" data-step="background">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 4 OF 8 · STORY, BACKGROUND &amp; SKILLS</span>
        <h2>Origin Background, Proficiencies &amp; Roleplay</h2>
        <p>
          Choose your Background first, then claim every Class, Racial, Overlap-Swap (PHB p. 125), and Expertise
          proficiency in one unified matrix with crystal-clear provenance badges.
        </p>
      </header>

      {/* Background Picker */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>Background ({visibleBgs.length} enabled)</h3>
            {selectedBg && (
              <small className="cb-muted">
                Grants <b>{selectedBg.skills.join(' & ')}</b>
                {selectedBg.tools?.length ? ` · Tools: ${selectedBg.tools.join(', ')}` : ''}
                {selectedBg.startingGoldGp ? ` · ${selectedBg.startingGoldGp} gp` : ''}
                {selectedBg.grantsOriginFeat ? ' · ★ Bonus Origin Feat (Step 5)' : ''}
              </small>
            )}
          </div>
          <div className="cb-btn-row">
            <input
              type="search"
              className="cb-mini-search"
              placeholder="Search backgrounds..."
              value={bgQuery}
              onChange={(e) => setBgQuery(e.target.value)}
            />
            {draft.allowHomebrew && (
              <button
                type="button"
                className="cb-btn cb-btn--sm"
                data-active={draft.backgroundId === 'custom' || undefined}
                onClick={() => {
                  sfx('click');
                  patch((d) => pruneDraftForClasses({ ...d, backgroundId: 'custom' }));
                }}
              >
                + Custom
              </button>
            )}
          </div>
        </div>

        {draft.backgroundId === 'custom' && (
          <div className="cb-field cb-mb">
            <label htmlFor="cb-custom-bg">Custom Background Name</label>
            <input
              id="cb-custom-bg"
              type="text"
              placeholder="e.g. Airship Smuggler, Disgraced Inquisitor..."
              value={draft.customBackground}
              onChange={(e) => patch((d) => ({ ...d, customBackground: e.target.value }))}
            />
          </div>
        )}

        <div className="cb-catalog-grid cb-catalog-grid--compact">
          {visibleBgs.map((b) => {
            const active = draft.backgroundId === b.id;
            return (
              <button
                key={b.id}
                type="button"
                className="cb-catalog-card"
                data-bg-id={b.id}
                data-active={active || undefined}
                onClick={() => {
                  sfx('click');
                  patch((d) => pruneDraftForClasses({ ...d, backgroundId: b.id }));
                }}
              >
                <div className="cb-catalog-card__top">
                  <b>{b.name}</b>
                  <span className="cb-book-badge">{b.book}</span>
                </div>
                <div className="cb-catalog-card__chips">
                  {b.skills.map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                  {b.startingGoldGp && <span>{b.startingGoldGp} gp</span>}
                  {b.grantsOriginFeat && <span className="cb-chip-hi">Origin Feat</span>}
                </div>
                <small>{b.brief}</small>
              </button>
            );
          })}
        </div>
      </section>

      {/* Unified Skill & Expertise Provenance Matrix */}
      <section className="cb-card">
        <div className="cb-card__head-row">
          <div>
            <h3>Unified Skill &amp; Expertise Matrix</h3>
            <small className="cb-muted">
              Race &amp; Background skills lock automatically. Overlapping proficiencies grant free PHB p.125 Bonus Swaps!
            </small>
          </div>
          <div className="cb-quota-strip">
            <span className="cb-quota-pill" data-done={skState.classPicked.length >= skState.classQuota || undefined}>
              Class Skills: <b>{skState.classPicked.length}/{skState.classQuota}</b>
            </span>
            {skState.bonusQuota > 0 && (
              <span className="cb-quota-pill" data-done={skState.bonusPicked.length >= skState.bonusQuota || undefined}>
                {skState.overlapCount > 0 ? 'Bonus / Overlap' : 'Bonus Skills'}:{' '}
                <b>{skState.bonusPicked.length}/{skState.bonusQuota}</b>
              </span>
            )}
            {skState.expertiseQuota > 0 && (
              <span
                className="cb-quota-pill cb-quota-pill--exp"
                data-done={skState.expertisePicked.length >= skState.expertiseQuota || undefined}
              >
                2× Expertise: <b>{skState.expertisePicked.length}/{skState.expertiseQuota}</b>
              </span>
            )}
          </div>
        </div>

        <div className="cb-skill-matrix">
          {SRD_SKILLS.map((sk) => {
            const rank = skState.finalRanks[sk.key];
            const source = skState.sourceOf[sk.key];
            const locked = skState.lockedAll.has(sk.key);
            const inClassPool = skState.classPool.includes(sk.key);
            const canPickClass = inClassPool && skState.classPicked.length < skState.classQuota;
            const canPickBonus = skState.bonusPicked.length < skState.bonusQuota;
            const selectable = !locked && (rank > 0 || canPickClass || canPickBonus);
            const abMod = Math.floor((finalAbilities[sk.ability as AbilityKey] - 10) / 2);
            const total = abMod + rank * pb;
            const canExpertise =
              skState.expertiseQuota > 0 &&
              rank > 0 &&
              (rank === 2 || skState.expertisePicked.length < skState.expertiseQuota);

            return (
              <div
                key={sk.key}
                className="cb-skill-row"
                data-rank={rank}
                data-locked={locked || undefined}
                data-eligible={inClassPool || undefined}
              >
                <button
                  type="button"
                  className="cb-skill-row__main"
                  disabled={!selectable}
                  onClick={() => toggleSkill(sk.key)}
                >
                  <span className="cb-skill-dot" aria-hidden="true">
                    {rank === 2 ? '★' : rank === 1 ? '●' : '○'}
                  </span>
                  <span className="cb-skill-row__name">
                    <b>{sk.name}</b>
                    <small>{sk.ability}</small>
                  </span>
                  {source !== 'none' && (
                    <span className={`cb-src-badge cb-src-badge--${source}`}>
                      {source === 'race'
                        ? 'RACE'
                        : source === 'background'
                          ? 'BG'
                          : source === 'class'
                            ? 'CLASS'
                            : source === 'overlap'
                              ? 'SWAP'
                              : 'BONUS'}
                    </span>
                  )}
                  <span className="cb-skill-row__mod">{modStr(total)}</span>
                </button>
                {skState.expertiseQuota > 0 && (
                  <button
                    type="button"
                    className="cb-exp-btn"
                    title={rank === 2 ? 'Remove Expertise' : 'Grant 2× Expertise'}
                    data-active={rank === 2 || undefined}
                    disabled={!canExpertise}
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

      {/* Alignment, Faith & Appearance */}
      <div className="cb-grid-2">
        <section className="cb-card">
          <h3>Alignment, Faith &amp; Physical Details</h3>
          <div className="cb-grid-2">
            <div className="cb-field">
              <label htmlFor="cb-align">Alignment</label>
              <select
                id="cb-align"
                value={draft.alignment}
                onChange={(e) => patch((d) => ({ ...d, alignment: e.target.value }))}
              >
                {ALIGNMENTS.map((al) => (
                  <option key={al} value={al}>
                    {al}
                  </option>
                ))}
              </select>
            </div>
            <div className="cb-field">
              <label htmlFor="cb-faith">Faith / Deity / Patron</label>
              <input
                id="cb-faith"
                type="text"
                placeholder="e.g. Selûne, Raven Queen, None"
                value={draft.faith}
                onChange={(e) => patch((d) => ({ ...d, faith: e.target.value }))}
              />
            </div>
          </div>

          <div className="cb-grid-3 cb-mt">
            <div className="cb-field">
              <label>Age</label>
              <input
                type="text"
                value={draft.details.age}
                onChange={(e) => patch((d) => ({ ...d, details: { ...d.details, age: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Height</label>
              <input
                type="text"
                value={draft.details.height}
                onChange={(e) => patch((d) => ({ ...d, details: { ...d.details, height: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Weight (lb)</label>
              <input
                type="number"
                min={20}
                max={900}
                value={draft.details.bodyWeightLb}
                onChange={(e) =>
                  patch((d) => ({ ...d, details: { ...d.details, bodyWeightLb: Number(e.target.value) || 160 } }))
                }
              />
            </div>
            <div className="cb-field">
              <label>Eyes</label>
              <input
                type="text"
                value={draft.details.eyes}
                onChange={(e) => patch((d) => ({ ...d, details: { ...d.details, eyes: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Skin</label>
              <input
                type="text"
                value={draft.details.skin}
                onChange={(e) => patch((d) => ({ ...d, details: { ...d.details, skin: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Hair</label>
              <input
                type="text"
                value={draft.details.hair}
                onChange={(e) => patch((d) => ({ ...d, details: { ...d.details, hair: e.target.value } }))}
              />
            </div>
          </div>
        </section>

        {/* Personality, Ideals, Bonds, Flaws & Backstory */}
        <section className="cb-card">
          <div className="cb-card__head-row">
            <h3>Personality &amp; Backstory</h3>
            <button type="button" className="cb-btn cb-btn--sm" onClick={rollRoleplay}>
              <Icon name="d20" size={12} />
              <span>Roll Inspiration</span>
            </button>
          </div>
          <div className="cb-field-stack">
            <div className="cb-field">
              <label>Personality Traits</label>
              <input
                type="text"
                placeholder="How your hero speaks, carries themselves, or reacts..."
                value={draft.roleplay.personality}
                onChange={(e) => patch((d) => ({ ...d, roleplay: { ...d.roleplay, personality: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Ideals</label>
              <input
                type="text"
                placeholder="Core belief driving your character..."
                value={draft.roleplay.ideals}
                onChange={(e) => patch((d) => ({ ...d, roleplay: { ...d.roleplay, ideals: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Bonds</label>
              <input
                type="text"
                placeholder="People, relics, oaths, or debts you hold sacred..."
                value={draft.roleplay.bonds}
                onChange={(e) => patch((d) => ({ ...d, roleplay: { ...d.roleplay, bonds: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Flaws</label>
              <input
                type="text"
                placeholder="Blind spots, vices, or fears that get you into trouble..."
                value={draft.roleplay.flaws}
                onChange={(e) => patch((d) => ({ ...d, roleplay: { ...d.roleplay, flaws: e.target.value } }))}
              />
            </div>
            <div className="cb-field">
              <label>Backstory &amp; Campaign Ledger Notes</label>
              <textarea
                rows={3}
                placeholder="Write your character's origin story, faction ties, or adventure hooks..."
                value={draft.backstory}
                onChange={(e) => patch((d) => ({ ...d, backstory: e.target.value }))}
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
