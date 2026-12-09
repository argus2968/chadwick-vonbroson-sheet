import type { Character, LightingTemp, SceneMood } from '@chadwick/core';

export const GRAPHICS_PACKAGE_VERSION = '2.0.0' as const;

export type ThemeId = 'dark' | 'paper' | 'grimoire' | 'vellum';
export type SkinId = ThemeId;

export type VfxLevel = 'full' | 'subtle' | 'off';
export type DiceMode = '3d' | '2d';
export type RollSpeed = 'cinematic' | 'snappy' | 'instant';

export interface GraphicsPrefs {
  vfxLevel: VfxLevel;
  diceMode: DiceMode;
  rollSpeed: RollSpeed;
  reduceMotion: boolean;
}

export const DEFAULT_GRAPHICS_PREFS: Readonly<GraphicsPrefs> = {
  vfxLevel: 'full',
  diceMode: '3d',
  rollSpeed: 'cinematic',
  reduceMotion: false,
};

export interface ArenaMatState {
  accent?: string | null;
  active?: boolean;
  unseen?: boolean;
  concentrating?: boolean;
  danger?: boolean;
  advantage?: boolean;
  sceneMood?: SceneMood;
  lightingTemp?: LightingTemp;
}

export interface ReactivePortraitState {
  src: string;
  alt: string;
  cloakOn: boolean;
  unseen: boolean;
  concentrating: boolean;
  lowHp: boolean;
  down: boolean;
}

export type GraphicsCharacterRef = Pick<Character, 'identity'>;
