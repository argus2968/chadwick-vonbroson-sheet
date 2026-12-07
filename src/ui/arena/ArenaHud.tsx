/**
 * ArenaHud: Compact, Persona-angled full-width Command Bar (~90px tall).
 * Composed cleanly from focused modules under `src/ui/arena/hud/`.
 * Edit pencils stay cleanly hidden during normal combat and appear only when F2 Edit Mode is active.
 */
import type { ReactNode } from 'react';
import { Term } from '../primitives/Tooltip';
import { usePlay } from '../view/PlayContext';
import { useEditKeys, useEditMode, useEditing } from '../play/editing/editMode';
import { IdentEdit, NameEdit } from '../play/editing/mastEdits';
import { Pencil } from '../play/editing/parts';
import { RestSheet, useRestSheet } from '../play/widgets/RestSheet';
import { HudDefenseMove } from './hud/HudDefenseMove';
import { HudTools } from './hud/HudTools';
import { HudVitals } from './hud/HudVitals';
import { QuickLoadout } from './hud/QuickLoadout';

function T({ k, children }: { k: string | undefined; children: ReactNode }) {
  return k ? (
    <Term k={k} quiet>
      {children}
    </Term>
  ) : (
    <>{children}</>
  );
}

export function ArenaHud() {
  const { view, live } = usePlay();
  const editingName = useEditing('name');
  const anyEditing = useEditMode((s) => s.all || s.sections.length > 0);
  const restOpen = useRestSheet((s) => s.open !== null);
  useEditKeys(live.searchOpen || restOpen);
  const id = view.identity;

  return (
    <header
      className="ahud"
      data-down={live.atZero || undefined}
      data-low={live.hp <= view.vitals.hpMax / 4 || undefined}
      data-edit-mode={anyEditing || undefined}
    >
      <i className="ahud__trim" aria-hidden="true" />
      <div className="ahud__id">
        <div className="ahud__name-row">
          {editingName ? (
            <NameEdit />
          ) : (
            <h1 className="ahud__name" data-text={id.name}>
              {id.name}
            </h1>
          )}
          <Pencil section="name" label="name and classes" onSlab />
          <div className="ahud__ident" data-editing={editingName || undefined}>
            {editingName ? (
              <IdentEdit />
            ) : (
              <p className="ident">
                {id.classes.map((cl, i) => (
                  <span key={`${cl.name}${i}`} className="ident__c">
                    <T k={id.terms?.classes}>{cl.name}</T> <b className="ident__lv">{cl.level}</b>
                  </span>
                ))}
                <span className="ident__r">
                  <T k={id.terms?.level}>Lv {id.level}</T>
                </span>
                {id.race && (
                  <span className="ident__r">
                    <T k={id.terms?.race}>{id.race}</T>
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
        <QuickLoadout />
      </div>

      <HudVitals />
      <HudDefenseMove />
      <HudTools />
      <RestSheet />
    </header>
  );
}
