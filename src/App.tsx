import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { PanelHost } from './ui/panels/PanelHost';
import { PANELS } from './ui/play/Hud';
import { PlayScreen, type PhoneView } from './ui/play/PlayScreen';
import { TipProvider } from './ui/primitives/Tooltip';
import { useSessionController } from './ui/session/session';
import { PlayProvider } from './ui/view/PlayContext';
import type { PlayController } from './ui/view/controller';

const DOCK_MIN_WIDTH = 2100;

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.innerWidth >= DOCK_MIN_WIDTH);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${DOCK_MIN_WIDTH}px)`);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

function useHotkeys(c: PlayController, setPhoneView: (v: PhoneView) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        if (e.key === 'Escape') el.blur();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        // rule cards close first (handled by the tooltip layer), then the picker, then the panel
        if (document.body.dataset.tips && document.body.dataset.tips !== '0') return;
        if (c.live.pickerOpen) c.act.setPickerOpen(false);
        else if (c.live.selectedItemId && c.live.panel === 'inventory') c.act.selectItem(null);
        else if (c.live.panel) c.act.closePanel();
        return;
      }
      if (key === '1' || key === '2' || key === '3') {
        c.act.setTab(key === '1' ? 'combat' : key === '2' ? 'explore' : 'social');
        setPhoneView('play');
        return;
      }
      if (key === 'n') {
        c.act.newTurn();
        return;
      }
      const panel = PANELS.find((p) => p.hotkey.toLowerCase() === key);
      if (panel) c.act.togglePanel(panel.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [c, setPhoneView]);
}

export function App() {
  const controller = useSessionController();
  const wide = useWide();
  const [phoneView, setPhoneView] = useState<PhoneView>('play');
  useHotkeys(controller, setPhoneView);

  useEffect(() => {
    document.documentElement.dataset.theme = controller.live.theme;
  }, [controller.live.theme]);

  const docked = wide && controller.live.pinned && !!controller.live.panel;

  return (
    <MotionConfig reducedMotion="user">
      <PlayProvider controller={controller}>
        <TipProvider>
          <div className="app" data-docked={docked}>
            <PlayScreen docked={docked} canPin={wide} phoneView={phoneView} onPhoneView={setPhoneView} />
            <AnimatePresence>{docked && <PanelHost docked canPin />}</AnimatePresence>
          </div>
        </TipProvider>
      </PlayProvider>
    </MotionConfig>
  );
}
