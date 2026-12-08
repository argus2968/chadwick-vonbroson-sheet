/**
 * Dedicated full-stage modal controller for the Hero Vault and AAA Settings Suite.
 * Keeps `PanelId` strictly scoped to the 6 character Codex panels so zero existing tests
 * or Codex navigation contracts are disturbed.
 */
import { create } from 'zustand';

export type ModalKind = 'heroes' | 'settings' | null;
export type HeroesTab = 'vault' | 'forge' | 'import';
export type SettingsTab = 'visuals' | 'audio' | 'gameplay' | 'keybinds' | 'data';

interface ModalState {
  open: ModalKind;
  heroesTab: HeroesTab;
  settingsTab: SettingsTab;
  openHeroes(tab?: HeroesTab): void;
  openSettings(tab?: SettingsTab): void;
  setHeroesTab(tab: HeroesTab): void;
  setSettingsTab(tab: SettingsTab): void;
  close(): void;
}

export const useModals = create<ModalState>()((set) => ({
  open: null,
  heroesTab: 'vault',
  settingsTab: 'visuals',
  openHeroes: (tab = 'vault') => set({ open: 'heroes', heroesTab: tab }),
  openSettings: (tab = 'visuals') => set({ open: 'settings', settingsTab: tab }),
  setHeroesTab: (heroesTab) => set({ heroesTab }),
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  close: () => set({ open: null }),
}));
