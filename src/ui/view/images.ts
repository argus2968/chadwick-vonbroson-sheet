/**
 * Pictures the player adds: a portrait and, optionally, one per item. They are scaled down and
 * kept in this browser's local storage, never in the repository or the character file.
 *
 * The portrait has moved: it is part of the character now (`identity.portrait`, set through the
 * `updateIdentity` command), so it travels with the export. `portrait` here is only read once, to
 * move a picture added before that into the character (Outcome.tsx); item pictures still live here.
 */
import { create } from 'zustand';

const KEY = 'sheet.images.v1';

interface Images {
  portrait: string | null;
  items: Record<string, string>;
  setPortrait(file: File | null): Promise<void>;
  setItem(id: string, file: File | null): Promise<void>;
}

function load(): Pick<Images, 'portrait' | 'items'> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Pick<Images, 'portrait' | 'items'>>;
      return { portrait: typeof v.portrait === 'string' ? v.portrait : null, items: v.items && typeof v.items === 'object' ? v.items : {} };
    }
  } catch {
    /* unreadable storage: start empty */
  }
  return { portrait: null, items: {} };
}

function save(s: Pick<Images, 'portrait' | 'items'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ portrait: s.portrait, items: s.items }));
  } catch {
    /* storage full or unavailable: the picture stays for this visit only */
  }
}

/** Scales an image file to fit `max` pixels and returns it as a data URL. */
export async function shrink(file: File, max: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.86);
}

export const useImages = create<Images>()((set, get) => ({
  ...load(),
  setPortrait: async (file) => {
    const portrait = file && file.type.startsWith('image/') ? await shrink(file, 640) : null;
    set({ portrait });
    save(get());
  },
  setItem: async (id, file) => {
    const items = { ...get().items };
    if (file && file.type.startsWith('image/')) items[id] = await shrink(file, 160);
    else delete items[id];
    set({ items });
    save(get());
  },
}));
