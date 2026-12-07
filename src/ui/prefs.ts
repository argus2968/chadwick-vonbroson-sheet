/** Preferences of this browser that are not part of the character: sound on or off, and the list of themes the switch offers. */
import { create } from 'zustand';
import { setSound } from './seams/sound';
import type { Theme } from './view/controller';

/**
 * The themes, in the order the switch prints them. A theme is a block of tokens in
 * src/styles/tokens.css (`[data-theme='<id>']`); adding one there and here is all a new theme costs.
 */
export const THEMES: readonly { id: Theme; name: string }[] = [
  { id: 'paper', name: 'Paper' },
  { id: 'dark', name: 'Dark' },
  { id: 'grimoire', name: 'Grimoire' },
];

const KEY = 'sheet.prefs.v1';
interface Prefs {
  sound: boolean;
  toggleSound(): void;
}
function load(): boolean {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as { sound?: boolean }).sound === true;
  } catch {
    return false;
  }
}
export const usePrefs = create<Prefs>()((set, get) => ({
  sound: load(),
  toggleSound: () => {
    const sound = !get().sound;
    setSound(sound);
    set({ sound });
    try {
      localStorage.setItem(KEY, JSON.stringify({ sound }));
    } catch {
      /* not saved */
    }
  },
}));
