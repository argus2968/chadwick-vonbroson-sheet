// The shapes the stage and the player shell are built against.
//
// This is Lane B's proposed text for packages/engine/src/contracts.ts, grown from the vertical slice's
// game/types.ts. Until that file exists this is the single place Lane B imports contract types from.
// When it lands, this file becomes `export type * from '@table/engine/contracts'` and nothing else in
// Lane B changes. Every difference from the slice's types.ts is marked CHANGED or NEW with its reason.
//
// Rules both sides keep:
//  - The screen reads the game and never writes it. Nothing in here is computed by the stage.
//  - A beat kind the receiver does not know is skipped, not an error. Adding a kind is not a breaking change.
//    Removing or renaming a field is.

export type DamageType =
  | 'slashing' | 'piercing' | 'bludgeoning' | 'fire' | 'cold' | 'lightning' | 'thunder'
  | 'acid' | 'poison' | 'necrotic' | 'radiant' | 'psychic' | 'force';

/** NEW. Which picture a card in your hand gets. Chosen by the rules, never guessed from a card's name. */
export type Face =
  | 'steel' | 'fire' | 'cold' | 'lightning' | 'thunder' | 'acid' | 'poison' | 'necrotic' | 'radiant'
  | 'psychic' | 'force' | 'healing' | 'ward' | 'plain';

export type CreatureType =
  | 'aberration' | 'beast' | 'celestial' | 'construct' | 'dragon' | 'elemental' | 'fey' | 'fiend'
  | 'giant' | 'humanoid' | 'monstrosity' | 'ooze' | 'plant' | 'undead';
export type Size = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan';

/** CHANGED: 'neutral' added for people in a scene who are on nobody's side yet. */
export type Side = 'party' | 'hostile' | 'neutral';
/** CHANGED: Lane A's words, plus 'unknown' kept from the slice for a creature whose state the table has not been shown. */
export type HealthTier = 'unhurt' | 'bruised' | 'bloodied' | 'critical' | 'down' | 'dead' | 'unknown';
export type Cost = 'action' | 'bonus' | 'reaction' | 'free';
export type Tab = 'ready' | 'attacks' | 'spells' | 'bonus' | 'reactions' | 'items' | 'moves';

/** NEW. The light and weather of a place. A closed list, so a scene can never ask for one the stage cannot draw. */
export type Vibe = 'plain' | 'dawn' | 'day' | 'dusk' | 'night' | 'storm' | 'fog' | 'firelit' | 'eerie';

/** NEW. One hit that landed on a creature this encounter. The stage draws the damage on its card from these alone,
 *  so a reload, a reconnect or an undo shows exactly the same card. Newest last, at most eight. */
export interface Mark { seq: number; type: DamageType; frac: number; crit: boolean }

export interface FigureView {
  id: string;
  name: string;
  short: string;
  side: Side;
  isHero: boolean;
  /** CHANGED: a tag the art kit may know (a subtype such as 'goblinoid'); the stage falls back to creatureType. */
  kind: string;
  /** NEW: always one of the fourteen, so there is always a picture. */
  creatureType: CreatureType;
  size: Size;
  /** CHANGED from `art`: an uploaded picture for a hero or a named person, as an asset path. Never required. */
  portrait: string | null;
  zoneId: string;
  hp: { cur: number; max: number; temp: number } | null;   // exact numbers only when the table may see them
  tier: HealthTier;
  ac: number | null;
  acRange: [number, number] | null;
  conditions: string[];
  effects: string[];
  concentration: string | null;
  reveal: 0 | 1 | 2;
  /** CHANGED from `dead`: out of the fight, and why. A creature that fled or gave up is out without being dead. */
  out: null | 'dead' | 'fled' | 'yielded';
  down: boolean;
  active: boolean;
  engagedWith: string[];
  reactionReady: boolean;
  hidden: boolean;
  dodging: boolean;
  deathSaves: { successes: number; failures: number } | null;
  /** NEW. See Mark. */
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
  /** NEW. Replaces `art` and the name-matching the slice did to pick a picture. */
  face: Face;
  /** NEW. Every kind of damage this card can deal, strongest first. Empty for a card that deals none. */
  damageTypes: DamageType[];
  /** NEW. Where the card comes from, for sorting and for the words on it. */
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
  /** NEW. The slot levels this can be cast at right now, lowest first; null when it cannot be upcast. */
  upcast: number[] | null;
  uses: { cur: number; max: number; label: string } | null;
  hotkey?: string;
}

export interface PoolView { id: string; name: string; cur: number; max: number; shape: 'dot' | 'diamond' }

export interface HeroView {
  id: string;
  name: string;
  classLine: string;
  hp: number; maxHp: number; tempHp: number;
  ac: number;
  conditions: string[];
  states: { label: string; tone: 'good' | 'bad' | 'info' }[];
  economy: { action: boolean; bonus: boolean; reaction: boolean };   // true = spent
  move: { walk: number; fly: number; left: number; text: string };
  pools: PoolView[];
  abilities: { key: string; mod: number; save: number; proficient: boolean }[];
  skills: { key: string; name: string; bonus: number; rank: number; ability: string }[];
  passives: { perception: number; insight: number; investigation: number };
  spellDc: number; spellAttack: number;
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
  id: string; name: string; note: string; elevation: number;
  here: boolean;
  figures: string[];
  reachable: boolean; locked: boolean; how: string;
  /** NEW. Which standing place of the current picture this zone uses (see PlaceSummary.stands). Null: the stage picks.
   *  Zones that name the same stand share its line. */
  stand: string | null;
}

export interface LogEntry { id: number; round: number; who: string; text: string; detail?: string; tone?: 'hit' | 'miss' | 'crit' | 'info' | 'heal' | 'bad' | 'say'; at: number }

/** CHANGED: 'scene' (nobody is fighting) and 'roll' (you have been asked to roll) added. */
export type Phase = 'boot' | 'title' | 'scene' | 'busy' | 'player' | 'reaction' | 'choice' | 'roll' | 'deathsave' | 'victory' | 'defeat';

/** CHANGED: every question put to the player has an id to answer by, and the host owns how long it stays open. */
interface PromptBase {
  promptId: string;
  title: string;
  line: string;
  /** Milliseconds left when this view was made, or null if it waits for you. The host closes it, not the screen. */
  msLeft: number | null;
}
export interface ReactionOption { id: string; name: string; big: string; note: string; verdict: string; enabled: boolean; cost: string }
export interface ReactionPrompt extends PromptBase { attackerId: string | null; targetId: string; options: ReactionOption[] }
export interface ChoicePrompt extends PromptBase {
  kind: 'boost' | 'option' | 'target';
  options: { id: string; label: string; note: string; tone?: 'good' | 'plain' }[];
}
/** NEW. You are asked to roll: by the director (a check or a save in a scene), or by the rules when you are down.
 *  A death save is one of these: phase 'deathsave', purpose 'save', dc 10. Either way the answer is `respond_roll`. */
export interface RollPrompt extends PromptBase { purpose: 'check' | 'save'; ability?: string; skill?: string; dc: number | null; label: string; reason: string }

export interface GameView {
  /** NEW. The number of the last frame this view includes. */
  seq: number;
  phase: Phase;
  round: number;
  /** NEW: the id of the place, which the pictures are filed under. `place` stays as the words shown. */
  placeId: string;
  place: string; zoneLabel: string; vibe: Vibe;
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
  /** NEW. */
  pendingRoll: RollPrompt | null;
  /** NEW. Whoever is speaking right now, if anyone. */
  speaker: { speakerId: string | null; name: string; kind: string | null; mood: string | null; text: string } | null;
  /** NEW. */
  aiStatus: { state: 'thinking' | 'acting' | 'idle' | 'absent'; label?: string };
  canUndo: boolean;
  canRedo: boolean;
  stats: { rounds: number; dealt: number; taken: number; crits: number; kills: string[] };
}

// ---------------------------------------------------------------- beats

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

export interface DicePart { sides: number; rolls: number[]; label: string; type?: DamageType }
export interface DamagePart { type: DamageType; amount: number; dice: DicePart[]; label: string }

export type Beat =
  | { k: 'encounter_start'; place: string; title: string }
  | { k: 'encounter_end'; outcome: 'victory' | 'defeat' | 'fled' | 'ended' }                                     // NEW
  | { k: 'initiative'; rolls: { id: string; d20s: number[]; kept: number; bonus: number; total: number }[]; order: string[] }
  | { k: 'round_start'; round: number }
  | { k: 'turn_start'; id: string; isHero: boolean; round: number }
  | { k: 'turn_end'; id: string }
  | { k: 'windup'; actorId: string; targetId: string | null; labels: Labels }
  | { k: 'd20'; who: string; purpose: 'attack' | 'save' | 'check' | 'death' | 'initiative' | 'contest'; label: string; d20s: number[]; kept: number; mode: 'normal' | 'advantage' | 'disadvantage'; bonus: number; extra: number; total: number; versus: number | null; versusLabel: string; outcome: 'hit' | 'miss' | 'crit' | 'nat1' | 'pass' | 'fail' | 'none'; hero: boolean; targetId: string | null; labels: Labels; knownVersus: boolean }
  | { k: 'boost'; who: string; kind: 'lucky' | 'favored'; rolls: number[]; total: number; outcome: 'hit' | 'miss' | 'crit' | 'pass' | 'fail'; label: string }
  | { k: 'miss'; actorId: string; targetId: string; why: 'ac' | 'nat1' | 'cover' | 'shield' | 'parry' | 'dodge'; margin: number; labels: Labels }
  | { k: 'damage'; targetId: string; actorId: string | null; parts: DamagePart[]; total: number; crit: boolean; resisted: boolean; vulnerable: boolean; immune: boolean; halved: boolean; sneak: boolean; frac: number; dropped: boolean; killed: boolean; labels: Labels }
  | { k: 'heal'; targetId: string; actorId: string | null; amount: number; dice: DicePart[]; revived: boolean; labels: Labels }
  | { k: 'condition'; targetId: string; id: string; on: boolean; label: string }
  | { k: 'reaction_used'; who: string; reactionId: string; name: string; verdict: string; targetId: string | null; attackerId: string | null }
  | { k: 'feature'; who: string; name: string; text: string; labels: Labels }
  | { k: 'move'; who: string; fromZone: string; toZone: string; how: 'walk' | 'fly' | 'teleport' | 'stairs' | 'engage' | 'disengage'; targetId: string | null }
  | { k: 'reveal'; id: string; stage: 1 | 2; why: string }
  | { k: 'learn'; id: string; fact: string }
  | { k: 'narrate'; text: string; speaker?: string }
  | { k: 'death'; id: string; byId: string | null; labels: Labels }
  | { k: 'out'; id: string; why: 'fled' | 'yielded' }                                                             // NEW
  | { k: 'down'; id: string }
  | { k: 'death_save'; id: string; d20: number; verdict: string }
  | { k: 'victory' }
  | { k: 'defeat' }
  | { k: 'undo'; toSeq: number }
  | { k: 'idle' }
  // the four that come with a director who is not the rules
  | { k: 'scene_change'; placeId: string; title: string; line?: string; vibe?: Vibe; narration?: string }
  | { k: 'speak'; speakerId: string | null; name: string; kind: string | null; mood?: string; text: string }      // CHANGED: no portrait; a speaker is a figure or a kind
  | { k: 'roll_requested'; promptId: string; purpose: 'check' | 'save'; ability?: string; skill?: string; dc?: number | null; label: string; reason: string }
  | { k: 'ai_status'; state: 'thinking' | 'acting' | 'idle' | 'absent'; label?: string };

// ---------------------------------------------------------------- over the wire

/** NEW. Any key present replaces that key of the view. It is what the view looks like once this beat has happened.
 *  The screen applies it at the moment the beat STARTS to play, so a wound appears as the blow lands and a place changes
 *  as the journey to it begins. (An earlier draft of this comment said "when it has finished playing". That was wrong:
 *  a damage beat takes a second to play, and the mark must not arrive a second after the blow.) */
export type ViewPatch = Partial<GameView>;
/** NEW. One beat in order, with what it changed. */
export interface Frame { seq: number; beat: Beat; patch?: ViewPatch }

export type HostMessage =
  | { type: 'snapshot'; view: GameView }
  | { type: 'frames'; frames: Frame[]; view: GameView }       // view is the state after the last frame
  | { type: 'ai_status'; state: 'thinking' | 'acting' | 'idle' | 'absent'; label?: string };

/** CHANGED: a command is only acknowledged. What it caused arrives once, in order, on the socket. */
export type CommandResult = { ok: true; seq: number } | { ok: false; error: string };

export type PlayerCommand =
  | { t: 'play_card'; cardId: string; targetId?: string; option?: string; upcastLevel?: number }
  | { t: 'move_zone'; zoneId: string; how?: 'walk' | 'fly' | 'teleport' | 'stairs' }
  | { t: 'end_turn' }
  | { t: 'respond_reaction'; promptId: string; optionId: string }      // optionId 'pass' lets it land
  | { t: 'respond_choice'; promptId: string; optionId: string }
  | { t: 'respond_roll'; promptId: string }
  | { t: 'quick_roll'; kind: 'ability' | 'skill' | 'save' | 'custom'; key: string; mode?: 'normal' | 'advantage' | 'disadvantage' }
  | { t: 'say_action'; text: string }
  | { t: 'character_edit'; edit: { op: string } & Record<string, unknown> }   // Lane A to replace with a closed union
  | { t: 'undo' }
  | { t: 'redo' };

/** NEW. What the host must be able to say about a place without the stage: enough to choose one and stand people in it. */
export interface PlaceSummary { id: string; title: string; line: string; stands: string[]; vibes: Vibe[] }

/** The one door the player shell talks through. The real one is HTTP and a socket; a recorded one has the same shape. */
export interface SessionHost {
  state(): Promise<GameView>;
  command(c: PlayerCommand): Promise<CommandResult>;
  subscribe(on: (m: HostMessage) => void): () => void;
  places(): Promise<PlaceSummary[]>;
  /** Where pictures are served from, ending in a slash. */
  assetBase: string;
}
