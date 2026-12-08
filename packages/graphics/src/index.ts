import type { Character } from '@chadwick/core';

export const GRAPHICS_PACKAGE_VERSION = '2.0.0' as const;

export type ThemeId = 'dark' | 'paper' | 'grimoire' | 'vellum';

export type GraphicsCharacterRef = Pick<Character, 'identity'>;
