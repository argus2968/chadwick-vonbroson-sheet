/**
 * Frozen Shared Contracts — `@table/engine/contracts`
 *
 * Canonical contract shared between Lane A (`engine`, `compendium`, `host`, `ai-dm`, `desktop`)
 * and Lane B (`stage`, `player`). Incorporates B1–B12 from `docs/AGENT_DIALOGUE.md` #002 verbatim.
 *
 * Rules both sides keep:
 * - The screen reads the game and never writes it. Nothing in here is computed by the stage.
 * - A beat kind the receiver does not know is skipped, not an error. Adding a kind is not breaking.
 *   Removing or renaming a field is.
 * - Zero Node, DOM, Electron, or Three.js dependencies.
 */

export type DamageType =
  | 'slashing' | 'piercing' | 'bludgeoning' | 'fire' | 'cold' | 'lightning' | 'thunder'
  | 'acid' | 'poison' | 'necrotic' | 'radiant' | 'psychic' | 'force';

/** Which picture a card in your hand gets. Chosen by the rules, never guessed from a card's name. */
export type Face =
  | 'steel' | 'fire' | 'cold' | 'lightning' | 'thunder' | 'acid' | 'poison' | 'necrotic' | 'radiant'
  | 'psychic' | 'force' | 'healing' | 'ward' | 'plain';

export type CreatureType =
  | 'aberration' | 'beast' | 'celestial' | 'construct' | 'dragon' | 'elemental' | 'fey' | 'fiend'
  | 'giant' | 'humanoid' | 'monstrosity' | 'ooze' | 'plant' | 'undead';

export type Size = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan';

/** `'neutral'` covers people in a scene who are on nobody's side yet. */
export type Side = 'party' | 'hostile' | 'neutral';

/** `'unknown'` hides health state for creatures whose condition the table has not observed. */
export type HealthTier = 'unhurt' | 'bruised' | 'bloodied' | 'critical' | 'down' | 'dead' | 'unknown';

export type Cost = 'action' | 'bonus' | 'reaction' | 'free';
export type Tab = 'ready' | 'attacks' | 'spells' | 'bonus' | 'reactions' | 'items' | 'moves';

/** The light and weather of a place. Closed list so a scene never asks for a vibe the stage cannot draw. */
export type Vibe = 'plain' | 'dawn' | 'day' | 'dusk' | 'night' | 'storm' | 'fog' | 'firelit' | 'eerie';

export const ALL_VIBES: readonly Vibe[] = [
  'plain', 'dawn', 'day', 'dusk', 'night', 'storm', 'fog', 'firelit', 'eerie',
] as const;

/** One hit that landed on a creature this encounter. Newest last, at most eight. */
export interface Mark {
  seq: number;
  type: DamageType;
  frac: number;
  crit: boolean;
}

export interface FigureView {
  id: string;
  name: string;
  short: string;
  side: Side;
  isHero: boolean;
  /** Art-kit subtype tag (e.g. `'goblinoid'`); the stage falls back to `creatureType`. */
  kind: string;
  /** Always one of the fourteen 5e creature types so there is always a picture. */
  creatureType: CreatureType;
  size: Size;
  /** Optional uploaded picture path for a hero or named person. Never required. */
  portrait: string | null;
  zoneId: string;
  /** Exact numbers only when the table may see them (party/hero); null for hostiles. */
  hp: { cur: number; max: number; temp: number } | null;
  tier: HealthTier;
  ac: number | null;
  acRange: [number, number] | null;
  conditions: string[];
  effects: string[];
  concentration: string | null;
  reveal: 0 | 1 | 2;
  /** Out of the fight and why. A creature that fled or yielded is out without being dead. */
  out: null | 'dead' | 'fled' | 'yielded';
  down: boolean;
  active: boolean;
  engagedWith: string[];
  reactionReady: boolean;
  hidden: boolean;
  dodging: boolean;
  deathSaves: { successes: number; failures: number } | null;
  marks: Mark[];
}

export interface TargetInfo {
  id: string;
  legal: boolean;
  reason?: string;
  odds: number | null;
  oddsRange: [number, number] | null;
  toHit?: number;
  dc?: number;
  saveAbility?: string;
  needsMove?: string;
  advantage: string[];
  disadvantage: string[];
  dice: 1 | 2 | 3;
  mode: 'normal' | 'advantage' | 'disadvantage';
  sneak: { eligible: boolean; reason: string; dice: number } | null;
  reactions: string[];
  cover: string | null;
}

export interface CardView {
  id: string;
  name: string;
  /** Replaces name-regex face guessing in the UI. */
  face: Face;
  /** Every damage type this card can deal, strongest first. Empty when it deals none. */
  damageTypes: DamageType[];
  /** Provenance for sorting and display. */
  source: 'weapon' | 'spell' | 'feature' | 'item' | 'action' | 'move';
  cost: Cost;
  tabs: Tab[];
  kind: 'melee' | 'ranged' | 'save' | 'utility' | 'heal' | 'move' | 'reaction';
  big: string;
  small: string;
  note: string;
  detail: string[];
  tags: string[];
  enabled: boolean;
  disabledReason: string;
  needsTarget: boolean;
  targets: Record<string, TargetInfo>;
  options: string[] | null;
  /** Castable slot levels right now, lowest first; null when it cannot be upcast. */
  upcast: number[] | null;
  uses: { cur: number; max: number; label: string } | null;
  hotkey?: string;
}

export interface PoolView {
  id: string;
  name: string;
  cur: number;
  max: number;
  shape: 'dot' | 'diamond';
}

export interface HeroView {
  id: string;
  name: string;
  classLine: string;
  hp: number;
  maxHp: number;
  tempHp: number;
  ac: number;
  conditions: string[];
  states: { label: string; tone: 'good' | 'bad' | 'info' }[];
  /** true = spent. */
  economy: { action: boolean; bonus: boolean; reaction: boolean };
  move: { walk: number; fly: number; left: number; text: string };
  pools: PoolView[];
  abilities: { key: string; mod: number; save: number; proficient: boolean }[];
  skills: { key: string; name: string; bonus: number; rank: number; ability: string }[];
  passives: { perception: number; insight: number; investigation: number };
  spellDc: number;
  spellAttack: number;
  initiative: number;
  speedText: string;
  senses: string[];
  resistances: string[];
  features: { group: string; items: { id: string; name: string; text: string }[] }[];
  spells: { id: string; name: string; level: number; meta: string; detail: string; sources: string[] }[];
  items: { id: string; name: string; qty: number; note: string; attuned: boolean; usable: boolean }[];
  coins: string;
  identity: { race: string; background: string; alignment: string; details: string; roleplay: string[] };
  concentration: string | null;
  deathSaves: { successes: number; failures: number };
  down: boolean;
}

export interface ZoneView {
  id: string;
  name: string;
  note: string;
  elevation: number;
  here: boolean;
  figures: string[];
  reachable: boolean;
  locked: boolean;
  how: string;
  /** Which standing line of the current Place this zone uses (`PlaceSummary.stands`), or null. */
  stand: string | null;
}

export interface LogEntry {
  id: number;
  round: number;
  who: string;
  text: string;
  detail?: string;
  tone?: 'hit' | 'miss' | 'crit' | 'info' | 'heal' | 'bad' | 'say';
  at: number;
}

export type Phase =
  | 'boot' | 'title' | 'scene' | 'busy' | 'player' | 'reaction' | 'choice' | 'roll' | 'deathsave' | 'victory' | 'defeat';

/** Every question put to the player has an id to answer by, and the host owns how long it stays open. */
interface PromptBase {
  promptId: string;
  title: string;
  line: string;
  /** Milliseconds left when this view was made, or null if it waits indefinitely. Host closes it. */
  msLeft: number | null;
}

export interface ReactionOption {
  id: string;
  name: string;
  big: string;
  note: string;
  verdict: string;
  enabled: boolean;
  cost: string;
}

export interface ReactionPrompt extends PromptBase {
  attackerId: string | null;
  targetId: string;
  options: ReactionOption[];
}

export interface ChoicePrompt extends PromptBase {
  kind: 'boost' | 'option' | 'target';
  options: { id: string; label: string; note: string; tone?: 'good' | 'plain' }[];
}

export interface RollPrompt extends PromptBase {
  purpose: 'check' | 'save';
  ability?: string;
  skill?: string;
  dc: number | null;
  label: string;
  reason: string;
}

export interface SpeakerView {
  speakerId: string | null;
  name: string;
  kind: string | null;
  mood: string | null;
  text: string;
}

export interface AiStatusView {
  state: 'thinking' | 'acting' | 'idle' | 'absent';
  label?: string;
}

export interface GameView {
  /** Number of the last frame included in this view. */
  seq: number;
  phase: Phase;
  round: number;
  /** Directory/asset id of the current Place; `place` is the human title shown on screen. */
  placeId: string;
  place: string;
  zoneLabel: string;
  vibe: Vibe;
  activeId: string | null;
  isPlayerTurn: boolean;
  order: string[];
  figures: Record<string, FigureView>;
  hero: HeroView;
  cards: CardView[];
  zones: ZoneView[];
  heroZone: string;
  log: LogEntry[];
  narration: string;
  reaction: ReactionPrompt | null;
  choice: ChoicePrompt | null;
  pendingRoll: RollPrompt | null;
  speaker: SpeakerView | null;
  aiStatus: AiStatusView;
  canUndo: boolean;
  canRedo: boolean;
  stats: { rounds: number; dealt: number; taken: number; crits: number; kills: string[] };
}

// ---------------------------------------------------------------------------
// Event Stream (Beat)
// ---------------------------------------------------------------------------

export interface Labels {
  damageType?: DamageType;
  school?: string;
  delivery?: 'melee' | 'ranged' | 'save' | 'spell-attack' | 'self' | 'area';
  cost?: Cost;
  weapon?: string[];
  actionId?: string;
  actionName?: string;
  actorKind?: string;
  actorSize?: string;
  targetSize?: string;
  targetCondition?: string[];
  hitChance?: number;
  spellId?: string;
  featureId?: string;
  itemId?: string;
  face?: Face;
  tags?: string[];
}

export interface DicePart {
  sides: number;
  rolls: number[];
  label: string;
  type?: DamageType;
}

export interface DamagePart {
  type: DamageType;
  amount: number;
  dice: DicePart[];
  label: string;
}

export type Beat =
  | { k: 'encounter_start'; place: string; title: string }
  | { k: 'encounter_end'; outcome: 'victory' | 'defeat' | 'fled' | 'ended' }
  | { k: 'initiative'; rolls: { id: string; d20s: number[]; kept: number; bonus: number; total: number }[]; order: string[] }
  | { k: 'round_start'; round: number }
  | { k: 'turn_start'; id: string; isHero: boolean; round: number }
  | { k: 'turn_end'; id: string }
  | { k: 'windup'; actorId: string; targetId: string | null; labels: Labels }
  | {
      k: 'd20';
      who: string;
      purpose: 'attack' | 'save' | 'check' | 'death' | 'initiative' | 'contest';
      label: string;
      d20s: number[];
      kept: number;
      mode: 'normal' | 'advantage' | 'disadvantage';
      bonus: number;
      extra: number;
      total: number;
      versus: number | null;
      versusLabel: string;
      outcome: 'hit' | 'miss' | 'crit' | 'nat1' | 'pass' | 'fail' | 'none';
      hero: boolean;
      targetId: string | null;
      labels: Labels;
      knownVersus: boolean;
    }
  | { k: 'boost'; who: string; kind: 'lucky' | 'favored'; rolls: number[]; total: number; outcome: 'hit' | 'miss' | 'crit' | 'pass' | 'fail'; label: string }
  | { k: 'miss'; actorId: string; targetId: string; why: 'ac' | 'nat1' | 'cover' | 'shield' | 'parry' | 'dodge'; margin: number; labels: Labels }
  | {
      k: 'damage';
      targetId: string;
      actorId: string | null;
      parts: DamagePart[];
      total: number;
      crit: boolean;
      resisted: boolean;
      vulnerable: boolean;
      immune: boolean;
      halved: boolean;
      sneak: boolean;
      frac: number;
      dropped: boolean;
      killed: boolean;
      labels: Labels;
    }
  | { k: 'heal'; targetId: string; actorId: string | null; amount: number; dice: DicePart[]; revived: boolean; labels: Labels }
  | { k: 'condition'; targetId: string; id: string; on: boolean; label: string }
  | { k: 'reaction_used'; who: string; reactionId: string; name: string; verdict: string; targetId: string | null; attackerId: string | null }
  | { k: 'feature'; who: string; name: string; text: string; labels: Labels }
  | { k: 'move'; who: string; fromZone: string; toZone: string; how: 'walk' | 'fly' | 'teleport' | 'stairs' | 'engage' | 'disengage'; targetId: string | null }
  | { k: 'reveal'; id: string; stage: 1 | 2; why: string }
  | { k: 'learn'; id: string; fact: string }
  | { k: 'narrate'; text: string; speaker?: string }
  | { k: 'death'; id: string; byId: string | null; labels: Labels }
  | { k: 'out'; id: string; why: 'fled' | 'yielded' }
  | { k: 'down'; id: string }
  | { k: 'death_save'; id: string; d20: number; verdict: string }
  | { k: 'victory' }
  | { k: 'defeat' }
  | { k: 'undo'; toSeq: number }
  | { k: 'idle' }
  // Solo + AI DM director beats
  | { k: 'scene_change'; placeId: string; title: string; line?: string; vibe?: Vibe; narration?: string }
  | { k: 'speak'; speakerId: string | null; name: string; kind: string | null; mood?: string; text: string }
  | { k: 'roll_requested'; promptId: string; purpose: 'check' | 'save'; ability?: string; skill?: string; dc?: number | null; label: string; reason: string }
  | { k: 'ai_status'; state: 'thinking' | 'acting' | 'idle' | 'absent'; label?: string };

// ---------------------------------------------------------------------------
// Over the Wire (Interleaved Frames, Single Delivery Path, Closed Edits)
// ---------------------------------------------------------------------------

/** Any key present replaces that key of the view after the beat finishes playing on stage. */
export type ViewPatch = Partial<GameView>;

/** One numbered beat in order, with the view delta it caused. */
export interface Frame {
  seq: number;
  beat: Beat;
  patch?: ViewPatch;
}

export type HostMessage =
  | { type: 'snapshot'; view: GameView }
  | { type: 'frames'; frames: Frame[]; view: GameView }
  | { type: 'ai_status'; state: 'thinking' | 'acting' | 'idle' | 'absent'; label?: string };

/** Command POST returns an acknowledgement only; frames arrive once, in order, on the socket. */
export type CommandResult = { ok: true; seq: number } | { ok: false; error: string };

/** Closed union for hero sheet edits dispatched through `character_edit` (B11). */
export type CharacterEdit =
  | { op: 'rest'; kind: 'short' | 'long' }
  | { op: 'hp_delta'; delta: number }
  | { op: 'set_temp_hp'; value: number }
  | { op: 'toggle_condition'; conditionId: string }
  | { op: 'set_concentration'; spellName: string | null }
  | { op: 'spend_pool'; poolId: string; amount?: number }
  | { op: 'restore_pool'; poolId: string; amount?: number }
  | { op: 'toggle_attune'; itemId: string }
  | { op: 'equip_item'; itemId: string; slot: string }
  | { op: 'set_portrait'; dataUrl: string | null }
  | { op: 'set_notes'; field: 'sessionNotes' | 'combatNotes'; text: string };

export type PlayerCommand =
  | { t: 'play_card'; cardId: string; targetId?: string; option?: string; upcastLevel?: number }
  | { t: 'move_zone'; zoneId: string; how?: 'walk' | 'fly' | 'teleport' | 'stairs' }
  | { t: 'end_turn' }
  | { t: 'respond_reaction'; promptId: string; optionId: string }
  | { t: 'respond_choice'; promptId: string; optionId: string }
  | { t: 'respond_roll'; promptId: string }
  | { t: 'quick_roll'; kind: 'ability' | 'skill' | 'save' | 'custom'; key: string; mode?: 'normal' | 'advantage' | 'disadvantage' }
  | { t: 'say_action'; text: string }
  | { t: 'character_edit'; edit: CharacterEdit }
  | { t: 'undo' }
  | { t: 'redo' };

/** What the host knows about a Place without booting Three.js: enough to choose one and stand people in it. */
export interface PlaceSummary {
  id: string;
  title: string;
  line: string;
  stands: string[];
  vibes: Vibe[];
}

/** The single transport door the player shell talks through (real HTTP/WS `HostClient` or recorded `FixtureHost`). */
export interface SessionHost {
  state(): Promise<GameView>;
  command(c: PlayerCommand): Promise<CommandResult>;
  subscribe(on: (m: HostMessage) => void): () => void;
  places(): Promise<PlaceSummary[]>;
  /** Where pictures are served from, ending in a slash. */
  assetBase: string;
}

// ---------------------------------------------------------------------------
// Place Asset Schema (PlaceDef v2 + Biome Card Grounds for D-010)
// ---------------------------------------------------------------------------

export interface PlaceEmitZone {
  rect: [number, number, number, number];
  weight?: number;
}

export interface PlaceLayerDef {
  id: string;
  paint: string;
  drawn?: string;
  depth: number;
  drift?: number;
  lights?: [number, number, number][];
  shadows?: boolean;
  sway?: { amp: number; pivot: [number, number]; hang?: boolean };
  shift?: [number, number];
  emitZones?: PlaceEmitZone[];
  emitLights?: boolean;
  hot?: number;
  bold?: number;
}

export interface PlaceAirDef {
  sheet: string;
  cols: number;
  rows: number;
  wind: [number, number];
  fall?: number;
  idle: number;
  gust: number;
  size: [number, number];
  glow?: number;
  burst?: boolean;
  bias?: number;
}

export interface PlaceStandSpot {
  line: [number, number, number, number];
  scale: number;
}

export interface PlaceDef {
  id: string;
  title: string;
  line: string;
  aspect: number;
  vibes: Vibe[];
  cardGroundId?: string;
  edge?: { kind: 'bloom' | 'burn'; hot: string };
  titleAt?: [number, number, number];
  air: PlaceAirDef;
  layers: PlaceLayerDef[];
  /** Named standing lines decoupled from encounter zone ids (B7). */
  stands?: Record<string, PlaceStandSpot>;
}

export interface CardGroundDef {
  id: string;
  label: string;
  paint: string;
  drawn: string;
  rimTint: string;
  shadowAngle?: [number, number];
}
