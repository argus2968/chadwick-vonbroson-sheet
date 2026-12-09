/**
 * Spatial Combat Model & Scene definitions (`theater` | `zones` | `grid`).
 * Matches `PROJECT.md` Interface Contract #1 verbatim.
 */
import type { DamageType } from '../character/model/types';

export type RangeBand = 'engaged' | 'near' | 'far' | 'distant';

export const RANGE_BAND_ORDER: readonly RangeBand[] = ['engaged', 'near', 'far', 'distant'] as const;

export type SpatialCover = 'none' | 'half' | 'three-quarters' | 'total';

export interface TheaterPosition {
  band: RangeBand;
  engagedWith: string[];
  cover: SpatialCover;
  elevation: number;
}

export type SpatialTerrain = 'normal' | 'difficult' | 'hazard';

export type SpatialLight = 'bright' | 'dim' | 'darkness';

export interface SpatialHazard {
  name: string;
  damageFormula?: string;
  damageType?: DamageType;
  saveAbility?: 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';
  saveDc?: number;
  note?: string;
}

export interface SpatialZone {
  id: string;
  name: string;
  description?: string;
  elevation: number;
  terrain: SpatialTerrain;
  light: SpatialLight;
  defaultCover?: SpatialCover;
  hazard?: SpatialHazard;
  /** Normalized 0..1 coordinates for DM/Arena Stage Zone Graph layout. */
  pos?: { x: number; y: number };
  visibility: 'party' | 'gm';
  gmNotes?: string;
}

export type SpatialEdgeKind = 'open' | 'difficult' | 'door' | 'locked' | 'hazard' | 'elevation';

export interface SpatialEdge {
  id: string;
  fromZoneId: string;
  toZoneId: string;
  kind: SpatialEdgeKind;
  bidirectional: boolean;
  label?: string;
  dc?: number;
  hazard?: SpatialHazard;
  hidden?: boolean;
  gmNotes?: string;
}

export interface ZonePlacement {
  zoneId: string;
  engagedWith: string[];
  cover: SpatialCover;
  elevation: number;
}

export interface GridPlacement {
  x: number;
  y: number;
  elevation?: number;
  cover?: SpatialCover;
  engagedWith?: string[];
}

export interface PreservedZoneGraph {
  zones: Record<string, SpatialZone>;
  edges: SpatialEdge[];
  combatantZones: Record<string, string>;
}

export type SpatialState =
  | {
      mode: 'theater';
      bands: Record<string, RangeBand>;
      positions: Record<string, TheaterPosition>;
      preservedZones?: PreservedZoneGraph;
    }
  | {
      mode: 'zones';
      zones: Record<string, SpatialZone>;
      edges: SpatialEdge[];
      placements: Record<string, ZonePlacement>;
    }
  | {
      mode: 'grid';
      gridMeta: { cellFeet: number; width: number; height: number };
      placements: Record<string, GridPlacement>;
      preservedZones?: PreservedZoneGraph;
    };

export type SceneMood = 'calm' | 'tavern' | 'tense' | 'combat' | 'dread' | 'stealth' | 'arcane' | 'triumph';

export type LightingTemp = 'warm' | 'neutral' | 'cool' | 'crimson' | 'arcane';

export interface Scene {
  id: string;
  title: string;
  subtitle?: string;
  description: string;
  mood: SceneMood;
  lightingTemp: LightingTemp;
  ambientHint?: string | null;
  spatial: SpatialState;
  visibility: 'party' | 'gm';
  gmNotes?: string;
}
