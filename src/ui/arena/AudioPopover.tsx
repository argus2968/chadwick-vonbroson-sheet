/**
 * Audio Popover in the Arena HUD:
 * Controls the 3-bus reactive Web Audio engine (Master, SFX & Foley, opt-in Ambient),
 * lets the player audition foley cues, and supports loading custom ElevenLabs / WAV / MP3
 * sample overrides per slot.
 */
import { useEffect, useRef, useState } from 'react';
import { usePrefs } from '../prefs';
import {
  SAMPLE_SLOTS,
  clearCustomSample,
  getLoadedSamples,
  loadCustomSample,
  sfx,
  subscribeSound,
  type Cue,
} from '../seams/sound';

const TEST_CUES: { cue: Cue; label: string }[] = [
  { cue: 'card-play', label: 'Card' },
  { cue: 'flap', label: 'Dice' },
  { cue: 'mod-tick', label: '+Mod' },
  { cue: 'deflect', label: 'Shield' },
  { cue: 'crit-boom', label: 'Crit' },
  { cue: 'turn-bell', label: 'Turn' },
];

export function AudioPopover() {
  const sound = usePrefs((s) => s.sound);
  const masterVol = usePrefs((s) => s.masterVol);
  const sfxVol = usePrefs((s) => s.sfxVol);
  const ambientVol = usePrefs((s) => s.ambientVol);
  const toggleSound = usePrefs((s) => s.toggleSound);
  const setSoundEnabled = usePrefs((s) => s.setSoundEnabled);
  const setMasterVol = usePrefs((s) => s.setMasterVol);
  const setSfxVol = usePrefs((s) => s.setSfxVol);
  const setAmbientVol = usePrefs((s) => s.setAmbientVol);

  const [open, setOpen] = useState(false);
  const [packsOpen, setPacksOpen] = useState(false);
  const [loaded, setLoaded] = useState<Partial<Record<Cue, string>>>(() => getLoadedSamples());
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => subscribeSound(() => setLoaded(getLoadedSamples())), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (hostRef.current && !hostRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const audition = (cue: Cue) => {
    if (!sound) setSoundEnabled(true);
    sfx(cue, 0, 0.9, cue === 'mod-tick' ? 3 : 0);
  };

  const onFile = async (cue: Cue, file: File | undefined) => {
    if (!file) return;
    const ok = await loadCustomSample(cue, file);
    if (ok) {
      if (!sound) setSoundEnabled(true);
      sfx(cue, 0, 0.95);
    }
  };

  const customCount = Object.keys(loaded).length;

  return (
    <div className="apop" ref={hostRef}>
      <button
        type="button"
        className="hud-btn hud-btn--audio"
        aria-pressed={sound}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Audio mixer: ${sound ? 'on' : 'muted'}`}
        onClick={() => setOpen((v) => !v)}
      >
        <svg className="hud-btn__ico" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 6h3l4-3.5v11L5 10H2z" fill="currentColor" />
          {sound ? (
            <>
              <path d="M11 5.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M13 3.5a6.5 6.5 0 0 1 0 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </>
          ) : (
            <path d="M11 5.5l4 5m0-5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          )}
        </svg>
        <span>{sound ? 'Audio' : 'Muted'}</span>
      </button>

      {open && (
        <div className="apop__panel" role="dialog" aria-label="Audio mixer and sample packs">
          <header className="apop__head">
            <span className="apop__title">Sound Engine</span>
            <button
              type="button"
              className="apop__toggle"
              data-on={sound}
              aria-pressed={sound}
              onClick={() => {
                toggleSound();
                if (!sound) sfx('click', 30, 0.8);
              }}
            >
              {sound ? 'ON' : 'MUTED'}
            </button>
          </header>

          <div className="apop__buses">
            <label className="apop__slider">
              <span>Master</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(masterVol * 100)}
                onChange={(e) => setMasterVol(Number(e.target.value) / 100)}
              />
              <b>{Math.round(masterVol * 100)}%</b>
            </label>
            <label className="apop__slider">
              <span>SFX &amp; Foley</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(sfxVol * 100)}
                onChange={(e) => setSfxVol(Number(e.target.value) / 100)}
              />
              <b>{Math.round(sfxVol * 100)}%</b>
            </label>
            <label className="apop__slider">
              <span>Ambient</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(ambientVol * 100)}
                onChange={(e) => setAmbientVol(Number(e.target.value) / 100)}
              />
              <b>{ambientVol <= 0.01 ? 'Off' : `${Math.round(ambientVol * 100)}%`}</b>
            </label>
          </div>

          <div className="apop__test">
            <span className="apop__cap">Audition cues</span>
            <div className="apop__chips">
              {TEST_CUES.map((c) => (
                <button key={c.cue} type="button" className="apop__chip" onClick={() => audition(c.cue)}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="apop__packs">
            <button
              type="button"
              className="apop__packs-btn"
              aria-expanded={packsOpen}
              onClick={() => setPacksOpen((v) => !v)}
            >
              <span>Custom Sample Slots (MP3 / WAV)</span>
              <b>{customCount > 0 ? `${customCount}/10 loaded` : packsOpen ? 'Hide' : 'Open'}</b>
            </button>
            {packsOpen && (
              <ul className="apop__slots">
                {SAMPLE_SLOTS.map((slot) => {
                  const name = loaded[slot.cue];
                  return (
                    <li key={slot.cue} className="apop__slot">
                      <span className="apop__slot-info">
                        <b>{slot.label}</b>
                        <small>{name ?? slot.hint}</small>
                      </span>
                      <span className="apop__slot-act">
                        <label className="apop__upload">
                          <input
                            type="file"
                            accept="audio/*"
                            className="sr-only"
                            onChange={(e) => {
                              void onFile(slot.cue, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                          {name ? 'Swap' : 'Load'}
                        </label>
                        {name && (
                          <button
                            type="button"
                            className="apop__clear"
                            aria-label={`Reset ${slot.label} to procedural synth`}
                            onClick={() => clearCustomSample(slot.cue)}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
