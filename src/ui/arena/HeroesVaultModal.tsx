/**
 * HeroesVaultModal: First-Class AAA Multi-Character Vault & Universal Character Importer
 * (Native JSON, Portable HTML, D&D Beyond JSON, Foundry VTT dnd5e, and Markdown / Plain-Text).
 * All hero creation & respec routes cleanly into the Unified Dual-Mode Character Creation Studio.
 */
import { useEffect, useRef, useState } from 'react';
import { ICONIC_PRESETS, forgeCharacter } from '../../model/catalog/expanded5e';
import type { AbilityKey } from '../../model/types';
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
              useModals.getState().close();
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
              useModals.getState().close();
              useGameNav.getState().goBuilder('freeform');
            }}
          >
            <Icon name="bolt" size={13} />
            <span>Quick &amp; Expert Studio</span>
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
                    title="Edit or Respec this hero in the Character Studio"
                    onClick={() => {
                      sfx('click');
                      useModals.getState().close();
                      useGameNav.getState().goEditHero(entry.id, 'freeform');
                    }}
                  >
                    <Icon name="feather" size={13} />
                    <span>Edit</span>
                  </button>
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
      <div className="aaa-modal aaa-modal--heroes" role="dialog" aria-modal="true" aria-label="Hero Vault and Universal Character Importer">
        <ModalSculptOverlay />
        <header className="aaa-modal__head">
          <div className="aaa-modal__brand">
            <span className="aaa-modal__seal" aria-hidden="true">
              <Icon name="shield" size={18} />
            </span>
            <div>
              <span className="aaa-modal__kicker">Roster · Presets · Import</span>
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
