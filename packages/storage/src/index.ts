import type { CompendiumKind } from '@chadwick/compendium';
import type { Character } from '@chadwick/core';

export const STORAGE_PACKAGE_VERSION = '2.0.0' as const;

export type StorageBackendKind = 'sqlite' | 'indexeddb';

export interface PortableHeroBundle {
  kind: 'chadwick.hero';
  schemaVersion: 3;
  exportedAt: number;
  hero: Character;
}

export type StorageCompendiumKind = CompendiumKind;
