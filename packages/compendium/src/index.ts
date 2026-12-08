import type { Character } from '@chadwick/core';

export const COMPENDIUM_PACKAGE_VERSION = '2.0.0' as const;

export type CompendiumKind =
  | 'monster'
  | 'spell'
  | 'item'
  | 'class'
  | 'subclass'
  | 'race'
  | 'background'
  | 'feat'
  | 'condition'
  | 'rule';

export interface CompendiumSearchQuery {
  query?: string;
  kind?: CompendiumKind;
  crMin?: number;
  crMax?: number;
  creatureType?: string;
  spellLevel?: number;
  school?: string;
  classTag?: string;
  rarity?: string;
  source?: string;
  packIds?: string[];
  limit?: number;
}

export type CompendiumCharacterRef = Pick<Character, 'schemaVersion' | 'identity'>;
