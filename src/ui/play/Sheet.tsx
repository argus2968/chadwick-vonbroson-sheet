import { useEffect, useRef, useState } from 'react';
import { usePlay } from '../view/PlayContext';
import { PanelHost, usePinColumns, useVisiblePanels } from '../panels/PanelHost';
import { PanelTabs, Reference } from './Side';
import { fx } from '../seams/fx';
import { sfx } from '../seams/sound';
import { usePrefs } from '../prefs';
import { ArenaHud } from '../arena/ArenaHud';
import { DuelArena } from '../arena/DuelArena';

type PhoneView = 'arena' | 'sheet';

export function Sheet() {
  const c = usePlay();
  const { view, live, act } = c;
  const workspace = usePrefs((s) => s.workspace);
  const [phoneView, setPhoneView] = useState<PhoneView>('arena');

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
  const beside = cols > 0 ? visible.length : 0;

  const [snap, setSnap] = useState(false);
  const was = useRef(live.cloakOn);
  useEffect(() => {
    const dropped = was.current && !live.cloakOn;
    was.current = live.cloakOn;
    if (!dropped) return;
    setSnap(true);
    fx.play('cloak-snap', { at: document.querySelector('.ac__emblem') });
    const id = window.setTimeout(() => setSnap(false), 460);
    return () => window.clearTimeout(id);
  }, [live.cloakOn]);

  const setWorkspace = usePrefs((s) => s.setWorkspace);

  // Dismiss slide-over Reference Sheet drawer with Escape when viewport < 1550px
  useEffect(() => {
    if (workspace !== 'split') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (window.innerWidth >= 1550 || window.innerWidth <= 820) return;
      if (live.searchOpen || live.pickerOpen || live.panel) return;
      setWorkspace('arena');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workspace, live.searchOpen, live.pickerOpen, live.panel, setWorkspace]);

  return (
    <div className="desk" data-beside={beside}>
      <div
        className="sheet"
        data-workspace={workspace}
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
            <div className="arena-body">
              <div className="sheet__main arena-primary">
                <DuelArena />
              </div>
              {workspace === 'split' && (
                <div
                  className="arena-ref__scrim"
                  aria-hidden="true"
                  onClick={() => {
                    sfx('click');
                    setWorkspace('arena');
                  }}
                />
              )}
              <aside className="sheet__side arena-ref" aria-label="Reference sheet">
                <header className="arena-ref__head">
                  <span>Reference Sheet</span>
                  <button
                    type="button"
                    className="arena-ref__close"
                    aria-label="Close reference sheet"
                    onClick={() => {
                      sfx('click');
                      setWorkspace('arena');
                    }}
                  >
                    ×
                  </button>
                </header>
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
                Reference Sheet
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
                {live.panel ? 'Close Panel' : 'Dossiers'}
              </button>
            </nav>
          </div>
          <PanelTabs />
        </div>
      </div>
      <PanelHost />
    </div>
  );
}
