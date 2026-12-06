/** Preferences of this browser that are not part of the character: sound on or off. */
import { create } from 'zustand';
import { setSound } from './seams/sound';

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
