/**
 * Guided Character Builder — Steps 1 to 4 (D&D Beyond Style):
 *   Step 1: Home & Rules (Name, Portrait, Sourcebooks, Advancement, HP Rule, Tasha's Origin)
 *   Step 2: Species / Race (52+ Official Lineages + Custom, Search/Book Filter, Origin ASI, Languages)
 *   Step 3: Class, Subclass & Multiclass (13 Classes, 124+ Subclasses, Exact Skill Quota,
 *           Fighting Styles / Invocations / Pact Boon / Metamagic / Infusions, ASI & Feat Slots!)
 *   Step 4: Ability Scores (Standard Array, 27-Point Buy, Interactive 4d6 Drop Lowest Roller, Manual)
 */
import { useMemo, useState } from 'react';
import {
  CLASS_CATALOG,
  FEAT_CATALOG,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  type BookCode,
  type ForgeClassSlice,
} from '../../model/catalog/expanded5e';
import {
  ARTIFICER_INFUSIONS,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  checkMulticlassPrereqs,
  classRuleFor,
  countAsiMilestones,
  defaultPackChoicesFor,
  roll4d6Pool,
} from '../../model/catalog/builder5e';
import { SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, SkillKey } from '../../model/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { shrink } from '../view/images';
import { ClassCrestSvg } from '../arena/ClassCrests';
import {
  ABILITIES,
  ALL_BOOKS,
  EXTRA_LANGUAGES,
  POINT_BUY_COST,
  STANDARD_ARRAY,
  computeAsiBonuses,
  computeFinalAbilities,
  computeOriginBonuses,
  pointBuySpent,
  type AbilityMethod,
  type AsiSlotPick,
  type BuilderDraft,
} from './builderTypes';

export interface StepProps {
  draft: BuilderDraft;
  patch: (fn: (prev: BuilderDraft) => BuilderDraft) => void;
}

function modStr(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

// =============================================================================
// STEP 1: HOME & RULES PREFERENCES
// =============================================================================
export function StepHomeRules({ draft, patch }: StepProps) {
  const handlePortrait = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const url = await shrink(file, 640);
      patch((p) => ({ ...p, portrait: url }));
      sfx('click');
    } catch {
      /* ignore unreadable */
    }
  };

  const toggleBook = (book: BookCode) => {
    sfx('click');
    patch((p) => {
      const has = p.enabledBooks.includes(book);
      const next = has ? p.enabledBooks.filter((b) => b !== book) : [...p.enabledBooks, book];
      return { ...p, enabledBooks: next.length ? next : ['PHB'] };
    });
  };

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 1 OF 8 · CAMPAIGN PREFERENCES</span>
        <h2>Character Identity &amp; Table Rules</h2>
        <p>Set your hero’s name, portrait, active 5e sourcebooks, advancement type, hit point rule, and origin ability rules.</p>
      </header>

      <div className="cb-card-grid cb-card-grid--2">
        <div className="cb-box">
          <h3>Name &amp; Portrait</h3>
          <div className="cb-portrait-row">
            <div className="cb-portrait-box">
              {draft.portrait ? (
                <img src={draft.portrait} alt={draft.name || 'Hero portrait'} />
              ) : (
                <ClassCrestSvg classId={(draft.classes[0]?.className || 'fighter').toLowerCase()} size={64} />
              )}
            </div>
            <div className="cb-portrait-ctrls">
              <label className="cb-btn">
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    void handlePortrait(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <Icon name="image" size={13} />
                <span>{draft.portrait ? 'Change Portrait' : 'Upload Portrait'}</span>
              </label>
              {draft.portrait && (
                <button
                  type="button"
                  className="cb-btn cb-btn--ghost"
                  onClick={() => patch((p) => ({ ...p, portrait: null }))}
                >
                  Clear
                </button>
              )}
              <small>PNG / JPG / WebP — embedded cleanly in portable exports.</small>
            </div>
          </div>

          <label className="cb-field">
            <span>Character Name</span>
            <input
              type="text"
              value={draft.name}
              placeholder="e.g. Seraphina Voss, Kaelen Ashvale…"
              onChange={(e) => patch((p) => ({ ...p, name: e.target.value }))}
            />
          </label>
          <label className="cb-field">
            <span>Player Name (optional)</span>
            <input
              type="text"
              value={draft.player}
              placeholder="Your name"
              onChange={(e) => patch((p) => ({ ...p, player: e.target.value }))}
            />
          </label>
        </div>

        <div className="cb-box">
          <h3>Ruleset &amp; Progression Switches</h3>

          <div className="cb-rule-row">
            <div>
              <b>Advancement Type</b>
              <small>Track progression by DM Milestones or exact 5e XP thresholds.</small>
            </div>
            <div className="cb-seg">
              {(['milestone', 'xp'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={draft.advancement === mode}
                  onClick={() => {
                    sfx('click');
                    patch((p) => ({ ...p, advancement: mode }));
                  }}
                >
                  {mode === 'milestone' ? 'Milestone' : 'XP'}
                </button>
              ))}
            </div>
          </div>

          <div className="cb-rule-row">
            <div>
              <b>Hit Point Calculation</b>
              <small>Standard PHB fixed average per level or Max Die house rule.</small>
            </div>
            <div className="cb-seg">
              <button
                type="button"
                aria-pressed={draft.hpMethod === 'average'}
                onClick={() => {
                  sfx('click');
                  patch((p) => ({ ...p, hpMethod: 'average' }));
                }}
              >
                Fixed Avg
              </button>
              <button
                type="button"
                aria-pressed={draft.hpMethod === 'max'}
                onClick={() => {
                  sfx('click');
                  patch((p) => ({ ...p, hpMethod: 'max' }));
                }}
              >
                Max Die
              </button>
            </div>
          </div>

          <div className="cb-rule-row">
            <div>
              <b>Tasha’s Custom Origin (+2/+1 or +1/+1/+1)</b>
              <small>Assign racial ability increases to any ability scores freely (TCoE / MPMM).</small>
            </div>
            <button
              type="button"
              role="switch"
              className="st-switch"
              aria-checked={draft.useTashaOrigin}
              onClick={() => {
                sfx('click');
                patch((p) => ({ ...p, useTashaOrigin: !p.useTashaOrigin }));
              }}
            >
              <i />
            </button>
          </div>

          <div className="cb-rule-row">
            <div>
              <b>Allow Custom &amp; Homebrew Content</b>
              <small>Enable custom species, subclasses, feats, signature weapons, and spells.</small>
            </div>
            <button
              type="button"
              role="switch"
              className="st-switch"
              aria-checked={draft.allowHomebrew}
              onClick={() => {
                sfx('click');
                patch((p) => ({ ...p, allowHomebrew: !p.allowHomebrew }));
              }}
            >
              <i />
            </button>
          </div>
        </div>
      </div>

      <div className="cb-box">
        <div className="cb-box__head">
          <div>
            <h3>Active Sourcebooks ({draft.enabledBooks.length}/{ALL_BOOKS.length})</h3>
            <small>Filter species, subclasses, feats, and spells by your campaign’s permitted books.</small>
          </div>
          <div className="cb-inline-acts">
            <button
              type="button"
              className="cb-mini"
              onClick={() => patch((p) => ({ ...p, enabledBooks: [...ALL_BOOKS] }))}
            >
              All Books
            </button>
            <button
              type="button"
              className="cb-mini"
              onClick={() => patch((p) => ({ ...p, enabledBooks: ['PHB', 'XGtE', 'TCoE', 'MPMM'] }))}
            >
              Core 4
            </button>
          </div>
        </div>
        <div className="cb-chips">
          {ALL_BOOKS.map((book) => {
            const on = draft.enabledBooks.includes(book);
            return (
              <button
                key={book}
                type="button"
                className="cb-chip"
                aria-pressed={on}
                onClick={() => toggleBook(book)}
              >
                {book}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// STEP 2: SPECIES / RACE & ORIGIN BONUSES
// =============================================================================
export function StepSpecies({ draft, patch }: StepProps) {
  const [query, setQuery] = useState('');
  const [bookFilter, setBookFilter] = useState<'ALL' | BookCode>('ALL');

  const races = useMemo(() => {
    const q = query.trim().toLowerCase();
    return RACE_CATALOG.filter((r) => {
      if (!draft.enabledBooks.includes(r.book)) return false;
      if (bookFilter !== 'ALL' && r.book !== bookFilter) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.traits.join(' ').toLowerCase().includes(q);
    });
  }, [query, bookFilter, draft.enabledBooks]);

  const selectedRace = RACE_CATALOG.find((r) => r.id === draft.raceId);

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 2 OF 8 · ANCESTRY &amp; LINEAGE</span>
        <h2>Choose Your Species / Race</h2>
        <p>Browse 52+ official 2014–2023 species &amp; lineages or author a custom ancestry, then assign Origin ability bonuses and languages.</p>
      </header>

      <div className="cb-toolbar">
        <input
          type="search"
          className="cb-search"
          placeholder="Search species or traits (e.g. Elf, Darkvision, Flight, Tiefling, Warforged)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="cb-select"
          aria-label="Filter species by sourcebook"
          value={bookFilter}
          onChange={(e) => setBookFilter(e.target.value as 'ALL' | BookCode)}
        >
          <option value="ALL">All Permitted Books</option>
          {draft.enabledBooks.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        {draft.allowHomebrew && (
          <button
            type="button"
            className="cb-btn"
            aria-pressed={draft.raceId === 'custom'}
            onClick={() => {
              sfx('click');
              patch((p) => ({ ...p, raceId: 'custom' }));
            }}
          >
            + Custom Species
          </button>
        )}
      </div>

      {draft.raceId === 'custom' && (
        <div className="cb-box cb-box--accent">
          <h3>Custom / Homebrew Species</h3>
          <div className="cb-form-row">
            <label className="cb-field">
              <span>Species Name</span>
              <input
                type="text"
                value={draft.customRace}
                placeholder="e.g. Astral Kitsune, Clockwork Automaton…"
                onChange={(e) => patch((p) => ({ ...p, customRace: e.target.value }))}
              />
            </label>
            <label className="cb-field">
              <span>Walk Speed (ft)</span>
              <input
                type="number"
                min={15}
                max={60}
                value={draft.walkSpeedOverride}
                placeholder="30"
                onChange={(e) => patch((p) => ({ ...p, walkSpeedOverride: e.target.value }))}
              />
            </label>
            <label className="cb-field">
              <span>Darkvision (ft)</span>
              <input
                type="number"
                min={0}
                max={120}
                value={draft.darkvisionOverride}
                placeholder="60"
                onChange={(e) => patch((p) => ({ ...p, darkvisionOverride: e.target.value }))}
              />
            </label>
          </div>
        </div>
      )}

      <div className="cb-catalog-grid">
        {races.map((r) => {
          const active = draft.raceId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              className="cb-opt-card"
              data-active={active || undefined}
              onClick={() => {
                sfx('click');
                patch((p) => ({ ...p, raceId: r.id }));
              }}
            >
              <div className="cb-opt-card__top">
                <b>{r.name}</b>
                <span className="cb-book">{r.book}</span>
              </div>
              <div className="cb-opt-card__tags">
                <span>{r.walkSpeed} ft</span>
                {r.darkvision && <span>DV {r.darkvision} ft</span>}
                {r.flySpeed && <span>Fly {r.flySpeed} ft</span>}
                {r.resistances?.map((res) => (
                  <span key={res}>Res: {res}</span>
                ))}
              </div>
              <p className="cb-opt-card__desc">{r.traits.join(' ')}</p>
            </button>
          );
        })}
      </div>

      {/* Origin Ability Score Bonuses & Languages */}
      <div className="cb-card-grid cb-card-grid--2">
        <div className="cb-box">
          <div className="cb-box__head">
            <div>
              <h3>Origin Ability Increases</h3>
              <small>
                {draft.useTashaOrigin
                  ? 'Tasha’s Custom Origin: apply +2 / +1 or +1 / +1 / +1 to any distinct scores.'
                  : 'Classic Racial Ability Increases.'}
              </small>
            </div>
            {draft.useTashaOrigin && (
              <div className="cb-seg">
                <button
                  type="button"
                  aria-pressed={draft.originSpread === '2-1'}
                  onClick={() => patch((p) => ({ ...p, originSpread: '2-1' }))}
                >
                  +2 / +1
                </button>
                <button
                  type="button"
                  aria-pressed={draft.originSpread === '1-1-1'}
                  onClick={() => patch((p) => ({ ...p, originSpread: '1-1-1' }))}
                >
                  +1 / +1 / +1
                </button>
              </div>
            )}
          </div>

          {draft.originSpread === '2-1' || !draft.useTashaOrigin ? (
            <div className="cb-form-row">
              <label className="cb-field">
                <span>+2 Ability</span>
                <select
                  value={draft.originPlus2}
                  onChange={(e) => {
                    const v = e.target.value as AbilityKey;
                    patch((p) => ({
                      ...p,
                      originPlus2: v,
                      originPlus1A: p.originPlus1A === v ? ABILITIES.find((a) => a !== v)! : p.originPlus1A,
                    }));
                  }}
                >
                  {ABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {a} (+2)
                    </option>
                  ))}
                </select>
              </label>
              <label className="cb-field">
                <span>+1 Ability</span>
                <select
                  value={draft.originPlus1A}
                  onChange={(e) => patch((p) => ({ ...p, originPlus1A: e.target.value as AbilityKey }))}
                >
                  {ABILITIES.filter((a) => a !== draft.originPlus2).map((a) => (
                    <option key={a} value={a}>
                      {a} (+1)
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div className="cb-form-row">
              {(['originPlus1A', 'originPlus1B', 'originPlus1C'] as const).map((field, idx) => (
                <label key={field} className="cb-field">
                  <span>+1 Ability #{idx + 1}</span>
                  <select
                    value={draft[field]}
                    onChange={(e) => patch((p) => ({ ...p, [field]: e.target.value as AbilityKey }))}
                  >
                    {ABILITIES.map((a) => (
                      <option key={a} value={a}>
                        {a} (+1)
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="cb-box">
          <h3>Languages</h3>
          <small className="cb-muted">
            Base species languages: {(selectedRace?.languages ?? ['Common']).join(', ')}
          </small>
          <div className="cb-chips">
            {EXTRA_LANGUAGES.map((lang) => {
              const on = draft.extraLanguages.includes(lang);
              return (
                <button
                  key={lang}
                  type="button"
                  className="cb-chip"
                  aria-pressed={on}
                  onClick={() => {
                    sfx('click');
                    patch((p) => ({
                      ...p,
                      extraLanguages: on ? p.extraLanguages.filter((x) => x !== lang) : [...p.extraLanguages, lang],
                    }));
                  }}
                >
                  {lang}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// STEP 3: CLASS, SUBCLASS, MULTICLASS, SKILLS, CLASS CHOICES & ASI / FEATS
// =============================================================================
export function StepClass({ draft, patch }: StepProps) {
  const finalAbilities = useMemo(() => computeFinalAbilities(draft), [draft]);
  const totalLevel = draft.classes.reduce((s, c) => s + c.level, 0);
  const primary = draft.classes[0] ?? { className: 'Fighter', subclass: '', level: 1 };
  const primaryRule = classRuleFor(primary.className);
  const mcCheck = checkMulticlassPrereqs(draft.classes, finalAbilities);
  const asiSlots = countAsiMilestones(draft.classes);

  const setPrimaryClass = (className: string) => {
    sfx('click');
    const rule = classRuleFor(className);
    patch((p) => {
      const nextClasses = [...p.classes];
      nextClasses[0] = { ...nextClasses[0]!, className, subclass: '' };
      return {
        ...p,
        classes: nextClasses,
        packChoices: defaultPackChoicesFor(className),
        startingGoldBudget: rule?.startingGoldAvg ?? 100,
      };
    });
  };

  const updateClassSlice = (idx: number, next: Partial<ForgeClassSlice>) => {
    patch((p) => {
      const copy = p.classes.map((c, i) => (i === idx ? { ...c, ...next } : c));
      // Sync ASI array length cleanly
      const neededAsi = countAsiMilestones(copy);
      const asiPicks = [...p.asiPicks];
      while (asiPicks.length < neededAsi) {
        asiPicks.push({ kind: 'asi', bonuses: { [primaryRule?.primaryStats[0] ?? 'STR']: 2 }, featId: '' });
      }
      return { ...p, classes: copy, asiPicks };
    });
  };

  const addMulticlass = () => {
    if (draft.classes.length >= 4 || totalLevel >= 20) return;
    sfx('click');
    const taken = new Set(draft.classes.map((c) => c.className));
    const nextClass = CLASS_CATALOG.find((c) => !taken.has(c.name))?.name ?? 'Rogue';
    patch((p) => ({
      ...p,
      classes: [...p.classes, { className: nextClass, subclass: '', level: 1 }],
    }));
  };

  const removeClass = (idx: number) => {
    if (draft.classes.length <= 1) return;
    sfx('click');
    patch((p) => ({ ...p, classes: p.classes.filter((_, i) => i !== idx) }));
  };

  // Class feature choice unlock detection across all classes in the build
  const fightingStyleClasses = draft.classes.filter((sl) => {
    const r = classRuleFor(sl.className);
    return r?.fightingStyleAt && sl.level >= r.fightingStyleAt;
  });
  const warlockSlice = draft.classes.find((sl) => sl.className === 'Warlock');
  const sorcererSlice = draft.classes.find((sl) => sl.className === 'Sorcerer');
  const artificerSlice = draft.classes.find((sl) => sl.className === 'Artificer');
  const hasExpertise = draft.classes.some((sl) => {
    const r = classRuleFor(sl.className);
    return r?.expertiseAt?.some((lv) => sl.level >= lv);
  });

  const allowedSkills = primaryRule?.allowedSkills ?? [];
  const proficientCount = Object.values(draft.skillRanks).filter((v) => v && v > 0).length;

  const cycleSkill = (sk: SkillKey) => {
    sfx('click');
    patch((p) => {
      const cur = p.skillRanks[sk] ?? 0;
      const next = cur === 0 ? 1 : cur === 1 && hasExpertise ? 2 : 0;
      return { ...p, skillRanks: { ...p.skillRanks, [sk]: next } };
    });
  };

  const toggleIdList = (
    key: 'fightingStyleIds' | 'invocationIds' | 'metamagicIds' | 'infusionIds',
    id: string,
  ) => {
    sfx('click');
    patch((p) => {
      const list = p[key];
      return { ...p, [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] };
    });
  };

  const updateAsiPick = (idx: number, next: AsiSlotPick) => {
    patch((p) => {
      const arr = [...p.asiPicks];
      while (arr.length <= idx) arr.push({ kind: 'asi', bonuses: { STR: 2 }, featId: '' });
      arr[idx] = next;
      return { ...p, asiPicks: arr };
    });
  };

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 3 OF 8 · CLASS, SUBCLASS &amp; PROGRESSION</span>
        <h2>Choose Your Class &amp; Levels (Total Lv {totalLevel} / 20)</h2>
        <p>Pick your starting class, unlock your subclass, optionally multiclass up to 4 classes, and select your class skills, features, and ASIs/Feats.</p>
      </header>

      {/* Primary Class Gallery */}
      <div className="cb-class-gallery">
        {CLASS_CATALOG.map((cls) => {
          const active = primary.className === cls.name;
          const rule = classRuleFor(cls.name);
          return (
            <button
              key={cls.id}
              type="button"
              className="cb-cls-card"
              data-active={active || undefined}
              onClick={() => setPrimaryClass(cls.name)}
            >
              <ClassCrestSvg classId={cls.id} size={40} />
              <div className="cb-cls-card__txt">
                <b>{cls.name}</b>
                <small>
                  d{cls.hitDie} · {rule?.primaryStats.join('/') ?? cls.saves.join('/')}
                </small>
                {cls.spellcasting && <em>{cls.spellcasting} Caster</em>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Class / Multiclass Stack */}
      <div className="cb-box">
        <div className="cb-box__head">
          <div>
            <h3>Class Levels &amp; Subclasses</h3>
            <small>First class grants starting saving throw proficiencies (PHB p. 164). Add up to 4 classes.</small>
          </div>
          <button
            type="button"
            className="cb-btn"
            disabled={draft.classes.length >= 4 || totalLevel >= 20}
            onClick={addMulticlass}
          >
            <Icon name="plus" size={12} />
            <span>Add Multiclass</span>
          </button>
        </div>

        {!mcCheck.ok && (
          <div className="cb-warn" role="note">
            <b>PHB Multiclass Prerequisite Warning (never blocks homebrew):</b> {mcCheck.unmet.join(' · ')}
          </div>
        )}

        <div className="cb-mc-list">
          {draft.classes.map((sl, idx) => {
            const rule = classRuleFor(sl.className);
            const subs = (SUBCLASS_CATALOG[sl.className] ?? []).filter((s) => draft.enabledBooks.includes(s.book));
            const subUnlocked = sl.level >= (rule?.subclassLevel ?? 3);
            const chosenSub = subs.find((s) => s.name === sl.subclass);
            return (
              <div key={`${sl.className}-${idx}`} className="cb-mc-row">
                <span className="cb-mc-badge">{idx === 0 ? 'START' : `MC ${idx + 1}`}</span>
                <select
                  aria-label={`Class ${idx + 1}`}
                  value={sl.className}
                  onChange={(e) => {
                    if (idx === 0) setPrimaryClass(e.target.value);
                    else updateClassSlice(idx, { className: e.target.value, subclass: '' });
                  }}
                >
                  {CLASS_CATALOG.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name} (d{c.hitDie})
                    </option>
                  ))}
                </select>

                <div className="cb-lv-step">
                  <button
                    type="button"
                    aria-label="Decrease class level"
                    disabled={sl.level <= 1}
                    onClick={() => updateClassSlice(idx, { level: Math.max(1, sl.level - 1) })}
                  >
                    −
                  </button>
                  <b>Lv {sl.level}</b>
                  <button
                    type="button"
                    aria-label="Increase class level"
                    disabled={totalLevel >= 20}
                    onClick={() => updateClassSlice(idx, { level: Math.min(20, sl.level + 1) })}
                  >
                    +
                  </button>
                </div>

                {subUnlocked ? (
                  <select
                    aria-label={`${sl.className} ${rule?.subclassTitle ?? 'Subclass'}`}
                    value={sl.subclass ?? ''}
                    onChange={(e) => updateClassSlice(idx, { subclass: e.target.value })}
                  >
                    <option value="">Choose {rule?.subclassTitle ?? 'Subclass'}…</option>
                    {subs.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} ({s.book})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="cb-mc-locked">
                    {rule?.subclassTitle ?? 'Subclass'} unlocks at {sl.className} Lv {rule?.subclassLevel ?? 3}
                  </span>
                )}

                {draft.classes.length > 1 && (
                  <button
                    type="button"
                    className="cb-icon-rm"
                    aria-label={`Remove ${sl.className}`}
                    onClick={() => removeClass(idx)}
                  >
                    ×
                  </button>
                )}

                {chosenSub && <p className="cb-mc-desc">{chosenSub.brief}</p>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Skill Proficiencies */}
      <div className="cb-box">
        <div className="cb-box__head">
          <div>
            <h3>
              Skill Proficiencies ({proficientCount} selected · {primary.className} picks {primaryRule?.skillCount ?? 2}{' '}
              + Background)
            </h3>
            <small>
              Click to toggle Proficient{hasExpertise ? ' → Expertise (2× PB)' : ''}. Highlighted skills belong to{' '}
              {primary.className}’s official class list.
            </small>
          </div>
        </div>
        <div className="cb-skill-grid">
          {SRD_SKILLS.map((sk) => {
            const rank = draft.skillRanks[sk.key] ?? 0;
            const isClassSkill = allowedSkills.length === 0 || allowedSkills.includes(sk.key);
            return (
              <button
                key={sk.key}
                type="button"
                className="cb-skill-btn"
                data-rank={rank}
                data-class-skill={isClassSkill || undefined}
                onClick={() => cycleSkill(sk.key)}
              >
                <span className="cb-skill-dot" aria-hidden="true">
                  {rank === 2 ? '★★' : rank === 1 ? '●' : '○'}
                </span>
                <b>{sk.name}</b>
                <small>{sk.ability}</small>
              </button>
            );
          })}
        </div>
      </div>

      {/* Conditional Class Choices: Fighting Styles, Pact Boon, Invocations, Metamagic, Infusions */}
      {fightingStyleClasses.length > 0 && (
        <div className="cb-box">
          <h3>Fighting Style</h3>
          <div className="cb-choice-grid">
            {FIGHTING_STYLES.map((st) => {
              const on = draft.fightingStyleIds.includes(st.id);
              return (
                <button
                  key={st.id}
                  type="button"
                  className="cb-choice-card"
                  data-active={on || undefined}
                  onClick={() => toggleIdList('fightingStyleIds', st.id)}
                >
                  <b>
                    {st.name} <em>{st.book}</em>
                  </b>
                  <small>{st.brief}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {warlockSlice && warlockSlice.level >= 3 && (
        <div className="cb-box">
          <h3>Warlock Pact Boon</h3>
          <div className="cb-choice-grid">
            {PACT_BOONS.map((boon) => (
              <button
                key={boon.id}
                type="button"
                className="cb-choice-card"
                data-active={draft.pactBoonId === boon.id || undefined}
                onClick={() => {
                  sfx('click');
                  patch((p) => ({ ...p, pactBoonId: boon.id }));
                }}
              >
                <b>
                  {boon.name} <em>{boon.book}</em>
                </b>
                <small>{boon.brief}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {warlockSlice && warlockSlice.level >= 2 && (
        <div className="cb-box">
          <h3>Eldritch Invocations ({draft.invocationIds.length} chosen)</h3>
          <div className="cb-choice-grid">
            {ELDRITCH_INVOCATIONS.map((inv) => (
              <button
                key={inv.id}
                type="button"
                className="cb-choice-card"
                data-active={draft.invocationIds.includes(inv.id) || undefined}
                onClick={() => toggleIdList('invocationIds', inv.id)}
              >
                <b>
                  {inv.name} <em>{inv.book}</em>
                </b>
                <small>{inv.brief}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {sorcererSlice && sorcererSlice.level >= 3 && (
        <div className="cb-box">
          <h3>Sorcerer Metamagic ({draft.metamagicIds.length} chosen)</h3>
          <div className="cb-choice-grid">
            {METAMAGIC_OPTIONS.map((mm) => (
              <button
                key={mm.id}
                type="button"
                className="cb-choice-card"
                data-active={draft.metamagicIds.includes(mm.id) || undefined}
                onClick={() => toggleIdList('metamagicIds', mm.id)}
              >
                <b>
                  {mm.name} <em>{mm.book}</em>
                </b>
                <small>{mm.brief}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {artificerSlice && artificerSlice.level >= 2 && (
        <div className="cb-box">
          <h3>Artificer Infusions ({draft.infusionIds.length} chosen)</h3>
          <div className="cb-choice-grid">
            {ARTIFICER_INFUSIONS.map((inf) => (
              <button
                key={inf.id}
                type="button"
                className="cb-choice-card"
                data-active={draft.infusionIds.includes(inf.id) || undefined}
                onClick={() => toggleIdList('infusionIds', inf.id)}
              >
                <b>
                  {inf.name} <em>{inf.book}</em>
                </b>
                <small>{inf.brief}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ASI / Feat Milestones */}
      {asiSlots > 0 && (
        <div className="cb-box">
          <div className="cb-box__head">
            <div>
              <h3>Ability Score Improvements &amp; Feats ({asiSlots} unlocked)</h3>
              <small>For each ASI milestone unlocked by your class levels, take +2 / +1+1 or pick any 5e Feat.</small>
            </div>
          </div>
          <div className="cb-asi-list">
            {Array.from({ length: asiSlots }, (_, idx) => {
              const pick: AsiSlotPick = draft.asiPicks[idx] ?? { kind: 'asi', bonuses: { STR: 2 }, featId: '' };
              const asiKeys = Object.keys(pick.bonuses) as AbilityKey[];
              const firstStat = asiKeys[0] ?? 'STR';
              const isPlus2 = (pick.bonuses[firstStat] ?? 0) >= 2;
              const secondStat = asiKeys[1] ?? ABILITIES.find((a) => a !== firstStat)!;

              return (
                <div key={idx} className="cb-asi-row">
                  <span className="cb-mc-badge">ASI #{idx + 1}</span>
                  <div className="cb-seg">
                    <button
                      type="button"
                      aria-pressed={pick.kind === 'asi'}
                      onClick={() => updateAsiPick(idx, { kind: 'asi', bonuses: { [firstStat]: 2 }, featId: '' })}
                    >
                      Ability Score (+2)
                    </button>
                    <button
                      type="button"
                      aria-pressed={pick.kind === 'feat'}
                      onClick={() => updateAsiPick(idx, { kind: 'feat', bonuses: {}, featId: pick.featId || FEAT_CATALOG[0]!.id })}
                    >
                      Feat
                    </button>
                  </div>

                  {pick.kind === 'asi' ? (
                    <div className="cb-asi-pickers">
                      <select
                        aria-label={`ASI ${idx + 1} primary ability`}
                        value={firstStat}
                        onChange={(e) => {
                          const s = e.target.value as AbilityKey;
                          updateAsiPick(idx, {
                            kind: 'asi',
                            bonuses: isPlus2 ? { [s]: 2 } : { [s]: 1, [secondStat === s ? ABILITIES.find((a) => a !== s)! : secondStat]: 1 },
                            featId: '',
                          });
                        }}
                      >
                        {ABILITIES.map((a) => (
                          <option key={a} value={a}>
                            {a} {isPlus2 ? '+2' : '+1'}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="cb-mini"
                        onClick={() =>
                          updateAsiPick(idx, {
                            kind: 'asi',
                            bonuses: isPlus2 ? { [firstStat]: 1, [secondStat]: 1 } : { [firstStat]: 2 },
                            featId: '',
                          })
                        }
                      >
                        {isPlus2 ? 'Split +1/+1' : 'Combine +2'}
                      </button>
                      {!isPlus2 && (
                        <select
                          aria-label={`ASI ${idx + 1} secondary ability`}
                          value={secondStat}
                          onChange={(e) =>
                            updateAsiPick(idx, {
                              kind: 'asi',
                              bonuses: { [firstStat]: 1, [e.target.value as AbilityKey]: 1 },
                              featId: '',
                            })
                          }
                        >
                          {ABILITIES.filter((a) => a !== firstStat).map((a) => (
                            <option key={a} value={a}>
                              {a} +1
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ) : (
                    <select
                      aria-label={`ASI ${idx + 1} feat`}
                      value={pick.featId}
                      onChange={(e) => updateAsiPick(idx, { kind: 'feat', bonuses: {}, featId: e.target.value })}
                    >
                      {FEAT_CATALOG.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({f.book}) — {f.brief.slice(0, 52)}…
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// STEP 4: ABILITY SCORES (STANDARD ARRAY · 27-PT BUY · 4d6 DROP LOWEST · MANUAL)
// =============================================================================
export function StepAbilities({ draft, patch }: StepProps) {
  const origin = computeOriginBonuses(draft);
  const asi = computeAsiBonuses(draft);
  const finals = computeFinalAbilities(draft);
  const spent = pointBuySpent(draft.baseAbilities);
  const remaining = 27 - spent;

  const setMethod = (method: AbilityMethod) => {
    sfx('click');
    patch((p) => {
      if (method === 'standard') {
        return { ...p, abilityMethod: method, baseAbilities: { STR: 15, DEX: 14, CON: 13, INT: 12, WIS: 10, CHA: 8 } };
      }
      if (method === 'pointbuy') {
        return { ...p, abilityMethod: method, baseAbilities: { STR: 8, DEX: 8, CON: 8, INT: 8, WIS: 8, CHA: 8 } };
      }
      if (method === 'rolled') {
        const pools = Array.from({ length: 6 }, (_, i) => roll4d6Pool(`roll-${i + 1}`));
        const assign: Partial<Record<AbilityKey, string>> = {};
        const base = { ...p.baseAbilities };
        ABILITIES.forEach((ab, i) => {
          assign[ab] = pools[i]!.id;
          base[ab] = pools[i]!.total;
        });
        return { ...p, abilityMethod: method, rolledPools: pools, rolledAssign: assign, baseAbilities: base };
      }
      return { ...p, abilityMethod: method };
    });
  };

  const assignStandard = (ab: AbilityKey, val: number) => {
    sfx('click');
    patch((p) => {
      const next = { ...p.baseAbilities };
      const holder = ABILITIES.find((k) => k !== ab && next[k] === val);
      if (holder) next[holder] = next[ab];
      next[ab] = val;
      return { ...p, baseAbilities: next };
    });
  };

  const stepPointBuy = (ab: AbilityKey, delta: 1 | -1) => {
    const cur = draft.baseAbilities[ab];
    const target = cur + delta;
    if (target < 8 || target > 15) return;
    const nextCost = (POINT_BUY_COST[target] ?? 0) - (POINT_BUY_COST[cur] ?? 0);
    if (spent + nextCost > 27) return;
    sfx('click');
    patch((p) => ({ ...p, baseAbilities: { ...p.baseAbilities, [ab]: target } }));
  };

  const rerollAll4d6 = () => {
    sfx('die-bounce');
    patch((p) => {
      const pools = Array.from({ length: 6 }, (_, i) => roll4d6Pool(`roll-${Date.now()}-${i}`));
      const assign: Partial<Record<AbilityKey, string>> = {};
      const base = { ...p.baseAbilities };
      ABILITIES.forEach((ab, i) => {
        assign[ab] = pools[i]!.id;
        base[ab] = pools[i]!.total;
      });
      return { ...p, rolledPools: pools, rolledAssign: assign, baseAbilities: base };
    });
  };

  const assignRolled = (ab: AbilityKey, poolId: string) => {
    sfx('click');
    patch((p) => {
      const pool = p.rolledPools.find((x) => x.id === poolId);
      if (!pool) return p;
      const nextAssign = { ...p.rolledAssign };
      const prevOwner = ABILITIES.find((k) => k !== ab && nextAssign[k] === poolId);
      const myOldPoolId = nextAssign[ab];
      if (prevOwner && myOldPoolId) {
        nextAssign[prevOwner] = myOldPoolId;
      }
      nextAssign[ab] = poolId;
      const nextBase = { ...p.baseAbilities };
      for (const k of ABILITIES) {
        const pid = nextAssign[k];
        const found = p.rolledPools.find((x) => x.id === pid);
        if (found) nextBase[k] = found.total;
      }
      return { ...p, rolledAssign: nextAssign, baseAbilities: nextBase };
    });
  };

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 4 OF 8 · ABILITY SCORES</span>
        <h2>Generate &amp; Assign Ability Scores</h2>
        <p>Choose any official 5e generation method — your Origin and ASI/Feat bonuses are automatically added live below.</p>
      </header>

      <div className="cb-method-bar" role="tablist" aria-label="Ability score generation method">
        {([
          ['standard', 'Standard Array', '15, 14, 13, 12, 10, 8'],
          ['pointbuy', '27-Point Buy', 'Balanced custom budget'],
          ['rolled', 'Roll 4d6 Drop Lowest', 'Classic dice pools'],
          ['manual', 'Manual Entry', 'Direct 3–20 scores'],
        ] as const).map(([id, title, sub]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="cb-method-btn"
            aria-selected={draft.abilityMethod === id}
            onClick={() => setMethod(id)}
          >
            <b>{title}</b>
            <small>{sub}</small>
          </button>
        ))}
      </div>

      {draft.abilityMethod === 'pointbuy' && (
        <div className="cb-pb-meter" data-full={remaining === 0 || undefined}>
          <div className="cb-pb-meter__txt">
            <b>Point Buy Budget:</b> {spent} / 27 spent ({remaining} remaining)
          </div>
          <div className="cb-pb-meter__track">
            <i style={{ width: `${Math.min(100, Math.round((spent / 27) * 100))}%` }} />
          </div>
        </div>
      )}

      {draft.abilityMethod === 'rolled' && (
        <div className="cb-box">
          <div className="cb-box__head">
            <div>
              <h3>Rolled 4d6 (Drop Lowest) Dice Pools</h3>
              <small>Roll all 6 sets, then assign each pool to an ability score below.</small>
            </div>
            <button type="button" className="cb-btn cb-btn--primary" onClick={rerollAll4d6}>
              <Icon name="d20" size={14} />
              <span>Roll All 6 Sets (4d6kh3)</span>
            </button>
          </div>
          <div className="cb-rolls-row">
            {draft.rolledPools.map((pool, idx) => (
              <div key={pool.id} className="cb-roll-card">
                <small>Pool #{idx + 1}</small>
                <b>{pool.total}</b>
                <div className="cb-roll-dice">
                  {pool.dice.map((d, di) => (
                    <span key={di} data-dropped={di === pool.droppedIndex || undefined}>
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6-Ability Interactive Grid with Live Base + Origin + ASI = Total Breakdown */}
      <div className="cb-ab-grid">
        {ABILITIES.map((ab) => {
          const base = draft.baseAbilities[ab];
          const org = origin[ab];
          const aBonus = asi[ab];
          const total = finals[ab];
          const cost = POINT_BUY_COST[base] ?? 0;

          return (
            <div key={ab} className="cb-ab-card">
              <div className="cb-ab-card__head">
                <span className="cb-ab-card__key">{ab}</span>
                <b className="cb-ab-card__mod">{modStr(total)}</b>
              </div>

              <div className="cb-ab-card__ctrl">
                {draft.abilityMethod === 'standard' && (
                  <select
                    aria-label={`${ab} standard array score`}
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
                  <div className="cb-pb-step">
                    <button type="button" disabled={base <= 8} onClick={() => stepPointBuy(ab, -1)}>
                      −
                    </button>
                    <span>
                      <b>{base}</b>
                      <small>{cost} pts</small>
                    </span>
                    <button
                      type="button"
                      disabled={base >= 15 || spent + ((POINT_BUY_COST[base + 1] ?? 99) - cost) > 27}
                      onClick={() => stepPointBuy(ab, 1)}
                    >
                      +
                    </button>
                  </div>
                )}

                {draft.abilityMethod === 'rolled' && (
                  <select
                    aria-label={`${ab} rolled pool`}
                    value={draft.rolledAssign[ab] ?? ''}
                    onChange={(e) => assignRolled(ab, e.target.value)}
                  >
                    {draft.rolledPools.map((pool, i) => (
                      <option key={pool.id} value={pool.id}>
                        Pool #{i + 1}: {pool.total}
                      </option>
                    ))}
                  </select>
                )}

                {draft.abilityMethod === 'manual' && (
                  <input
                    type="number"
                    min={3}
                    max={20}
                    aria-label={`${ab} manual score`}
                    value={base}
                    onChange={(e) =>
                      patch((p) => ({
                        ...p,
                        baseAbilities: { ...p.baseAbilities, [ab]: Math.max(3, Math.min(20, Number(e.target.value) || 8)) },
                      }))
                    }
                  />
                )}
              </div>

              <dl className="cb-ab-card__math">
                <div>
                  <dt>Base</dt>
                  <dd>{base}</dd>
                </div>
                <div>
                  <dt>Origin</dt>
                  <dd>{org ? `+${org}` : '—'}</dd>
                </div>
                <div>
                  <dt>ASI</dt>
                  <dd>{aBonus ? `+${aBonus}` : '—'}</dd>
                </div>
                <div className="cb-ab-card__tot">
                  <dt>Total</dt>
                  <dd>{total}</dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>
    </div>
  );
}
