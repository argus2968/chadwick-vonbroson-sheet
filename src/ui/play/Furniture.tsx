import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { usePlay } from '../view/PlayContext';
import { PANELS } from './Hud';

/**
 * The colour bar in the page margin, as on a press sheet. It is the working key to the four spot
 * inks: what each one means everywhere on the sheet.
 */
export function ColourBar() {
  const inks = [
    { id: 'danger', name: 'Damage, disadvantage' },
    { id: 'buff', name: 'Advantage, healing' },
    { id: 'magic', name: 'Magic' },
    { id: 'control', name: 'Press to act' },
  ];
  return (
    <aside className="colourbar" aria-label="Key to the inks">
      <svg className="colourbar__reg" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1" />
        <path d="M8 0v16M0 8h16" stroke="currentColor" strokeWidth="1" />
      </svg>
      {inks.map((k) => (
        <span key={k.id} className="colourbar__ink" data-ink={k.id} title={k.name}>
          <i />
          <span>{k.name}</span>
        </span>
      ))}
    </aside>
  );
}

/** Folder tabs standing along the edge of the page: the inserts in the dossier. */
export function FolderTabs() {
  const { live, act } = usePlay();
  return (
    <nav className="tabsedge" aria-label="Panels">
      {PANELS.map((p) => (
        <button key={p.id} type="button" className="tabsedge__tab" aria-pressed={live.panel === p.id} onClick={() => act.togglePanel(p.id)}>
          <kbd>{p.hotkey}</kbd>
          <span>{p.name}</span>
        </button>
      ))}
    </nav>
  );
}

type Pull = (kind: 'turn' | 'short' | 'long') => void;
const SqueegeeCtx = createContext<Pull>(() => {});

/**
 * A squeegee pull: one pass of ink across the sheet when something is restored. A new turn is a
 * quick pass over the turn marks; a rest is a pass over the whole page.
 */
export function SqueegeeProvider({ children }: { children: ReactNode }) {
  const [pulls, setPulls] = useState<{ id: number; kind: 'turn' | 'short' | 'long' }[]>([]);
  const pull = useCallback<Pull>((kind) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (kind === 'turn') {
      const el = document.querySelector<HTMLElement>('[data-squeegee="turn"]');
      if (!el) return;
      el.dataset.pull = '0';
      void el.offsetWidth;
      el.dataset.pull = '1';
      return;
    }
    const id = Date.now();
    setPulls((p) => [...p, { id, kind }]);
    window.setTimeout(() => setPulls((p) => p.filter((x) => x.id !== id)), kind === 'long' ? 1300 : 800);
  }, []);
  return (
    <SqueegeeCtx.Provider value={pull}>
      {children}
      {pulls.map((p) => (
        <div key={p.id} className="squeegee" data-kind={p.kind} aria-hidden="true">
          <i />
        </div>
      ))}
    </SqueegeeCtx.Provider>
  );
}

export const useSqueegee = (): Pull => useContext(SqueegeeCtx);
