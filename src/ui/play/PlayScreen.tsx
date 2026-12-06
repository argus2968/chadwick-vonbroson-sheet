import { AnimatePresence } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import { Icon } from '../icons';
import { PanelHost } from '../panels/PanelHost';
import { Centre } from './Centre';
import { Hud, TopBar } from './Hud';
import { LeftColumn } from './LeftColumn';
import { RightColumn } from './RightColumn';
import { ResourceStrip, StatusRow } from './Status';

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
  return (
    <div className="play" data-phone-view={phoneView}>
      <TopBar />
      <Hud />
      <StatusRow />
      <ResourceStrip />
      <div className="play__main">
        <LeftColumn />
        <Centre />
        <RightColumn />
        <AnimatePresence>{live.panel && !docked && <PanelHost docked={false} canPin={canPin} />}</AnimatePresence>
      </div>

      <nav className="phonebar" aria-label="Sections">
        {(
          [
            { id: 'stats', name: 'Sheet', icon: 'shield' },
            { id: 'play', name: 'Play', icon: 'sword' },
            { id: 'rolls', name: 'Rolls', icon: 'd20' },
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
