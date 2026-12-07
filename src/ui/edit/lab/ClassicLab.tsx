/**
 * Lab view of panel C on the real store (?view=classic): the panel as it sits in the insert, at
 * the insert's width. Used for the export check (page count, print, portable file) before the
 * panel host registers it.
 */
import { useSheet } from '../../../store/store';
import { ClassicPanel } from '../../panels/ClassicPanel';
import { bootResult } from '../../../export/boot';

export function ClassicLab() {
  const name = useSheet((s) => s.character.identity.name);
  const origin = useSheet((s) => s.origin);
  return (
    <main className="lab lab--insert">
      <header className="lab-insert__head">
        <h1>Classic sheet</h1>
        <kbd>C</kbd>
        <span className="lab-insert__who" data-testid="who">
          {name} · loaded from {origin} · embedded: {bootResult()}
        </span>
      </header>
      <div className="lab-insert__body">
        <ClassicPanel />
      </div>
    </main>
  );
}
