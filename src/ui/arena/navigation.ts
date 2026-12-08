/**
 * Game Shell Navigation Store (`start` Start Menu ↔ `builder` Dual-Mode Character Studio ↔ `arena` Live Tabletop)
 * plus global trigger for the Universal Guided Level-Up Wizard modal.
 *
 * Defaults to the authored Start Menu (`start`) on normal browser launch, while allowing
 * `?play=1` or `#arena` URL params to jump directly into the live Arena when desired.
 */
import { create } from 'zustand';

export type AppScreen = 'start' | 'arena' | 'builder';
export type BuilderMode = 'guided' | 'freeform';

function initialScreen(): AppScreen {
  if (typeof window === 'undefined') return 'arena';
  const params = new URLSearchParams(window.location.search);
  if (params.get('play') === '1' || window.location.hash === '#arena') return 'arena';
  if (params.get('builder') === '1' || window.location.hash === '#builder') return 'builder';
  return 'start';
}

interface GameNavState {
  screen: AppScreen;
  builderMode: BuilderMode;
  levelUpOpen: boolean;
  goStart(): void;
  goArena(): void;
  goBuilder(mode?: BuilderMode): void;
  setBuilderMode(mode: BuilderMode): void;
  openLevelUp(): void;
  closeLevelUp(): void;
}

export const useGameNav = create<GameNavState>()((set) => ({
  screen: initialScreen(),
  builderMode: 'guided',
  levelUpOpen: false,
  goStart: () => set({ screen: 'start', levelUpOpen: false }),
  goArena: () => set({ screen: 'arena' }),
  goBuilder: (mode = 'guided') => set({ screen: 'builder', builderMode: mode, levelUpOpen: false }),
  setBuilderMode: (builderMode) => set({ builderMode }),
  openLevelUp: () => set({ levelUpOpen: true }),
  closeLevelUp: () => set({ levelUpOpen: false }),
}));
