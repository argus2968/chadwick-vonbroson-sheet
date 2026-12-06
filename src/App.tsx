import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { MarkSheet } from './ui/play/MarkSheet';
import { PANELS } from './ui/play/panels';
import { Sheet } from './ui/play/Sheet';
import { TipProvider } from './ui/primitives/Tooltip';
import { Search } from './ui/search/Search';
import { useSessionController } from './ui/session/session';
import { makeDynamicTerms } from './ui/tooltips/dynamic';
import { RULE_KEYS, rulesTerms } from './ui/tooltips/rules';
import { configureTerms } from './ui/tooltips/source';
import { PlayProvider } from './ui/view/PlayContext';
import type { PlayController } from './ui/view/controller';
import { usePrefs } from './ui/prefs';
import { FxLayer } from './ui/seams/fx';
import { setSound } from './ui/seams/sound';

const focusKey = (key: string): boolean => {
  const el = document.querySelector<HTMLInputElement>(`[data-hotkey="${key}"]`);
  if (!el || el.offsetParent === null) return false;
  el.focus();
  el.select();
  return true;
};

/**
 * Keys. Every one is printed beside its control.
 *   /  or Ctrl+K  search        1 2 3  Combat, Explore, Social     I S F J L C  panels
 *   N  new turn   Z  undo       M  copy for the DM                 K  conditions
 *   H  hit point amount         D  incoming attack roll            V  the outcome's AC / DC field
 *   Enter  roll damage after an attack roll     R  the attack's rider     U G  roll boosts
 *   Esc  put away the top-most thing, one layer per press
 * In a number field digits type and the letter keys still work; Enter belongs to the field.
 */
function useHotkeys(c: PlayController) {
  const ref = useRef(c);
  ref.current = c;
  useEffect(() => {
    // the control the pointer last pressed: Enter never presses it a second time
    let pointerEl: Element | null = null;
    const onDown = (e: PointerEvent) => {
      pointerEl = e.target instanceof Element ? e.target.closest('button, a, [role="button"], [role="slider"]') : null;
    };
    const onFocusIn = (e: FocusEvent) => {
      if (e.target !== pointerEl) pointerEl = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') pointerEl = null;
      const { live, act, view } = ref.current;
      const el = e.target as HTMLElement | null;
      const key = e.key.toLowerCase();
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        act.setSearchOpen(!live.searchOpen);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'z' && !typing) {
        e.preventDefault();
        act.undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || live.searchOpen) return;
      if (typing) {
        const numeric = el instanceof HTMLInputElement && el.inputMode === 'numeric';
        if (key === 'escape') {
          el.blur();
          return;
        }
        // a number field takes digits only, so the letter keys keep working from inside it
        if (!numeric || key.length !== 1 || !/[a-z/]/.test(key)) return;
        e.preventDefault();
        if (key !== 'h' && key !== 'd' && key !== 'v') el.blur();
      }
      if (key === 'escape') {
        // rule cards, menus and a held item close themselves first (capture phase)
        if (document.body.dataset.dragging === 'true') return;
        if (live.selectedItemId && live.panel === 'inventory') act.selectItem(null);
        else if (live.panel) act.closePanel();
        else if (live.lastRoll) act.dismissRoll();
        return;
      }
      if (key === '/') {
        e.preventDefault();
        act.setSearchOpen(true);
        return;
      }
      const last = live.lastRoll;
      const lastAttackId = last?.kind === 'd20' ? last.spec.attack?.id : undefined;
      if (key === 'enter') {
        // after an attack roll Enter is "roll damage" unless a different control has the keyboard
        const onControl = !!el && (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' || el.getAttribute('role') === 'slider');
        const onOrigin = last?.kind === 'd20' && el?.dataset.roll === last.spec.id;
        // a control that got focus from a click is never pressed again by Enter
        const byPointer = onControl && el === pointerEl;
        if (byPointer) e.preventDefault();
        if (lastAttackId && (!onControl || onOrigin || byPointer)) {
          e.preventDefault();
          act.rollDamage(lastAttackId);
        }
        return;
      }
      if (key === ' ') return;
      if (key === '1' || key === '2' || key === '3') return act.setTab(key === '1' ? 'combat' : key === '2' ? 'explore' : 'social');
      if (key === 'n') return act.newTurn();
      if (key === 'z') return act.undo();
      if (key === 'm') return void act.copyLastRoll();
      if (key === 'k') {
        document.querySelector<HTMLElement>('[data-first-condition]')?.focus();
        return;
      }
      if (key === 'h' || key === 'd' || key === 'v') {
        if (focusKey(key)) e.preventDefault();
        return;
      }
      if (key === 'r') {
        const attackId = last?.kind === 'damage' ? last.attackId : lastAttackId;
        const attack = view.attacks.find((a) => a.id === attackId);
        const rider = attack?.riders?.[0];
        if (attack && rider) return act.rollRider(attack.id, rider.id);
        return;
      }
      const boost = last?.kind === 'd20' ? view.rollBoosts.find((b) => b.hotkey?.toLowerCase() === key) : undefined;
      if (boost) return act.boostRoll(boost.id);
      const panel = PANELS.find((p) => p.hotkey.toLowerCase() === key);
      if (panel) act.togglePanel(panel.id);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('focusin', onFocusIn, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);
}

configureTerms({ base: rulesTerms(), listed: RULE_KEYS });

export function App() {
  const controller = useSessionController();
  const ref = useRef(controller);
  ref.current = controller;
  const [marks, setMarks] = useState(() => window.location.hash === '#marks');
  useHotkeys(controller);

  useEffect(() => {
    configureTerms({ dynamic: makeDynamicTerms(() => ref.current) });
    setSound(usePrefs.getState().sound);
    const onHash = () => setMarks(window.location.hash === '#marks');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = controller.live.theme;
  }, [controller.live.theme]);

  return (
    <MotionConfig reducedMotion="user">
      <PlayProvider controller={controller}>
        <TipProvider>
          <div className="app">
            <div className="app__clip">{marks ? <MarkSheet /> : <Sheet />}</div>
          </div>
          <Search />
          {/* over the mast and the sun, under the verdict stamp and the rule cards */}
          <FxLayer zIndex={28} />
        </TipProvider>
      </PlayProvider>
    </MotionConfig>
  );
}
