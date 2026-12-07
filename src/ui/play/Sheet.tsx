import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { usePlay } from '../view/PlayContext';
import { PanelHost, usePinColumns, useVisiblePanels } from '../panels/PanelHost';
import { Mast, MastSide } from './Mast';
import { PanelTabs, Reference } from './Side';
import { Table } from '../table/Table';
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
 *
 * The turn on one screen. In the standard and wide bands (the sheet 1180 to 2199 px wide; the
 * same numbers as the bands in src/styles/layout.css) the bonus action cards and the pools are
 * printed in the side column, between this turn's tokens and the reactions, so the three kinds of
 * move of a turn and what pays for them stand beside the attacks on the first screen, and the
 * situation rail stands directly under the rows. The items at hand and the index of features then
 * go under the stage, which keeps the two columns about as long as each other. Below 1180 the
 * side column is too narrow for cards, and from 2200 the stage has a second column of its own
 * (combat.css), so there everything stays in the stage.
 */
const TURN_BESIDE_MIN = 1180;
const TURN_BESIDE_MAX = 2200;

/** The sheet's own width (the window's, less any panels beside it), measured before paint. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const seen = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w !== undefined) setWidth(w);
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [ref]);
  return width;
}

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
  const sheet = useRef<HTMLDivElement>(null);
  const width = useWidth(sheet);
  const turnBeside = width >= TURN_BESIDE_MIN && width < TURN_BESIDE_MAX;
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
      <div className="sheet" ref={sheet} data-turn={turnBeside ? 'beside' : undefined} data-unseen={unseen} data-cloak={snap ? 'snap' : live.cloakOn ? 'on' : 'off'} data-low={low} data-zero={live.atZero || undefined} data-adv={adv} data-tab={live.tab} data-panel={live.panel ?? undefined}>
        <div className="sheet__frame">
          <div className="sheet__main">
            <i className="stage__night" aria-hidden="true" />
            <Mast />
            {/* the table: the stage, the rail and the hand (src/ui/table). It replaced the outcome
                strip and the combat zone (Outcome, Stage, BonusTiles, Defend, Pools: still in the
                tree, unused). The reference sheet stays behind it: the side column and the foot. */}
            <Table />
          </div>
          {/* The items at hand and the feature index went under the stage while the bonus cards
              and pools stood in the side column. The table holds those in its hand now, so the
              side column is the short one (at 1280 x 1300 it ended 550 px above the main column)
              and the foot goes back to its end: the page is about one screen again. */}
          <div className="sheet__side">
            <MastSide />
            <Reference foot />
          </div>
          <PanelTabs />
        </div>
      </div>
      <PanelHost />
    </div>
  );
}
