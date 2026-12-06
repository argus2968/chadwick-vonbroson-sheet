import { useEffect, useRef, useState } from 'react';
import { usePlay } from '../view/PlayContext';
import { PanelHost } from '../panels/PanelHost';
import { Mast } from './Mast';
import { Outcome } from './Outcome';
import { Defend, PanelTabs, Reference } from './Side';
import { Stage } from './Stage';
import { fx } from '../seams/fx';

/** The sheet is drawn at 1280 x 1300 and scaled as one piece to the window, never reflowed. */
function useZoom(): number {
  const calc = () => Math.max(0.6, Math.min(1.6, Math.min(window.innerWidth / 1280, Math.max(1, window.innerHeight / 1300))));
  const [zoom, setZoom] = useState(calc);
  useEffect(() => {
    const on = () => setZoom(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return zoom;
}

/**
 * The play screen. Posture is set here from universal tags and facts, and CSS transforms the
 * regions without moving them: unseen (the stage goes to night), the displacement plate (a live
 * second print that snaps into register the moment it drops), a quarter hit points or less, and
 * advantage armed on the attacks.
 */
export function Sheet() {
  const c = usePlay();
  const { view, live } = c;
  const zoom = useZoom();
  const on = new Set([...view.states.self.filter((d) => live.states.includes(d.id)), ...view.states.conditions.filter((d) => live.conditions.includes(d.id))].map((d) => d.tag));
  const unseen = on.has('unseen') || on.has('invisible');
  const low = live.hp <= view.vitals.hpMax / 4;
  const adv = view.attacks.some((a) => a.toHit && c.outlook(a.toHit).mode === 'adv');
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
    <div className="sheet" data-unseen={unseen} data-cloak={snap ? 'snap' : live.cloakOn ? 'on' : 'off'} data-low={low} data-adv={adv} data-tab={live.tab} data-panel={live.panel ?? undefined} style={{ zoom }}>
      <Stage />
      <Mast />
      <Outcome />
      <Defend />
      <Reference />
      <PanelTabs />
      <PanelHost />
    </div>
  );
}
