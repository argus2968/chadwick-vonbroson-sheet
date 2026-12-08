/**
 * SettingsModal: First-Class AAA RPG Game Options, Audio Studio, Gameplay & Rules,
 * Interactive Keybinds Reference (`?`), and Character / Vault Data Management.
 *
 * Every control is 100% wired to live runtime state (WebGL2 3D vs 2D dice, GPU FX intensity,
 * roll pacing, Reduced Motion override, 3-bus audio mixer & custom MP3/WAV packs,
 * Auto-Copy & DM dispatch formatting, F2 Edit Mode, House Rules, and Exports/Backup).
 */
import { useEffect, useState } from 'react';
import { run } from '../../engine/registry';
import { useSheet } from '../../store/store';
import { useRoster } from '../../store/roster';
import { derivedOf } from '../../export/derived';
import { buildDmMarkdown } from '../../export/markdown';
import { copyText, downloadCharacterJson, downloadMarkdown, downloadText } from '../../export/files';
import { downloadPortable } from '../../export/portable';
import { printClassicSheet } from '../classic/PrintPortal';
import { Icon } from '../icons';
import { THEMES, usePrefs, type DiceMode, type DmCopyFormat, type RollSpeed, type VfxLevel } from '../prefs';
import { Key } from '../primitives/kit';
import {
  SAMPLE_SLOTS,
  clearCustomSample,
  getLoadedSamples,
  loadCustomSample,
  sfx,
  subscribeSound,
  type Cue,
} from '../seams/sound';
import { useEditMode } from '../play/editing/editMode';
import { WarnCount } from '../play/widgets/RuleWarnings';
import { usePlay } from '../view/PlayContext';
import { ModalSculptOverlay } from './SculptedFrames';
import { useModals, type SettingsTab } from './modals';

const SOUNDBOARD_CUES: readonly { cue: Cue; label: string; group: string }[] = [
  { cue: 'card-play', label: 'Card Snap', group: 'Table' },
  { cue: 'die-bounce', label: 'Die Clack', group: 'Dice' },
  { cue: 'blade-steel', label: 'Steel Slash', group: 'Combat' },
  { cue: 'thunder-crack', label: 'Thunder Boom', group: 'Spell' },
  { cue: 'flame-whoosh', label: 'Emerald Flame', group: 'Spell' },
  { cue: 'psychic-warp', label: 'Psychic Shard', group: 'Spell' },
  { cue: 'deflect', label: 'Shield Ward', group: 'Defence' },
  { cue: 'crit-boom', label: 'Critical Hit', group: 'Impact' },
  { cue: 'mod-tick', label: '+Mod Spark', group: 'Dice' },
  { cue: 'coin', label: 'Gold Coin', group: 'UI' },
  { cue: 'scroll', label: 'Parchment', group: 'UI' },
  { cue: 'turn-bell', label: 'Turn Bell', group: 'Turn' },
];

const KEYBIND_GROUPS: readonly { title: string; items: readonly { keys: string[]; desc: string }[] }[] = [
  {
    title: 'Combat Cards & Actions',
    items: [
      { keys: ['Q', 'W', 'E', 'T', 'Y', 'O'], desc: 'Play Action lane cards (or Explore / Social skill checks)' },
      { keys: ['4', '5', '6', '7'], desc: 'Play Bonus Action lane cards' },
      { keys: ['8', '9'], desc: 'Trigger Reaction lane cards' },
      { keys: ['Shift', '+ Key'], desc: 'Toggle alternate weapon mode (melee ↔ thrown)' },
      { keys: ['←', '→', 'Enter'], desc: 'Walk the card hand with keyboard and play focused card' },
    ],
  },
  {
    title: 'Resolution & Defense',
    items: [
      { keys: ['Enter'], desc: 'Confirm hit & roll damage, failed save damage, or take incoming hit' },
      { keys: ['Backspace'], desc: 'Mark attack missed or enemy saved' },
      { keys: ['R'], desc: 'Roll armed follow-up rider (Booming Blade move, Green-Flame leap)' },
      { keys: ['D'], desc: 'Incoming attack on you (enter roll & damage for Shield/Uncanny Dodge)' },
      { keys: ['C'], desc: 'Roll pending Concentration saving throw' },
      { keys: ['U', 'G'], desc: 'Spend post-roll boosts (Lucky / Favored by the Gods)' },
    ],
  },
  {
    title: 'Rolls, States & Turn Flow',
    items: [
      { keys: ['A', 'X'], desc: 'Set manual Advantage or Disadvantage (press again to return to Auto)' },
      { keys: ['B'], desc: 'Cycle Sneak Attack (Auto / Force / Hold) or Guidance outside combat' },
      { keys: ['=', '*'], desc: 'Arm Clockwork Amulet (flat 10) or toggle Heroic Inspiration' },
      { keys: ['K'], desc: 'Open full Conditions & Self-States picker' },
      { keys: ['P'], desc: 'Open Quick Loose Dice Pad (d4 – d100)' },
      { keys: ['N'], desc: 'End your turn (copies full turn summary) / Start next turn' },
      { keys: ['M'], desc: 'Copy last roll / turn dispatch for your AI DM' },
    ],
  },
  {
    title: 'Codex Dossiers & Views',
    items: [
      { keys: ['1', '2', '3'], desc: 'Switch Arena Scene: Combat, Explore, or Social' },
      { keys: ['I'], desc: 'Open / Close Equipment Vault & Inventory' },
      { keys: ['S'], desc: 'Open / Close Spellbook & Spell Slots' },
      { keys: ['F'], desc: 'Open / Close Features, Feats & Playbook' },
      { keys: ['J'], desc: 'Open / Close Campaign Journal & Table Rulings' },
      { keys: ['L'], desc: 'Open / Close Levels & Multiclass Roadmap' },
      { keys: ['C'], desc: 'Open / Close Classic 4-Page Sheet & Print Preview' },
      { keys: ['`'], desc: 'Pin or unpin Classic Sheet side-by-side beside the Arena' },
    ],
  },
  {
    title: 'System & Authoring',
    items: [
      { keys: ['/'], desc: 'Global Command & Sheet Search (also Ctrl/Cmd + K)' },
      { keys: ['?'], desc: 'Open this Keybinds Reference' },
      { keys: ['F2'], desc: 'Toggle full sheet inline Edit Mode' },
      { keys: ['Z'], desc: 'Undo last roll or edit (Shift + Z or Ctrl + Y to Redo)' },
      { keys: ['H'], desc: 'Focus quick HP damage / heal input in HUD' },
      { keys: ['Esc'], desc: 'Dismiss active modal, popover, slip, or stage roll layer-by-layer' },
    ],
  },
];

// =============================================================================
// TAB 1: VISUALS & GPU ENGINE
// =============================================================================
function VisualsTab() {
  const { live, act } = usePlay();
  const diceMode = usePrefs((s) => s.diceMode);
  const vfxLevel = usePrefs((s) => s.vfxLevel);
  const rollSpeed = usePrefs((s) => s.rollSpeed);
  const reduceMotion = usePrefs((s) => s.reduceMotion);
  const setDiceMode = usePrefs((s) => s.setDiceMode);
  const setVfxLevel = usePrefs((s) => s.setVfxLevel);
  const setRollSpeed = usePrefs((s) => s.setRollSpeed);
  const setReduceMotion = usePrefs((s) => s.setReduceMotion);

  return (
    <div className="st-pane">
      <section className="st-sec">
        <div className="st-sec__head">
          <h4>Material Skin</h4>
          <small>Switches surface stock, WebGL2 shaders, 3D dice materials, cards, and Codex panels.</small>
        </div>
        <div className="st-skins" role="radiogroup" aria-label="Visual skin">
          {THEMES.map((t) => {
            const active = live.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                className="st-skin"
                data-skin-preview={t.id}
                onClick={() => {
                  sfx('click');
                  act.setTheme(t.id);
                }}
              >
                <span className="st-skin__swatch" aria-hidden="true">
                  <i className="st-skin__bar" />
                  <i className="st-skin__gem" />
                </span>
                <span className="st-skin__copy">
                  <b>
                    {t.name}
                    {active && <em>ACTIVE</em>}
                  </b>
                  <small>{t.subtitle}</small>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="st-sec">
        <div className="st-sec__head">
          <h4>Rendering &amp; Dice Physics</h4>
          <small>Switch 3D dice, spell particle passes, and roll settle speed.</small>
        </div>

        <div className="st-rows">
          <div className="st-row">
            <div className="st-row__txt">
              <b>Dice Renderer</b>
              <small>3D WebGL2 polyhedral dice or crisp 2D vector facets.</small>
            </div>
            <div className="hv-seg" role="group" aria-label="Dice renderer">
              {([
                ['3d', '3D WebGL2'],
                ['2d', 'Crisp 2D'],
              ] as [DiceMode, string][]).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={diceMode === val}
                  onClick={() => {
                    sfx('click');
                    setDiceMode(val);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="st-row">
            <div className="st-row__txt">
              <b>GPU Spell VFX &amp; Animated Astrolabe</b>
              <small>Controls WebGL2 spell ribbons, shockwaves, particles, and living mat shader animation (Off = 0% idle GPU).</small>
            </div>
            <div className="hv-seg" role="group" aria-label="GPU VFX intensity">
              {([
                ['full', 'Full'],
                ['subtle', 'Subtle'],
                ['off', 'Off'],
              ] as [VfxLevel, string][]).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={vfxLevel === val}
                  onClick={() => {
                    sfx('click');
                    setVfxLevel(val);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="st-row">
            <div className="st-row__txt">
              <b>Dice &amp; Verdict Pacing</b>
              <small>Cinematic 3-bounce gravity roll, fast Snappy cadence, or Instant zero-delay results.</small>
            </div>
            <div className="hv-seg" role="group" aria-label="Roll pacing">
              {([
                ['cinematic', 'Cinematic'],
                ['snappy', 'Snappy'],
                ['instant', 'Instant'],
              ] as [RollSpeed, string][]).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={rollSpeed === val}
                  onClick={() => {
                    sfx('click');
                    setRollSpeed(val);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="st-row">
            <div className="st-row__txt">
              <b>Reduced Motion Override</b>
              <small>Disables screen shakes, card flight arcs, and GPU particle bursts regardless of OS setting.</small>
            </div>
            <button
              type="button"
              className="st-switch"
              role="switch"
              aria-checked={reduceMotion}
              onClick={() => {
                sfx('click');
                setReduceMotion(!reduceMotion);
              }}
            >
              <span>{reduceMotion ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// TAB 2: AUDIO STUDIO & CUSTOM FOLEY PACKS
// =============================================================================
function AudioTab() {
  const sound = usePrefs((s) => s.sound);
  const masterVol = usePrefs((s) => s.masterVol);
  const sfxVol = usePrefs((s) => s.sfxVol);
  const ambientVol = usePrefs((s) => s.ambientVol);
  const toggleSound = usePrefs((s) => s.toggleSound);
  const setSoundEnabled = usePrefs((s) => s.setSoundEnabled);
  const setMasterVol = usePrefs((s) => s.setMasterVol);
  const setSfxVol = usePrefs((s) => s.setSfxVol);
  const setAmbientVol = usePrefs((s) => s.setAmbientVol);
  const [loaded, setLoaded] = useState<Partial<Record<Cue, string>>>(() => getLoadedSamples());

  useEffect(() => subscribeSound(() => setLoaded(getLoadedSamples())), []);

  const audition = (cue: Cue) => {
    if (!sound) setSoundEnabled(true);
    sfx(cue, 0, 0.92, cue === 'mod-tick' ? 3 : 0);
  };

  const onFile = async (cue: Cue, file: File | undefined) => {
    if (!file) return;
    const ok = await loadCustomSample(cue, file);
    if (ok) {
      if (!sound) setSoundEnabled(true);
      sfx(cue, 0, 0.95);
    }
  };

  return (
    <div className="st-pane">
      <section className="st-sec">
        <div className="st-sec__head st-sec__head--row">
          <div>
            <h4>3-Bus Web Audio Mixer</h4>
            <small>Procedural Web Audio foley and elemental synthesis. Runs offline in the single-file bundle.</small>
          </div>
          <button
            type="button"
            className="st-switch"
            role="switch"
            aria-checked={sound}
            onClick={() => {
              toggleSound();
              if (!sound) sfx('turn-bell', 20, 0.75);
            }}
          >
            <span>{sound ? 'SOUND ON' : 'MUTED'}</span>
          </button>
        </div>

        <div className="st-faders">
          <label className="st-fader">
            <span className="st-fader__lbl">
              <b>Master Output</b>
              <small>Global level for all audio buses</small>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(masterVol * 100)}
              onChange={(e) => setMasterVol(Number(e.target.value) / 100)}
            />
            <em>{Math.round(masterVol * 100)}%</em>
          </label>
          <label className="st-fader">
            <span className="st-fader__lbl">
              <b>SFX &amp; Foley</b>
              <small>Dice clacks, blades, thunder, shield wards, coins &amp; cards</small>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(sfxVol * 100)}
              onChange={(e) => setSfxVol(Number(e.target.value) / 100)}
            />
            <em>{Math.round(sfxVol * 100)}%</em>
          </label>
          <label className="st-fader">
            <span className="st-fader__lbl">
              <b>Ambient Table Bed</b>
              <small>Subtle opt-in tavern hearth &amp; candlelight room tone</small>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(ambientVol * 100)}
              onChange={(e) => setAmbientVol(Number(e.target.value) / 100)}
            />
            <em>{ambientVol <= 0.01 ? 'Off' : `${Math.round(ambientVol * 100)}%`}</em>
          </label>
        </div>
      </section>

      <section className="st-sec">
        <div className="st-sec__head">
          <h4>Soundboard Audition</h4>
          <small>Click any cue to audition it live (automatically unmutes audio).</small>
        </div>
        <div className="st-cues">
          {SOUNDBOARD_CUES.map((item) => (
            <button key={item.cue} type="button" className="st-cue" onClick={() => audition(item.cue)}>
              <small>{item.group}</small>
              <b>{item.label}</b>
            </button>
          ))}
        </div>
      </section>

      <section className="st-sec">
        <div className="st-sec__head">
          <h4>Custom Foley Sample Overrides (MP3 / WAV / ElevenLabs)</h4>
          <small>
            Drop your own audio files into any of the {SAMPLE_SLOTS.length} cue slots to replace the built-in synth (saved locally in browser).
          </small>
        </div>
        <div className="st-samples">
          {SAMPLE_SLOTS.map((slot) => {
            const customName = loaded[slot.cue];
            return (
              <div key={slot.cue} className="st-sample">
                <div className="st-sample__info">
                  <b>{slot.label}</b>
                  <small>{customName ?? slot.hint}</small>
                </div>
                <div className="st-sample__acts">
                  <button type="button" className="hv-iconbtn" onClick={() => audition(slot.cue)}>
                    Play
                  </button>
                  <label className="hv-iconbtn">
                    <input
                      type="file"
                      accept="audio/*"
                      className="sr-only"
                      onChange={(e) => {
                        void onFile(slot.cue, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    {customName ? 'Swap' : 'Load'}
                  </label>
                  {customName && (
                    <button
                      type="button"
                      className="hv-iconbtn hv-iconbtn--danger"
                      onClick={() => clearCustomSample(slot.cue)}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// TAB 3: GAMEPLAY, AUTHORING & TABLE RULINGS
// =============================================================================
function GameplayTab({ onClose }: { onClose(): void }) {
  const { live, act } = usePlay();
  const maxHpPerLevel = useSheet((s) => s.character.settings.houseRules.maxHpPerLevel);
  const editAll = useEditMode((s) => s.all);
  const toggleEdit = useEditMode((s) => s.toggleAll);
  const dmCopyFormat = usePrefs((s) => s.dmCopyFormat);
  const setDmCopyFormat = usePrefs((s) => s.setDmCopyFormat);

  return (
    <div className="st-pane">
      <section className="st-sec">
        <div className="st-sec__head">
          <h4>AI-DM Dispatch &amp; Authoring</h4>
          <small>Configure how rolls copy to your clipboard and toggle full-sheet inline editing.</small>
        </div>

        <div className="st-rows">
          <div className="st-row">
            <div className="st-row__txt">
              <b>Auto-Copy Rolls to Clipboard</b>
              <small>Every roll or combat action is automatically copied so you can paste straight into your AI DM or VTT chat.</small>
            </div>
            <button
              type="button"
              className="st-switch"
              role="switch"
              aria-checked={live.autoCopy}
              onClick={() => {
                sfx('click');
                act.toggleAutoCopy();
              }}
            >
              <span>{live.autoCopy ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="st-row">
            <div className="st-row__txt">
              <b>Turn Chronicle Dispatch Format</b>
              <small>Compact single-line log or Detailed with live HP, AC, Round, and Concentration context.</small>
            </div>
            <div className="hv-seg" role="group" aria-label="DM copy format">
              {([
                ['compact', 'Compact'],
                ['detailed', 'Detailed'],
              ] as [DmCopyFormat, string][]).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={dmCopyFormat === val}
                  onClick={() => {
                    sfx('click');
                    setDmCopyFormat(val);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="st-row">
            <div className="st-row__txt">
              <b>Sheet Edit Mode</b>
              <small>Unlocks inline editing for identity, abilities, HP, attacks, spells, features, and pools (also F2 anytime).</small>
            </div>
            <button
              type="button"
              className="st-switch"
              role="switch"
              aria-checked={editAll}
              onClick={() => {
                sfx('click');
                toggleEdit();
              }}
            >
              <span>{editAll ? 'EDITING' : 'PLAY'}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="st-sec">
        <div className="st-sec__head">
          <h4>5e House Rules &amp; Table Rulings</h4>
          <small>Per-character table rules (tracked cleanly in Undo history and exported with the character JSON).</small>
        </div>

        <div className="st-rows">
          <div className="st-row">
            <div className="st-row__txt">
              <b>Max Hit Points per Level</b>
              <small>Use maximum hit die value at every level instead of PHB average + 1.</small>
            </div>
            <button
              type="button"
              className="st-switch"
              role="switch"
              aria-checked={maxHpPerLevel}
              onClick={() => {
                sfx('click');
                run('setHouseRule', { id: 'maxHpPerLevel', on: !maxHpPerLevel });
              }}
            >
              <span>{maxHpPerLevel ? 'MAX HP' : 'PHB AVG'}</span>
            </button>
          </div>
        </div>

        <div className="st-jumps">
          <button
            type="button"
            className="st-jump"
            onClick={() => {
              sfx('scroll');
              onClose();
              act.openPanel('campaign');
            }}
          >
            <Icon name="book" size={16} />
            <span>
              <b>Open Table Rulings &amp; Campaign Journal</b>
              <small>Configure Booming Blade/Shadow Blade rulings, Boots mode, and session notes.</small>
            </span>
          </button>
          <button
            type="button"
            className="st-jump"
            onClick={() => {
              sfx('scroll');
              onClose();
              act.openPanel('levels');
            }}
          >
            <Icon name="spark" size={16} />
            <span>
              <b>Open Class &amp; Multiclass Roadmap</b>
              <small>Level up, adjust multiclass splits, and plan future feats or ASIs.</small>
            </span>
          </button>
        </div>

        <div className="st-warns">
          <WarnCount />
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// TAB 4: KEYBINDS REFERENCE (?)
// =============================================================================
function KeybindsTab() {
  return (
    <div className="st-pane">
      <div className="st-keys-grid">
        {KEYBIND_GROUPS.map((grp) => (
          <section key={grp.title} className="st-keygrp">
            <h4>{grp.title}</h4>
            <ul>
              {grp.items.map((item, idx) => (
                <li key={idx}>
                  <span className="st-keygrp__caps">
                    {item.keys.map((k) => (
                      <Key key={k}>{k}</Key>
                    ))}
                  </span>
                  <span className="st-keygrp__desc">{item.desc}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// TAB 5: SAVE DATA, EXPORTS & RESET
// =============================================================================
function DataTab({ onClose }: { onClose(): void }) {
  const character = useSheet((s) => s.character);
  const entries = useRoster((s) => s.entries);
  const exportRosterBundle = useRoster((s) => s.exportRosterBundle);
  const openHeroes = useModals((s) => s.openHeroes);

  const [status, setStatus] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [armedReset, setArmedReset] = useState(false);

  useEffect(() => {
    if (!armedReset) return;
    const t = window.setTimeout(() => setArmedReset(false), 4500);
    return () => window.clearTimeout(t);
  }, [armedReset]);

  const handleCopyMd = async () => {
    const md = buildDmMarkdown(character, derivedOf(character));
    const ok = await copyText(md);
    sfx('scroll');
    setStatus(
      ok
        ? { tone: 'ok', text: `Copied AI-DM Markdown for ${character.identity.name} (${md.length.toLocaleString()} chars).` }
        : { tone: 'bad', text: 'Clipboard unavailable — use Download .md instead.' },
    );
  };

  const handlePortable = async () => {
    setBusy(true);
    const res = await downloadPortable(character);
    setBusy(false);
    sfx('coin');
    setStatus(
      res.ok
        ? { tone: 'ok', text: `Exported portable single-file ${res.fileName} (${Math.round(res.bytes / 1024)} KB). Works 100% offline.` }
        : { tone: 'bad', text: res.error },
    );
  };

  const handleReset = () => {
    if (!armedReset) {
      setArmedReset(true);
      setStatus({ tone: 'info', text: 'Press Reset Active Character again within 4 seconds to restore default state (Undo Z still works).' });
      return;
    }
    setArmedReset(false);
    const res = run('resetCharacter');
    if (res.ok) {
      sfx('click');
      useRoster.getState().syncActive();
      setStatus({ tone: 'ok', text: 'Character restored to default state. Press Z to undo.' });
    }
  };

  return (
    <div className="st-pane">
      {status && (
        <div className="hv-banner" data-tone={status.tone === 'bad' ? 'bad' : 'ok'} role="status">
          <span>{status.text}</span>
          <button type="button" className="hv-banner__x" onClick={() => setStatus(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <section className="st-sec">
        <div className="st-sec__head">
          <h4>Export Active Hero — {character.identity.name}</h4>
          <small>All exports work 100% locally in your browser with zero external server required.</small>
        </div>

        <div className="st-data-grid">
          <button
            type="button"
            className="st-action"
            onClick={() => {
              sfx('scroll');
              downloadCharacterJson(character);
              setStatus({ tone: 'ok', text: `Downloaded JSON for ${character.identity.name}.` });
            }}
          >
            <b>Save Character (.json)</b>
            <small>Lossless Schema v3 record including portrait, journal, and progression.</small>
          </button>

          <button type="button" className="st-action" disabled={busy} onClick={() => void handlePortable()}>
            <b>{busy ? 'Bundling Portable HTML…' : 'Export Portable Single-File (.html)'}</b>
            <small>Self-contained offline web app with this hero preloaded inside.</small>
          </button>

          <button type="button" className="st-action" onClick={() => void handleCopyMd()}>
            <b>Copy AI-DM Markdown</b>
            <small>Structured summary ready to paste into any AI Game Master chat.</small>
          </button>

          <button
            type="button"
            className="st-action"
            onClick={() => {
              sfx('scroll');
              downloadMarkdown(character, buildDmMarkdown(character, derivedOf(character)));
              setStatus({ tone: 'ok', text: `Downloaded Markdown file for ${character.identity.name}.` });
            }}
          >
            <b>Download Markdown (.md)</b>
            <small>Plain-text character dossier for notes, Notion, Obsidian, or Discord.</small>
          </button>

          <button
            type="button"
            className="st-action"
            onClick={() => {
              sfx('click');
              onClose();
              window.setTimeout(() => printClassicSheet(), 60);
            }}
          >
            <b>Print Classic 4-Page Sheet</b>
            <small>Clean paper-ready print layout (also Ctrl/Cmd + P anywhere).</small>
          </button>

          <button
            type="button"
            className="st-action"
            onClick={() => {
              sfx('click');
              openHeroes('import');
            }}
          >
            <b>Import / Upload Character…</b>
            <small>Open Universal Importer (D&amp;D Beyond, Foundry VTT, JSON, HTML, Markdown).</small>
          </button>
        </div>
      </section>

      <section className="st-sec">
        <div className="st-sec__head">
          <h4>Vault Backup &amp; Safety</h4>
          <small>Back up your entire {Math.max(1, entries.length)}-hero roster or reset the active sheet cleanly.</small>
        </div>

        <div className="st-data-foot">
          <button
            type="button"
            className="hv-btn"
            onClick={() => {
              sfx('scroll');
              downloadText(`Hero_Vault_Backup_${new Date().toISOString().slice(0, 10)}.json`, exportRosterBundle(), 'application/json');
              setStatus({ tone: 'ok', text: `Backed up ${Math.max(1, entries.length)} hero(es) to JSON.` });
            }}
          >
            Backup Full Hero Vault (.json)
          </button>

          <button
            type="button"
            className={armedReset ? 'hv-btn hv-btn--danger-armed' : 'hv-btn hv-btn--danger'}
            onClick={handleReset}
          >
            {armedReset ? 'Click Again to Confirm Reset' : 'Reset Active Character'}
          </button>
        </div>
      </section>

      <footer className="st-about">
        <b>Offline Tabletop Engine · Schema v3</b>
        <span>
          13 Classes · 124+ Subclasses (2014–2023) · 52+ Races &amp; Lineages · 34+ Backgrounds · 48+ Feats · 56+ Multi-Book Spells ·
          Full Custom Homebrew · 100% Local &amp; Zero External Telemetry
        </span>
      </footer>
    </div>
  );
}

// =============================================================================
// ROOT SETTINGS MODAL SHELL
// =============================================================================
export function SettingsModal() {
  const open = useModals((s) => s.open === 'settings');
  const tab = useModals((s) => s.settingsTab);
  const setTab = useModals((s) => s.setSettingsTab);
  const close = useModals((s) => s.close);
  const { live } = usePlay();

  if (!open) return null;

  const activeSkin = THEMES.find((t) => t.id === live.theme) ?? THEMES[0]!;
  const nav: { id: SettingsTab; label: string; icon: string }[] = [
    { id: 'visuals', label: 'Visuals & GPU', icon: 'sun' },
    { id: 'audio', label: 'Audio Studio', icon: 'spark' },
    { id: 'gameplay', label: 'Gameplay & Rules', icon: 'book' },
    { id: 'keybinds', label: 'Keybinds (?)', icon: 'panel' },
    { id: 'data', label: 'Data & Exports', icon: 'scroll' },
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
      <div className="aaa-modal aaa-modal--settings" role="dialog" aria-modal="true" aria-label="Settings and game preferences">
        <ModalSculptOverlay />
        <header className="aaa-modal__head">
          <div className="aaa-modal__brand">
            <span className="aaa-modal__seal" aria-hidden="true">
              <Icon name="gear" size={18} />
            </span>
            <div>
              <span className="aaa-modal__kicker">Options · {activeSkin.name}</span>
              <h2>Settings</h2>
            </div>
          </div>

          <nav className="aaa-modal__tabs" role="tablist" aria-label="Settings categories">
            {nav.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="aaa-modal__tab"
                aria-selected={tab === item.id}
                onClick={() => {
                  sfx('click');
                  setTab(item.id);
                }}
              >
                <Icon name={item.icon} size={13} />
                <b>{item.label}</b>
              </button>
            ))}
          </nav>

          <button
            type="button"
            className="aaa-modal__close"
            aria-label="Close Settings"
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
          {tab === 'visuals' && <VisualsTab />}
          {tab === 'audio' && <AudioTab />}
          {tab === 'gameplay' && <GameplayTab onClose={close} />}
          {tab === 'keybinds' && <KeybindsTab />}
          {tab === 'data' && <DataTab onClose={close} />}
        </div>
      </div>
    </div>
  );
}
