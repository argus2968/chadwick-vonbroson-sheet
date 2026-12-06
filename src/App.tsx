import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { PanelHost } from './ui/panels/PanelHost';
import { SqueegeeProvider } from './ui/play/Furniture';
import { PANELS } from './ui/play/Hud';
import { PlayScreen, type PhoneView } from './ui/play/PlayScreen';
import { FlightProvider } from './ui/primitives/Flight';
import { TipProvider } from './ui/primitives/Tooltip';
import { Search } from './ui/search/Search';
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

const focusKey = (key: string): boolean => {
  const el = document.querySelector<HTMLInputElement>(`[data-hotkey="${key}"]`);
  if (!el || el.offsetParent === null) return false;
  el.focus();
  el.select();
  return true;
};

/**
 * Keys. Every one is printed beside its control. Typing in a field never triggers them.
 *   /  or Ctrl+K  search        1 2 3  Combat, Explore, Social     I S F J L C  panels
 *   N  new turn   Z  undo       M  copy for the DM                 K  conditions
 *   H  hit point amount         D  incoming attack roll            V  the slip's DC field
 *   Enter  roll damage after an attack roll      Esc  put away the top-most thing
 */
function useHotkeys(c: PlayController, setPhoneView: (v: PhoneView) => void) {
  const ref = useRef(c);
  ref.current = c;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { live, act, view } = ref.current;
      const el = e.target as HTMLElement | null;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        act.setSearchOpen(!live.searchOpen);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'z' && !(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'))) {
        e.preventDefault();
        act.undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || live.searchOpen) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        if (key === 'escape') el.blur();
        return;
      }
      if (key === 'escape') {
        // rule cards close first (the tooltip layer does that), then whatever is on top
        if (document.body.dataset.tips && document.body.dataset.tips !== '0') return;
        if (live.pickerOpen) act.setPickerOpen(false);
        else if (live.selectedItemId && live.panel === 'inventory') act.selectItem(null);
        else if (live.panel) act.closePanel();
        else if (live.lastRoll) act.dismissRoll();
        return;
      }
      if (key === '/') {
        e.preventDefault();
        act.setSearchOpen(true);
        return;
      }
      const onButton = el?.tagName === 'BUTTON' || el?.tagName === 'A' || el?.getAttribute('role') === 'button';
      if (key === 'enter' && !onButton && live.lastRoll?.kind === 'd20' && live.lastRoll.spec.attack) {
        e.preventDefault();
        act.rollDamage(live.lastRoll.spec.attack.id);
        return;
      }
      if (key === 'enter' || key === ' ') return;
      if (key === '1' || key === '2' || key === '3') {
        act.setTab(key === '1' ? 'combat' : key === '2' ? 'explore' : 'social');
        setPhoneView('play');
        return;
      }
      if (key === 'n') return act.newTurn();
      if (key === 'z') return act.undo();
      if (key === 'm') return void act.copyLastRoll();
      if (key === 'k') return act.setPickerOpen(!live.pickerOpen);
      if (key === 'h' || key === 'd' || key === 'v') {
        if (focusKey(key)) e.preventDefault();
        return;
      }
      const boost = live.lastRoll?.kind === 'd20' ? view.rollBoosts.find((b) => b.hotkey?.toLowerCase() === key) : undefined;
      if (boost) return act.boostRoll(boost.id);
      const panel = PANELS.find((p) => p.hotkey.toLowerCase() === key);
      if (panel) act.togglePanel(panel.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPhoneView]);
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
        <FlightProvider>
          <SqueegeeProvider>
            <TipProvider>
              <div className="app" data-docked={docked}>
                <PlayScreen docked={docked} canPin={wide} phoneView={phoneView} onPhoneView={setPhoneView} />
                <AnimatePresence>{docked && <PanelHost docked canPin />}</AnimatePresence>
              </div>
              <Search />
            </TipProvider>
          </SqueegeeProvider>
        </FlightProvider>
      </PlayProvider>
    </MotionConfig>
  );
}
