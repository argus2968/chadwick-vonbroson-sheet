/**
 * The panels lab (panels-lab.html): one of panels I, S and F on the app's real store and engine,
 * inside an insert as wide as the window, with the rule cards. For headless frames and checks of
 * the panels on their own; the play screen mounts the same components through PanelHost.
 */
import '../../../../export/boot';
import { StrictMode, useEffect, useRef, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import './lab.css';
import { usePlayController } from '../../../view/adapter';
import { PlayProvider } from '../../../view/PlayContext';
import { TipProvider } from '../../../primitives/Tooltip';
import { configureTerms } from '../../../tooltips/source';
import { RULE_KEYS, rulesTerms } from '../../../tooltips/rules';
import { makeDynamicTerms } from '../../../tooltips/dynamic';
import { InventoryPanel } from '../../InventoryPanel';
import { SpellsPanel } from '../../SpellsPanel';
import { FeaturesPanel } from '../../FeaturesPanel';

const q = new URLSearchParams(window.location.search);
const PANELS: Record<string, [string, ComponentType]> = {
  inventory: ['Inventory', InventoryPanel],
  spells: ['Spells', SpellsPanel],
  features: ['Features & Playbook', FeaturesPanel],
};
configureTerms({ base: rulesTerms, listed: RULE_KEYS });

function Lab() {
  const c = usePlayController();
  const ref = useRef(c);
  ref.current = c;
  useState(() => configureTerms({ dynamic: makeDynamicTerms(() => ref.current) }));
  useEffect(() => {
    document.documentElement.dataset.theme = q.get('theme') ?? c.live.theme;
  }, [c.live.theme]);
  const [name, Body] = PANELS[q.get('panel') ?? 'inventory'] ?? PANELS.inventory!;
  return (
    <PlayProvider controller={c}>
      <TipProvider>
        <aside className="insert" data-beside="true" style={{ height: '100vh', position: 'relative' }} aria-label={name}>
          <header className="insert__head">
            <h2 className="insert__title">{name}</h2>
          </header>
          <div className="insert__body">
            <Body />
          </div>
        </aside>
      </TipProvider>
    </PlayProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
