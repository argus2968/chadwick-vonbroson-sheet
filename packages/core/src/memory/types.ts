/**
 * Living World Bible (`WorldMemory`) and Living Chronicle types.
 * Aligned 1:1 with M2 SQLite `memory_entries`/`memory_fts` and M5 Hades Dialogue/Whisper stage.
 */

export type MemoryVisibility = 'party' | 'gm';

export type DialogueMood =
  | 'neutral'
  | 'friendly'
  | 'alarmed'
  | 'hostile'
  | 'menacing'
  | 'mysterious'
  | 'triumphant'
  | 'sorrowful';

export type NpcDisposition = 'ally' | 'friendly' | 'neutral' | 'suspicious' | 'hostile';

export interface NpcRecord {
  id: string;
  name: string;
  title?: string;
  species?: string;
  role?: string;
  disposition: NpcDisposition;
  mood: DialogueMood;
  bustSeed?: string;
  portraitUrl?: string | null;
  publicBio: string;
  gmSecrets?: string;
  gmNotes?: string;
  factionIds?: string[];
  locationId?: string | null;
  combatantId?: string | null;
  tags?: string[];
  visibility: MemoryVisibility;
  updatedAt: number;
}

export interface FactionRecord {
  id: string;
  name: string;
  summary: string;
  disposition: NpcDisposition;
  gmSecrets?: string;
  gmNotes?: string;
  tags?: string[];
  visibility: MemoryVisibility;
  updatedAt: number;
}

export interface LocationRecord {
  id: string;
  name: string;
  region?: string;
  description: string;
  gmSecrets?: string;
  gmNotes?: string;
  tags?: string[];
  visibility: MemoryVisibility;
  updatedAt: number;
}

export interface QuestObjective {
  id: string;
  text: string;
  done: boolean;
  visibility: MemoryVisibility;
}

export type QuestStatus = 'active' | 'completed' | 'failed' | 'rumor';

export interface QuestRecord {
  id: string;
  title: string;
  status: QuestStatus;
  summary: string;
  pinned?: boolean;
  objectives: QuestObjective[];
  gmSecrets?: string;
  gmNotes?: string;
  tags?: string[];
  visibility: MemoryVisibility;
  updatedAt: number;
}

export interface SessionRecapRecord {
  id: string;
  sessionNumber: number;
  title: string;
  summary: string;
  gmNotes?: string;
  tags?: string[];
  visibility: MemoryVisibility;
  createdAt: number;
}

export interface TableRulingRecord {
  id: string;
  title: string;
  ruling: string;
  source?: string;
  gmNotes?: string;
  tags?: string[];
  visibility: MemoryVisibility;
  updatedAt: number;
}

export type MemoryEntityKind = 'npc' | 'faction' | 'location' | 'quest' | 'recap' | 'ruling';

export interface MemoryRelationship {
  id: string;
  fromId: string;
  fromKind: MemoryEntityKind;
  toId: string;
  toKind: MemoryEntityKind;
  label: string;
  visibility: MemoryVisibility;
  gmNotes?: string;
}

export interface WorldMemory {
  npcs: Record<string, NpcRecord>;
  factions: Record<string, FactionRecord>;
  locations: Record<string, LocationRecord>;
  quests: Record<string, QuestRecord>;
  recaps: Record<string, SessionRecapRecord>;
  rulings: Record<string, TableRulingRecord>;
  relationships: MemoryRelationship[];
}

export type ChronicleKind =
  | 'narration'
  | 'npc_dialogue'
  | 'whisper'
  | 'scene_shift'
  | 'combat'
  | 'roll'
  | 'secret_roll'
  | 'loot'
  | 'ruling'
  | 'system';

export type ChronicleVisibility = 'party' | 'gm' | 'whisper';

export interface ChronicleEntry {
  id: string;
  at: number;
  kind: ChronicleKind;
  visibility: ChronicleVisibility;
  recipientHeroIds?: string[];
  speaker?: string;
  npcId?: string;
  combatantId?: string;
  mood?: DialogueMood;
  text: string;
  metadata?: Record<string, unknown>;
}
