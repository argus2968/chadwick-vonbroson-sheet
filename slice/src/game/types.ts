// View models and "beats": what the rules layer tells the screen.
// The screen reads the game and never writes it. Every beat carries the
// labels the engine already knows, so the matchmaker can pick a response.

export type DamageType =
  | 'slashing' | 'piercing' | 'bludgeoning' | 'fire' | 'cold' | 'lightning' | 'thunder'
  | 'acid' | 'poison' | 'necrotic' | 'radiant' | 'psychic' | 'force';

export type Side = 'party' | 'hostile';
export type HealthTier = 'healthy' | 'hurt' | 'bloodied' | 'critical' | 'down' | 'dead' | 'unknown';
export type Cost = 'action' | 'bonus' | 'reaction' | 'free';
export type Tab = 'ready' | 'attacks' | 'spells' | 'bonus' | 'reactions' | 'items' | 'moves';

export interface FigureView {
  id: string;
  name: string;
  short: string;
  side: Side;
  isHero: boolean;
  art: string;            // key into the figure art table
  zoneId: string;
  hp: { cur: number; max: number; temp: number } | null;   // exact numbers when the table may see them
  tier: HealthTier;
  hpFrac: number;         // 0..1, exact for the party, coarse for foes
  ac: number | null;      // null = not learned yet
  acRange: [number, number] | null; // what the table has worked out from hits and misses
  conditions: string[];
  effects: string[];      // named timed effects, e.g. "Web", "Shield"
  concentration: string | null;
  reveal: 0 | 1 | 2;      // pencil, ink, paint
  dead: boolean;
  down: boolean;
  active: boolean;
  engagedWith: string[];
  reactionReady: boolean;
  stealth: boolean;       // hidden (the stealth state)
  dodging: boolean;
  displaced: boolean;
  deathSaves: { successes: number; failures: number } | null;
  notches: number;        // kills marked on the banner this fight
  size: string;           // tiny, small, medium, large, huge, gargantuan (from the engine)
  kind: string;           // creature type, or its subtype where it has one: humanoid, goblinoid, dragon, undead…
}

export interface TargetInfo {
  id: string;
  legal: boolean;
  reason?: string;        // why not, in plain words
  odds: number | null;    // percent chance, when the AC is known
  oddsRange: [number, number] | null;
  toHit?: number;
  dc?: number;
  saveAbility?: string;
  needsMove?: string;     // e.g. "step in first"
  advantage: string[];
  disadvantage: string[];
  dice: 1 | 2 | 3;
  mode: 'normal' | 'advantage' | 'disadvantage';
  sneak: { eligible: boolean; reason: string; dice: number } | null;
  reactions: string[];    // who could react, in plain words
  cover: string | null;
}

export interface CardView {
  id: string;
  name: string;
  art: string;
  cost: Cost;
  tabs: Tab[];
  kind: 'melee' | 'ranged' | 'save' | 'utility' | 'heal' | 'move' | 'reaction';
  big: string;            // the one number that matters: "+8", "DC 14", "+5 AC"
  small: string;
  note: string;           // one line under the name
  detail: string[];       // the full text when lifted
  tags: string[];         // labels for the matchmaker: damage types, school
  enabled: boolean;
  disabledReason: string;
  needsTarget: boolean;
  targets: Record<string, TargetInfo>;
  options: string[] | null;  // e.g. Cunning Action: Dash, Disengage, Hide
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
  economy: { action: boolean; bonus: boolean; reaction: boolean; sneak: boolean }; // true = spent
  move: { walk: number; fly: number; text: string };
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
  here: boolean;            // the hero is in this zone (it is the shot)
  figures: string[];
  reachable: boolean; locked: boolean; how: string;
}

export interface LogEntry { id: number; round: number; who: string; text: string; detail?: string; tone?: 'hit' | 'miss' | 'crit' | 'info' | 'heal' | 'bad' | 'say'; at: number }

export type Phase = 'boot' | 'title' | 'busy' | 'player' | 'reaction' | 'choice' | 'deathsave' | 'victory' | 'defeat';

export interface ReactionOption {
  id: string; name: string; art: string; big: string; note: string; verdict: string; enabled: boolean; cost: string;
}
export interface ReactionPrompt {
  title: string;             // "Brass's sabre hits you"
  line: string;              // "22 against your AC 21 · 9 slashing waiting"
  attackerId: string | null; targetId: string;
  options: ReactionOption[];
  timerMs: number;
}
export interface ChoicePrompt {
  kind: 'boost' | 'option' | 'target';
  title: string; line: string;
  options: { id: string; label: string; note: string; tone?: 'good' | 'plain' }[];
}

export interface GameView {
  phase: Phase;
  round: number;
  place: string; zoneLabel: string; vibe: string;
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
  canUndo: boolean;
  stats: { rounds: number; dealt: number; taken: number; crits: number; kills: string[]; nat20Die: boolean };
  busyLabel: string;
}

// ---------------------------------------------------------------- beats

export interface Labels {
  // everything the engine already knows about this event
  damageType?: DamageType;
  school?: string;
  delivery?: 'melee' | 'ranged' | 'save' | 'spell-attack' | 'self' | 'area';
  cost?: Cost;
  weapon?: string[];          // finesse, light, thrown, two-handed, magical, silvered
  actionId?: string;
  actionName?: string;
  actorKind?: string;         // pc, monster
  actorSize?: string;
  targetSize?: string;
  targetCondition?: string[];
  hitChance?: number;
  spellId?: string;
  featureId?: string;
  itemId?: string;
  tags?: string[];
}

export interface DicePart { sides: number; rolls: number[]; label: string; type?: DamageType }
export interface DamagePart { type: DamageType; amount: number; dice: DicePart[]; label: string }

export type Beat =
  | { k: 'encounter_start'; place: string; title: string }
  | { k: 'initiative'; rolls: { id: string; d20s: number[]; kept: number; bonus: number; total: number }[]; order: string[] }
  | { k: 'round_start'; round: number }
  | { k: 'turn_start'; id: string; isHero: boolean; round: number }
  | { k: 'turn_end'; id: string }
  | { k: 'windup'; actorId: string; targetId: string | null; labels: Labels }
  | { k: 'd20'; who: string; purpose: 'attack' | 'save' | 'check' | 'death' | 'initiative' | 'contest'; label: string; d20s: number[]; kept: number; mode: 'normal' | 'advantage' | 'disadvantage'; bonus: number; extra: number; total: number; versus: number | null; versusLabel: string; outcome: 'hit' | 'miss' | 'crit' | 'nat1' | 'pass' | 'fail' | 'none'; hero: boolean; targetId: string | null; labels: Labels; knownVersus: boolean }
  | { k: 'boost'; who: string; kind: 'lucky' | 'favored'; rolls: number[]; total: number; outcome: 'hit' | 'miss' | 'crit' | 'pass' | 'fail'; label: string }
  | { k: 'miss'; actorId: string; targetId: string; why: 'ac' | 'nat1' | 'cover' | 'shield' | 'parry' | 'dodge'; margin: number; labels: Labels }
  | { k: 'damage'; targetId: string; actorId: string | null; parts: DamagePart[]; total: number; crit: boolean; resisted: boolean; vulnerable: boolean; immune: boolean; halved: boolean; sneak: boolean; frac: number; dropped: boolean; killed: boolean; labels: Labels; seq: number }
  | { k: 'heal'; targetId: string; actorId: string | null; amount: number; dice: DicePart[]; revived: boolean; labels: Labels }
  | { k: 'condition'; targetId: string; id: string; on: boolean; label: string }
  | { k: 'reaction_used'; who: string; reactionId: string; name: string; verdict: string; targetId: string | null; attackerId: string | null }
  | { k: 'feature'; who: string; name: string; text: string; labels: Labels }
  | { k: 'move'; who: string; fromZone: string; toZone: string; how: 'walk' | 'fly' | 'teleport' | 'stairs' | 'engage' | 'disengage'; targetId: string | null }
  | { k: 'reveal'; id: string; stage: 1 | 2; why: string }
  | { k: 'learn'; id: string; fact: string }
  | { k: 'narrate'; text: string; speaker?: string }
  | { k: 'death'; id: string; byId: string | null; labels: Labels; seq: number }
  | { k: 'down'; id: string }
  | { k: 'death_save'; id: string; d20: number; verdict: string }
  | { k: 'victory' }
  | { k: 'defeat' }
  | { k: 'undo'; toSeq: number }
  | { k: 'idle' };

export interface Director {
  play(beat: Beat): Promise<void>;
  askReaction(prompt: ReactionPrompt): Promise<string>;   // option id, or 'pass'
  askChoice(prompt: ChoicePrompt): Promise<string>;
  publish(view: GameView): void;
}
