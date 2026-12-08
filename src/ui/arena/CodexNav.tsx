/**
 * CodexNav: Horizontal RPG Codex Navigation Bar mounted directly beneath the Arena HUD.
 * Replaces the buried sideways vertical right-edge tab strip with clear, instant 1-click access to:
 *   Arena · Sheet [C] · Inventory [I] · Spellbook [S] · Features [F] · Journal [J] · Levels [L]
 * plus a live Pinned status badge and 1-click 4-Skin Switcher pills (Paper · Dark · Grimoire · Vellum).
 */
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { THEMES } from '../prefs';
import { PANELS } from '../play/panels';
import { usePins } from '../play/pins';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import type { PanelId } from '../view/controller';

const PANEL_ICON: Record<PanelId, string> = {
  sheet: 'scroll',
  inventory: 'bag',
  spells: 'spark',
  features: 'shield',
  campaign: 'book',
  levels: 'flag',
};

const NAV_ORDER: readonly PanelId[] = ['sheet', 'inventory', 'spells', 'features', 'campaign', 'levels'];

export function CodexNav() {
  const { live, act } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const unpin = usePins((s) => s.unpin);

  const ordered = NAV_ORDER.map((id) => PANELS.find((p) => p.id === id)!).filter(Boolean);
  // Arena is active when no full-stage overlay panel is covering it (a pinned panel sits beside it!)
  const overlayPanel = live.panel && live.panel !== pinned ? live.panel : null;
  const arenaActive = !overlayPanel;

  return (
    <nav className="codex-nav" aria-label="Character Codex and Skins">
      <div className="codex-nav__tabs" role="tablist" aria-label="Play views and dossiers">
        <button
          type="button"
          role="tab"
          className="cnav__btn"
          data-active={arenaActive || undefined}
          aria-selected={arenaActive}
          onClick={(e) => {
            sfx('click');
            if (live.panel) act.closePanel();
            if (e.detail > 0) e.currentTarget.blur();
          }}
        >
          <Icon name="sword" size={13} />
          <span>Arena</span>
          {arenaActive && <i className="cnav__bar" aria-hidden="true" />}
        </button>

        {ordered.map((p) => {
          const isOpen = live.panel === p.id;
          const isPinned = pinned === p.id;
          const active = isOpen || isPinned;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              className="cnav__btn"
              data-panel-tab={p.id}
              data-active={active || undefined}
              data-pinned={isPinned || undefined}
              aria-selected={active}
              aria-label={`${p.name} (${p.hotkey})${isPinned ? ', pinned open beside Arena' : ''}`}
              onClick={(e) => {
                sfx('page-turn', 0, 0.72);
                if (e.detail > 0) e.currentTarget.blur();
                if (isPinned && !isOpen) {
                  // Clicking an already-pinned tab focuses/unpins cleanly or opens it
                  unpin();
                  return;
                }
                act.togglePanel(p.id);
              }}
            >
              <Icon name={PANEL_ICON[p.id]} size={13} />
              <span>{p.id === 'sheet' ? 'Sheet' : p.id === 'spells' ? 'Spellbook' : p.id === 'campaign' ? 'Journal' : p.name}</span>
              {isPinned && (
                <span className="cnav__pin" title="Pinned beside Arena">
                  <Icon name="pin" size={10} />
                </span>
              )}
              <Key>{p.hotkey}</Key>
              {overlayPanel === p.id && <i className="cnav__bar" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="codex-nav__right">
        {pinned && (
          <button
            type="button"
            className="cnav__pinned-pill"
            title="Unpin docked Codex panel"
            onClick={() => {
              sfx('click');
              unpin();
            }}
          >
            <Icon name="pin" size={11} />
            <span>
              Pinned:{' '}
              {pinned === 'sheet'
                ? 'Sheet'
                : pinned === 'spells'
                  ? 'Spellbook'
                  : pinned === 'campaign'
                    ? 'Journal'
                    : (PANELS.find((p) => p.id === pinned)?.name ?? pinned)}
            </span>
            <Icon name="close" size={10} />
          </button>
        )}

        <div className="skin-strip" role="group" aria-label="Visual skin">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="skin-pill"
              data-skin-opt={t.id}
              aria-pressed={live.theme === t.id}
              title={`Switch to ${t.name} skin`}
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
      </div>
    </nav>
  );
}
