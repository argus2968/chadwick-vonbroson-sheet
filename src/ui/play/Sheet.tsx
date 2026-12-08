import { useEffect, useRef, useState } from 'react';
import { usePlay } from '../view/PlayContext';
import { PanelHost, usePinColumns, useVisiblePanels } from '../panels/PanelHost';
import { Reference } from './Side';
import { directImpact } from '../fx/director';
import { fx } from '../seams/fx';
import { sfx } from '../seams/sound';
import { usePins } from './pins';
import { ArenaHud } from '../arena/ArenaHud';
import { CodexNav } from '../arena/CodexNav';
import { DuelArena } from '../arena/DuelArena';

type PhoneView = 'arena' | 'sheet';

export function Sheet() {
  const c = usePlay();
  const { view, live, act } = c;
  const [phoneView, setPhoneView] = useState<PhoneView>('arena');
  const pinned = usePins((s) => s.pinned);
  const togglePin = usePins((s) => s.togglePin);

  const on = new Set(
    [
      ...view.states.self.filter((d) => live.states.includes(d.id)),
      ...view.states.conditions.filter((d) => live.conditions.includes(d.id)),
    ].map((d) => d.tag),
  );
  const unseen = on.has('unseen') || on.has('invisible');
  const low = live.hp <= view.vitals.hpMax / 4;
  const adv = view.attacks.some((a) => a.toHit && c.outlook(a.toHit).mode === 'adv');
  const cols = usePinColumns();
  const visible = useVisiblePanels();
  const beside = cols > 0 && pinned ? visible.length : 0;

  const [snap, setSnap] = useState(false);
  const was = useRef(live.cloakOn);
  const prevHero = useRef(view.identity.name);
  useEffect(() => {
    const heroChanged = prevHero.current !== view.identity.name;
    prevHero.current = view.identity.name;
    const dropped = !heroChanged && was.current && !live.cloakOn;
    was.current = live.cloakOn;
    if (!dropped) return;
    setSnap(true);
    directImpact('cloak-snap');
    fx.play('cloak-snap', { at: document.querySelector('.ac__emblem') });
    const id = window.setTimeout(() => setSnap(false), 460);
    return () => window.clearTimeout(id);
  }, [live.cloakOn, view.identity.name]);

  // Backtick (`) quick-pins or unpins the Character Sheet side-by-side beside the Arena!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.preventDefault();
      sfx('click');
      if (cols > 0) {
        togglePin('sheet');
        if (live.panel === 'sheet') act.closePanel();
      } else {
        act.togglePanel('sheet');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cols, togglePin, live.panel, act]);

  return (
    <div className="desk" data-beside={beside}>
      <div
        className="sheet"
        data-workspace="arena"
        data-phone-view={phoneView}
        data-unseen={unseen}
        data-cloak={snap ? 'snap' : live.cloakOn ? 'on' : 'off'}
        data-low={low}
        data-zero={live.atZero || undefined}
        data-adv={adv}
        data-tab={live.tab}
        data-panel={live.panel ?? undefined}
      >
        <div className="sheet__frame">
          <div className="arena-shell">
            <i className="stage__night" aria-hidden="true" />
            <ArenaHud />
            <CodexNav />
            <div className="arena-body">
              <div className="sheet__main arena-primary">
                <DuelArena />
              </div>
              {/* Mobile-only inline Reference Sheet view */}
              <aside className="sheet__side arena-ref" aria-label="Reference sheet">
                <Reference foot />
              </aside>
            </div>
            <nav className="phone-nav" aria-label="Mobile view switcher">
              <button
                type="button"
                className="phone-nav__btn"
                aria-pressed={phoneView === 'arena' && !live.panel}
                onClick={() => {
                  sfx('click');
                  if (live.panel) act.closePanel();
                  setPhoneView('arena');
                }}
              >
                Arena
              </button>
              <button
                type="button"
                className="phone-nav__btn"
                aria-pressed={phoneView === 'sheet' && !live.panel}
                onClick={() => {
                  sfx('click');
                  if (live.panel) act.closePanel();
                  setPhoneView('sheet');
                }}
              >
                Sheet
              </button>
              <button
                type="button"
                className="phone-nav__btn"
                aria-pressed={!!live.panel}
                onClick={() => {
                  sfx('click');
                  if (live.panel) act.closePanel();
                  else act.openPanel('inventory');
                }}
              >
                {live.panel ? 'Close' : 'Codex'}
              </button>
            </nav>
          </div>
        </div>
      </div>
      <PanelHost />
    </div>
  );
}
