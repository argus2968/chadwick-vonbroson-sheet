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
  editingHeroId: string | null;
  levelUpOpen: boolean;
  goStart(): void;
  goArena(): void;
  goBuilder(mode?: BuilderMode): void;
  goEditHero(heroId: string, mode?: BuilderMode): void;
  clearEditingHero(): void;
  setBuilderMode(mode: BuilderMode): void;
  openLevelUp(): void;
  closeLevelUp(): void;
}

export const useGameNav = create<GameNavState>()((set) => ({
  screen: initialScreen(),
  builderMode: 'guided',
  editingHeroId: null,
  levelUpOpen: false,
  goStart: () => set({ screen: 'start', editingHeroId: null, levelUpOpen: false }),
  goArena: () => set({ screen: 'arena', editingHeroId: null }),
  goBuilder: (mode = 'guided') => set({ screen: 'builder', builderMode: mode, editingHeroId: null, levelUpOpen: false }),
  goEditHero: (heroId, mode = 'freeform') =>
    set({ screen: 'builder', builderMode: mode, editingHeroId: heroId, levelUpOpen: false }),
  clearEditingHero: () => set({ editingHeroId: null }),
  setBuilderMode: (builderMode) => set({ builderMode }),
  openLevelUp: () => set({ levelUpOpen: true }),
  closeLevelUp: () => set({ levelUpOpen: false }),
}));
