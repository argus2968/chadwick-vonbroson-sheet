/**
 * Freeform / Quick-Build Expert Character Builder ("the other one"):
 * Single-screen rapid multiclass sheet builder with:
 *   - Instant 1-Click Starter Preset Bar (6 multi-book showcase builds)
 *   - Fast Identity + Race + Background + Multiclass Stack (up to 4 classes Lv 1-20)
 *   - Direct Ability Score bar (Suggested / Standard Array / 27-Pt Buy / Roll 4d6)
 *   - Compact Skill chips, Fighting Style, Feats, Quick Gear Shop, Spells, and Custom Weapon
 *   - Instant "Forge & Enter Arena" CTA
 */
import { useState } from 'react';
import {
  BACKGROUND_CATALOG,
  CLASS_CATALOG,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  ICONIC_PRESETS,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  forgeCharacter,
  suggestedAbilitiesFor,
} from '../../model/catalog/expanded5e';
import {
  FIGHTING_STYLES,
  SHOP_CATALOG,
  classRuleFor,
  defaultPackChoicesFor,
  roll4d6Pool,
} from '../../model/catalog/builder5e';
import { SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, SkillKey } from '../../model/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { ClassCrestSvg } from '../arena/ClassCrests';
import { ABILITIES, ALIGNMENTS, STANDARD_ARRAY, computeFinalAbilities, type BuilderDraft } from './builderTypes';
import type { StepProps } from './GuidedStepsA';

function modStr(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function FreeformBuilder({
  draft,
  patch,
  onLaunch,
  onLoadPreset,
  onOpenImport,
}: StepProps & {
  onLaunch(): void;
  onLoadPreset(presetIndex: number): void;
  onOpenImport(): void;
}) {
  const [spellQuery, setSpellQuery] = useState('');
  const [gearQuery, setGearQuery] = useState('');
  const finals = computeFinalAbilities(draft);
  const totalLevel = draft.classes.reduce((s, c) => s + c.level, 0);

  const applySuggested = () => {
    sfx('click');
    const sug = suggestedAbilitiesFor(draft.classes[0]?.className || 'Fighter');
    patch((p) => ({ ...p, abilityMethod: 'manual', useTashaOrigin: false, baseAbilities: { ...sug } }));
  };

  const applyStandard = () => {
    sfx('click');
    const sug = suggestedAbilitiesFor(draft.classes[0]?.className || 'Fighter');
    const order = [...ABILITIES].sort((a, b) => sug[b] - sug[a]);
    const next = {} as Record<AbilityKey, number>;
    order.forEach((k, i) => {
      next[k] = STANDARD_ARRAY[i] ?? 10;
    });
    patch((p) => ({ ...p, abilityMethod: 'standard', baseAbilities: next }));
  };

  const roll4d6Quick = () => {
    sfx('die-bounce');
    const pools = Array.from({ length: 6 }, (_, i) => roll4d6Pool(`qf-${i}`));
    const next = {} as Record<AbilityKey, number>;
    ABILITIES.forEach((k, i) => {
      next[k] = pools[i]!.total;
    });
    patch((p) => ({ ...p, abilityMethod: 'manual', baseAbilities: next }));
  };

  const toggleSkill = (sk: SkillKey) => {
    sfx('click');
    patch((p) => {
      const cur = p.skillRanks[sk] ?? 0;
      return { ...p, skillRanks: { ...p.skillRanks, [sk]: cur === 0 ? 1 : cur === 1 ? 2 : 0 } };
    });
  };

  const toggleSpell = (id: string) => {
    sfx('click');
    patch((p) => ({
      ...p,
      spellIds: p.spellIds.includes(id) ? p.spellIds.filter((x) => x !== id) : [...p.spellIds, id],
    }));
  };

  const toggleFeat = (featId: string) => {
    sfx('click');
    patch((p) => {
      const exists = p.asiPicks.some((x) => x.kind === 'feat' && x.featId === featId);
      if (exists) {
        return { ...p, asiPicks: p.asiPicks.filter((x) => !(x.kind === 'feat' && x.featId === featId)) };
      }
      return { ...p, asiPicks: [...p.asiPicks, { kind: 'feat', bonuses: {}, featId }] };
    });
  };

  const selectedFeatIds = new Set(draft.asiPicks.filter((x) => x.kind === 'feat').map((x) => x.featId));

  const visibleSpells = EXPANDED_SPELLS.filter((sp) => {
    const q = spellQuery.trim().toLowerCase();
    return !q || sp.name.toLowerCase().includes(q) || sp.classes.some((c) => c.toLowerCase().includes(q));
  }).slice(0, 36);

  const visibleGear = SHOP_CATALOG.filter((it) => {
    const q = gearQuery.trim().toLowerCase();
    return !q || it.name.toLowerCase().includes(q) || it.category.includes(q);
  }).slice(0, 24);

  return (
    <div className="cb-freeform">
      <header className="cb-step__head">
        <span className="cb-eyebrow">FREEFORM / QUICK-BUILD WORKBENCH</span>
        <h2>Single-Screen Expert &amp; Multiclass Builder</h2>
        <p>Every lever on one fast sheet — spin up a Lv 1–20 multiclass hero in seconds, load a multi-book starter build, or import an existing sheet.</p>
      </header>

      {/* Instant Starter Builds + Import Ribbon */}
      <div className="cb-box">
        <div className="cb-box__head">
          <h3>Instant Multi-Book Starter Presets</h3>
          <button type="button" className="cb-btn" onClick={onOpenImport}>
            <Icon name="scroll" size={13} /> Import DDB / Foundry / JSON / MD
          </button>
        </div>
        <div className="cb-preset-strip">
          {ICONIC_PRESETS.map((preset, idx) => {
            const total = preset.spec.classes.reduce((s, c) => s + c.level, 0);
            const clsId = preset.spec.classes[0]?.className.toLowerCase() ?? 'fighter';
            return (
              <button
                key={preset.id}
                type="button"
                className="cb-preset-pill"
                onClick={() => onLoadPreset(idx)}
              >
                <ClassCrestSvg classId={clsId} size={30} />
                <span>
                  <b>{preset.spec.name}</b>
                  <small>
                    Lv {total} {preset.spec.classes.map((c) => c.subclass || c.className).join(' / ')}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Identity, Race & Background */}
      <div className="cb-box">
        <h3>1. Identity, Species &amp; Background</h3>
        <div className="cb-form-row cb-form-row--4">
          <label className="cb-field">
            <span>Name</span>
            <input
              type="text"
              placeholder="Hero Name"
              value={draft.name}
              onChange={(e) => patch((p) => ({ ...p, name: e.target.value }))}
            />
          </label>
          <label className="cb-field">
            <span>Species / Race (52+)</span>
            <select value={draft.raceId} onChange={(e) => patch((p) => ({ ...p, raceId: e.target.value }))}>
              {RACE_CATALOG.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.book})
                </option>
              ))}
              <option value="custom">Custom / Homebrew…</option>
            </select>
          </label>
          <label className="cb-field">
            <span>Background (34+)</span>
            <select value={draft.backgroundId} onChange={(e) => patch((p) => ({ ...p, backgroundId: e.target.value }))}>
              {BACKGROUND_CATALOG.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.book})
                </option>
              ))}
              <option value="custom">Custom / Homebrew…</option>
            </select>
          </label>
          <label className="cb-field">
            <span>Alignment</span>
            <select value={draft.alignment} onChange={(e) => patch((p) => ({ ...p, alignment: e.target.value }))}>
              {ALIGNMENTS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Multiclass & Level Stack */}
      <div className="cb-box">
        <div className="cb-box__head">
          <h3>2. Classes, Subclasses &amp; Levels (Total Lv {totalLevel} / 20)</h3>
          <div className="cb-inline-acts">
            <div className="cb-seg">
              <button
                type="button"
                aria-pressed={draft.hpMethod === 'average'}
                onClick={() => patch((p) => ({ ...p, hpMethod: 'average' }))}
              >
                Avg HP
              </button>
              <button
                type="button"
                aria-pressed={draft.hpMethod === 'max'}
                onClick={() => patch((p) => ({ ...p, hpMethod: 'max' }))}
              >
                Max HP
              </button>
            </div>
            <button
              type="button"
              className="cb-mini cb-mini--go"
              disabled={draft.classes.length >= 4 || totalLevel >= 20}
              onClick={() => {
                sfx('click');
                const taken = new Set(draft.classes.map((c) => c.className));
                const next = CLASS_CATALOG.find((c) => !taken.has(c.name))?.name ?? 'Rogue';
                patch((p) => ({ ...p, classes: [...p.classes, { className: next, subclass: '', level: 1 }] }));
              }}
            >
              + Multiclass
            </button>
          </div>
        </div>
        <div className="cb-mc-list">
          {draft.classes.map((sl, idx) => {
            const subs = SUBCLASS_CATALOG[sl.className] ?? [];
            return (
              <div key={`${sl.className}-${idx}`} className="cb-mc-row">
                <span className="cb-mc-badge">{idx === 0 ? 'START' : `MC ${idx + 1}`}</span>
                <select
                  value={sl.className}
                  onChange={(e) => {
                    const cn = e.target.value;
                    patch((p) => ({
                      ...p,
                      classes: p.classes.map((x, i) => (i === idx ? { ...x, className: cn, subclass: '' } : x)),
                      ...(idx === 0
                        ? { packChoices: defaultPackChoicesFor(cn), startingGoldBudget: classRuleFor(cn)?.startingGoldAvg ?? 100 }
                        : {}),
                    }));
                  }}
                >
                  {CLASS_CATALOG.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name} (d{c.hitDie})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  className="cb-lv-in"
                  min={1}
                  max={20}
                  value={sl.level}
                  onChange={(e) => {
                    const lv = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                    patch((p) => ({
                      ...p,
                      classes: p.classes.map((x, i) => (i === idx ? { ...x, level: lv } : x)),
                    }));
                  }}
                />
                <select
                  value={sl.subclass ?? ''}
                  onChange={(e) =>
                    patch((p) => ({
                      ...p,
                      classes: p.classes.map((x, i) => (i === idx ? { ...x, subclass: e.target.value } : x)),
                    }))
                  }
                >
                  <option value="">Subclass (optional)…</option>
                  {subs.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.book})
                    </option>
                  ))}
                </select>
                {draft.classes.length > 1 && (
                  <button
                    type="button"
                    className="cb-icon-rm"
                    onClick={() => patch((p) => ({ ...p, classes: p.classes.filter((_, i) => i !== idx) }))}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Ability Scores Fast Row */}
      <div className="cb-box">
        <div className="cb-box__head">
          <h3>3. Ability Scores</h3>
          <div className="cb-inline-acts">
            <button type="button" className="cb-mini" onClick={applySuggested}>
              Optimal
            </button>
            <button type="button" className="cb-mini" onClick={applyStandard}>
              Standard Array
            </button>
            <button type="button" className="cb-mini" onClick={roll4d6Quick}>
              <Icon name="d20" size={11} /> Roll 4d6
            </button>
          </div>
        </div>
        <div className="cb-ff-abilities">
          {ABILITIES.map((ab) => (
            <label key={ab} className="cb-ff-ab">
              <span>{ab}</span>
              <input
                type="number"
                min={3}
                max={20}
                value={draft.baseAbilities[ab]}
                onChange={(e) =>
                  patch((p) => ({
                    ...p,
                    abilityMethod: 'manual',
                    baseAbilities: { ...p.baseAbilities, [ab]: Math.max(3, Math.min(20, Number(e.target.value) || 8)) },
                  }))
                }
              />
              <b>
                {finals[ab]} ({modStr(finals[ab])})
              </b>
            </label>
          ))}
        </div>
      </div>

      {/* Skills, Fighting Styles & Feats */}
      <div className="cb-card-grid cb-card-grid--2">
        <div className="cb-box">
          <h3>4. Skills (Click: Prof → Expertise → Off)</h3>
          <div className="cb-chips">
            {SRD_SKILLS.map((sk) => {
              const rank = draft.skillRanks[sk.key] ?? 0;
              return (
                <button
                  key={sk.key}
                  type="button"
                  className="cb-chip"
                  aria-pressed={rank > 0}
                  data-exp={rank === 2 || undefined}
                  onClick={() => toggleSkill(sk.key)}
                >
                  {rank === 2 ? '★★ ' : rank === 1 ? '● ' : ''}
                  {sk.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="cb-box">
          <h3>5. Feats &amp; Fighting Styles</h3>
          <div className="cb-chips">
            {FIGHTING_STYLES.slice(0, 6).map((fs) => {
              const on = draft.fightingStyleIds.includes(fs.id);
              return (
                <button
                  key={fs.id}
                  type="button"
                  className="cb-chip"
                  aria-pressed={on}
                  onClick={() =>
                    patch((p) => ({
                      ...p,
                      fightingStyleIds: on ? p.fightingStyleIds.filter((x) => x !== fs.id) : [...p.fightingStyleIds, fs.id],
                    }))
                  }
                >
                  Style: {fs.name}
                </button>
              );
            })}
            {FEAT_CATALOG.slice(0, 14).map((f) => (
              <button
                key={f.id}
                type="button"
                className="cb-chip"
                aria-pressed={selectedFeatIds.has(f.id)}
                onClick={() => toggleFeat(f.id)}
              >
                {f.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Gear & Spells */}
      <div className="cb-card-grid cb-card-grid--2">
        <div className="cb-box">
          <div className="cb-box__head">
            <h3>6. Quick Gear &amp; Weapons ({draft.shopItemIds.length} added)</h3>
            <input
              type="search"
              className="cb-mini-search"
              placeholder="Filter gear…"
              value={gearQuery}
              onChange={(e) => setGearQuery(e.target.value)}
            />
          </div>
          <div className="cb-chips">
            {visibleGear.map((it) => {
              const count = draft.shopItemIds.filter((id) => id === it.id).length;
              return (
                <button
                  key={it.id}
                  type="button"
                  className="cb-chip"
                  aria-pressed={count > 0}
                  onClick={() => {
                    sfx('coin');
                    patch((p) => ({
                      ...p,
                      shopItemIds: count > 0 ? p.shopItemIds.filter((x) => x !== it.id) : [...p.shopItemIds, it.id],
                    }));
                  }}
                >
                  {it.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="cb-box">
          <div className="cb-box__head">
            <h3>7. Quick Spell Picks ({draft.spellIds.length} chosen)</h3>
            <input
              type="search"
              className="cb-mini-search"
              placeholder="Filter spells…"
              value={spellQuery}
              onChange={(e) => setSpellQuery(e.target.value)}
            />
          </div>
          <div className="cb-chips">
            {visibleSpells.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className="cb-chip"
                aria-pressed={draft.spellIds.includes(sp.id)}
                onClick={() => toggleSpell(sp.id)}
              >
                {sp.name} ({sp.level === 0 ? 'C' : `L${sp.level}`})
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="cb-review-launch">
        <button type="button" className="cb-btn cb-btn--launch" data-builder-launch="freeform" onClick={onLaunch}>
          <Icon name="sword" size={16} />
          <span>FORGE HERO &amp; ENTER ARENA</span>
        </button>
      </div>
    </div>
  );
}

// Re-export forge helper cleanly for preset spawning
export { forgeCharacter };
