import { useEffect, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import { Icon } from '../icons';
import { PanelHost } from '../panels/PanelHost';
import { Centre } from './Centre';
import { ColourBar, FolderTabs } from './Furniture';
import { Hud } from './Hud';
import { LeftColumn } from './LeftColumn';
import { RightColumn } from './RightColumn';
import { Slip } from './Slip';
import { ResourceStrip } from './Status';

export type PhoneView = 'stats' | 'play' | 'rolls';

interface Props {
  /** True when a panel is pinned beside the play screen (wide windows). */
  docked: boolean;
  canPin: boolean;
  phoneView: PhoneView;
  onPhoneView(v: PhoneView): void;
}

export function PlayScreen({ docked, canPin, phoneView, onPhoneView }: Props) {
  const { live, act } = usePlay();
  const scroller = useRef<HTMLDivElement>(null);

  // the header condenses as the page scrolls: --k runs from 0 (open) to 1 (compact strip)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const hud = el.querySelector<HTMLElement>('.hud');
    const spacer = el.querySelector<HTMLElement>('.hud-spacer');
    let raf = 0;
    let open = hud?.offsetHeight ?? 0;
    const update = () => {
      raf = 0;
      const k = Math.max(0, Math.min(1, el.scrollTop / 170));
      el.style.setProperty('--k', String(k));
      if (!hud || !spacer) return;
      // the header gives up height as it condenses; a spacer takes it, so nothing below moves
      // and the scroll position never feeds back into the header's size
      if (k === 0) {
        spacer.style.height = '0px';
        open = hud.offsetHeight;
      } else spacer.style.height = `${Math.max(0, open - hud.offsetHeight)}px`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="play" data-phone-view={phoneView}>
      <ColourBar />
      <div className="play__scroll" ref={scroller}>
        <Hud />
        <div className="hud-spacer" aria-hidden="true" />
        <ResourceStrip />
        <div className="play__main">
          <LeftColumn />
          <Centre />
          <RightColumn />
        </div>
      </div>
      <FolderTabs />
      <AnimatePresence>{live.panel && !docked && <PanelHost docked={false} canPin={canPin} />}</AnimatePresence>
      <Slip />

      <nav className="phonebar" aria-label="Sections">
        {(
          [
            { id: 'stats', name: 'Sheet', icon: 'shield' },
            { id: 'play', name: 'Play', icon: 'sword' },
            { id: 'rolls', name: 'React', icon: 'turn' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={phoneView === t.id && !live.panel}
            onClick={() => {
              act.closePanel();
              onPhoneView(t.id);
            }}
          >
            <Icon name={t.icon} size={18} />
            {t.name}
          </button>
        ))}
        <button type="button" aria-pressed={live.panel === 'inventory'} onClick={() => act.togglePanel('inventory')}>
          <Icon name="bag" size={18} />
          Items
        </button>
      </nav>
    </div>
  );
}
