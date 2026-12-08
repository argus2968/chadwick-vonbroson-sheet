/**
 * Guided Character Builder — Steps 5 to 8 (D&D Beyond Style):
 *   Step 5: Background, Description & Roleplay (34+ Official Backgrounds + Custom, Alignment, Faith,
 *           Appearance, Personality Traits, Ideals, Bonds, Flaws, Backstory & Randomize Inspiration)
 *   Step 6: Equipment & Gold (Official Class Starting Equipment Packs A/B OR Starting Gold + 55+ Item 5e Armorer Shop + Custom Weapon)
 *   Step 7: Spells & Spellbook (Class-filtered Cantrips & Spells with Known/Prepared guidance, School/Level filter & Custom Spells)
 *   Step 8: Review & Launch (Complete computed character dossier preview + Save & Enter Arena)
 */
import { useMemo, useState } from 'react';
import {
  BACKGROUND_CATALOG,
  EXPANDED_SPELLS,
  RACE_CATALOG,
  forgeCharacter,
  previewForgeMetrics,
} from '../../model/catalog/expanded5e';
import {
  RANDOM_BONDS,
  RANDOM_FLAWS,
  RANDOM_IDEALS,
  RANDOM_TRAITS,
  SHOP_CATALOG,
  STARTING_EQUIP_GROUPS,
  classRuleFor,
  pickRandom,
  resolvePackItemIds,
  type ShopCategory,
} from '../../model/catalog/builder5e';
import { derivedOf } from '../../export/derived';
import type { AbilityKey, DamageType } from '../../model/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { ClassCrestSvg } from '../arena/ClassCrests';
import {
  ABILITIES,
  ALIGNMENTS,
  computeFinalAbilities,
  computeGoldSpent,
  draftToForgeSpec,
  type BuilderDraft,
} from './builderTypes';
import type { StepProps } from './GuidedStepsA';

const DAMAGE_TYPES: readonly DamageType[] = [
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

// =============================================================================
// STEP 5: BACKGROUND, APPEARANCE & ROLEPLAY
// =============================================================================
export function StepBackgroundBio({ draft, patch }: StepProps) {
  const [query, setQuery] = useState('');

  const backgrounds = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BACKGROUND_CATALOG.filter((b) => {
      if (!q) return true;
      return b.name.toLowerCase().includes(q) || b.brief.toLowerCase().includes(q);
    });
  }, [query]);

  const rollRoleplay = () => {
    sfx('die-bounce');
    patch((p) => ({
      ...p,
      roleplay: {
        personality: pickRandom(RANDOM_TRAITS),
        ideals: pickRandom(RANDOM_IDEALS),
        bonds: pickRandom(RANDOM_BONDS),
        flaws: pickRandom(RANDOM_FLAWS),
      },
    }));
  };

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 5 OF 8 · BACKGROUND &amp; CHARACTER STORY</span>
        <h2>Background, Appearance &amp; Roleplay</h2>
        <p>Select one of 34+ official 5e backgrounds (automatically granting its skill proficiencies &amp; feature) and craft your hero’s voice, look, and history.</p>
      </header>

      <div className="cb-toolbar">
        <input
          type="search"
          className="cb-search"
          placeholder="Search backgrounds (e.g. Soldier, Criminal, Sage, Noble, Feylost, Urchin)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {draft.allowHomebrew && (
          <button
            type="button"
            className="cb-btn"
            aria-pressed={draft.backgroundId === 'custom'}
            onClick={() => {
              sfx('click');
              patch((p) => ({ ...p, backgroundId: 'custom' }));
            }}
          >
            + Custom Background
          </button>
        )}
      </div>

      {draft.backgroundId === 'custom' && (
        <div className="cb-box cb-box--accent">
          <label className="cb-field">
            <span>Custom Background Name</span>
            <input
              type="text"
              value={draft.customBackground}
              placeholder="e.g. Former Guild Alchemist, Skyship Corsair…"
              onChange={(e) => patch((p) => ({ ...p, customBackground: e.target.value }))}
            />
          </label>
        </div>
      )}

      <div className="cb-catalog-grid">
        {backgrounds.map((bg) => {
          const active = draft.backgroundId === bg.id;
          return (
            <button
              key={bg.id}
              type="button"
              className="cb-opt-card"
              data-active={active || undefined}
              onClick={() => {
                sfx('click');
                patch((p) => ({ ...p, backgroundId: bg.id }));
              }}
            >
              <div className="cb-opt-card__top">
                <b>{bg.name}</b>
                <span className="cb-book">{bg.book}</span>
              </div>
              <div className="cb-opt-card__tags">
                {bg.skills.map((s) => (
                  <span key={s}>{s.replace(/-/g, ' ')}</span>
                ))}
              </div>
              <p className="cb-opt-card__desc">{bg.brief}</p>
            </button>
          );
        })}
      </div>

      <div className="cb-card-grid cb-card-grid--2">
        <div className="cb-box">
          <h3>Alignment, Faith &amp; Physical Details</h3>
          <div className="cb-form-row">
            <label className="cb-field">
              <span>Alignment</span>
              <select
                value={draft.alignment}
                onChange={(e) => patch((p) => ({ ...p, alignment: e.target.value }))}
              >
                {ALIGNMENTS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="cb-field">
              <span>Faith / Deity / Patron</span>
              <input
                type="text"
                value={draft.faith}
                placeholder="e.g. Raven Queen, Mystra, None"
                onChange={(e) => patch((p) => ({ ...p, faith: e.target.value }))}
              />
            </label>
          </div>
          <div className="cb-form-row cb-form-row--3">
            <label className="cb-field">
              <span>Age</span>
              <input
                type="text"
                value={draft.details.age}
                onChange={(e) => patch((p) => ({ ...p, details: { ...p.details, age: e.target.value } }))}
              />
            </label>
            <label className="cb-field">
              <span>Height</span>
              <input
                type="text"
                value={draft.details.height}
                onChange={(e) => patch((p) => ({ ...p, details: { ...p.details, height: e.target.value } }))}
              />
            </label>
            <label className="cb-field">
              <span>Weight (lb)</span>
              <input
                type="number"
                min={20}
                max={900}
                value={draft.details.bodyWeightLb}
                onChange={(e) =>
                  patch((p) => ({
                    ...p,
                    details: { ...p.details, bodyWeightLb: Math.max(20, Number(e.target.value) || 150) },
                  }))
                }
              />
            </label>
            <label className="cb-field">
              <span>Eyes</span>
              <input
                type="text"
                value={draft.details.eyes}
                onChange={(e) => patch((p) => ({ ...p, details: { ...p.details, eyes: e.target.value } }))}
              />
            </label>
            <label className="cb-field">
              <span>Skin</span>
              <input
                type="text"
                value={draft.details.skin}
                onChange={(e) => patch((p) => ({ ...p, details: { ...p.details, skin: e.target.value } }))}
              />
            </label>
            <label className="cb-field">
              <span>Hair</span>
              <input
                type="text"
                value={draft.details.hair}
                onChange={(e) => patch((p) => ({ ...p, details: { ...p.details, hair: e.target.value } }))}
              />
            </label>
          </div>
        </div>

        <div className="cb-box">
          <div className="cb-box__head">
            <h3>Personality, Ideals, Bonds &amp; Flaws</h3>
            <button type="button" className="cb-mini" onClick={rollRoleplay}>
              <Icon name="d20" size={12} /> Roll Inspiration
            </button>
          </div>
          <label className="cb-field">
            <span>Personality Traits</span>
            <textarea
              rows={2}
              value={draft.roleplay.personality}
              placeholder="Mannerisms, habits, catchphrases…"
              onChange={(e) => patch((p) => ({ ...p, roleplay: { ...p.roleplay, personality: e.target.value } }))}
            />
          </label>
          <label className="cb-field">
            <span>Ideals</span>
            <textarea
              rows={2}
              value={draft.roleplay.ideals}
              placeholder="Core principles that guide you…"
              onChange={(e) => patch((p) => ({ ...p, roleplay: { ...p.roleplay, ideals: e.target.value } }))}
            />
          </label>
          <label className="cb-field">
            <span>Bonds</span>
            <textarea
              rows={2}
              value={draft.roleplay.bonds}
              placeholder="People, places, or vows that tie you to the world…"
              onChange={(e) => patch((p) => ({ ...p, roleplay: { ...p.roleplay, bonds: e.target.value } }))}
            />
          </label>
          <label className="cb-field">
            <span>Flaws</span>
            <textarea
              rows={2}
              value={draft.roleplay.flaws}
              placeholder="Vices, blind spots, or stubborn weaknesses…"
              onChange={(e) => patch((p) => ({ ...p, roleplay: { ...p.roleplay, flaws: e.target.value } }))}
            />
          </label>
        </div>
      </div>

      <div className="cb-box">
        <label className="cb-field">
          <span>Character Backstory</span>
          <textarea
            rows={4}
            value={draft.backstory}
            placeholder="Where did your hero come from, what called them to adventure, and what are they chasing now?"
            onChange={(e) => patch((p) => ({ ...p, backstory: e.target.value }))}
          />
        </label>
      </div>
    </div>
  );
}

// =============================================================================
// STEP 6: EQUIPMENT PACKS vs STARTING GOLD + 5e ARMORER SHOP
// =============================================================================
export function StepEquipment({ draft, patch }: StepProps) {
  const [cat, setCat] = useState<'all' | ShopCategory>('all');
  const [query, setQuery] = useState('');
  const primaryClass = draft.classes[0]?.className || 'Fighter';
  const rule = classRuleFor(primaryClass);
  const groups = STARTING_EQUIP_GROUPS[primaryClass] ?? STARTING_EQUIP_GROUPS.Fighter!;
  const packItemIds = resolvePackItemIds(primaryClass, draft.packChoices);
  const goldSpent = computeGoldSpent(draft.shopItemIds);
  const goldLeft = Math.round((draft.startingGoldBudget - goldSpent) * 10) / 10;

  const filteredShop = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHOP_CATALOG.filter((item) => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.brief.toLowerCase().includes(q);
    });
  }, [cat, query]);

  const rollStartingGold = () => {
    sfx('coin');
    const rolls = Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 4));
    const sum = rolls.reduce((a, b) => a + b, 0);
    const mult = primaryClass === 'Monk' ? 1 : 10;
    const avg = rule?.startingGoldAvg ?? 100;
    const total = primaryClass === 'Barbarian' || primaryClass === 'Druid' ? (rolls[0]! + rolls[1]!) * 10 : Math.max(avg / 2, sum * mult);
    patch((p) => ({ ...p, startingGoldBudget: Math.round(total) }));
  };

  const addShopItem = (id: string) => {
    sfx('coin');
    patch((p) => ({ ...p, shopItemIds: [...p.shopItemIds, id] }));
  };

  const removeShopItem = (idx: number) => {
    sfx('click');
    patch((p) => ({ ...p, shopItemIds: p.shopItemIds.filter((_, i) => i !== idx) }));
  };

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 6 OF 8 · STARTING EQUIPMENT &amp; ARMORY</span>
        <h2>Equip Your Champion</h2>
        <p>Take official {primaryClass} starting equipment packs with A/B choices, OR start with Gold and outfit yourself from the 55+ item 5e Armory &amp; Magic Shop.</p>
      </header>

      <div className="cb-method-bar" role="tablist" aria-label="Starting equipment method">
        <button
          type="button"
          role="tab"
          className="cb-method-btn"
          aria-selected={draft.equipmentMode === 'packs'}
          onClick={() => {
            sfx('click');
            patch((p) => ({ ...p, equipmentMode: 'packs' }));
          }}
        >
          <b>Class Starting Equipment Packs</b>
          <small>Official PHB A/B choices + 15 gp pouch (+ optional bonus shop items)</small>
        </button>
        <button
          type="button"
          role="tab"
          className="cb-method-btn"
          aria-selected={draft.equipmentMode === 'gold'}
          onClick={() => {
            sfx('click');
            patch((p) => ({ ...p, equipmentMode: 'gold' }));
          }}
        >
          <b>Starting Gold ({rule?.startingGoldFormula ?? '5d4 × 10 gp'})</b>
          <small>Buy exact weapons, armor, packs &amp; potions with your coin budget</small>
        </button>
      </div>

      {draft.equipmentMode === 'packs' ? (
        <div className="cb-box">
          <h3>{primaryClass} Starting Equipment Choices</h3>
          <div className="cb-pack-groups">
            {groups.map((g) => (
              <div key={g.id} className="cb-pack-group">
                <span className="cb-pack-label">{g.label}</span>
                <div className="cb-choice-grid">
                  {g.options.map((opt) => {
                    const active = (draft.packChoices[g.id] ?? g.options[0]?.id) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className="cb-choice-card"
                        data-active={active || undefined}
                        onClick={() => {
                          sfx('click');
                          patch((p) => ({ ...p, packChoices: { ...p.packChoices, [g.id]: opt.id } }));
                        }}
                      >
                        <b>{opt.label}</b>
                        <small>{opt.itemIds.length} item{opt.itemIds.length === 1 ? '' : 's'}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="cb-pack-summary">
            <b>Pack Loadout ({packItemIds.length} items):</b>{' '}
            {packItemIds.map((id) => SHOP_CATALOG.find((x) => x.id === id)?.name ?? id).join(' · ')}
          </div>
        </div>
      ) : (
        <div className="cb-gold-bar">
          <div>
            <b>Starting Coin Purse:</b>{' '}
            <span className="cb-gold-big">{goldLeft} gp remaining</span>
            <small> (Budget: {draft.startingGoldBudget} gp · Spent: {goldSpent} gp)</small>
          </div>
          <div className="cb-inline-acts">
            <input
              type="number"
              className="cb-gold-input"
              aria-label="Custom gold budget"
              min={0}
              max={100000}
              value={draft.startingGoldBudget}
              onChange={(e) => patch((p) => ({ ...p, startingGoldBudget: Math.max(0, Number(e.target.value) || 0) }))}
            />
            <button type="button" className="cb-btn" onClick={rollStartingGold}>
              <Icon name="coin" size={13} /> Roll {rule?.startingGoldFormula ?? 'Gold'}
            </button>
          </div>
        </div>
      )}

      {/* 5e Armorer & Magic Item Shop */}
      <div className="cb-box">
        <div className="cb-box__head">
          <div>
            <h3>
              5e Armorer &amp; Magic Shop{' '}
              <small>({draft.equipmentMode === 'packs' ? 'Optional bonus / campaign starting gear' : 'Buy your gear'})</small>
            </h3>
          </div>
          <div className="cb-chips">
            {([
              ['all', 'All'],
              ['weapon', 'Weapons'],
              ['armor', 'Armor'],
              ['pack', 'Packs'],
              ['potion', 'Potions'],
              ['gear', 'Gear'],
              ['magic', 'Magic'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="cb-chip"
                aria-pressed={cat === id}
                onClick={() => setCat(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <input
          type="search"
          className="cb-search"
          placeholder="Search weapons, armor, potions, Bag of Holding, Cloak of Protection…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {draft.shopItemIds.length > 0 && (
          <div className="cb-cart">
            <span className="cb-cart__title">Selected Gear ({draft.shopItemIds.length}):</span>
            <div className="cb-cart__pills">
              {draft.shopItemIds.map((id, idx) => {
                const it = SHOP_CATALOG.find((x) => x.id === id);
                return (
                  <button
                    key={`${id}-${idx}`}
                    type="button"
                    className="cb-cart__pill"
                    title="Click to remove"
                    onClick={() => removeShopItem(idx)}
                  >
                    {it?.name ?? id} ({it?.costGp ?? 0} gp) ×
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="cb-shop-grid">
          {filteredShop.map((item) => (
            <div key={item.id} className="cb-shop-row" data-rarity={item.rarity}>
              <div className="cb-shop-row__info">
                <b>
                  {item.name}
                  {item.rarity !== 'mundane' && <em className="cb-rarity">{item.rarity}</em>}
                </b>
                <small>{item.brief}</small>
              </div>
              <div className="cb-shop-row__meta">
                <span>{item.costGp} gp</span>
                <small>{item.weight} lb</small>
              </div>
              <button type="button" className="cb-mini cb-mini--go" onClick={() => addShopItem(item.id)}>
                + Add
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Custom Signature Weapon */}
      {draft.allowHomebrew && (
        <div className="cb-box">
          <div className="cb-box__head">
            <div>
              <h3>Custom Signature / Homebrew Weapon</h3>
              <small>Forge a bespoke weapon (e.g. Sunfire Halberd, Shadowsteel Katana) that immediately appears as an Arena attack card.</small>
            </div>
            <button
              type="button"
              role="switch"
              className="st-switch"
              aria-checked={draft.customWeaponOn}
              onClick={() => patch((p) => ({ ...p, customWeaponOn: !p.customWeaponOn }))}
            >
              <i />
            </button>
          </div>
          {draft.customWeaponOn && (
            <div className="cb-form-row">
              <label className="cb-field">
                <span>Weapon Name</span>
                <input
                  type="text"
                  placeholder="e.g. Frostbrand Katana"
                  value={draft.customWeaponName}
                  onChange={(e) => patch((p) => ({ ...p, customWeaponName: e.target.value }))}
                />
              </label>
              <label className="cb-field">
                <span>Damage Dice</span>
                <input
                  type="text"
                  placeholder="1d8 + 1d6"
                  value={draft.customWeaponDmg}
                  onChange={(e) => patch((p) => ({ ...p, customWeaponDmg: e.target.value }))}
                />
              </label>
              <label className="cb-field">
                <span>Damage Type</span>
                <select
                  value={draft.customWeaponType}
                  onChange={(e) => patch((p) => ({ ...p, customWeaponType: e.target.value as DamageType }))}
                >
                  {DAMAGE_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
              </label>
              <label className="cb-field">
                <span>Attack Ability</span>
                <select
                  value={draft.customWeaponStat}
                  onChange={(e) => patch((p) => ({ ...p, customWeaponStat: e.target.value as AbilityKey | 'finesse' }))}
                >
                  <option value="finesse">Finesse (STR/DEX)</option>
                  {ABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// STEP 7: SPELLS & SPELLBOOK
// =============================================================================
export function StepSpells({ draft, patch }: StepProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | number>('all');
  const [classOnly, setClassOnly] = useState(true);
  const [query, setQuery] = useState('');
  const [customName, setCustomName] = useState('');
  const [customLv, setCustomLv] = useState(1);
  const [customBrief, setCustomBrief] = useState('');

  const spec = useMemo(() => draftToForgeSpec(draft), [draft]);
  const metrics = useMemo(() => previewForgeMetrics(spec), [spec]);
  const classNames = useMemo(() => new Set(draft.classes.map((c) => c.className)), [draft.classes]);
  const maxSlotLv = Math.max(0, ...Object.keys(metrics.slots).map(Number), metrics.pact?.level ?? 0);
  const finalAbilities = computeFinalAbilities(draft);

  // Compute recommended cantrip & prepared counts across caster classes
  const spellGuides = draft.classes
    .map((sl) => {
      const rule = classRuleFor(sl.className);
      if (!rule) return null;
      const cantrips = rule.cantripCount ? rule.cantripCount(sl.level) : 0;
      const castStat = rule.primaryStats[0] ?? 'INT';
      const mod = Math.floor((finalAbilities[castStat] - 10) / 2);
      const prep = rule.spellsPreparedGuide ? rule.spellsPreparedGuide(sl.level, mod) : null;
      if (cantrips === 0 && (!prep || prep.count === 0)) return null;
      return { className: sl.className, cantrips, prep };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  const visibleSpells = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXPANDED_SPELLS.filter((sp) => {
      if (classOnly && spellGuides.length > 0 && !sp.classes.some((c) => classNames.has(c))) return false;
      if (levelFilter !== 'all' && sp.level !== levelFilter) return false;
      if (!q) return true;
      return sp.name.toLowerCase().includes(q) || sp.brief.toLowerCase().includes(q) || sp.school.includes(q);
    });
  }, [classOnly, spellGuides.length, classNames, levelFilter, query]);

  const toggleSpell = (id: string) => {
    sfx('click');
    patch((p) => ({
      ...p,
      spellIds: p.spellIds.includes(id) ? p.spellIds.filter((x) => x !== id) : [...p.spellIds, id],
    }));
  };

  const addCustomSpell = () => {
    if (!customName.trim()) return;
    sfx('mod-tick');
    patch((p) => ({
      ...p,
      customSpells: [...p.customSpells, { name: customName.trim(), level: customLv, brief: customBrief.trim() }],
    }));
    setCustomName('');
    setCustomBrief('');
  };

  const cantripsPicked = draft.spellIds.filter((id) => EXPANDED_SPELLS.find((s) => s.id === id)?.level === 0).length;
  const leveledPicked = draft.spellIds.length - cantripsPicked;

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 7 OF 8 · GRIMOIRE &amp; SPELLCASTING</span>
        <h2>Choose Cantrips &amp; Spells</h2>
        <p>
          {spellGuides.length > 0
            ? `Your build unlocks spell slots up to Level ${maxSlotLv}. Pick spells below (or leave empty to auto-fill optimal class spells on launch).`
            : 'Your current classes are non-casters, but you can still add racial, feat, or homebrew spells here.'}
        </p>
      </header>

      {spellGuides.length > 0 && (
        <div className="cb-spell-guides">
          {spellGuides.map((g) => (
            <div key={g.className} className="cb-spell-guide">
              <b>{g.className}</b>
              {g.cantrips > 0 && <span>Cantrips: {cantripsPicked} / {g.cantrips}</span>}
              {g.prep && g.prep.count > 0 && (
                <span>
                  {g.prep.label}: {leveledPicked} / {g.prep.count}
                </span>
              )}
            </div>
          ))}
          {Object.entries(metrics.slots).map(([lv, count]) => (
            <div key={lv} className="cb-spell-guide cb-spell-guide--slot">
              <b>Lv {lv} Slots</b>
              <span>{count}</span>
            </div>
          ))}
          {metrics.pact && (
            <div className="cb-spell-guide cb-spell-guide--slot">
              <b>Pact Magic</b>
              <span>
                {metrics.pact.slots} × Lv {metrics.pact.level} (Short Rest)
              </span>
            </div>
          )}
        </div>
      )}

      <div className="cb-toolbar">
        <input
          type="search"
          className="cb-search"
          placeholder="Search spells (e.g. Shield, Fireball, Eldritch Blast, Healing Word, Misty Step)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className="cb-btn"
          aria-pressed={classOnly}
          onClick={() => setClassOnly((v) => !v)}
        >
          {classOnly ? 'My Class Lists' : 'All 5e Spells'}
        </button>
      </div>

      <div className="cb-chips">
        <button type="button" className="cb-chip" aria-pressed={levelFilter === 'all'} onClick={() => setLevelFilter('all')}>
          All Levels
        </button>
        {[0, 1, 2, 3, 4, 5].map((lv) => (
          <button
            key={lv}
            type="button"
            className="cb-chip"
            aria-pressed={levelFilter === lv}
            onClick={() => setLevelFilter(lv)}
          >
            {lv === 0 ? 'Cantrips' : `Level ${lv}`}
          </button>
        ))}
      </div>

      <div className="cb-catalog-grid">
        {visibleSpells.map((sp) => {
          const on = draft.spellIds.includes(sp.id);
          const locked = sp.level > 0 && maxSlotLv > 0 && sp.level > maxSlotLv;
          return (
            <button
              key={sp.id}
              type="button"
              className="cb-opt-card"
              data-active={on || undefined}
              data-locked={locked || undefined}
              onClick={() => toggleSpell(sp.id)}
            >
              <div className="cb-opt-card__top">
                <b>{sp.name}</b>
                <span className="cb-book">
                  {sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`} · {sp.book}
                </span>
              </div>
              <div className="cb-opt-card__tags">
                <span>{sp.school}</span>
                <span>{sp.castingTime}</span>
                {sp.concentration && <span>Conc</span>}
                {sp.attack && <span>Combat Card</span>}
              </div>
              <p className="cb-opt-card__desc">{sp.brief}</p>
            </button>
          );
        })}
      </div>

      {draft.allowHomebrew && (
        <div className="cb-box">
          <h3>Add Custom / Homebrew Spell</h3>
          <div className="cb-form-row">
            <label className="cb-field">
              <span>Spell Name</span>
              <input
                type="text"
                value={customName}
                placeholder="e.g. Chronal Lance"
                onChange={(e) => setCustomName(e.target.value)}
              />
            </label>
            <label className="cb-field">
              <span>Level (0 = Cantrip)</span>
              <input
                type="number"
                min={0}
                max={9}
                value={customLv}
                onChange={(e) => setCustomLv(Math.max(0, Math.min(9, Number(e.target.value) || 0)))}
              />
            </label>
            <label className="cb-field">
              <span>Summary</span>
              <input
                type="text"
                value={customBrief}
                placeholder="1 action · 60 ft · 3d8 force…"
                onChange={(e) => setCustomBrief(e.target.value)}
              />
            </label>
            <button type="button" className="cb-btn cb-btn--primary" onClick={addCustomSpell}>
              + Add Spell
            </button>
          </div>
          {draft.customSpells.length > 0 && (
            <div className="cb-cart__pills">
              {draft.customSpells.map((cs, i) => (
                <button
                  key={`${cs.name}-${i}`}
                  type="button"
                  className="cb-cart__pill"
                  onClick={() => patch((p) => ({ ...p, customSpells: p.customSpells.filter((_, idx) => idx !== i) }))}
                >
                  {cs.name} (Lv {cs.level}) ×
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// STEP 8: FINAL REVIEW & LAUNCH DOSSIER
// =============================================================================
export function StepReview({
  draft,
  onLaunch,
  onSaveAndCreateAnother,
}: {
  draft: BuilderDraft;
  onLaunch(): void;
  onSaveAndCreateAnother(): void;
}) {
  const previewChar = useMemo(() => forgeCharacter(draftToForgeSpec(draft)), [draft]);
  const derived = useMemo(() => derivedOf(previewChar), [previewChar]);
  const race = RACE_CATALOG.find((r) => r.id === draft.raceId);
  const bg = BACKGROUND_CATALOG.find((b) => b.id === draft.backgroundId);

  return (
    <div className="cb-step">
      <header className="cb-step__head">
        <span className="cb-eyebrow">STEP 8 OF 8 · FINAL CHARACTER DOSSIER</span>
        <h2>Review &amp; Launch Into The Arena</h2>
        <p>Verify every computed 5e stat, attack card, spell slot, and item before forging your hero into your permanent Roster.</p>
      </header>

      <div className="cb-review-hero">
        <div className="cb-review-hero__ava">
          {draft.portrait ? (
            <img src={draft.portrait} alt={previewChar.identity.name} />
          ) : (
            <ClassCrestSvg classId={previewChar.classes?.[0]?.id ?? 'fighter'} size={84} />
          )}
        </div>
        <div className="cb-review-hero__meta">
          <h3>{previewChar.identity.name}</h3>
          <p className="cb-review-hero__cls">
            Lv {previewChar.level} {previewChar.identity.classLabel}
          </p>
          <p className="cb-review-hero__sub">
            {previewChar.identity.race} ({race?.book ?? 'Custom'}) · {previewChar.identity.background} ({bg?.book ?? 'Custom'}) ·{' '}
            {previewChar.identity.alignment}
          </p>
        </div>
        <div className="cb-review-hero__kpis">
          <div>
            <small>MAX HP</small>
            <b>{derived.hp.max}</b>
          </div>
          <div>
            <small>AC</small>
            <b>{derived.ac.total.total}</b>
          </div>
          <div>
            <small>INIT</small>
            <b>{derived.initiative.bonus.total >= 0 ? `+${derived.initiative.bonus.total}` : derived.initiative.bonus.total}</b>
          </div>
          <div>
            <small>PROF</small>
            <b>+{derived.proficiencyBonus}</b>
          </div>
          <div>
            <small>SPEED</small>
            <b>{(previewChar.settings.manual.walkSpeed ?? race?.walkSpeed ?? 30) + (previewChar.settings.manual.speedBonus ?? 0)} ft</b>
          </div>
        </div>
      </div>

      <div className="cb-review-abilities">
        {ABILITIES.map((ab) => (
          <div key={ab} className="cb-review-ab">
            <small>{ab}</small>
            <b>{previewChar.abilities[ab]}</b>
            <span>{modStr(previewChar.abilities[ab])}</span>
            <em>Save {previewChar.proficiencies.saves.includes(ab) ? '●' : '○'}</em>
          </div>
        ))}
      </div>

      <div className="cb-card-grid cb-card-grid--3">
        <div className="cb-box">
          <h3>Combat Attacks ({previewChar.attacks.length})</h3>
          <ul className="cb-review-list">
            {previewChar.attacks.map((a) => (
              <li key={a.id}>
                <b>{a.name}</b>
                <small>{a.note || a.kind}</small>
              </li>
            ))}
          </ul>
        </div>

        <div className="cb-box">
          <h3>Equipment &amp; Purse ({previewChar.items.length})</h3>
          <ul className="cb-review-list">
            {previewChar.items.slice(0, 10).map((i) => (
              <li key={i.id}>
                <b>
                  {i.qty > 1 ? `${i.qty}× ` : ''}
                  {i.name}
                </b>
                <small>{i.kind}</small>
              </li>
            ))}
            {previewChar.items.length > 10 && <li>+ {previewChar.items.length - 10} more items</li>}
          </ul>
        </div>

        <div className="cb-box">
          <h3>Features &amp; Spells</h3>
          <ul className="cb-review-list">
            {previewChar.features.slice(0, 6).map((f) => (
              <li key={f.id}>
                <b>{f.name}</b>
                <small>{f.source.label}</small>
              </li>
            ))}
            {previewChar.spells.length > 0 && (
              <li>
                <b>{previewChar.spells.length} Spells Ready</b>
                <small>{previewChar.spells.slice(0, 4).map((s) => s.name).join(', ')}</small>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="cb-review-launch">
        <button type="button" className="cb-btn cb-btn--launch" data-builder-launch="arena" onClick={onLaunch}>
          <Icon name="sword" size={16} />
          <span>FORGE HERO &amp; ENTER ARENA</span>
        </button>
        <button type="button" className="cb-btn" onClick={onSaveAndCreateAnother}>
          <Icon name="plus" size={14} />
          <span>Save to Roster &amp; Create Another</span>
        </button>
      </div>
    </div>
  );
}
