/**
 * High-frequency combat utility controls + Quick Audio Popover + Dedicated AAA
 * `Heroes` (Hero Vault / Forge / Upload) & `Settings` (Skins / GPU / Audio / Rules / Keybinds / Data) buttons.
 */
import type { RestKind } from '../../../engine/restPreview';
import { useRoster } from '../../../store/roster';
import { Icon } from '../../icons';
import { THEMES } from '../../prefs';
import { usePinColumns } from '../../panels/PanelHost';
import { Key } from '../../primitives/kit';
import { sfx } from '../../seams/sound';
import { usePlay } from '../../view/PlayContext';
import { useEditMode } from '../../play/editing/editMode';
import { usePins } from '../../play/pins';
import { useRestSheet } from '../../play/widgets/RestSheet';
import { AudioPopover } from '../AudioPopover';
import { useModals } from '../modals';
import { useGameNav } from '../navigation';

export function HudTools() {
  const { live, act } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const togglePin = usePins((s) => s.togglePin);
  const cols = usePinColumns();
  const restOpen = useRestSheet((s) => s.open);
  const anyEditing = useEditMode((s) => s.all || s.sections.length > 0);
  const modalOpen = useModals((s) => s.open);
  const openHeroes = useModals((s) => s.openHeroes);
  const openSettings = useModals((s) => s.openSettings);
  const goStart = useGameNav((s) => s.goStart);
  const heroCount = useRoster((s) => s.entries.length);

  const rest = (kind: RestKind) => {
    sfx('click');
    useRestSheet.getState().show(kind, { hp: live.hp, hitDice: { ...live.hitDice } });
  };

  const sheetPinned = pinned === 'sheet';
  const activeTheme = THEMES.find((t) => t.id === live.theme) ?? THEMES[0]!;

  return (
    <div className="hud-tools">
      <div className="hud-tools__row">
        <span className="hud-pair" role="group" aria-label="Undo and redo">
          <button
            type="button"
            className="hud-btn hud-btn--step"
            disabled={live.undoDepth === 0}
            onClick={act.undo}
            aria-label={`Undo (${live.undoDepth})`}
          >
            Undo <b>{live.undoDepth}</b>
          </button>
          <button
            type="button"
            className="hud-btn hud-btn--step"
            disabled={live.redoDepth === 0}
            onClick={act.redo}
            aria-label={`Redo (${live.redoDepth})`}
          >
            Redo <b>{live.redoDepth}</b>
          </button>
        </span>

        <button
          type="button"
          className="hud-btn hud-btn--rest"
          aria-haspopup="dialog"
          aria-expanded={restOpen !== null}
          onClick={() => rest('short')}
        >
          Rest
        </button>

        <button
          type="button"
          className="hud-btn hud-btn--sheet"
          aria-pressed={sheetPinned || live.panel === 'sheet'}
          aria-label={sheetPinned ? 'Unpin Character Sheet' : 'Pin Character Sheet open beside Arena'}
          title="Keep Character Sheet open side-by-side beside the Arena (`)"
          onClick={() => {
            sfx('click');
            if (cols > 0) {
              togglePin('sheet');
              if (live.panel === 'sheet') act.closePanel();
            } else {
              act.togglePanel('sheet');
            }
          }}
        >
          <Icon name="pin" size={10} />
          <span>Pin Sheet</span>
          <Key>`</Key>
        </button>

        <button
          type="button"
          className="hud-btn hud-btn--menu"
          aria-label="Return to Start Menu"
          title="Return to Title Screen / Start Menu (all character progress stays saved)"
          onClick={() => {
            sfx('click');
            goStart();
          }}
        >
          <Icon name="flag" size={10} />
          <span>Menu</span>
        </button>
      </div>

      <div className="hud-tools__row">
        <button
          type="button"
          className="hud-btn hud-btn--icon"
          onClick={() => {
            sfx('click');
            act.setSearchOpen(true);
          }}
          aria-label="Search sheet (/)"
          title="Search sheet (/)"
        >
          <Icon name="search" size={11} />
          <Key>/</Key>
        </button>

        <AudioPopover />

        <button
          type="button"
          className="hud-btn hud-btn--heroes"
          aria-haspopup="dialog"
          aria-expanded={modalOpen === 'heroes'}
          aria-label="Hero Vault: switch characters, forge multi-book 5e heroes, or upload character sheets"
          title="Hero Vault: switch heroes, forge Lv 1–20 multiclass characters, or upload sheets"
          onClick={() => {
            sfx('click');
            openHeroes('vault');
          }}
        >
          <Icon name="shield" size={11} />
          <span>Heroes</span>
          {heroCount > 1 && <b className="hud-btn__count">{heroCount}</b>}
        </button>

        <button
          type="button"
          className="hud-btn hud-btn--sys"
          aria-haspopup="dialog"
          aria-expanded={modalOpen === 'settings'}
          aria-pressed={anyEditing || undefined}
          aria-label={`Settings (${activeTheme.name} skin, GPU visuals, audio studio, rules, keybinds, exports)`}
          title="Settings: skins, 3D dice & GPU VFX, audio studio, rules, keybinds (?), exports"
          onClick={() => {
            sfx('click');
            openSettings('visuals');
          }}
        >
          <i className="hud-theme__dot" data-theme={live.theme} aria-hidden="true" />
          <Icon name="gear" size={11} />
          <span>{anyEditing ? 'Editing' : 'Settings'}</span>
          {live.autoCopy && !anyEditing && <i className="sysmenu__pip" title="Auto-copy active" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
