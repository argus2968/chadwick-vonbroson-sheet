import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { useRoster } from './store/roster';
import { MarkSheet } from './ui/play/MarkSheet';
import { PANELS } from './ui/play/panels';
import { Sheet } from './ui/play/Sheet';
import { isStress, withStress } from './ui/play/stress';
import { TipProvider } from './ui/primitives/Tooltip';
import { Search } from './ui/search/Search';
import { usePlayController } from './ui/view/adapter';
import { makeDynamicTerms } from './ui/tooltips/dynamic';
import { RULE_KEYS, rulesTerms } from './ui/tooltips/rules';
import { configureTerms } from './ui/tooltips/source';
import { PlayProvider } from './ui/view/PlayContext';
import type { PlayController } from './ui/view/controller';
import { usePrefs } from './ui/prefs';
import { forceReducedMotion } from './ui/fx/step';
import { FxLayer } from './ui/seams/fx';
import { setBusLevels, setSound, sfx } from './ui/seams/sound';
import { ClassicPrintPortal } from './ui/classic/PrintPortal';
import { connectAudio } from './ui/audio/bridge';
import { GpuFxStage } from './ui/gpu/GpuFxStage';
import { HeroesVaultModal } from './ui/arena/HeroesVaultModal';
import { LevelUpModal } from './ui/arena/LevelUpModal';
import { SettingsModal } from './ui/arena/SettingsModal';
import { StartMenu } from './ui/arena/StartMenu';
import { useModals } from './ui/arena/modals';
import { useGameNav } from './ui/arena/navigation';
import { CharacterBuilder } from './ui/builder/CharacterBuilder';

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
 *   N  new turn   Z  undo (Shift+Z redo)   M  copy for the DM                 K  conditions
 *   H  hit point amount         D  incoming attack roll            V  the outcome's AC / DC field
 *   Enter  roll damage after an attack roll     R  the attack's rider     U G  roll boosts
 *   ?  open keybinds reference  Esc  put away the top-most thing, one layer per press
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
      const modalState = useModals.getState();
      const navState = useGameNav.getState();

      if (key === 'escape' && modalState.open) {
        e.preventDefault();
        sfx('click');
        modalState.close();
        return;
      }
      if (modalState.open || navState.levelUpOpen) return;
      // Pause Arena single-letter shortcuts while on Start Menu or Character Creation Studio
      if (navState.screen !== 'arena') return;

      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        act.setSearchOpen(!live.searchOpen);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !typing && (key === 'z' || key === 'y')) {
        e.preventDefault();
        // Ctrl+Z undo; Ctrl+Shift+Z and Ctrl+Y redo
        if (key === 'y' || e.shiftKey) act.redo();
        else act.undo();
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
      if (e.key === '?') {
        e.preventDefault();
        sfx('click');
        modalState.openSettings('keybinds');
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
        // the next beat on the stage (hit and roll damage, take the damage) belongs to the table's
        // own keys (src/ui/table/keys.ts, capture phase). Here: a control that got focus from a
        // click is never pressed again by Enter.
        const onControl = !!el && (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' || el.getAttribute('role') === 'slider');
        if (onControl && el === pointerEl) e.preventDefault();
        return;
      }
      if (key === ' ') return;
      if (key === '1' || key === '2' || key === '3') return act.setTab(key === '1' ? 'combat' : key === '2' ? 'explore' : 'social');
      // N ends and starts the turn on the table (its own keys)
      if (key === 'n') return;
      if (key === 'z') return e.shiftKey ? act.redo() : act.undo();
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
      if (key === '`') {
        e.preventDefault();
        sfx('click');
        usePrefs.getState().toggleWorkspace();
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

// a function, so rule cards read the store's current character each time they open
configureTerms({ base: rulesTerms, listed: RULE_KEYS });

export function App() {
  const session = usePlayController();
  // TEST ONLY: `?stress` on the dev server adds copies of attacks, pools and features (see stress.ts)
  const controller = import.meta.env.DEV && isStress() ? withStress(session) : session;
  const ref = useRef(controller);
  ref.current = controller;
  // The computed cards (card:*, roll:*, feature:*, ...) must exist before the first render: a Term
  // that finds no card renders plain text and only becomes a trigger when something re-renders it.
  useState(() => configureTerms({ dynamic: makeDynamicTerms(() => ref.current) }));
  const [marks, setMarks] = useState(() => window.location.hash === '#marks');
  const screen = useGameNav((s) => s.screen);
  useHotkeys(controller);

  useEffect(() => {
    const prefs = usePrefs.getState();
    setSound(prefs.sound);
    setBusLevels(prefs.masterVol, prefs.sfxVol, prefs.ambientVol);
    if (prefs.reduceMotion) forceReducedMotion(true);
    useRoster.getState().hydrate();
    const stopAudio = connectAudio();
    const onHash = () => setMarks(window.location.hash === '#marks');
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      stopAudio();
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = controller.live.theme;
  }, [controller.live.theme]);

  return (
    <MotionConfig reducedMotion="user">
      <PlayProvider controller={controller}>
        <TipProvider>
          <div className="app" data-screen={marks ? 'marks' : screen}>
            <div className="app__clip">
              {marks ? (
                <MarkSheet />
              ) : screen === 'start' ? (
                <StartMenu />
              ) : screen === 'builder' ? (
                <CharacterBuilder />
              ) : (
                <Sheet />
              )}
            </div>
          </div>
          <Search />
          <HeroesVaultModal />
          <SettingsModal />
          <LevelUpModal />
          {/* over the mast and the sun, under the verdict stamp and the rule cards */}
          <FxLayer zIndex={28} />
          <GpuFxStage />
          {/* the four classic pages that print (Ctrl+P anywhere), offscreen on screen */}
          <ClassicPrintPortal />
        </TipProvider>
      </PlayProvider>
    </MotionConfig>
  );
}
