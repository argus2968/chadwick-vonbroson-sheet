/**
 * HeroesVaultModal: First-Class AAA Multi-Character Vault, 2014–2023 Multi-Book Multiclass Forge,
 * and Universal Character Importer (Native JSON, Portable HTML, D&D Beyond JSON, Foundry VTT dnd5e,
 * and Markdown / Plain-Text Character Sheets).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BACKGROUND_CATALOG,
  CLASS_CATALOG,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  ICONIC_PRESETS,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  forgeCharacter,
  previewForgeMetrics,
  suggestedAbilitiesFor,
  type ForgeClassSlice,
  type ForgeSpec,
} from '../../model/catalog/expanded5e';
import { SRD_ABILITIES, SRD_SKILLS } from '../../model/catalog/srd5e';
import type { AbilityKey, DamageType, ProfRank, SkillKey } from '../../model/types';
import { downloadCharacterJson, downloadText } from '../../export/files';
import { parseAnyCharacterFile, parseCharacterText, type UniversalImportResult } from '../../export/importers';
import { derivedOf } from '../../export/derived';
import { useRoster } from '../../store/roster';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { sfx } from '../seams/sound';
import { shrink } from '../view/images';
import { usePlay } from '../view/PlayContext';
import { playAdapter } from '../view/adapter';
import { NO_TARGET } from '../view/adapter/ui';
import { useTable } from '../table/store';
import { ClassCrestSvg } from './ClassCrests';
import { defaultPortraitFor } from './defaultPortraits';
import { ModalSculptOverlay } from './SculptedFrames';
import { useModals, type HeroesTab } from './modals';
import { useGameNav } from './navigation';

const ABILITIES: readonly AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const ALIGNMENTS = [
  'Lawful Good',
  'Neutral Good',
  'Chaotic Good',
  'Lawful Neutral',
  'True Neutral',
  'Chaotic Neutral',
  'Lawful Evil',
  'Neutral Evil',
  'Chaotic Evil',
];
const DAMAGE_OPTIONS: DamageType[] = [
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

function monogramOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'H';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

function roll4d6DropLowest(): number {
  const dice = [1, 2, 3, 4].map(() => 1 + Math.floor(Math.random() * 6));
  dice.sort((a, b) => a - b);
  return dice[1]! + dice[2]! + dice[3]!;
}

/** Resets transient combat table state cleanly when switching, forging, or importing a hero. */
export function resetArenaTable(dismissRoll: () => void): void {
  const t = useTable.getState();
  t.clearStage();
  t.resetFoes();
  t.setIncoming({ roll: '', damage: '' });
  t.setRider(null);
  t.setTurnFlavor('');
  playAdapter().ui.setState({
    lastRoll: null,
    lastAttack: null,
    engineRoll: null,
    engineSpec: null,
    engineDamage: null,
    dmLines: [],
    turnLog: [],
    turnChain: null,
    phase: 'mine',
    target: { ...NO_TARGET },
    verdicts: {},
    copiedSeq: null,
    copiedText: null,
    ended: null,
    refusal: null,
    warnings: [],
  });
  dismissRoll();
}

// =============================================================================
// TAB 1: HERO ROSTER GALLERY & INSTANT MULTI-BOOK PRESETS
// =============================================================================
function VaultTab({ onDone }: { onDone(): void }) {
  const { act } = usePlay();
  const entries = useRoster((s) => s.entries);
  const activeId = useRoster((s) => s.activeId);
  const hydrate = useRoster((s) => s.hydrate);
  const syncActive = useRoster((s) => s.syncActive);
  const switchTo = useRoster((s) => s.switchTo);
  const addCharacterAndSwitch = useRoster((s) => s.addCharacterAndSwitch);
  const duplicateAndSwitch = useRoster((s) => s.duplicateAndSwitch);
  const updatePortrait = useRoster((s) => s.updatePortrait);
  const exportRosterBundle = useRoster((s) => s.exportRosterBundle);
  const importRosterBundle = useRoster((s) => s.importRosterBundle);
  const remove = useRoster((s) => s.remove);
  const setTab = useModals((s) => s.setHeroesTab);

  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [vaultNote, setVaultNote] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (entries.length === 0) hydrate();
    else syncActive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePortraitUpload = async (id: string, file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await shrink(file, 640);
      updatePortrait(id, dataUrl);
      sfx('click');
      setVaultNote({ tone: 'ok', text: 'Portrait updated and saved to Hero Vault.' });
    } catch {
      setVaultNote({ tone: 'bad', text: 'Could not read image file.' });
    }
  };

  const handleBackupVault = () => {
    sfx('scroll');
    const json = exportRosterBundle();
    downloadText(`Hero_Vault_Backup_${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json');
    setVaultNote({ tone: 'ok', text: `Exported ${entries.length} hero(es) to Hero Vault backup JSON.` });
  };

  const handleRestoreVault = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = importRosterBundle(text);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
      if (!res.ok) {
        setVaultNote({ tone: 'bad', text: res.error });
        return;
      }
      sfx('coin');
      setVaultNote({
        tone: 'ok',
        text: `Restored ${res.added} hero(es) into Vault${res.skipped > 0 ? ` (${res.skipped} duplicate/skipped)` : ''}.`,
      });
    } catch {
      setVaultNote({ tone: 'bad', text: 'Could not read backup file.' });
    }
  };

  return (
    <div className="hv-vault">
      <div className="hv-bar">
        <div className="hv-bar__lead">
          <span className="hv-eyebrow">Saved Roster</span>
          <p className="hv-bar__sub">
            Switch heroes instantaneously — every character’s HP, spell slots, inventory, journal, and portrait stay safely preserved.
          </p>
        </div>
        <div className="hv-bar__actions">
          <button
            type="button"
            className="hv-btn hv-btn--primary"
            onClick={() => {
              sfx('click');
              onDone();
              useGameNav.getState().goBuilder('guided');
            }}
          >
            <Icon name="spark" size={13} />
            <span>Guided 8-Step Builder</span>
          </button>
          <button
            type="button"
            className="hv-btn"
            onClick={() => {
              sfx('click');
              setTab('forge');
            }}
          >
            <Icon name="bolt" size={13} />
            <span>Quick Forge</span>
          </button>
          <button
            type="button"
            className="hv-btn"
            onClick={() => {
              sfx('click');
              setTab('import');
            }}
          >
            <Icon name="scroll" size={13} />
            <span>Upload / Import</span>
          </button>
        </div>
      </div>

      {vaultNote && (
        <div className="hv-banner" data-tone={vaultNote.tone} role="status">
          <span>{vaultNote.text}</span>
          <button type="button" className="hv-banner__x" onClick={() => setVaultNote(null)} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}

      <div className="hv-grid">
        {entries.map((entry) => {
          const isActive = entry.id === activeId;
          const ch = entry.character;
          const d = derivedOf(ch);
          const kept = ch.identity.portrait;
          const portrait = kept && kept.startsWith('data:image/') ? kept : defaultPortraitFor(ch.identity.name);
          const primaryClassId = ch.classes?.[0]?.id ?? 'fighter';
          const isConfirming = confirmRemoveId === entry.id;

          return (
            <article key={entry.id} className="hv-card" data-active={isActive || undefined}>
              <div className="hv-card__top">
                <div className="hv-card__portrait">
                  {portrait ? (
                    <img src={portrait} alt={ch.identity.name} className="hv-card__img" />
                  ) : (
                    <ClassCrestSvg classId={primaryClassId} monogram={monogramOf(ch.identity.name)} size={78} />
                  )}
                  <label className="hv-card__cam" title="Upload portrait image">
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        void handlePortraitUpload(entry.id, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <Icon name="image" size={12} />
                  </label>
                </div>

                <div className="hv-card__meta">
                  <div className="hv-card__title-row">
                    <h3>{ch.identity.name}</h3>
                    {isActive && <span className="hv-badge hv-badge--active">ACTIVE</span>}
                  </div>
                  <p className="hv-card__class">{entry.summary}</p>
                  <p className="hv-card__heritage">
                    {ch.identity.race} · {ch.identity.background}
                  </p>
                  <div className="hv-card__stats">
                    <span className="hv-stat">
                      <small>HP</small>
                      <b>
                        {ch.vitals.hp}/{d.hp.max}
                      </b>
                    </span>
                    <span className="hv-stat">
                      <small>AC</small>
                      <b>{d.ac.total.total}</b>
                    </span>
                    <span className="hv-stat">
                      <small>PB</small>
                      <b>+{d.proficiencyBonus}</b>
                    </span>
                    <span className="hv-stat">
                      <small>INIT</small>
                      <b>{d.initiative.bonus.total >= 0 ? `+${d.initiative.bonus.total}` : d.initiative.bonus.total}</b>
                    </span>
                  </div>
                </div>
              </div>

              <footer className="hv-card__foot">
                <button
                  type="button"
                  className={isActive ? 'hv-btn hv-btn--active' : 'hv-btn hv-btn--primary'}
                  onClick={() => {
                    sfx('click');
                    if (!isActive) {
                      switchTo(entry.id);
                      resetArenaTable(act.dismissRoll);
                    }
                    onDone();
                    useGameNav.getState().goArena();
                  }}
                >
                  {isActive ? 'Enter Arena' : 'Play Hero'}
                </button>
                <div className="hv-card__tools">
                  <button
                    type="button"
                    className="hv-iconbtn"
                    title="Clone hero into a new slot"
                    onClick={() => {
                      sfx('click');
                      duplicateAndSwitch(entry.id);
                      resetArenaTable(act.dismissRoll);
                      setVaultNote({ tone: 'ok', text: `Cloned ${ch.identity.name} into a new Vault slot.` });
                    }}
                  >
                    <Icon name="copy" size={13} />
                    <span>Clone</span>
                  </button>
                  <button
                    type="button"
                    className="hv-iconbtn"
                    title="Export single hero JSON"
                    onClick={() => {
                      sfx('scroll');
                      downloadCharacterJson(ch);
                    }}
                  >
                    <Icon name="scroll" size={13} />
                    <span>JSON</span>
                  </button>
                  {entries.length > 1 && (
                    <button
                      type="button"
                      className="hv-iconbtn hv-iconbtn--danger"
                      title={isConfirming ? 'Click again to delete permanently' : 'Delete hero from Vault'}
                      onClick={() => {
                        if (!isConfirming) {
                          setConfirmRemoveId(entry.id);
                          return;
                        }
                        sfx('click');
                        setConfirmRemoveId(null);
                        remove(entry.id);
                        resetArenaTable(act.dismissRoll);
                      }}
                    >
                      <span>{isConfirming ? 'Confirm?' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              </footer>
            </article>
          );
        })}
      </div>

      {/* Multi-Book Showcase Presets */}
      <section className="hv-section">
        <header className="hv-section__head">
          <div>
            <span className="hv-eyebrow">2014–2023 Multi-Book Starter Builds</span>
            <h4>Add a Prebuilt Character to Your Roster (Current Heroes Stay Saved)</h4>
          </div>
        </header>
        <div className="hv-presets">
          {ICONIC_PRESETS.map((preset) => {
            const pClassId = preset.spec.classes[0]?.className.toLowerCase() ?? 'fighter';
            const totalLv = preset.spec.classes.reduce((s, c) => s + c.level, 0);
            return (
              <button
                key={preset.id}
                type="button"
                className="hv-preset"
                onClick={() => {
                  sfx('coin');
                  const built = forgeCharacter(preset.spec);
                  addCharacterAndSwitch(built, { logNote: `Added preset ${built.identity.name} to Hero Vault.` });
                  resetArenaTable(act.dismissRoll);
                  onDone();
                }}
              >
                <span className="hv-preset__crest">
                  <ClassCrestSvg classId={pClassId} size={46} />
                </span>
                <span className="hv-preset__body">
                  <span className="hv-preset__row">
                    <b>{preset.spec.name}</b>
                    <em>Lv {totalLv}</em>
                  </span>
                  <small className="hv-preset__cls">
                    {preset.spec.classes.map((c) => `${c.subclass || c.className} ${c.level}`).join(' / ')}
                  </small>
                  <small className="hv-preset__tag">{preset.tagline}</small>
                  <span className="hv-preset__books">{preset.books}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Vault Backup & Restore Footer */}
      <section className="hv-backup">
        <div>
          <b>Full Hero Vault Backup</b>
          <small>Save or restore every character in your Roster ({entries.length} saved) in one portable JSON bundle.</small>
        </div>
        <div className="hv-backup__acts">
          <button type="button" className="hv-btn" onClick={handleBackupVault}>
            Backup Vault (.json)
          </button>
          <label className="hv-btn">
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => void handleRestoreVault(e.target.files?.[0])}
            />
            Restore Vault Backup
          </label>
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// TAB 2: MULTI-BOOK 2014–2023 MULTICLASS CHARACTER FORGE
// =============================================================================
type AbilityMethod = 'standard' | 'pointbuy' | 'rolled' | 'manual';

function ForgeTab({ onDone }: { onDone(): void }) {
  const { act } = usePlay();
  const addCharacterAndSwitch = useRoster((s) => s.addCharacterAndSwitch);

  const [name, setName] = useState('');
  const [player, setPlayer] = useState('');
  const [alignment, setAlignment] = useState('Neutral Good');
  const [portrait, setPortrait] = useState<string | null>(null);

  const [raceId, setRaceId] = useState('high-elf');
  const [customRace, setCustomRace] = useState('');
  const [bgId, setBgId] = useState('sage');
  const [customBg, setCustomBg] = useState('');
  const [walkSpeedOverride, setWalkSpeedOverride] = useState('');
  const [darkvisionOverride, setDarkvisionOverride] = useState('');

  const [classes, setClasses] = useState<(ForgeClassSlice & { customClass?: string; customSub?: string })[]>([
    { className: 'Wizard', subclass: 'Bladesinging', level: 5 },
  ]);
  const [hpMethod, setHpMethod] = useState<'average' | 'max'>('average');

  const [abMethod, setAbMethod] = useState<AbilityMethod>('standard');
  const [baseAbilities, setBaseAbilities] = useState<Record<AbilityKey, number>>({
    STR: 8,
    DEX: 14,
    CON: 13,
    INT: 15,
    WIS: 12,
    CHA: 10,
  });
  const [bonusPlus2, setBonusPlus2] = useState<AbilityKey>('INT');
  const [bonusPlus1, setBonusPlus1] = useState<AbilityKey>('DEX');
  const [rolledPool, setRolledPool] = useState<number[]>([]);

  const [skillRanks, setSkillRanks] = useState<Partial<Record<SkillKey, ProfRank>>>({
    arcana: 1,
    investigation: 1,
    perception: 1,
    stealth: 1,
  });

  const [featIds, setFeatIds] = useState<string[]>(['war-caster']);
  const [featQuery, setFeatQuery] = useState('');
  const [customFeats, setCustomFeats] = useState<string[]>([]);
  const [customFeatDraft, setCustomFeatDraft] = useState('');

  const [spellIds, setSpellIds] = useState<string[]>(['booming-blade', 'shield', 'silvery-barbs', 'misty-step', 'counterspell']);
  const [spellQuery, setSpellQuery] = useState('');
  const [customSpells, setCustomSpells] = useState<{ name: string; level: number; brief?: string }[]>([]);
  const [customSpellName, setCustomSpellName] = useState('');
  const [customSpellLv, setCustomSpellLv] = useState(1);

  const [useCustomWeapon, setUseCustomWeapon] = useState(false);
  const [wpnName, setWpnName] = useState('');
  const [wpnDamage, setWpnDamage] = useState('1d8');
  const [wpnType, setWpnType] = useState<DamageType>('slashing');
  const [wpnAbility, setWpnAbility] = useState<AbilityKey | 'finesse'>('finesse');

  // Effective abilities (adding Tasha's +2/+1 bonuses when using Standard/PointBuy)
  const effectiveAbilities = useMemo(() => {
    const out = { ...baseAbilities };
    if (abMethod === 'standard' || abMethod === 'pointbuy') {
      out[bonusPlus2] = Math.min(20, out[bonusPlus2] + 2);
      if (bonusPlus1 !== bonusPlus2) out[bonusPlus1] = Math.min(20, out[bonusPlus1] + 1);
      else out[bonusPlus1] = Math.min(20, out[bonusPlus1] + 1);
    }
    return out;
  }, [baseAbilities, abMethod, bonusPlus2, bonusPlus1]);

  const pointBuySpent = useMemo(() => {
    return ABILITIES.reduce((sum, ab) => sum + (POINT_BUY_COST[baseAbilities[ab]] ?? 0), 0);
  }, [baseAbilities]);

  const resolvedClasses: ForgeClassSlice[] = useMemo(
    () =>
      classes.map((c) => ({
        className: c.className === '__custom__' ? c.customClass?.trim() || 'Adventurer' : c.className,
        subclass: c.subclass === '__custom__' ? c.customSub?.trim() || undefined : c.subclass || undefined,
        level: c.level,
      })),
    [classes],
  );

  const forgeSpec: ForgeSpec = useMemo(
    () => ({
      name: name.trim() || `${raceId === '__custom__' ? customRace || 'Hero' : RACE_CATALOG.find((r) => r.id === raceId)?.name.split(' ')[0] || 'Hero'} ${resolvedClasses[0]?.className || 'Adventurer'}`,
      player,
      alignment,
      raceId: raceId === '__custom__' ? undefined : raceId,
      customRace: raceId === '__custom__' ? customRace : undefined,
      backgroundId: bgId === '__custom__' ? undefined : bgId,
      customBackground: bgId === '__custom__' ? customBg : undefined,
      classes: resolvedClasses,
      abilities: effectiveAbilities,
      skillRanks,
      featIds,
      customFeats,
      spellIds,
      customSpells,
      hpMethod,
      walkSpeedOverride: walkSpeedOverride ? Number(walkSpeedOverride) || undefined : undefined,
      darkvisionOverride: darkvisionOverride ? Number(darkvisionOverride) || undefined : undefined,
      portrait,
      starterKit: true,
      customWeapon: useCustomWeapon && wpnName.trim() ? { name: wpnName, damage: wpnDamage, damageType: wpnType, ability: wpnAbility } : null,
    }),
    [
      name,
      player,
      alignment,
      raceId,
      customRace,
      bgId,
      customBg,
      resolvedClasses,
      effectiveAbilities,
      skillRanks,
      featIds,
      customFeats,
      spellIds,
      customSpells,
      hpMethod,
      walkSpeedOverride,
      darkvisionOverride,
      portrait,
      useCustomWeapon,
      wpnName,
      wpnDamage,
      wpnType,
      wpnAbility,
    ],
  );

  const preview = useMemo(() => previewForgeMetrics(forgeSpec), [forgeSpec]);
  const totalLevelRaw = classes.reduce((s, c) => s + c.level, 0);

  const filteredFeats = useMemo(() => {
    const q = featQuery.trim().toLowerCase();
    if (!q) return FEAT_CATALOG;
    return FEAT_CATALOG.filter(
      (f) => f.name.toLowerCase().includes(q) || f.book.toLowerCase().includes(q) || f.brief.toLowerCase().includes(q),
    );
  }, [featQuery]);

  const filteredSpells = useMemo(() => {
    const q = spellQuery.trim().toLowerCase();
    if (!q) return EXPANDED_SPELLS;
    return EXPANDED_SPELLS.filter(
      (sp) =>
        sp.name.toLowerCase().includes(q) ||
        sp.book.toLowerCase().includes(q) ||
        sp.school.toLowerCase().includes(q) ||
        sp.classes.some((c) => c.toLowerCase().includes(q)),
    );
  }, [spellQuery]);

  const cycleSkill = (k: SkillKey) => {
    sfx('click');
    setSkillRanks((prev) => {
      const cur = prev[k] ?? 0;
      const next: ProfRank = cur === 0 ? 1 : cur === 1 ? 2 : 0;
      return { ...prev, [k]: next };
    });
  };

  const handleRoll4d6 = () => {
    sfx('flap');
    const pool = [0, 1, 2, 3, 4, 5].map(() => roll4d6DropLowest()).sort((a, b) => b - a);
    setRolledPool(pool);
    setAbMethod('rolled');
    // Assign highest rolls smartly matching suggested priority for primary class
    const ideal = suggestedAbilitiesFor(resolvedClasses[0]?.className || 'Fighter');
    const order = [...ABILITIES].sort((a, b) => ideal[b] - ideal[a]);
    const assigned = { ...baseAbilities };
    order.forEach((ab, i) => {
      assigned[ab] = pool[i]!;
    });
    setBaseAbilities(assigned);
  };

  const handleAutoOptimize = () => {
    sfx('click');
    const ideal = suggestedAbilitiesFor(resolvedClasses[0]?.className || 'Fighter');
    if (abMethod === 'standard' || abMethod === 'pointbuy') {
      const order = [...ABILITIES].sort((a, b) => ideal[b] - ideal[a]);
      const next = { ...baseAbilities };
      order.forEach((ab, i) => {
        next[ab] = STANDARD_ARRAY[i]!;
      });
      setBaseAbilities(next);
      setBonusPlus2(order[0]!);
      setBonusPlus1(order[1]!);
    } else {
      setBaseAbilities(ideal);
    }
  };

  const handleForgeSubmit = () => {
    sfx('coin');
    const built = forgeCharacter(forgeSpec);
    addCharacterAndSwitch(built, { logNote: `Forged ${built.identity.name} (${built.identity.classLabel}).` });
    resetArenaTable(act.dismissRoll);
    onDone();
  };

  return (
    <div className="hv-forge">
      <div className="hv-forge__main">
        {/* 1. Identity, Heritage & Background */}
        <section className="hv-fsec">
          <div className="hv-fsec__head">
            <span className="hv-step">I</span>
            <div>
              <h4>Identity, Ancestry &amp; Background</h4>
              <small>All 2014–2023 official sourcebooks (PHB · XGtE · TCoE · MPMM · ERLW · FTD · VRGtR · AAG · BGG · SatO · DSotDQ) + Custom</small>
            </div>
          </div>

          <div className="hv-row hv-row--3">
            <label className="hv-field">
              <span>Character Name</span>
              <input
                type="text"
                className="hv-input"
                placeholder="e.g. Margo Kettlewell"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="hv-field">
              <span>Alignment</span>
              <select className="hv-select" value={alignment} onChange={(e) => setAlignment(e.target.value)}>
                {ALIGNMENTS.map((al) => (
                  <option key={al} value={al}>
                    {al}
                  </option>
                ))}
              </select>
            </label>
            <label className="hv-field">
              <span>Player Name (Optional)</span>
              <input
                type="text"
                className="hv-input"
                placeholder="Your name"
                value={player}
                onChange={(e) => setPlayer(e.target.value)}
              />
            </label>
          </div>

          <div className="hv-row hv-row--2">
            <div className="hv-field">
              <span>Race / Lineage (52 Official + Custom)</span>
              <select
                className="hv-select"
                value={raceId}
                onChange={(e) => {
                  setRaceId(e.target.value);
                  sfx('click');
                }}
              >
                <option value="__custom__">✦ Custom / Homebrew Race or Lineage…</option>
                {RACE_CATALOG.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} [{r.book}]
                  </option>
                ))}
              </select>
              {raceId === '__custom__' && (
                <input
                  type="text"
                  className="hv-input hv-mt"
                  placeholder="Enter custom ancestry (e.g. Half-Ogre, Kobold Variant…)"
                  value={customRace}
                  onChange={(e) => setCustomRace(e.target.value)}
                />
              )}
              {raceId !== '__custom__' && (
                <small className="hv-hint">
                  {RACE_CATALOG.find((r) => r.id === raceId)?.traits.join(' ')}
                </small>
              )}
            </div>

            <div className="hv-field">
              <span>Background (34 Official + Custom)</span>
              <select
                className="hv-select"
                value={bgId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBgId(id);
                  const bg = BACKGROUND_CATALOG.find((b) => b.id === id);
                  if (bg) {
                    setSkillRanks((prev) => {
                      const next = { ...prev };
                      bg.skills.forEach((sk) => {
                        if (!next[sk]) next[sk] = 1;
                      });
                      return next;
                    });
                  }
                  sfx('click');
                }}
              >
                <option value="__custom__">✦ Custom / Homebrew Background…</option>
                {BACKGROUND_CATALOG.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} [{b.book}]
                  </option>
                ))}
              </select>
              {bgId === '__custom__' && (
                <input
                  type="text"
                  className="hv-input hv-mt"
                  placeholder="Enter custom background…"
                  value={customBg}
                  onChange={(e) => setCustomBg(e.target.value)}
                />
              )}
              {bgId !== '__custom__' && (
                <small className="hv-hint">{BACKGROUND_CATALOG.find((b) => b.id === bgId)?.brief}</small>
              )}
            </div>
          </div>

          <div className="hv-row hv-row--3">
            <label className="hv-field">
              <span>Speed Override (ft)</span>
              <input
                type="number"
                className="hv-input"
                placeholder={`${RACE_CATALOG.find((r) => r.id === raceId)?.walkSpeed ?? 30} (default)`}
                min={5}
                max={120}
                value={walkSpeedOverride}
                onChange={(e) => setWalkSpeedOverride(e.target.value)}
              />
            </label>
            <label className="hv-field">
              <span>Darkvision Override (ft)</span>
              <input
                type="number"
                className="hv-input"
                placeholder={`${RACE_CATALOG.find((r) => r.id === raceId)?.darkvision ?? 0} (default)`}
                min={0}
                max={300}
                step={30}
                value={darkvisionOverride}
                onChange={(e) => setDarkvisionOverride(e.target.value)}
              />
            </label>
            <div className="hv-field">
              <span>Portrait Image</span>
              <div className="hv-portrait-pick">
                <label className="hv-btn hv-btn--sm">
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f || !f.type.startsWith('image/')) return;
                      try {
                        setPortrait(await shrink(f, 640));
                      } catch {
                        /* ignore */
                      }
                      e.target.value = '';
                    }}
                  />
                  <Icon name="image" size={12} />
                  <span>{portrait ? 'Swap Portrait' : 'Upload Portrait'}</span>
                </label>
                {portrait && (
                  <button type="button" className="hv-btn hv-btn--sm" onClick={() => setPortrait(null)}>
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Classes & Multiclass Builder */}
        <section className="hv-fsec">
          <div className="hv-fsec__head">
            <span className="hv-step">II</span>
            <div>
              <h4>Classes &amp; Multiclassing (13 Classes · 124+ Subclasses · Homebrew)</h4>
              <small>Combine up to 4 classes (total Lv 1–20) with exact PHB p. 165 multiclass spell slots &amp; Pact Magic.</small>
            </div>
            <div className="hv-seg">
              <button
                type="button"
                aria-pressed={hpMethod === 'average'}
                onClick={() => setHpMethod('average')}
              >
                Avg HP (RAW)
              </button>
              <button
                type="button"
                aria-pressed={hpMethod === 'max'}
                onClick={() => setHpMethod('max')}
              >
                Max HP/Lv
              </button>
            </div>
          </div>

          <div className="hv-multiclass">
            {classes.map((row, idx) => {
              const subs = SUBCLASS_CATALOG[row.className] ?? [];
              return (
                <div key={idx} className="hv-mc-row">
                  <div className="hv-mc-row__tag">{idx === 0 ? 'Starting' : `Multi ${idx + 1}`}</div>
                  <div className="hv-mc-row__fields">
                    <select
                      className="hv-select"
                      aria-label={`Class ${idx + 1}`}
                      value={row.className}
                      onChange={(e) => {
                        const nextClass = e.target.value;
                        const firstSub = SUBCLASS_CATALOG[nextClass]?.[0]?.name ?? '';
                        setClasses((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, className: nextClass, subclass: firstSub } : r)),
                        );
                        sfx('click');
                      }}
                    >
                      {CLASS_CATALOG.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} (d{c.hitDie})
                        </option>
                      ))}
                      <option value="__custom__">✦ Custom / Homebrew Class…</option>
                    </select>

                    {row.className === '__custom__' ? (
                      <input
                        type="text"
                        className="hv-input"
                        placeholder="Custom class name (e.g. Blood Hunter)"
                        value={row.customClass ?? ''}
                        onChange={(e) =>
                          setClasses((prev) => prev.map((r, i) => (i === idx ? { ...r, customClass: e.target.value } : r)))
                        }
                      />
                    ) : (
                      <select
                        className="hv-select"
                        aria-label={`Subclass ${idx + 1}`}
                        value={row.subclass ?? ''}
                        onChange={(e) =>
                          setClasses((prev) => prev.map((r, i) => (i === idx ? { ...r, subclass: e.target.value } : r)))
                        }
                      >
                        <option value="">No Subclass Yet</option>
                        {subs.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name} [{s.book}]
                          </option>
                        ))}
                        <option value="__custom__">✦ Custom / Homebrew Subclass…</option>
                      </select>
                    )}

                    {(row.subclass === '__custom__' || row.className === '__custom__') && (
                      <input
                        type="text"
                        className="hv-input"
                        placeholder="Custom subclass name…"
                        value={row.customSub ?? ''}
                        onChange={(e) =>
                          setClasses((prev) => prev.map((r, i) => (i === idx ? { ...r, customSub: e.target.value } : r)))
                        }
                      />
                    )}
                  </div>

                  <div className="hv-mc-row__lv">
                    <span>Lv</span>
                    <input
                      type="number"
                      className="hv-num"
                      min={1}
                      max={20}
                      aria-label={`Class ${idx + 1} level`}
                      value={row.level}
                      onChange={(e) => {
                        const lv = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                        setClasses((prev) => prev.map((r, i) => (i === idx ? { ...r, level: lv } : r)));
                      }}
                    />
                  </div>

                  {classes.length > 1 && (
                    <button
                      type="button"
                      className="hv-mc-row__rm"
                      aria-label={`Remove class ${idx + 1}`}
                      onClick={() => {
                        sfx('click');
                        setClasses((prev) => prev.filter((_, i) => i !== idx));
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}

            <div className="hv-mc-foot">
              {classes.length < 4 && totalLevelRaw < 20 && (
                <button
                  type="button"
                  className="hv-btn hv-btn--sm"
                  onClick={() => {
                    sfx('click');
                    const unused = CLASS_CATALOG.find((c) => !classes.some((r) => r.className === c.name)) ?? CLASS_CATALOG[5]!;
                    setClasses((prev) => [
                      ...prev,
                      { className: unused.name, subclass: SUBCLASS_CATALOG[unused.name]?.[0]?.name ?? '', level: 1 },
                    ]);
                  }}
                >
                  <Icon name="plus" size={12} />
                  <span>Add Multiclass</span>
                </button>
              )}
              {totalLevelRaw > 20 && <span className="hv-warn">Total levels exceed 20 — excess levels will clamp at 20.</span>}
            </div>
          </div>
        </section>

        {/* 3. Ability Scores */}
        <section className="hv-fsec">
          <div className="hv-fsec__head">
            <span className="hv-step">III</span>
            <div>
              <h4>Ability Scores</h4>
              <small>Standard Array, 27-Point Buy, 4d6 Drop Lowest roller, or free Manual entry (with Tasha’s +2/+1 bonuses).</small>
            </div>
            <div className="hv-seg">
              {(['standard', 'pointbuy', 'rolled', 'manual'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={abMethod === m}
                  onClick={() => {
                    sfx('click');
                    setAbMethod(m);
                    if (m === 'pointbuy') {
                      setBaseAbilities({ STR: 8, DEX: 14, CON: 14, INT: 15, WIS: 12, CHA: 8 });
                    }
                  }}
                >
                  {m === 'standard' ? 'Standard' : m === 'pointbuy' ? 'Point Buy' : m === 'rolled' ? '4d6 Roll' : 'Manual'}
                </button>
              ))}
            </div>
          </div>

          <div className="hv-ab-bar">
            <button type="button" className="hv-btn hv-btn--sm" onClick={handleAutoOptimize}>
              <Icon name="spark" size={12} />
              <span>Optimize for {resolvedClasses[0]?.className || 'Class'}</span>
            </button>
            <button type="button" className="hv-btn hv-btn--sm" onClick={handleRoll4d6}>
              <Icon name="d20" size={12} />
              <span>Roll 4d6 Drop Lowest</span>
            </button>
            {(abMethod === 'standard' || abMethod === 'pointbuy') && (
              <div className="hv-tasha">
                <span>Origin Bonus:</span>
                <label>
                  +2
                  <select className="hv-mini-sel" value={bonusPlus2} onChange={(e) => setBonusPlus2(e.target.value as AbilityKey)}>
                    {ABILITIES.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  +1
                  <select className="hv-mini-sel" value={bonusPlus1} onChange={(e) => setBonusPlus1(e.target.value as AbilityKey)}>
                    {ABILITIES.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {abMethod === 'pointbuy' && (
              <span className="hv-pb-pill" data-over={pointBuySpent > 27 || undefined}>
                {27 - pointBuySpent} / 27 pts left
              </span>
            )}
            {rolledPool.length > 0 && abMethod === 'rolled' && (
              <span className="hv-pb-pill">Rolled: {rolledPool.join(', ')}</span>
            )}
          </div>

          <div className="hv-ab-grid">
            {SRD_ABILITIES.map(({ key, name: label }) => {
              const base = baseAbilities[key];
              const eff = effectiveAbilities[key];
              const bonus = eff - base;
              const min = abMethod === 'pointbuy' ? 8 : 3;
              const max = abMethod === 'pointbuy' ? 15 : 24;
              return (
                <div key={key} className="hv-ab-card">
                  <span className="hv-ab-card__k">{key}</span>
                  <strong className="hv-ab-card__v">{eff}</strong>
                  <em className="hv-ab-card__m">{modStr(eff)}</em>
                  <div className="hv-ab-card__step">
                    <button
                      type="button"
                      aria-label={`Decrease ${label}`}
                      disabled={base <= min}
                      onClick={() => setBaseAbilities((p) => ({ ...p, [key]: Math.max(min, p[key] - 1) }))}
                    >
                      −
                    </button>
                    <small>{bonus > 0 ? `${base}+${bonus}` : base}</small>
                    <button
                      type="button"
                      aria-label={`Increase ${label}`}
                      disabled={base >= max}
                      onClick={() => setBaseAbilities((p) => ({ ...p, [key]: Math.min(max, p[key] + 1) }))}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Skills & Expertise */}
        <section className="hv-fsec">
          <div className="hv-fsec__head">
            <span className="hv-step">IV</span>
            <div>
              <h4>Skill Proficiencies &amp; Expertise</h4>
              <small>Click any skill to cycle: Untrained → Proficient (●) → Expertise (◆ 2× PB).</small>
            </div>
          </div>
          <div className="hv-skills">
            {SRD_SKILLS.map((sk) => {
              const rank = skillRanks[sk.key] ?? 0;
              const bonus = Math.floor((effectiveAbilities[sk.ability] - 10) / 2) + rank * preview.pb;
              return (
                <button
                  key={sk.key}
                  type="button"
                  className="hv-skill"
                  data-rank={rank}
                  onClick={() => cycleSkill(sk.key)}
                >
                  <i className="hv-skill__dot" aria-hidden="true">
                    {rank === 2 ? '◆' : rank === 1 ? '●' : '○'}
                  </i>
                  <span className="hv-skill__name">{sk.name}</span>
                  <small className="hv-skill__ab">{sk.ability}</small>
                  <b className="hv-skill__val">{bonus >= 0 ? `+${bonus}` : bonus}</b>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Feats (Multi-Book + Custom) */}
        <section className="hv-fsec">
          <div className="hv-fsec__head">
            <span className="hv-step">V</span>
            <div>
              <h4>Feats (48 Official 2014–2023 + Custom Homebrew)</h4>
              <small>Engine-wired feats (Alert, Tough, Lucky, War Caster, Elven Accuracy, Mobile, Resilient, Fey Touched) apply automatically.</small>
            </div>
          </div>

          <div className="hv-filter-row">
            <input
              type="search"
              className="hv-input"
              placeholder="Filter feats by name or book (e.g. TCoE, FTD, Alert, Sharpshooter)…"
              value={featQuery}
              onChange={(e) => setFeatQuery(e.target.value)}
            />
            <div className="hv-add-inline">
              <input
                type="text"
                className="hv-input"
                placeholder="Add custom / homebrew feat…"
                value={customFeatDraft}
                onChange={(e) => setCustomFeatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customFeatDraft.trim()) {
                    e.preventDefault();
                    setCustomFeats((p) => [...p, customFeatDraft.trim()]);
                    setCustomFeatDraft('');
                  }
                }}
              />
              <button
                type="button"
                className="hv-btn hv-btn--sm"
                onClick={() => {
                  if (!customFeatDraft.trim()) return;
                  sfx('click');
                  setCustomFeats((p) => [...p, customFeatDraft.trim()]);
                  setCustomFeatDraft('');
                }}
              >
                + Add
              </button>
            </div>
          </div>

          {customFeats.length > 0 && (
            <div className="hv-chips">
              {customFeats.map((cf, i) => (
                <span key={`${cf}-${i}`} className="hv-chip hv-chip--custom">
                  <span>{cf} [Homebrew]</span>
                  <button type="button" onClick={() => setCustomFeats((p) => p.filter((_, idx) => idx !== i))}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="hv-pickgrid">
            {filteredFeats.slice(0, 24).map((f) => {
              const on = featIds.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  className="hv-pick"
                  aria-pressed={on}
                  title={f.brief}
                  onClick={() => {
                    sfx('click');
                    setFeatIds((prev) => (prev.includes(f.id) ? prev.filter((x) => x !== f.id) : [...prev, f.id]));
                  }}
                >
                  <span className="hv-pick__head">
                    <b>{f.name}</b>
                    <em>{f.book}</em>
                  </span>
                  <small>{f.brief}</small>
                </button>
              );
            })}
          </div>
        </section>

        {/* 6. Multi-Book Spells & Custom Signature Weapon */}
        <section className="hv-fsec">
          <div className="hv-fsec__head">
            <span className="hv-step">VI</span>
            <div>
              <h4>Signature Spells &amp; Custom Armaments</h4>
              <small>Pick iconic 2014–2023 spells (Booming Blade, Silvery Barbs, Absorb Elements, Shadow Blade, Spirit Guardians…) or author custom spells &amp; weapons.</small>
            </div>
          </div>

          <div className="hv-filter-row">
            <input
              type="search"
              className="hv-input"
              placeholder="Filter spells by name, school, class, or book (TCoE, XGtE, SCC, FTD)…"
              value={spellQuery}
              onChange={(e) => setSpellQuery(e.target.value)}
            />
            <div className="hv-add-inline">
              <input
                type="text"
                className="hv-input"
                placeholder="Custom spell name…"
                value={customSpellName}
                onChange={(e) => setCustomSpellName(e.target.value)}
              />
              <select className="hv-mini-sel" value={customSpellLv} onChange={(e) => setCustomSpellLv(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((lv) => (
                  <option key={lv} value={lv}>
                    {lv === 0 ? 'Cantrip' : `Lv ${lv}`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="hv-btn hv-btn--sm"
                onClick={() => {
                  if (!customSpellName.trim()) return;
                  sfx('click');
                  setCustomSpells((p) => [...p, { name: customSpellName.trim(), level: customSpellLv }]);
                  setCustomSpellName('');
                }}
              >
                + Add
              </button>
            </div>
          </div>

          {customSpells.length > 0 && (
            <div className="hv-chips">
              {customSpells.map((cs, i) => (
                <span key={`${cs.name}-${i}`} className="hv-chip hv-chip--custom">
                  <span>
                    {cs.name} ({cs.level === 0 ? 'Cantrip' : `Lv ${cs.level}`})
                  </span>
                  <button type="button" onClick={() => setCustomSpells((p) => p.filter((_, idx) => idx !== i))}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="hv-pickgrid hv-pickgrid--spells">
            {filteredSpells.slice(0, 24).map((sp) => {
              const on = spellIds.includes(sp.id);
              return (
                <button
                  key={sp.id}
                  type="button"
                  className="hv-pick"
                  aria-pressed={on}
                  title={sp.brief}
                  onClick={() => {
                    sfx('click');
                    setSpellIds((prev) => (prev.includes(sp.id) ? prev.filter((x) => x !== sp.id) : [...prev, sp.id]));
                  }}
                >
                  <span className="hv-pick__head">
                    <b>{sp.name}</b>
                    <em>
                      {sp.level === 0 ? 'C' : `L${sp.level}`} · {sp.book}
                    </em>
                  </span>
                  <small>{sp.brief}</small>
                </button>
              );
            })}
          </div>

          <div className="hv-custom-wpn">
            <label className="hv-check">
              <input
                type="checkbox"
                checked={useCustomWeapon}
                onChange={(e) => setUseCustomWeapon(e.target.checked)}
              />
              <span>Equip Custom Signature Weapon (overrides default class starter weapon)</span>
            </label>
            {useCustomWeapon && (
              <div className="hv-row hv-row--4 hv-mt">
                <input
                  type="text"
                  className="hv-input"
                  placeholder="Weapon Name (e.g. Boarding Cutlass)"
                  value={wpnName}
                  onChange={(e) => setWpnName(e.target.value)}
                />
                <input
                  type="text"
                  className="hv-input"
                  placeholder="Dice (e.g. 1d8)"
                  value={wpnDamage}
                  onChange={(e) => setWpnDamage(e.target.value)}
                />
                <select className="hv-select" value={wpnType} onChange={(e) => setWpnType(e.target.value as DamageType)}>
                  {DAMAGE_OPTIONS.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
                <select
                  className="hv-select"
                  value={wpnAbility}
                  onChange={(e) => setWpnAbility(e.target.value as AbilityKey | 'finesse')}
                >
                  <option value="finesse">Finesse (STR/DEX)</option>
                  {ABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Sticky Live Character Sheet Preview Column */}
      <aside className="hv-forge__aside" aria-label="Live forged hero preview">
        <div className="hv-preview-card">
          <div className="hv-preview-card__crest">
            {portrait ? (
              <img src={portrait} alt="Hero portrait preview" className="hv-card__img" />
            ) : (
              <ClassCrestSvg
                classId={resolvedClasses[0]?.className.toLowerCase()}
                monogram={monogramOf(forgeSpec.name)}
                size={84}
              />
            )}
          </div>
          <span className="hv-eyebrow">Live Hero Preview</span>
          <h3>{forgeSpec.name}</h3>
          <p className="hv-preview-card__cls">
            Lv {preview.totalLevel} · {preview.classLabel}
          </p>
          <p className="hv-preview-card__sub">
            {raceId === '__custom__' ? customRace || 'Custom Ancestry' : RACE_CATALOG.find((r) => r.id === raceId)?.name} ·{' '}
            {bgId === '__custom__' ? customBg || 'Custom Background' : BACKGROUND_CATALOG.find((b) => b.id === bgId)?.name}
          </p>

          <div className="hv-preview-stats">
            <div>
              <small>MAX HP</small>
              <b>{preview.maxHp}</b>
            </div>
            <div>
              <small>EST AC</small>
              <b>{preview.estAc}</b>
            </div>
            <div>
              <small>INIT</small>
              <b>{preview.initBonus >= 0 ? `+${preview.initBonus}` : preview.initBonus}</b>
            </div>
            <div>
              <small>PB</small>
              <b>+{preview.pb}</b>
            </div>
          </div>

          <div className="hv-preview-abs">
            {ABILITIES.map((ab) => (
              <span key={ab}>
                <small>{ab}</small>
                <b>{effectiveAbilities[ab]}</b>
                <em>{modStr(effectiveAbilities[ab])}</em>
              </span>
            ))}
          </div>

          {(Object.keys(preview.slots).length > 0 || preview.pact) && (
            <div className="hv-preview-slots">
              <small>Spellcasting Slots</small>
              <div className="hv-slot-pills">
                {Object.entries(preview.slots).map(([lv, cnt]) => (
                  <span key={lv}>
                    L{lv}: <b>{cnt}</b>
                  </span>
                ))}
                {preview.pact && (
                  <span className="hv-slot-pill--pact">
                    Pact L{preview.pact.level}: <b>{preview.pact.slots}</b>
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="hv-preview-counts">
            <span>{featIds.length + customFeats.length} Feats</span>
            <span>·</span>
            <span>{spellIds.length + customSpells.length} Spells</span>
            <span>·</span>
            <span>{Object.values(skillRanks).filter((r) => (r ?? 0) > 0).length} Skills</span>
          </div>

          <button type="button" className="hv-btn hv-btn--primary hv-btn--xl" onClick={handleForgeSubmit}>
            <Icon name="spark" size={14} />
            <span>Forge &amp; Enter Arena</span>
          </button>
          <small className="hv-safe-note">Saves as a new Hero Vault slot — your existing heroes stay intact.</small>
        </div>
      </aside>
    </div>
  );
}

// =============================================================================
// TAB 3: UNIVERSAL CHARACTER UPLOAD & IMPORTER
// =============================================================================
function ImportTab({ onDone }: { onDone(): void }) {
  const { act } = usePlay();
  const addCharacterAndSwitch = useRoster((s) => s.addCharacterAndSwitch);

  const [dragging, setDragging] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [replaceActive, setReplaceActive] = useState(false);
  const [result, setResult] = useState<(UniversalImportResult & { fileName?: string }) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    sfx('scroll');
    const parsed = await parseAnyCharacterFile(file);
    setResult(parsed);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleAnalyzePaste = () => {
    sfx('click');
    setResult(parseCharacterText(pasteText));
  };

  const handleCommit = () => {
    if (!result || !result.ok) return;
    sfx('coin');
    addCharacterAndSwitch(result.character, {
      replaceActive,
      logNote: `Imported ${result.character.identity.name} (${result.formatLabel}).`,
    });
    resetArenaTable(act.dismissRoll);
    onDone();
  };

  return (
    <div className="hv-import">
      <div className="hv-import__left">
        <div
          className="hv-dropzone"
          data-drag={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
        >
          <span className="hv-dropzone__ico">
            <Icon name="scroll" size={28} />
          </span>
          <h4>Drop Any Character File Here</h4>
          <p>
            Auto-detects <b>Native JSON</b>, <b>Portable .html</b>, <b>D&amp;D Beyond JSON</b>, <b>Foundry VTT dnd5e</b>, and{' '}
            <b>Markdown / Text Sheets</b> from any 2014–2023 book or homebrew.
          </p>
          <label className="hv-btn hv-btn--primary">
            <input
              ref={fileRef}
              type="file"
              accept=".json,.html,.htm,.md,.txt,application/json,text/html,text/markdown,text/plain"
              className="sr-only"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            Choose Character File…
          </label>
          <div className="hv-format-badges">
            <span>Native .json</span>
            <span>Portable .html</span>
            <span>D&amp;D Beyond JSON</span>
            <span>Foundry dnd5e</span>
            <span>Markdown / AI-DM</span>
          </div>
        </div>

        <div className="hv-paste-box">
          <div className="hv-paste-box__head">
            <span>Or Paste Raw JSON / D&amp;D Beyond / Markdown / Text Sheet</span>
            <button type="button" className="hv-btn hv-btn--sm" onClick={handleAnalyzePaste} disabled={!pasteText.trim()}>
              Analyze &amp; Preview
            </button>
          </div>
          <textarea
            className="hv-textarea"
            rows={7}
            placeholder={`Paste JSON (Native, D&D Beyond, Foundry) or Markdown text like:\n# Henrik Dalgaard\nRace: Hill Dwarf | Background: Soldier\nFighter (Battle Master) 5 / Cleric (Forge Domain) 2\nSTR 18 | DEX 12 | CON 16 | INT 10 | WIS 14 | CHA 8\nHP: 64/64 | Speed: 25 ft`}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
        </div>
      </div>

      <aside className="hv-import__right" aria-label="Import preview">
        {!result ? (
          <div className="hv-import-empty">
            <ClassCrestSvg size={72} />
            <h4>Live Import Preview</h4>
            <p>
              Drop a file or paste a sheet to inspect its parsed classes, stats, HP, spells, and gear before adding it to your
              Hero Vault.
            </p>
            <ul className="hv-import-tips">
              <li>
                <b>D&amp;D Beyond:</b> Open your character sheet JSON export (or browser character API JSON) and drop or paste it here.
              </li>
              <li>
                <b>Foundry VTT:</b> Right-click your Actor → <em>Export Data</em> → drop the `.json` file directly.
              </li>
              <li>
                <b>PDF / ChatGPT / Roll20:</b> Copy-paste the character text block and hit <em>Analyze &amp; Preview</em>.
              </li>
            </ul>
          </div>
        ) : !result.ok ? (
          <div className="hv-import-err" role="alert">
            <h4>Could Not Parse Character</h4>
            <p>Nothing was changed in your Hero Vault.</p>
            <ul>
              {result.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="hv-import-ok">
            <span className="hv-badge hv-badge--format">{result.formatLabel}</span>
            <div className="hv-import-ok__head">
              <ClassCrestSvg
                classId={result.character.classes?.[0]?.id}
                monogram={monogramOf(result.summary.name)}
                size={64}
              />
              <div>
                <h3>{result.summary.name}</h3>
                <p>
                  Lv {result.summary.level} · {result.summary.classLabel}
                </p>
                <small>
                  {result.summary.race} · {result.summary.background} · Max HP {result.summary.hpMax}
                </small>
              </div>
            </div>

            <div className="hv-preview-abs">
              {ABILITIES.map((ab) => (
                <span key={ab}>
                  <small>{ab}</small>
                  <b>{result.summary.abilities[ab]}</b>
                  <em>{modStr(result.summary.abilities[ab])}</em>
                </span>
              ))}
            </div>

            <div className="hv-import-counts">
              <span>
                <b>{result.summary.attackCount}</b> Attacks
              </span>
              <span>
                <b>{result.summary.spellCount}</b> Spells
              </span>
              <span>
                <b>{result.summary.itemCount}</b> Items
              </span>
              <span>
                <b>{result.summary.featureCount}</b> Features
              </span>
            </div>

            {result.notes.length > 0 && (
              <ul className="hv-import-notes">
                {result.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}

            <label className="hv-check hv-mt">
              <input type="checkbox" checked={replaceActive} onChange={(e) => setReplaceActive(e.target.checked)} />
              <span>Replace currently active hero instead of adding a new Vault slot</span>
            </label>

            <button type="button" className="hv-btn hv-btn--primary hv-btn--xl hv-mt" onClick={handleCommit}>
              <Icon name="check" size={14} />
              <span>{replaceActive ? 'Replace Active Hero' : 'Add to Hero Vault & Play'}</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

// =============================================================================
// ROOT MODAL SHELL
// =============================================================================
export function HeroesVaultModal() {
  const open = useModals((s) => s.open === 'heroes');
  const tab = useModals((s) => s.heroesTab);
  const setTab = useModals((s) => s.setHeroesTab);
  const close = useModals((s) => s.close);
  const count = useRoster((s) => s.entries.length);

  if (!open) return null;

  const tabs: { id: HeroesTab; label: string; sub: string }[] = [
    { id: 'vault', label: 'Hero Roster', sub: `${Math.max(1, count)} Saved` },
    { id: 'forge', label: '5e Multiclass Forge', sub: 'All Books + Homebrew' },
    { id: 'import', label: 'Upload & Import', sub: 'DDB · Foundry · JSON · MD' },
  ];

  return (
    <div
      className="aaa-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          sfx('click');
          close();
        }
      }}
    >
      <div className="aaa-modal aaa-modal--heroes" role="dialog" aria-modal="true" aria-label="Hero Vault, 5e Character Forge and Importer">
        <ModalSculptOverlay />
        <header className="aaa-modal__head">
          <div className="aaa-modal__brand">
            <span className="aaa-modal__seal" aria-hidden="true">
              <Icon name="shield" size={18} />
            </span>
            <div>
              <span className="aaa-modal__kicker">Roster · Forge · Import</span>
              <h2>Hero Vault</h2>
            </div>
          </div>

          <nav className="aaa-modal__tabs" role="tablist" aria-label="Hero Vault sections">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                className="aaa-modal__tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  sfx('click');
                  setTab(t.id);
                }}
              >
                <b>{t.label}</b>
                <small>{t.sub}</small>
              </button>
            ))}
          </nav>

          <button
            type="button"
            className="aaa-modal__close"
            aria-label="Close Hero Vault"
            onClick={() => {
              sfx('click');
              close();
            }}
          >
            <Key>Esc</Key>
            <Icon name="close" size={15} />
          </button>
        </header>

        <div className="aaa-modal__body">
          {tab === 'vault' && (
            <VaultTab
              onDone={() => {
                close();
                useGameNav.getState().goArena();
              }}
            />
          )}
          {tab === 'forge' && (
            <ForgeTab
              onDone={() => {
                close();
                useGameNav.getState().goArena();
              }}
            />
          )}
          {tab === 'import' && (
            <ImportTab
              onDone={() => {
                close();
                useGameNav.getState().goArena();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
