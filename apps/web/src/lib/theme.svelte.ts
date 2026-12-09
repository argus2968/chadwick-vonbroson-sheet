import type { ThemeId } from '@chadwick/graphics';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
}

export const THEMES: readonly ThemeMeta[] = [
  { id: 'dark', name: 'Dark', subtitle: 'Midnight indigo-obsidian, pewter crescents & acidic cyan dots' },
  { id: 'grimoire', name: 'Grimoire', subtitle: 'Forged iron, alabaster stone plaques & chased flat brass' },
  { id: 'paper', name: 'Paper', subtitle: 'Warm cream press stock, charcoal slabs & vermilion halftones' },
  { id: 'vellum', name: 'Vellum', subtitle: 'Alabaster daylight folio, lapis lazuli & botanical gilt' },
] as const;

const STORAGE_KEY = 'chadwick.theme.v2';

function isThemeId(value: unknown): value is ThemeId {
  return value === 'dark' || value === 'paper' || value === 'grimoire' || value === 'vellum';
}

function loadInitialTheme(): ThemeId {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (isThemeId(attr)) return attr;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isThemeId(saved)) return saved;
    }
  } catch {
    /* ignore storage failures */
  }
  return 'dark';
}

let currentTheme = $state<ThemeId>(loadInitialTheme());

function applyThemeToDom(theme: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
}

export function initTheme(): ThemeId {
  applyThemeToDom(currentTheme);
  return currentTheme;
}

export function getTheme(): ThemeId {
  return currentTheme;
}

export function setTheme(next: ThemeId): ThemeId {
  if (!isThemeId(next)) return currentTheme;
  currentTheme = next;
  applyThemeToDom(next);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    /* ignore storage failures */
  }
  return currentTheme;
}
