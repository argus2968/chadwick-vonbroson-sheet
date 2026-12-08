/**
 * StartMenu: Full-Viewport Authored RPG Title Screen & Campaign Launcher.
 *
 * Rendered in the exact unified One Artstyle, Four Themes visual direction
 * (Spider-Verse halftone print dots × Hades forged plaques × Arcane gilded brass × Swiss grid)
 * over the live WebGL2 ArenaMatCanvas backdrop.
 *
 * Features:
 *   - Continue Adventure (featured primary CTA with active hero dossier)
 *   - Guided Character Creation (Full D&D Beyond-style 8-step builder)
 *   - Quick / Freeform Builder (Single-screen expert multiclass forge + randomizer)
 *   - Hero Vault & Party Roster + 1-click saved hero carousel & starter builds
 *   - Universal Character Import (D&D Beyond, Foundry VTT, JSON, HTML, Markdown)
 *   - Options, Audio Studio & Live 4-Theme Skin Switcher right on the Title Screen
 */
import { useEffect } from 'react';
import { ICONIC_PRESETS, forgeCharacter } from '../../model/catalog/expanded5e';
import { derivedOf } from '../../export/derived';
import { useRoster } from '../../store/roster';
import { ArenaMatCanvas } from '../gpu/ArenaMatCanvas';
import { Icon } from '../icons';
import { THEMES } from '../prefs';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { ClassCrestSvg } from './ClassCrests';
import { defaultPortraitFor } from './defaultPortraits';
import { resetArenaTable } from './HeroesVaultModal';
import { useModals } from './modals';
import { useGameNav } from './navigation';
import { CornerSculpture, PlaqueCrestAccent } from './SculptedFrames';

function monogramOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'H';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function StartMenu() {
  const { view, live, act } = usePlay();
  const entries = useRoster((s) => s.entries);
  const activeId = useRoster((s) => s.activeId);
  const hydrate = useRoster((s) => s.hydrate);
  const syncActive = useRoster((s) => s.syncActive);
  const switchTo = useRoster((s) => s.switchTo);
  const addCharacterAndSwitch = useRoster((s) => s.addCharacterAndSwitch);

  const goArena = useGameNav((s) => s.goArena);
  const goBuilder = useGameNav((s) => s.goBuilder);
  const openLevelUp = useGameNav((s) => s.openLevelUp);
  const openHeroes = useModals((s) => s.openHeroes);
  const openSettings = useModals((s) => s.openSettings);

  useEffect(() => {
    if (entries.length === 0) hydrate();
    else syncActive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeEntry = entries.find((e) => e.id === activeId) ?? entries[0];
  const hero = activeEntry?.character;
  const heroDerived = hero ? derivedOf(hero) : null;
  const heroPortrait =
    hero?.identity.portrait && hero.identity.portrait.startsWith('data:image/')
      ? hero.identity.portrait
      : defaultPortraitFor(view.identity.name);
  const heroClassId = hero?.classes?.[0]?.id ?? 'rogue';
  const hpCur = hero ? hero.vitals.hp : live.hp;
  const hpMax = heroDerived ? heroDerived.hp.max : view.vitals.hpMax;
  const hpPct = Math.max(0, Math.min(100, Math.round((hpCur / Math.max(1, hpMax)) * 100)));
  const acVal = heroDerived ? heroDerived.ac.total.total : view.vitals.ac;
  const initVal = heroDerived ? heroDerived.initiative.bonus.total : view.vitals.initiative.bonus;
  const pbVal = heroDerived ? heroDerived.proficiencyBonus : Math.ceil(view.identity.level / 4) + 1;
  const percVal = heroDerived ? 10 + heroDerived.skills.perception.bonus.total : 10;
  const theme = live.theme;

  const launchHero = (id: string, enterArena = false) => {
    sfx('click');
    if (id !== activeId) {
      switchTo(id);
      resetArenaTable(act.dismissRoll);
    }
    if (enterArena) goArena();
  };

  return (
    <main className="smenu" data-theme-frame={theme} aria-label="Chronicle and Steel Start Menu">
      {/* Living WebGL2 Architectural & Halftone Backdrop */}
      <div className="smenu__bg" aria-hidden="true">
        <ArenaMatCanvas />
        <div className="smenu__vignette" />
      </div>

      {/* Sculpted 4-Corner Viewport Frame */}
      <div className="smenu__frame" aria-hidden="true">
        <CornerSculpture theme={theme} pos="tl" size={62} />
        <CornerSculpture theme={theme} pos="tr" size={62} />
        <CornerSculpture theme={theme} pos="bl" size={56} />
        <CornerSculpture theme={theme} pos="br" size={56} />
      </div>

      <div className="smenu__shell">
        {/* Top Masthead Bar: Title Crest + Live 4-Theme Skin Selector */}
        <header className="smenu__mast">
          <div className="smenu__brand">
            <div className="smenu__crest" aria-hidden="true">
              <PlaqueCrestAccent theme={theme} />
            </div>
            <div className="smenu__brand-txt">
              <span className="smenu__eyebrow">5E TABLETOP ENGINE · 2014–2023 MULTI-BOOK EDITION</span>
              <h1 className="smenu__title" data-text="CHRONICLE & STEEL">
                CHRONICLE &amp; STEEL
              </h1>
            </div>
          </div>

          <div className="smenu__themes" role="group" aria-label="Select visual theme">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="skin-pill"
                data-skin-opt={t.id}
                aria-pressed={live.theme === t.id}
                onClick={() => {
                  sfx('click');
                  act.setTheme(t.id);
                }}
              >
                <i className="hud-theme__dot" data-theme={t.id} aria-hidden="true" />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </header>

        {/* Main Asymmetric 2-Column Title Screen Stage */}
        <div className="smenu__stage">
          {/* LEFT COLUMN: Monumental Sculpted Game Command Menu */}
          <nav className="smenu__nav" aria-label="Main game menu">
            <button
              type="button"
              className="smenu__cta smenu__cta--primary"
              data-menu-action="continue"
              onClick={() => {
                sfx('turn-bell', 0, 0.7);
                goArena();
              }}
            >
              <span className="smenu__cta-num">01</span>
              <span className="smenu__cta-copy">
                <b>CONTINUE ADVENTURE</b>
                <small>
                  Resume as {view.identity.name} · Lv {view.identity.level}{' '}
                  {view.identity.classes.map((c) => c.name).join(' / ')}
                </small>
              </span>
              <span className="smenu__cta-go" aria-hidden="true">
                PLAY →
              </span>
            </button>

            <div className="smenu__create-pair">
              <button
                type="button"
                className="smenu__cta smenu__cta--guided"
                data-menu-action="builder-guided"
                onClick={() => {
                  sfx('page-turn', 0, 0.8);
                  goBuilder('guided');
                }}
              >
                <span className="smenu__cta-num">02</span>
                <span className="smenu__cta-copy">
                  <b>GUIDED CHARACTER BUILDER</b>
                  <small>Full D&amp;D Beyond-style 8-step walkthrough · Rules, Species, Class, Abilities, Gear &amp; Spells</small>
                </span>
                <Icon name="spark" size={16} />
              </button>

              <button
                type="button"
                className="smenu__cta smenu__cta--freeform"
                data-menu-action="builder-freeform"
                onClick={() => {
                  sfx('click');
                  goBuilder('freeform');
                }}
              >
                <span className="smenu__cta-num">03</span>
                <span className="smenu__cta-copy">
                  <b>QUICK / FREEFORM BUILDER</b>
                  <small>Single-sheet expert multiclass forge, 1-click randomizer &amp; custom homebrew</small>
                </span>
                <Icon name="bolt" size={16} />
              </button>
            </div>

            <div className="smenu__subgrid">
              <button
                type="button"
                className="smenu__tile"
                data-menu-action="vault"
                onClick={() => {
                  sfx('click');
                  openHeroes('vault');
                }}
              >
                <Icon name="shield" size={16} />
                <div>
                  <b>Hero Vault &amp; Party</b>
                  <small>{entries.length} saved hero{entries.length === 1 ? '' : 'es'} · Backups</small>
                </div>
              </button>

              <button
                type="button"
                className="smenu__tile"
                data-menu-action="import"
                onClick={() => {
                  sfx('click');
                  openHeroes('import');
                }}
              >
                <Icon name="scroll" size={16} />
                <div>
                  <b>Import Character</b>
                  <small>D&amp;D Beyond · Foundry · JSON · MD</small>
                </div>
              </button>

              <button
                type="button"
                className="smenu__tile"
                data-menu-action="campaign"
                onClick={() => {
                  sfx('page-turn', 0, 0.72);
                  goArena();
                  act.openPanel('campaign');
                }}
              >
                <Icon name="book" size={16} />
                <div>
                  <b>Campaign &amp; Management</b>
                  <small>XP, Party Roster, Journal &amp; Rulings</small>
                </div>
              </button>

              <button
                type="button"
                className="smenu__tile"
                data-menu-action="settings"
                onClick={() => {
                  sfx('click');
                  openSettings('visuals');
                }}
              >
                <Icon name="gear" size={16} />
                <div>
                  <b>Options &amp; Audio Studio</b>
                  <small>3D Dice, GPU VFX, Mixer &amp; Keybinds</small>
                </div>
              </button>
            </div>
          </nav>

          {/* RIGHT COLUMN: Active Hero Showcase Plaque + Quick Party Switcher */}
          <section className="smenu__showcase" aria-label="Active hero showcase and party roster">
            <article className="smenu__dossier">
              <div className="smenu__dossier-top">
                <div className="smenu__portrait">
                  {heroPortrait ? (
                    <img src={heroPortrait} alt={view.identity.name} />
                  ) : (
                    <ClassCrestSvg classId={heroClassId} monogram={monogramOf(view.identity.name)} size={108} />
                  )}
                  <span className="smenu__lv-badge">LV {view.identity.level}</span>
                </div>

                <div className="smenu__hero-meta">
                  <span className="smenu__eyebrow">ACTIVE CHAMPION</span>
                  <h2 className="smenu__hero-name">{view.identity.name}</h2>
                  <p className="smenu__hero-cls">
                    {hero?.identity.classLabel || view.identity.classes.map((c) => `${c.name} ${c.level}`).join(' / ')}
                  </p>
                  <p className="smenu__hero-race">
                    {view.identity.race} · {hero?.identity.background || 'Adventurer'} · {hero?.identity.alignment || 'Neutral'}
                  </p>

                  <div className="smenu__hp-bar">
                    <div className="smenu__hp-row">
                      <span>HIT POINTS</span>
                      <b>
                        {hpCur} / {hpMax}
                      </b>
                    </div>
                    <div className="smenu__hp-track" aria-hidden="true">
                      <i style={{ width: `${hpPct}%` }} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="smenu__stats">
                <div className="smenu__stat">
                  <small>ARMOR</small>
                  <b>{acVal}</b>
                </div>
                <div className="smenu__stat">
                  <small>INIT</small>
                  <b>{initVal >= 0 ? `+${initVal}` : initVal}</b>
                </div>
                <div className="smenu__stat">
                  <small>PROF</small>
                  <b>+{pbVal}</b>
                </div>
                <div className="smenu__stat">
                  <small>PASSIVE PERC</small>
                  <b>{percVal}</b>
                </div>
                <div className="smenu__stat">
                  <small>SPELL DC</small>
                  <b>{view.vitals.spellSaveDc}</b>
                </div>
              </div>

              <div className="smenu__dossier-acts">
                <button
                  type="button"
                  className="smenu__mini-btn smenu__mini-btn--go"
                  onClick={() => {
                    sfx('click');
                    goArena();
                  }}
                >
                  <Icon name="sword" size={13} />
                  <span>Enter Arena</span>
                </button>
                <button
                  type="button"
                  className="smenu__mini-btn"
                  disabled={view.identity.level >= 20}
                  onClick={() => {
                    sfx('click');
                    openLevelUp();
                  }}
                >
                  <Icon name="spark" size={13} />
                  <span>Level Up (+1)</span>
                </button>
                <button
                  type="button"
                  className="smenu__mini-btn"
                  data-menu-action="edit-hero"
                  onClick={() => {
                    sfx('click');
                    useGameNav.getState().goEditHero(activeId, 'freeform');
                  }}
                >
                  <Icon name="feather" size={13} />
                  <span>Edit / Respec</span>
                </button>
                <button
                  type="button"
                  className="smenu__mini-btn"
                  onClick={() => {
                    sfx('page-turn', 0, 0.72);
                    goArena();
                    act.openPanel('sheet');
                  }}
                >
                  <Icon name="scroll" size={13} />
                  <span>Classic Sheet</span>
                </button>
                <button
                  type="button"
                  className="smenu__mini-btn"
                  onClick={() => {
                    sfx('page-turn', 0, 0.72);
                    goArena();
                    act.openPanel('inventory');
                  }}
                >
                  <Icon name="bag" size={13} />
                  <span>Inventory</span>
                </button>
              </div>
            </article>

            {/* Quick-Switch Saved Party Strip */}
            <div className="smenu__roster">
              <header className="smenu__roster-head">
                <span className="smenu__eyebrow">QUICK HERO SELECT ({entries.length})</span>
                <button
                  type="button"
                  className="smenu__link"
                  onClick={() => {
                    sfx('click');
                    openHeroes('vault');
                  }}
                >
                  Manage All →
                </button>
              </header>

              <div className="smenu__party">
                {entries.map((entry) => {
                  const isActive = entry.id === activeId;
                  const ch = entry.character;
                  const d = derivedOf(ch);
                  const img =
                    ch.identity.portrait && ch.identity.portrait.startsWith('data:image/')
                      ? ch.identity.portrait
                      : defaultPortraitFor(ch.identity.name);
                  const clsId = ch.classes?.[0]?.id ?? 'fighter';

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className="smenu__hero-chip"
                      data-active={isActive || undefined}
                      onClick={() => launchHero(entry.id, false)}
                      onDoubleClick={() => launchHero(entry.id, true)}
                      title="Click to select hero · Double-click to enter Arena"
                    >
                      <span className="smenu__hero-chip-ava" aria-hidden="true">
                        {img ? (
                          <img src={img} alt="" />
                        ) : (
                          <ClassCrestSvg classId={clsId} monogram={monogramOf(ch.identity.name)} size={38} />
                        )}
                      </span>
                      <span className="smenu__hero-chip-txt">
                        <b>{ch.identity.name}</b>
                        <small>{entry.summary}</small>
                        <em>
                          HP {ch.vitals.hp}/{d.hp.max} · AC {d.ac.total.total}
                        </em>
                      </span>
                    </button>
                  );
                })}

                {/* Fast 1-Click Starter Build Spawner right on the Title Screen when roster is small */}
                {entries.length < 4 && (
                  <button
                    type="button"
                    className="smenu__hero-chip smenu__hero-chip--add"
                    onClick={() => {
                      sfx('coin');
                      const preset = ICONIC_PRESETS[entries.length % ICONIC_PRESETS.length]!;
                      const built = forgeCharacter(preset.spec);
                      addCharacterAndSwitch(built, { logNote: `Added starter hero ${built.identity.name}.` });
                      resetArenaTable(act.dismissRoll);
                    }}
                  >
                    <span className="smenu__hero-chip-plus" aria-hidden="true">
                      <Icon name="plus" size={16} />
                    </span>
                    <span className="smenu__hero-chip-txt">
                      <b>Add Starter Hero</b>
                      <small>Instant Lv 5–7 multi-book hero</small>
                    </span>
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Bottom Status Footer */}
        <footer className="smenu__foot">
          <span>OFFLINE 5E ENGINE · ALL SAVES STORED LOCALLY</span>
          <span>52+ SPECIES · 13 CLASSES · 124+ SUBCLASSES · FULL GUIDED &amp; FREEFORM CREATION</span>
        </footer>
      </div>
    </main>
  );
}
