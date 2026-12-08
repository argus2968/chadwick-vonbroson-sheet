/** High-frequency combat utility controls + Audio Mixer + System Deck Popover (Skins, Characters, Authoring). */
import { useRef, useState } from 'react';
import type { RestKind } from '../../../engine/restPreview';
import { Icon } from '../../icons';
import { THEMES } from '../../prefs';
import { usePinColumns } from '../../panels/PanelHost';
import { Key } from '../../primitives/kit';
import { sfx } from '../../seams/sound';
import { usePlay } from '../../view/PlayContext';
import { useEditMode } from '../../play/editing/editMode';
import { EditTool } from '../../play/editing/parts';
import { usePins } from '../../play/pins';
import { useRestSheet } from '../../play/widgets/RestSheet';
import { WarnCount } from '../../play/widgets/RuleWarnings';
import { AudioPopover } from '../AudioPopover';
import { CharacterRoster } from '../CharacterRoster';
import { useDismissable } from '../primitives';

function SystemMenu() {
  const { live, act } = usePlay();
  const anyEditing = useEditMode((s) => s.all || s.sections.length > 0);
  const [open, setOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useDismissable(hostRef, open, () => setOpen(false), {
    ignoreClosest: '.tip',
  });

  const activeTheme = THEMES.find((t) => t.id === live.theme) ?? THEMES[0]!;

  return (
    <div className="sysmenu" ref={hostRef}>
      <button
        type="button"
        className="hud-btn hud-btn--sys"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-pressed={anyEditing || undefined}
        aria-label={`System deck (${activeTheme.name} skin, characters, settings, edit mode)`}
        onClick={() => {
          sfx('click');
          setOpen((v) => !v);
        }}
      >
        <i className="hud-theme__dot" data-theme={live.theme} aria-hidden="true" />
        <span>{anyEditing ? 'Editing' : 'Deck'}</span>
        {live.autoCopy && !anyEditing && <i className="sysmenu__pip" title="Auto-copy active" aria-hidden="true" />}
        <Icon name="chevron-down" size={9} />
      </button>

      {open && (
        <div className="sysmenu__panel" role="dialog" aria-label="System deck, skins, characters, and tools">
          <div className="sysmenu__sec">
            <span className="sysmenu__cap">Visual Skin</span>
            <div className="sysmenu__themes" role="group" aria-label="Visual skin">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="hud-theme"
                  aria-pressed={live.theme === t.id}
                  aria-label={`${t.name} skin`}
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

          <CharacterRoster onSwitched={() => setOpen(false)} />

          <div className="sysmenu__sec">
            <span className="sysmenu__cap">Play &amp; Authoring</span>
            <div className="sysmenu__grid">
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  sfx('click');
                  setOpen(false);
                  act.setSearchOpen(true);
                }}
              >
                <Icon name="search" size={11} />
                <span>Search Sheet</span>
                <Key>/</Key>
              </button>

              <EditTool />

              <button
                type="button"
                className="hud-btn"
                aria-pressed={live.autoCopy}
                onClick={() => {
                  sfx('click');
                  act.toggleAutoCopy();
                }}
                title="Automatically copy each roll to your clipboard for the AI DM"
              >
                <span>Auto-Copy</span>
                <em>{live.autoCopy ? 'ON' : 'OFF'}</em>
              </button>
            </div>
          </div>

          <div className="sysmenu__foot">
            <WarnCount />
          </div>
        </div>
      )}
    </div>
  );
}

export function HudTools() {
  const { live, act } = usePlay();
  const pinned = usePins((s) => s.pinned);
  const togglePin = usePins((s) => s.togglePin);
  const cols = usePinColumns();
  const restOpen = useRestSheet((s) => s.open);

  const rest = (kind: RestKind) => {
    sfx('click');
    useRestSheet.getState().show(kind, { hp: live.hp, hitDice: { ...live.hitDice } });
  };

  const sheetPinned = pinned === 'sheet';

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

        <SystemMenu />
      </div>
    </div>
  );
}
