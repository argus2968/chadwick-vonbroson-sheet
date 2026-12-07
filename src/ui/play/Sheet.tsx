import { useEffect, useRef, useState } from 'react';
import { usePlay } from '../view/PlayContext';
import { PanelHost, usePinColumns, useVisiblePanels } from '../panels/PanelHost';
import { Mast, MastSide } from './Mast';
import { Outcome } from './Outcome';
import { Defend, PanelTabs, Reference } from './Side';
import { Stage } from './Stage';
import { fx } from '../seams/fx';

/**
 * The play screen. It is laid out, not scaled: `.sheet` is a size container and every zone is
 * placed by the grid in src/styles/layout.css for the width it gets (four bands: one column up to
 * 820 px, then compact, standard and wide two-column layouts). Heights follow content, so any
 * number of attacks, pools, spells or features pushes what is below it down.
 *
 * Posture is set here from universal tags and facts, and CSS transforms the regions without
 * moving them: unseen (the stage goes to night), the displacement plate (a live second print that
 * snaps into register the moment it drops), a quarter hit points or less, and advantage armed on
 * the attacks.
 *
 * `.desk` holds the sheet and, on a window of PIN_MIN_WIDTH or more, the panels set beside it.
 */
export function Sheet() {
  const c = usePlay();
  const { view, live } = c;
  const on = new Set([...view.states.self.filter((d) => live.states.includes(d.id)), ...view.states.conditions.filter((d) => live.conditions.includes(d.id))].map((d) => d.tag));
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
  return (
    <div className="desk" data-beside={beside}>
      <div className="sheet" data-unseen={unseen} data-cloak={snap ? 'snap' : live.cloakOn ? 'on' : 'off'} data-low={low} data-adv={adv} data-tab={live.tab} data-panel={live.panel ?? undefined}>
        <div className="sheet__frame">
          <div className="sheet__main">
            <i className="stage__night" aria-hidden="true" />
            <Mast />
            <Outcome />
            <Stage />
          </div>
          <div className="sheet__side">
            <MastSide />
            <Defend />
            <Reference />
          </div>
          <PanelTabs />
        </div>
      </div>
      <PanelHost />
    </div>
  );
}
